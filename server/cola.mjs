// Cola en disco: cada registro se escribe primero en DATA_DIR/cola/ y recién después se manda a Brevo.
// Así un pico de tráfico, un 429 o una caída de Brevo no hacen perder registros.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { contactoBrevo, enviarContacto, variantesContacto, desvincularLista } from "./brevo.mjs";
import { diaLima } from "./metricas.mjs";

const hashCorreo = (c) => crypto.createHash("sha256").update(String(c).toLowerCase()).digest("hex").slice(0, 20);
const INTENTOS_RAROS = 5; // respuestas inesperadas de Brevo (404, 3xx…): después de tantos intentos se aparta
const ordenPorNombre = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export class Cola {
  constructor({ dir, brevo, log = console, concurrencia = 4, fetchImpl }) {
    this.dir = dir;
    this.colaDir = path.join(dir, "cola");
    this.fallidosDir = path.join(dir, "fallidos");
    this.respuestas = path.join(dir, "respuestas.jsonl");
    this.degradados = path.join(dir, "degradados.jsonl");
    this.completosArchivo = path.join(dir, "completos.log");
    this.brevo = brevo;
    this.log = log;
    this.concurrencia = concurrencia;
    this.fetchImpl = fetchImpl;
    this.pausaHasta = 0;
    this.intentos = new Map();
    this.noAntes = new Map();
    this.completos = new Set(); // hash de los correos que ya terminaron el registro (para que un lead tardío no los pise)
    this.enviados = 0;
    this.corriendo = false;
    this.seq = 0;
    this.actual = null;
  }

  async iniciar() {
    await fs.mkdir(this.colaDir, { recursive: true });
    await fs.mkdir(this.fallidosDir, { recursive: true });
    try { for (const h of (await fs.readFile(this.completosArchivo, "utf8")).split("\n")) if (/^[0-9a-f]{20}$/.test(h)) this.completos.add(h); } catch {}
  }

  /** ¿Este correo ya terminó el registro completo? */
  esCompleto(correo) {
    return this.completos.has(hashCorreo(correo));
  }

  /**
   * Guarda un registro de forma durable (escritura atómica). El nombre lleva la hora y un contador, así salen en el
   * orden en que llegaron. Un registro completo anota al correo como terminado ANTES de volver: el lead (registro a
   * medias) del mismo correo, llegue antes o después, ya no se manda a Brevo y no lo deja como «incompleto».
   */
  async encolar(reg) {
    const id = `${Date.now()}-${String(this.seq++ % 1000000).padStart(6, "0")}-${crypto.randomBytes(4).toString("hex")}`;
    if (!reg.incompleto && reg.correo) {
      const h = hashCorreo(reg.correo);
      if (!this.completos.has(h)) { this.completos.add(h); fs.appendFile(this.completosArchivo, h + "\n").catch((e) => this.log.error("completos:", e.message)); }
    }
    const tmp = path.join(this.colaDir, `.${id}.tmp`);
    await fs.writeFile(tmp, JSON.stringify(reg));
    await fs.rename(tmp, path.join(this.colaDir, `${id}.json`));
    return id;
  }

  /** Respuesta abierta: aparte del contacto, sin nombre ni correo (Legal, punto 5). */
  async guardarRespuesta({ respuesta, ocupacion, fuente }) {
    const linea = JSON.stringify({ fecha: diaLima(), ocupacion, fuente, respuesta }) + "\n";
    await fs.appendFile(this.respuestas, linea);
  }

  async estado() {
    const cola = (await fs.readdir(this.colaDir)).filter((f) => f.endsWith(".json")).length;
    const fallidos = (await fs.readdir(this.fallidosDir)).filter((f) => f.endsWith(".json")).length;
    return { cola, fallidos, enviados: this.enviados, brevoConfigurado: this.listo(), pausaHasta: this.pausaHasta || null };
  }

  listo() {
    return Boolean(this.brevo.apiKey && this.brevo.listId);
  }

  /** Procesa la cola cada `cadaMs`. */
  arrancar(cadaMs = 1000) {
    this.timer = setInterval(() => this.vuelta().catch((e) => this.log.error("cola:", e)), cadaMs);
    this.timer.unref?.();
  }

  parar() {
    clearInterval(this.timer);
  }

  /** Para un despliegue: deja de tomar trabajo y espera (hasta `max` ms) a lo que está en vuelo. Lo que no salió sigue en disco. */
  async cerrar(max = 4000) {
    this.parar();
    this.cerrando = true;
    if (!this.actual) return;
    let t;
    await Promise.race([this.actual.catch(() => {}), new Promise((r) => { t = setTimeout(r, max); })]);
    clearTimeout(t);
  }

  /** Procesa lo que haya en la cola, de a 50 y sin esperar un segundo entre tandas mientras haya avance. */
  vuelta() {
    if (this.corriendo || !this.listo() || Date.now() < this.pausaHasta) return Promise.resolve();
    this.corriendo = true;
    this.actual = this._vuelta().finally(() => { this.corriendo = false; this.actual = null; });
    return this.actual;
  }

  async _vuelta() {
    for (let ronda = 0; ronda < 40 && !this.cerrando; ronda++) {
      const ahora = Date.now();
      const archivos = (await fs.readdir(this.colaDir)).filter((f) => f.endsWith(".json") && (this.noAntes.get(f) || 0) <= ahora).sort(ordenPorNombre).slice(0, 50);
      if (!archivos.length) return;
      const antes = this.enviados + this.descartados();
      for (let i = 0; i < archivos.length; i += this.concurrencia) {
        if (Date.now() < this.pausaHasta || this.cerrando) break;
        await Promise.all(archivos.slice(i, i + this.concurrencia).map((f) => this.procesar(f).catch((e) => this.log.error("cola:", f, e))));
      }
      if (this.enviados + this.descartados() === antes) return; // sin avance (Brevo en pausa o fallando): se vuelve a intentar en el próximo turno
    }
  }

  descartados() { return this.nDescartados || 0; }

  /** Un registro que no se puede mandar nunca (ilegible o rechazado por el dato) se aparta para revisarlo a mano. */
  async apartar(f) {
    this.intentos.delete(f); this.noAntes.delete(f);
    this.nDescartados = (this.nDescartados || 0) + 1;
    await fs.rename(path.join(this.colaDir, f), path.join(this.fallidosDir, f)).catch(() => {});
  }

  async procesar(f) {
    const ruta = path.join(this.colaDir, f);
    let reg;
    try {
      reg = JSON.parse(await fs.readFile(ruta, "utf8"));
      if (!reg || typeof reg !== "object" || typeof reg.correo !== "string" || !reg.utm || typeof reg.utm !== "object") throw new Error("formato no reconocido");
    } catch (e) {
      if (e.code === "ENOENT") return; // ya lo sacó otra vuelta
      this.log.error(`cola: ${f} no se puede leer (${e.message}): se aparta en fallidos/`);
      return this.apartar(f);
    }
    // Registro a medias que llegó (o se quedó esperando) después de que la persona terminó: ya no sirve y la dejaría «incompleta».
    if (reg.incompleto && this.esCompleto(reg.correo)) {
      this.intentos.delete(f); this.nDescartados = (this.nDescartados || 0) + 1;
      await fs.rm(ruta, { force: true });
      return;
    }
    const cuerpo = contactoBrevo(reg, this.brevo);
    let res = await enviarContacto(cuerpo, this.brevo, this.fetchImpl);
    let degradado = "";
    if (!res.ok && res.datos) {
      // Brevo rechazó el contacto (400): se prueba con menos datos antes de dar el registro por perdido.
      const detalle = String(res.detalle).slice(0, 300);
      for (const [nombre, v] of variantesContacto(cuerpo, this.brevo)) {
        const r2 = await enviarContacto(v, this.brevo, this.fetchImpl);
        if (r2.ok) { res = r2; degradado = nombre; this.log.warn(`brevo 400 (${detalle}): ${f} entró ${nombre.replace("_", " ")}`); break; }
        if (!r2.datos) { res = r2; break; } // otro problema (caída, límite…): se reintenta completo más tarde
      }
    }
    if (res.ok) {
      if (degradado && !reg.incompleto) await fs.appendFile(this.degradados, JSON.stringify({ fecha: new Date().toISOString(), entro: degradado, registro: reg }) + "\n").catch(() => {});
      if (!reg.incompleto && this.brevo.desvincularIncompletos && this.brevo.listIdIncompletos) await desvincularLista(reg.correo, this.brevo.listIdIncompletos, this.brevo, this.fetchImpl);
      await fs.rm(ruta, { force: true });
      this.intentos.delete(f); this.noAntes.delete(f);
      this.enviados++;
      return;
    }
    if (res.reintentar) {
      const n = (this.intentos.get(f) || 0) + 1;
      this.intentos.set(f, n);
      if (res.limitado) { // respuesta rara que no frena a los demás: unos intentos y se aparta
        this.log.warn(`brevo ${res.status} (inesperado) para ${f}: intento ${n} de ${INTENTOS_RAROS}`);
        if (n >= INTENTOS_RAROS) { this.log.error(`brevo ${res.status} para ${f}: ${String(res.detalle).slice(0, 300)}`); return this.apartar(f); }
        this.noAntes.set(f, Date.now() + Math.min(60000, 2000 * 2 ** n));
        return;
      }
      const espera = res.esperaMs || Math.min(60000, 1000 * 2 ** Math.min(n, 6));
      this.pausaHasta = Math.max(this.pausaHasta, Date.now() + espera);
      this.log.warn(`brevo ${res.status}: reintento ${n} en ${Math.round(espera / 1000)} s`);
      return;
    }
    // Error del dato (400) que ni con menos datos entra: se aparta para revisarlo a mano, sin frenar al resto.
    this.log.error(`brevo ${res.status} para ${f}: ${String(res.detalle).slice(0, 300)}`);
    await this.apartar(f);
  }

  /** Borra lo que la política de conservación manda borrar (30 días después del webinar). */
  async purgar(fechaBorrado) {
    if (Date.now() < Date.parse(fechaBorrado + "T00:00:00-05:00")) return false;
    await fs.rm(this.respuestas, { force: true });
    await fs.rm(this.degradados, { force: true });
    await fs.rm(this.completosArchivo, { force: true });
    this.completos.clear();
    for (const f of await fs.readdir(this.fallidosDir)) await fs.rm(path.join(this.fallidosDir, f), { force: true });
    return true;
  }
}
