// Métricas del panel /admin. Solo números: ni nombres, ni correos, ni teléfonos (Legal).
// - Registros: se leen de la lista de Brevo, que es donde viven los datos de la gente (la web no los guarda).
// - Visitas: un contador anónimo por día en DATA_DIR/visitas.json (vistas, visitantes únicos aproximados, fuente y link).
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { calcularFuente, limpiarUtm, claveLink, textoLink } from "./fuente.mjs";

const DESFASE_LIMA_MS = -5 * 3600 * 1000; // Lima no tiene horario de verano

/** Día calendario en Lima (AAAA-MM-DD) de un instante. */
export function diaLima(t = Date.now()) {
  const ms = typeof t === "number" ? t : Date.parse(t);
  if (!Number.isFinite(ms)) return ""; // fecha ilegible: sin día, en vez de romper todo el panel
  return new Date(ms + DESFASE_LIMA_MS).toISOString().slice(0, 10);
}

const BOT = /bot|crawl|spider|slurp|facebookexternal|meta-external|externalhit|whatsapp|telegram|preview|curl|wget|python|node-fetch|undici|go-http|headless|lighthouse|pagespeed|monitor|uptime|dokploy|google-|ahrefs|semrush|scrapy|axios|libwww|httpclient|postman|java\//i;

const MAX_LINKS_DIA = 300;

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
    try {
      const d = JSON.parse(await fsp.readFile(this.archivo, "utf8")).dias;
      this.dias = d && typeof d === "object" && !Array.isArray(d) ? d : {};
    } catch (e) {
      this.dias = {};
      if (e.code !== "ENOENT") this.log.error("visitas: el archivo no se pudo leer, se empieza en cero:", e.message);
    }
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
      // por link (desde el 2026-12-10): así se sabe cuántos entraron por la bio de Rodrigo, por la de La Komu, por cada correo o anuncio.
      // Tope de links distintos por día, para que alguien que inventa utm_content no infle el archivo.
      const links = (d.links ||= {});
      let k = claveLink(utm_source, utm_content);
      if (!(k in links) && Object.keys(links).length >= MAX_LINKS_DIA) k = "otros|";
      links[k] = (links[k] || 0) + 1;
    }
    this.guardarLuego();
    return true;
  }

  guardarLuego() {
    if (this.pendiente) return;
    this.pendiente = setTimeout(() => { this.pendiente = null; this.guardar().catch((e) => this.log.error("visitas:", e)); }, 5000);
    this.pendiente.unref?.();
  }

  /**
   * Las escrituras van en fila (cada una con la foto del momento en que le toca), así la última en terminar siempre es la más nueva;
   * y cada una usa su propio .tmp, así no se pisan con las de otro proceso (el contenedor viejo y el nuevo en un Deploy).
   */
  guardar() {
    const escribir = async () => {
      const tmp = `${this.archivo}.${process.pid}-${crypto.randomBytes(4).toString("hex")}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify({ dias: this.dias }));
      await fsp.rename(tmp, this.archivo);
    };
    const p = (this.fila || Promise.resolve()).then(escribir, escribir);
    this.fila = p.catch(() => {});
    return p;
  }

  async parar() {
    if (this.pendiente) { clearTimeout(this.pendiente); this.pendiente = null; await this.guardar().catch(() => {}); }
  }
}

/** Trae todos los contactos de una lista de Brevo (de 500 en 500). Sin repetidos: si entra un registro mientras se lee, Brevo corre las páginas y un contacto puede venir dos veces. */
export async function contactosDeLista({ apiUrl, apiKey, listId }, fetchImpl = fetch) {
  const vistos = new Set();
  const todos = [];
  let recibidos = 0;
  for (let offset = 0; offset < 200000; offset += 500) {
    const r = await fetchImpl(`${apiUrl.replace(/\/$/, "")}/contacts/lists/${listId}/contacts?limit=500&offset=${offset}`, {
      headers: { "api-key": apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Brevo respondió ${r.status} al leer la lista ${listId}`);
    const j = await r.json();
    const pagina = Array.isArray(j.contacts) ? j.contacts : [];
    recibidos += pagina.length;
    for (const c of pagina) {
      const clave = c.id ?? c.email;
      if (clave !== undefined && vistos.has(clave)) continue;
      if (clave !== undefined) vistos.add(clave);
      todos.push(c);
    }
    // Termina con una página vacía, o cuando ya llegaron todos los que Brevo dice que hay (`count`); sin `count`, con una página corta.
    if (!pagina.length || (Number.isFinite(j.count) ? recibidos >= j.count : pagina.length < 500)) break;
  }
  return todos;
}

/** Cuántos contactos tiene una lista (una sola llamada). null si Brevo no responde. */
export async function totalDeLista({ apiUrl, apiKey, listId }, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(`${apiUrl.replace(/\/$/, "")}/contacts/lists/${listId}`, { headers: { "api-key": apiKey, accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const j = await r.json();
    const n = Number(j.totalSubscribers ?? j.uniqueSubscribers);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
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
const SIN_FECHA = "(sin fecha)";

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
  // sin fecha ni createdAt: «sin fecha» (diaLima sin argumento daría el día de hoy y lo contaría como registro de hoy)
  const diaDe = (c) => { const f = c.attributes?.[cfg.attrFecha]; return f ? String(f).slice(0, 10) : (c.createdAt && diaLima(c.createdAt)) || SIN_FECHA; };
  const conDia = contactos.map((c) => ({ c, dia: diaDe(c) }));
  const porDiaReg = contar(conDia.map((x) => x.dia));
  const valido = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const primero = [...porDiaReg.keys(), ...Object.keys(dias)].filter(valido).sort()[0] || hoy;
  const desde = per.desde || primero;
  const en = (dia, a, b) => dia >= a && dia <= b;
  // «Todo» son todos los contactos de la lista (también los de fecha ilegible): así «registros» y «registrados» siempre coinciden.
  const sel = (per.desde ? conDia.filter((x) => en(x.dia, desde, per.hasta)) : conDia).map((x) => x.c);
  // El contador de visitas empezó después que los registros: la conversión solo cuenta registros desde el primer día con visitas,
  // si no, los registros anteriores la inflaban (más del 100 %).
  const primeraVisita = Object.keys(dias).filter(valido).sort()[0] || null;
  const desdeConv = (a) => (primeraVisita && primeraVisita > a ? primeraVisita : a);
  const convRegistros = (a, b) => (primeraVisita ? registrosEntre(desdeConv(a), b) : 0);
  const selConv = primeraVisita ? conDia.filter((x) => en(x.dia, desdeConv(desde), per.hasta)).map((x) => x.c) : [];

  const visitasEntre = (a, b) => Object.entries(dias).filter(([d]) => en(d, a, b)).reduce((s, [, v]) => ({ unicas: s.unicas + (v.unicas || 0), vistas: s.vistas + (v.vistas || 0) }), { unicas: 0, vistas: 0 });
  const registrosEntre = (a, b) => conDia.filter((x) => en(x.dia, a, b)).length;
  const vis = visitasEntre(desde, per.hasta);
  const periodo = { id: per.id, desde, hasta: per.hasta, registros: sel.length, visitantes: vis.unicas, vistas: vis.vistas, conversion: vis.unicas ? convRegistros(desde, per.hasta) / vis.unicas : null, marketingOk: sel.filter((c) => c.attributes?.MARKETING_OK === true).length };
  let anterior = null;
  if (per.desde) {
    const largo = diasEntre(per.desde, per.hasta) + 1;
    const a = sumarDias(per.desde, -largo), b = sumarDias(per.desde, -1);
    const va = visitasEntre(a, b), ra = registrosEntre(a, b);
    anterior = { desde: a, hasta: b, registros: ra, visitantes: va.unicas, conversion: va.unicas ? convRegistros(a, b) / va.unicas : null };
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

  const minus = (v) => v.trim().toLowerCase(); // «Meta» y «meta» son la misma fuente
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
  for (const f of visitasPorFuente.keys()) if (!porFuente.some((x) => x.valor === f)) porFuente.push({ valor: f, texto: fuentesTexto[f] || f, n: 0 });
  const regConv = contar(selConv.map((c) => attr(c, "FUENTE")));
  for (const f of porFuente) { const v = visitasPorFuente.get(f.valor) || 0; f.visitas = v; f.conversion = v ? (regConv.get(f.valor) || 0) / v : null; }

  // Por link: visitantes, registrados y conversión de cada link repartido (bio de Rodrigo, bio de La Komu, cada correo, cada anuncio).
  // Las visitas por link se cuentan desde el 2026-12-10: la conversión solo usa registros desde el primer día con visitas por link.
  const claveDe = (c) => claveLink(c.attributes?.UTM_SOURCE ?? "", c.attributes?.UTM_CONTENT ?? "");
  const primerDiaLinks = Object.keys(dias).filter((d) => valido(d) && dias[d]?.links).sort()[0] || null;
  const desdeLinks = primerDiaLinks && primerDiaLinks > desde ? primerDiaLinks : desde;
  const regLink = contar(sel.map(claveDe));
  const regLinkConv = primerDiaLinks ? contar(conDia.filter((x) => en(x.dia, desdeLinks, per.hasta)).map((x) => claveDe(x.c))) : new Map();
  const visLink = new Map();
  for (const [d, v] of Object.entries(dias)) if (en(d, desde, per.hasta)) for (const [k, n] of Object.entries(v.links || {})) visLink.set(k, (visLink.get(k) || 0) + n);
  const porLink = [...new Set([...regLink.keys(), ...visLink.keys()])].map((clave) => {
    const [us = "", uc = ""] = clave.split("|");
    const v = visLink.get(clave) || 0;
    return { clave, texto: clave === "otros|" ? "Otros links (demasiados distintos ese día)" : textoLink(clave), fuente: fuentesTexto[calcularFuente({ utm_source: us, utm_content: uc })] || "", n: regLink.get(clave) || 0, visitas: v, conversion: v ? (regLinkConv.get(clave) || 0) / v : null };
  }).sort((a, b) => b.n - a.n || b.visitas - a.visitas);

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
    porLink,
    linksDesde: primerDiaLinks,
    utmSource: ordenar(contar(sel.map((c) => minus(attr(c, "UTM_SOURCE"))))),
    utmCampaign: ordenar(contar(sel.map((c) => minus(attr(c, "UTM_CAMPAIGN"))))),
    utmContent: ordenar(contar(sel.map((c) => minus(attr(c, "UTM_CONTENT"))))),
    ocupacion: ordenar(contar(sel.map((c) => attr(c, "OCUPACION"))), cfg.ocupaciones || {}),
    preguntas,
  };
}

/**
 * Lista de personas para la vista «Registrados» del panel (el CRM que pidió Rodrigo, 2026-12-09).
 * Solo lo que sirve para escribirles: nombre, correo, WhatsApp, kasa, grupo, de dónde llegaron y qué hacen.
 * «aparte»: correos que no deben salir (los incompletos que ya terminaron y están en la lista principal).
 * Ordenada del más nuevo al más viejo.
 */
/** {r: {idPregunta: valor}} con las preguntas que contestó (vacío si ninguna). */
function respuestasDe(a, preguntas, txt) {
  const r = {};
  for (const q of preguntas) { const v = q.atributo ? txt(a[q.atributo]) : ""; if (v) r[q.id] = v; }
  return Object.keys(r).length ? { r } : {};
}

export function fichas(contactos, { attrNombre = "FIRSTNAME", attrWhatsapp = "WHATSAPP", attrFecha, aparte, preguntas = [] } = {}) {
  const txt = (v) => (v === undefined || v === null ? "" : String(v).trim());
  const out = [];
  for (const c of contactos || []) {
    const correo = txt(c.email).toLowerCase();
    if (aparte && aparte.has(correo)) continue;
    const a = c.attributes || {};
    const f = attrFecha && a[attrFecha] ? String(a[attrFecha]).slice(0, 10) : "";
    const t = c.modifiedAt || c.createdAt || "";
    out.push({
      d: /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : diaLima(t) || "",
      t: txt(t),
      n: [txt(a[attrNombre] ?? a.NOMBRE ?? a.FIRSTNAME), txt(a.LASTNAME)].filter(Boolean).join(" "),
      e: correo,
      w: txt(a[attrWhatsapp] ?? a.WHATSAPP ?? a.SMS),
      k: txt(a.CASA),
      g: txt(a.GRUPO),
      f: txt(a.FUENTE),
      o: txt(a.OCUPACION),
      us: txt(a.UTM_SOURCE).toLowerCase(),
      uca: txt(a.UTM_CAMPAIGN),
      uc: txt(a.UTM_CONTENT),
      m: a.MARKETING_OK === true,
      ...(a.PASE_VIP === true ? { v: true } : {}),
      // 18-dic: pidió su llamada 1 a 1 (el día en que la pidió)
      ...(a.LLAMADA === true ? { ll: txt(a.LLAMADA_FECHA).slice(0, 10) || "sí" } : {}),
      // lo que quiere resolver en su llamada: en ese formulario sí se guarda con la persona (lo dice su aviso)
      ...(txt(a.LLAMADA_TEMA) ? { lt: txt(a.LLAMADA_TEMA).slice(0, 400) } : {}),
      // 11-dic (Rodrigo): lo que contestó en cada pregunta del registro, para ver su recorrido. La respuesta abierta no va (Legal: se guarda sin nombre).
      ...respuestasDe(a, preguntas, txt),
    });
  }
  return out.sort((x, y) => (x.d === y.d ? (x.t < y.t ? 1 : x.t > y.t ? -1 : 0) : x.d < y.d ? 1 : -1));
}
