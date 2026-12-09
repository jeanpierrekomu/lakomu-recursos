// Métricas del panel /admin. Solo números: ni nombres, ni correos, ni teléfonos (Legal).
// - Registros: se leen de la lista de Brevo, que es donde viven los datos de la gente (la web no los guarda).
// - Visitas: un contador anónimo por día en DATA_DIR/visitas.json (vistas, visitantes únicos aproximados y fuente).
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { calcularFuente, limpiarUtm } from "./fuente.mjs";

const DESFASE_LIMA_MS = -5 * 3600 * 1000; // Lima no tiene horario de verano

/** Día calendario en Lima (AAAA-MM-DD) de un instante. */
export function diaLima(t = Date.now()) {
  const ms = typeof t === "number" ? t : Date.parse(t);
  return new Date(ms + DESFASE_LIMA_MS).toISOString().slice(0, 10);
}

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|meta-externalagent|whatsapp|telegram|preview|curl|wget|python|node-fetch|undici|go-http|headless|lighthouse|pagespeed|monitor|uptime|dokploy/i;

/** Contador de visitas a la landing. Guarda solo totales por día; los únicos se cuentan con un hash que vive en memoria. */
export class Visitas {
  constructor({ dir, log = console }) {
    this.archivo = path.join(dir, "visitas.json");
    this.log = log;
    this.dias = {};
    this.vistos = new Set();
    this.diaVistos = "";
    this.sal = crypto.randomBytes(16).toString("hex"); // cambia en cada arranque: el hash no sirve para seguir a nadie
    this.pendiente = null;
  }

  async iniciar() {
    try { this.dias = JSON.parse(await fsp.readFile(this.archivo, "utf8")).dias || {}; } catch { this.dias = {}; }
  }

  /** Cuenta una vista de la landing. Devuelve false si parece un bot. */
  contar({ ip = "", ua = "", utm_source = "", utm_content = "", ahora = Date.now() } = {}) {
    if (!ua || BOT.test(ua)) return false;
    const dia = diaLima(ahora);
    if (dia !== this.diaVistos) { this.vistos.clear(); this.diaVistos = dia; }
    const d = (this.dias[dia] ||= { vistas: 0, unicas: 0, fuentes: {} });
    d.vistas++;
    const h = crypto.createHash("sha256").update(this.sal + "|" + dia + "|" + ip + "|" + ua).digest("base64url").slice(0, 16);
    if (!this.vistos.has(h)) {
      this.vistos.add(h);
      d.unicas++;
      const f = calcularFuente({ utm_source: limpiarUtm(utm_source), utm_content: limpiarUtm(utm_content) });
      d.fuentes[f] = (d.fuentes[f] || 0) + 1;
    }
    this.guardarLuego();
    return true;
  }

  guardarLuego() {
    if (this.pendiente) return;
    this.pendiente = setTimeout(() => { this.pendiente = null; this.guardar().catch((e) => this.log.error("visitas:", e)); }, 5000);
    this.pendiente.unref?.();
  }

  async guardar() {
    const tmp = this.archivo + ".tmp";
    await fsp.writeFile(tmp, JSON.stringify({ dias: this.dias }));
    await fsp.rename(tmp, this.archivo);
  }

  async parar() {
    if (this.pendiente) { clearTimeout(this.pendiente); this.pendiente = null; await this.guardar().catch(() => {}); }
  }
}

/** Trae todos los contactos de una lista de Brevo (de 500 en 500). */
export async function contactosDeLista({ apiUrl, apiKey, listId }, fetchImpl = fetch) {
  const todos = [];
  for (let offset = 0; offset < 200000; offset += 500) {
    const r = await fetchImpl(`${apiUrl.replace(/\/$/, "")}/contacts/lists/${listId}/contacts?limit=500&offset=${offset}`, {
      headers: { "api-key": apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Brevo respondió ${r.status} al leer la lista ${listId}`);
    const j = await r.json();
    const pagina = j.contacts || [];
    todos.push(...pagina);
    if (pagina.length < 500) break;
  }
  return todos;
}

const contar = (lista) => {
  const m = new Map();
  for (const v of lista) m.set(v, (m.get(v) || 0) + 1);
  return m;
};
const ordenar = (m, etiquetas = {}) => [...m].map(([valor, n]) => ({ valor, texto: etiquetas[valor] ?? valor, n })).sort((a, b) => b.n - a.n);

/** Días seguidos de «desde» a «hasta» (incluidos), como máximo los últimos «max». */
function rangoDias(desde, hasta, max = 60) {
  const out = [];
  for (let t = Date.parse(hasta + "T00:00:00Z"); out.length < max && t >= Date.parse(desde + "T00:00:00Z"); t -= 86400000) out.unshift(new Date(t).toISOString().slice(0, 10));
  return out;
}

const SIN_DATO = "(sin dato)";

const sumarDias = (dia, n) => new Date(Date.parse(dia + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

/** Periodos del panel, como en hugorocha.pe/admin: hoy, ayer, 7 días, 30 días o todo. */
export const PERIODOS = ["hoy", "ayer", "7d", "30d", "todo"];
export function rangoPeriodo(id, hoy) {
  if (id === "hoy") return { id, desde: hoy, hasta: hoy };
  if (id === "ayer") { const d = sumarDias(hoy, -1); return { id, desde: d, hasta: d }; }
  if (id === "7d") return { id, desde: sumarDias(hoy, -6), hasta: hoy };
  if (id === "30d") return { id, desde: sumarDias(hoy, -29), hasta: hoy };
  return { id: "todo", desde: null, hasta: hoy };
}

/**
 * Arma el resumen del panel a partir de los contactos de Brevo y las visitas.
 * cfg: { meta, metaFecha, maxPorGrupo, casas, grupos: {casa: n}, preguntas, ocupaciones, attrFecha, hoy, periodo }
 * Todo se cuenta en el periodo elegido, salvo el avance a la meta y los grupos de WhatsApp, que son desde el inicio.
 */
export function resumen(contactos, dias, cfg) {
  const hoy = cfg.hoy || diaLima();
  const per = rangoPeriodo(cfg.periodo || "todo", hoy);
  const attr = (c, k) => { const v = c.attributes?.[k]; return v === undefined || v === null || v === "" ? SIN_DATO : String(v); };
  const diaDe = (c) => { const f = c.attributes?.[cfg.attrFecha]; return f ? String(f).slice(0, 10) : diaLima(c.createdAt); };
  const conDia = contactos.map((c) => ({ c, dia: diaDe(c) }));
  const porDiaReg = contar(conDia.map((x) => x.dia));
  const valido = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const primero = [...porDiaReg.keys(), ...Object.keys(dias)].filter(valido).sort()[0] || hoy;
  const desde = per.desde || primero;
  const en = (dia, a, b) => dia >= a && dia <= b;
  const sel = conDia.filter((x) => en(x.dia, desde, per.hasta)).map((x) => x.c);

  const visitasEntre = (a, b) => Object.entries(dias).filter(([d]) => en(d, a, b)).reduce((s, [, v]) => ({ unicas: s.unicas + (v.unicas || 0), vistas: s.vistas + (v.vistas || 0) }), { unicas: 0, vistas: 0 });
  const registrosEntre = (a, b) => conDia.filter((x) => en(x.dia, a, b)).length;
  const vis = visitasEntre(desde, per.hasta);
  const periodo = { id: per.id, desde, hasta: per.hasta, registros: sel.length, visitantes: vis.unicas, vistas: vis.vistas, conversion: vis.unicas ? sel.length / vis.unicas : null, marketingOk: sel.filter((c) => c.attributes?.MARKETING_OK === true).length };
  let anterior = null;
  if (per.desde) {
    const largo = diasEntre(per.desde, per.hasta) + 1;
    const a = sumarDias(per.desde, -largo), b = sumarDias(per.desde, -1);
    const va = visitasEntre(a, b), ra = registrosEntre(a, b);
    anterior = { desde: a, hasta: b, registros: ra, visitantes: va.unicas, conversion: va.unicas ? ra / va.unicas : null };
  }

  // Gráfico: los días del periodo; si es de un día, los últimos 14 con ese día marcado.
  const desdeSerie = per.desde && diasEntre(per.desde, per.hasta) < 6 ? sumarDias(per.hasta, -13) : desde;
  const serie = rangoDias(desdeSerie < primero && !per.desde ? primero : desdeSerie, per.hasta, 62).map((dia) => {
    const r = porDiaReg.get(dia) || 0, v = dias[dia]?.unicas || 0;
    return { dia, registros: r, visitas: v, vistas: dias[dia]?.vistas || 0, conversion: v ? r / v : null, sel: en(dia, desde, per.hasta) };
  });

  // Avance a la meta (desde el inicio) y a qué número se llega el primer día al ritmo de los últimos 7.
  const ritmo = registrosEntre(sumarDias(hoy, -6), hoy) / 7;
  const faltanDias = cfg.metaFecha ? diasEntre(hoy, cfg.metaFecha) : -1;
  const avance = { total: contactos.length, meta: cfg.meta, metaFecha: cfg.metaFecha || null, ritmo, proyeccion: faltanDias > 0 ? Math.round(contactos.length + ritmo * faltanDias) : null, faltanDias };

  const nombresCasa = Object.fromEntries((cfg.casas || []).map((c) => [c.id, c.nombre || c.id]));
  const porCasa = ordenar(contar(sel.map((c) => attr(c, "CASA"))), nombresCasa);

  // Grupos: desde el inicio (es lo que se llena), todos aunque tengan 0, en el orden de las casas.
  const porGrupoCont = contar(contactos.map((c) => attr(c, "GRUPO")));
  const grupos = [];
  for (const c of cfg.casas || []) for (let i = 1; i <= (cfg.grupos?.[c.id] || 0); i++) {
    const valor = `${c.id} ${i}`;
    grupos.push({ valor, casa: c.id, texto: `${nombresCasa[c.id]} · grupo ${i}`, n: porGrupoCont.get(valor) || 0, max: cfg.maxPorGrupo });
    porGrupoCont.delete(valor);
  }
  for (const [valor, n] of porGrupoCont) grupos.push({ valor, casa: null, texto: valor === SIN_DATO ? "sin grupo guardado (antes del panel)" : valor, n, max: cfg.maxPorGrupo });

  const fuentesTexto = { anuncio: "Anuncios (Meta)", correo: "Correo", manychat: "ManyChat", dario: "Darío", organico: "Orgánico (Rodrigo y referidos)" };
  const porFuente = ordenar(contar(sel.map((c) => attr(c, "FUENTE"))), fuentesTexto);
  const visitasPorFuente = new Map();
  for (const [d, v] of Object.entries(dias)) if (en(d, desde, per.hasta)) for (const [f, n] of Object.entries(v.fuentes || {})) visitasPorFuente.set(f, (visitasPorFuente.get(f) || 0) + n);
  for (const [f, v] of visitasPorFuente) if (!porFuente.some((x) => x.valor === f)) porFuente.push({ valor: f, texto: fuentesTexto[f] || f, n: 0 });
  for (const f of porFuente) { const v = visitasPorFuente.get(f.valor) || 0; f.visitas = v; f.conversion = v ? f.n / v : null; }

  const preguntas = (cfg.preguntas || []).map((q) => {
    const etiquetas = Object.fromEntries((q.opciones || []).map((o) => (Array.isArray(o) ? o : [o.valor, o.texto])));
    const respondieron = sel.filter((c) => attr(c, q.atributo) !== SIN_DATO);
    const cont = contar(respondieron.map((c) => attr(c, q.atributo)));
    const opciones = (q.opciones || []).map((o) => { const v = Array.isArray(o) ? o[0] : o.valor; return { valor: v, texto: etiquetas[v], n: cont.get(v) || 0 }; });
    return { id: q.id, pregunta: q.pregunta, respondieron: respondieron.length, opciones };
  });

  return {
    periodo,
    anterior,
    avance,
    casas: (cfg.casas || []).map((c) => ({ id: c.id, nombre: nombresCasa[c.id] })),
    hoy: porDiaReg.get(hoy) || 0,
    ayer: porDiaReg.get(sumarDias(hoy, -1)) || 0,
    serie,
    porCasa,
    grupos,
    porFuente,
    utmSource: ordenar(contar(sel.map((c) => attr(c, "UTM_SOURCE")))),
    utmCampaign: ordenar(contar(sel.map((c) => attr(c, "UTM_CAMPAIGN")))),
    utmContent: ordenar(contar(sel.map((c) => attr(c, "UTM_CONTENT")))),
    ocupacion: ordenar(contar(sel.map((c) => attr(c, "OCUPACION"))), cfg.ocupaciones || {}),
    preguntas,
  };
}
