// CRM del panel (pedido de Jean Pierre, 2026-12-14): el seguimiento de cada registrado.
// Por persona (su correo): en qué estado va, qué día toca volver a escribirle y una nota del equipo.
// Vive en DATA_DIR/crm.jsonl, una línea por cambio (gana la última). Son datos personales: nunca van al repo.
import fsp from "node:fs/promises";
import path from "node:path";

/** Los estados, en el orden del embudo. El primero es el de quien todavía no tiene seguimiento. */
export const ESTADOS = [["nuevo", "Sin contactar"], ["contactado", "Contactado"], ["interesado", "Interesado"], ["pago", "Pagó"], ["no", "No le interesa"]];
const IDS = new Set(ESTADOS.map((e) => e[0]));
const RE_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Limpia lo que manda el panel: correo en minúsculas, estado de la lista, día AAAA-MM-DD (o vacío) y nota de hasta 500 caracteres. null si algo no vale. */
export function fichaCrm(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const correo = String(x.correo || "").trim().toLowerCase();
  const estado = String(x.estado || "nuevo");
  if (correo.length > 254 || !RE_CORREO.test(correo) || !IDS.has(estado)) return null;
  const sigue = String(x.sigue || "");
  if (sigue && (!RE_DIA.test(sigue) || new Date(sigue + "T12:00:00Z").toISOString().slice(0, 10) !== sigue)) return null;
  const nota = String(x.nota || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 500);
  return { correo, estado, sigue, nota };
}

export class Crm {
  constructor({ dir, log = console, ahora = () => Date.now() }) {
    this.archivo = path.join(dir, "crm.jsonl");
    this.log = log;
    this.ahora = ahora;
    this.fichas = new Map(); // correo → {s: estado, f: día en que toca volver a escribirle, n: nota, t: cuándo se cambió}
    this.tam = 0; // tamaño del archivo la última vez que se leyó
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
    // volver a «sin contactar», sin fecha ni nota, es lo mismo que no tener seguimiento: no se guarda en memoria
    if (f.estado === "nuevo" && !f.sigue && !f.nota) { this.fichas.delete(f.correo); return f; }
    this.fichas.set(f.correo, { s: f.estado, f: f.sigue, n: f.nota, t: typeof x.t === "string" ? x.t.slice(0, 30) : "" });
    return f;
  }
  /** Guarda el seguimiento de una persona. Devuelve su ficha, o null si lo que llegó no vale. */
  async guardar(x) {
    const f = fichaCrm(x);
    if (!f) return null;
    const hecho = { ...f, t: new Date(this.ahora()).toISOString() };
    this.aplicar(hecho);
    const linea = JSON.stringify(hecho) + "\n";
    await fsp.appendFile(this.archivo, linea);
    this.tam += Buffer.byteLength(linea);
    return this.fichas.get(f.correo) || { s: "nuevo", f: "", n: "", t: hecho.t };
  }
  todas() { return Object.fromEntries(this.fichas); }
}
