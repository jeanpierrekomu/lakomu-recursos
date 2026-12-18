// CRM del panel (pedido de Jean Pierre, 2026-12-14): el seguimiento de cada registrado.
// Por persona (su correo): en qué estado va, qué día toca volver a escribirle, quién del equipo la lleva y una nota.
// Vive en DATA_DIR/crm.jsonl, una línea por cambio (gana la última; todas juntas son el historial). Son datos personales: nunca van al repo.
import fsp from "node:fs/promises";
import path from "node:path";

/** Los estados, en el orden del embudo. El primero es el de quien todavía no tiene seguimiento. */
// «intento» es que ya se le escribió y todavía no contesta; «contactado» es que sí contestó.
export const ESTADOS = [["nuevo", "Sin contactar"], ["intento", "No responde"], ["contactado", "Contactado"], ["interesado", "Interesado"], ["pago", "Pagó"], ["no", "No le interesa"]];
const IDS = new Set(ESTADOS.map((e) => e[0]));
const RE_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

const limpio = (t, max) => String(t || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** Limpia lo que manda el panel: correo en minúsculas, estado de la lista, día AAAA-MM-DD (o vacío), nota de hasta 500 caracteres,
 *  quién la lleva (`quien`) y quién hizo el cambio (`por`), nombres de hasta 40. null si algo no vale. */
export function fichaCrm(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const correo = String(x.correo || "").trim().toLowerCase();
  const estado = String(x.estado || "nuevo");
  if (correo.length > 254 || !RE_CORREO.test(correo) || !IDS.has(estado)) return null;
  const sigue = String(x.sigue || "");
  if (sigue && (!RE_DIA.test(sigue) || new Date(sigue + "T12:00:00Z").toISOString().slice(0, 10) !== sigue)) return null;
  return { correo, estado, sigue, nota: limpio(x.nota, 500), quien: limpio(x.quien, 40), por: limpio(x.por, 40) };
}

export class Crm {
  constructor({ dir, log = console, ahora = () => Date.now() }) {
    this.archivo = path.join(dir, "crm.jsonl");
    this.log = log;
    this.ahora = ahora;
    this.fichas = new Map(); // correo → {s: estado, f: día en que toca volver a escribirle, n: nota, q: quién la lleva, t: cuándo se cambió}
    this.tam = 0; // tamaño del archivo la última vez que se leyó
    this.fila = Promise.resolve(); // los cambios se aplican de uno en uno
  }
  async iniciar() {
    await fsp.mkdir(path.dirname(this.archivo), { recursive: true });
    await this.leer();
  }
  async leer() {
    let buf = Buffer.alloc(0);
    try { buf = await fsp.readFile(this.archivo); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.fichas = new Map();
    for (const l of buf.toString("utf8").split("\n")) {
      if (!l.trim()) continue;
      let x; try { x = JSON.parse(l); } catch { continue; } // una línea dañada (corte a media escritura) se salta
      this.aplicar(x);
    }
    this.tam = buf.length;
  }
  /** En un deploy conviven dos contenedores sobre el mismo archivo: si creció por fuera, se vuelve a leer. */
  async refrescar() {
    try { const st = await fsp.stat(this.archivo); if (st.size !== this.tam) await this.leer(); } catch (e) { if (e.code !== "ENOENT") this.log.warn?.("crm: no se pudo releer " + e.message); }
  }
  aplicar(x) {
    const f = fichaCrm(x);
    if (!f) return null;
    // volver a «sin contactar», sin fecha, nota ni responsable, es lo mismo que no tener seguimiento: no se guarda en memoria
    if (f.estado === "nuevo" && !f.sigue && !f.nota && !f.quien) { this.fichas.delete(f.correo); return f; }
    this.fichas.set(f.correo, { s: f.estado, f: f.sigue, n: f.nota, q: f.quien, t: typeof x.t === "string" ? x.t.slice(0, 30) : "" });
    return f;
  }
  /** Cambia solo los campos que llegan (15-dic): {correo, cambios: {estado?, sigue?, nota?, quien?}, por}. Lo demás se queda como
   *  está guardado en ese momento, no como lo tenía en pantalla quien hace el cambio: así dos personas con el panel abierto no se
   *  borran la nota, la fecha o el responsable entre ellas. Quien mueve primero a una persona se la queda (si mandó su nombre en
   *  `por` y nadie la lleva). Devuelve la ficha completa, o null si algo no vale. */
  cambiar(x) {
    const turno = this.fila.then(async () => {
      const c = x && typeof x === "object" && !Array.isArray(x) ? x.cambios : null;
      if (!c || typeof c !== "object" || Array.isArray(c)) return null;
      const campos = Object.keys(c);
      if (!campos.length || campos.some((k) => !["estado", "sigue", "nota", "quien"].includes(k))) return null;
      const correo = String(x.correo || "").trim().toLowerCase();
      await this.refrescar();
      const a = this.fichas.get(correo) || { s: "nuevo", f: "", n: "", q: "" };
      const f = fichaCrm({ correo, estado: "estado" in c ? c.estado : a.s, sigue: "sigue" in c ? c.sigue : a.f, nota: "nota" in c ? c.nota : a.n, quien: "quien" in c ? c.quien : a.q, por: x.por });
      if (!f) return null;
      if (!("quien" in c) && !f.quien && f.por && (f.estado !== "nuevo" || f.sigue || f.nota)) f.quien = f.por;
      return this.guardar(f);
    });
    this.fila = turno.catch(() => {});
    return turno;
  }
  /** Guarda el seguimiento completo de una persona. Devuelve su ficha, o null si lo que llegó no vale. */
  async guardar(x) {
    const f = fichaCrm(x);
    if (!f) return null;
    const hecho = { ...f, t: new Date(this.ahora()).toISOString() };
    this.aplicar(hecho);
    const linea = JSON.stringify(hecho) + "\n";
    await fsp.appendFile(this.archivo, linea);
    this.tam += Buffer.byteLength(linea);
    return this.fichas.get(f.correo) || { s: "nuevo", f: "", n: "", q: "", t: hecho.t };
  }
  /** Los cambios de una persona, del más nuevo al más viejo (hasta 40): {s, f, n, q, p: quién lo cambió, t}. Se lee del archivo, que es el historial. */
  async historial(correo) {
    correo = String(correo || "").trim().toLowerCase();
    if (!RE_CORREO.test(correo)) return null;
    let txt = "";
    try { txt = await fsp.readFile(this.archivo, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    const lista = [];
    for (const l of txt.split("\n")) {
      if (!l.includes(correo)) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      const f = fichaCrm(x);
      if (f && f.correo === correo) lista.push({ s: f.estado, f: f.sigue, n: f.nota, q: f.quien, p: f.por, t: typeof x.t === "string" ? x.t.slice(0, 30) : "" });
    }
    return lista.reverse().slice(0, 40);
  }
  todas() { return Object.fromEntries(this.fichas); }
}
