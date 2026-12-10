// Cola en disco: cada registro se escribe primero en DATA_DIR/cola/ y recién después se manda a Brevo.
// Así un pico de tráfico, un 429 o una caída de Brevo no hacen perder registros.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { contactoBrevo, enviarContacto } from "./brevo.mjs";
import { diaLima } from "./metricas.mjs";

export class Cola {
  constructor({ dir, brevo, log = console, concurrencia = 4, fetchImpl }) {
    this.dir = dir;
    this.colaDir = path.join(dir, "cola");
    this.fallidosDir = path.join(dir, "fallidos");
    this.respuestas = path.join(dir, "respuestas.jsonl");
    this.brevo = brevo;
    this.log = log;
    this.concurrencia = concurrencia;
    this.fetchImpl = fetchImpl;
    this.pausaHasta = 0;
    this.intentos = new Map();
    this.enviados = 0;
    this.corriendo = false;
  }

  async iniciar() {
    await fs.mkdir(this.colaDir, { recursive: true });
    await fs.mkdir(this.fallidosDir, { recursive: true });
  }

  /** Guarda un registro de forma durable (escritura atómica). */
  async encolar(reg) {
    const id = `${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;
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

  async vuelta() {
    if (this.corriendo || !this.listo() || Date.now() < this.pausaHasta) return;
    this.corriendo = true;
    try {
      const archivos = (await fs.readdir(this.colaDir)).filter((f) => f.endsWith(".json")).sort().slice(0, 50);
      for (let i = 0; i < archivos.length; i += this.concurrencia) {
        if (Date.now() < this.pausaHasta) break;
        await Promise.all(archivos.slice(i, i + this.concurrencia).map((f) => this.procesar(f)));
      }
    } finally {
      this.corriendo = false;
    }
  }

  async procesar(f) {
    const ruta = path.join(this.colaDir, f);
    let reg;
    try {
      reg = JSON.parse(await fs.readFile(ruta, "utf8"));
    } catch {
      return; // lo tomó otra vuelta o está a medio escribir
    }
    const res = await enviarContacto(contactoBrevo(reg, this.brevo), this.brevo, this.fetchImpl);
    if (res.ok) {
      await fs.rm(ruta, { force: true });
      this.intentos.delete(f);
      this.enviados++;
      return;
    }
    if (res.reintentar) {
      const n = (this.intentos.get(f) || 0) + 1;
      this.intentos.set(f, n);
      const espera = res.esperaMs || Math.min(60000, 1000 * 2 ** Math.min(n, 6));
      this.pausaHasta = Math.max(this.pausaHasta, Date.now() + espera);
      this.log.warn(`brevo ${res.status}: reintento ${n} en ${Math.round(espera / 1000)} s`);
      return;
    }
    // Error del dato (400): se aparta para revisarlo a mano, sin frenar al resto.
    this.log.error(`brevo ${res.status} para ${f}: ${String(res.detalle).slice(0, 300)}`);
    await fs.rename(ruta, path.join(this.fallidosDir, f)).catch(() => {});
  }

  /** Borra lo que la política de conservación manda borrar (30 días después del webinar). */
  async purgar(fechaBorrado) {
    if (Date.now() < Date.parse(fechaBorrado + "T00:00:00-05:00")) return false;
    await fs.rm(this.respuestas, { force: true });
    for (const f of await fs.readdir(this.fallidosDir)) await fs.rm(path.join(this.fallidosDir, f), { force: true });
    return true;
  }
}
