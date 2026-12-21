// Registro a medias (reunión 9-dic): a quien dejó nombre, correo y WhatsApp pero no terminó las preguntas,
// unas horas después le llega un solo correo «te falta un paso» con el link a la landing.
// - Se manda una vez por correo y solo entre las 8 a. m. y las 9 p. m. de Lima.
// - Antes de mandar se le pregunta a Brevo: si ya está en la lista de registrados (o REGISTRO_COMPLETO = sí), no se manda.
// - Se deja de mandar cuando se cierra el registro (30 min antes de la primera noche).
// - En disco solo queda la lista de pendientes (se borra al mandar) y un hash de los que ya recibieron el correo.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const hash = (c) => crypto.createHash("sha256").update(String(c).toLowerCase()).digest("hex").slice(0, 24);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Hora de Lima (0–23) de una fecha. */
export function horaLima(ms) {
  return new Date(ms - 5 * 3600000).getUTCHours();
}

/** Cierre del registro: la primera noche a la hora del evento, menos 30 minutos. */
export function cierreRegistro(cfg) {
  const desfase = String(Math.abs(cfg.desfaseUTC ?? -5)).padStart(2, "0");
  return Date.parse(`${cfg.noches[0].fecha}T${cfg.hora}:00${(cfg.desfaseUTC ?? -5) < 0 ? "-" : "+"}${desfase}:00`) - 30 * 60000;
}

/** Asunto, HTML y texto del correo. */
export function correoRecordatorio({ nombre, link, cfg }) {
  const n = String(nombre || "").trim().split(/\s+/)[0];
  const asunto = `${n ? n + ", te" : "Te"} falta un paso para tu lugar en el bootcamp`;
  const fechas = cfg.fechasTexto, hora = cfg.horaTexto;
  const texto = `${n ? "Hola, " + n : "Hola"}:

Empezaste tu registro al bootcamp gratis Camino al Millón, pero te faltó terminarlo.

Son 3 noches en vivo con Rodrigo: ${fechas}, a las ${hora} (hora Lima).
1. controla tus gastos
2. aumenta tus ingresos
3. multiplica tu capital

Te toma 1 minuto. Al terminar, Pablo te asigna tu kasa y entras a su grupo privado de WhatsApp, que es por donde mandamos el link de cada noche:
${link}

Nos vemos el martes 15.
Rodrigo · La Komu

Recibes este correo porque empezaste tu registro en lakomu.org. Si no fuiste tú, ignóralo: no te volveremos a escribir por esto.`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#F5E6C8;font-family:Arial,Helvetica,sans-serif;color:#101130">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5E6C8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#101130;border-radius:14px;color:#FFF7E6">
<tr><td style="padding:28px 28px 8px;font-family:'Courier New',monospace;letter-spacing:3px;font-size:13px;color:#FBA920">LA KOMU · CAMINO AL MILLÓN</td></tr>
<tr><td style="padding:8px 28px 0;font-size:24px;line-height:1.25;font-weight:bold">${n ? esc(n) + ", te" : "Te"} falta un paso para tu lugar</td></tr>
<tr><td style="padding:14px 28px 0;font-size:16px;line-height:1.55">Empezaste tu registro al bootcamp gratis, pero te faltó terminarlo. Son 3 noches en vivo con Rodrigo: <b>${esc(fechas)}</b>, a las <b>${esc(hora)}</b> (hora Lima).</td></tr>
<tr><td style="padding:14px 28px 0;font-size:15px;line-height:1.7">1. controla tus gastos<br>2. aumenta tus ingresos<br>3. multiplica tu capital</td></tr>
<tr><td style="padding:14px 28px 0;font-size:16px;line-height:1.55">Te toma 1 minuto. Al terminar, Pablo te asigna tu kasa y entras a su grupo privado de WhatsApp, que es por donde mandamos el link de cada noche.</td></tr>
<tr><td style="padding:24px 28px" align="left"><a href="${esc(link)}" style="display:inline-block;background:#FBA920;color:#101130;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 26px;border-radius:10px">terminar mi registro</a></td></tr>
<tr><td style="padding:0 28px 26px;font-size:15px;line-height:1.55">Nos vemos el martes 15.<br>Rodrigo · La Komu</td></tr>
</table>
<p style="max-width:520px;font-size:12px;line-height:1.5;color:#55556b;margin:14px auto 0">Recibes este correo porque empezaste tu registro en lakomu.org. Si no fuiste tú, ignóralo: no te volveremos a escribir por esto. Organiza ${esc(cfg.legal?.organiza || "")} · ${esc(cfg.legal?.contacto || "")}</p>
</td></tr></table></body></html>`;
  return { asunto, html, texto };
}

export class Recordatorios {
  constructor({ dir, brevo, cfg, sitio, log = console, fetchImpl = fetch, horas = 3, ahora = () => Date.now(), maxPendientes = 50000, lote = 50 }) {
    this.archivo = path.join(dir, "recordatorios.json");
    this.brevo = brevo;
    this.cfg = cfg;
    this.log = log;
    this.fetchImpl = fetchImpl;
    this.esperaMs = horas * 3600000;
    this.ahora = ahora;
    this.maxPendientes = maxPendientes;
    this.lote = lote;
    this.cierre = cierreRegistro(cfg);
    this.link = `${String(sitio || "").replace(/\/+$/, "")}/bootcamp/?utm_source=email&utm_medium=correo&utm_campaign=bootcamp-dic-2026&utm_content=recordatorio-incompleto`;
    this.datos = { pendientes: {}, enviados: [] };
    this.enviadosSet = new Set(); // los mismos hashes de datos.enviados, para buscar rápido
    this.corriendo = false;
    this.mandados = 0;
    this.guardando = null;
    this.sucio = false;
  }

  activo() {
    return Boolean(this.brevo.apiKey && this.brevo.listIdIncompletos && this.brevo.remitente);
  }

  async iniciar() {
    try { this.datos = { pendientes: {}, enviados: [], ...JSON.parse(await fs.readFile(this.archivo, "utf8")) }; }
    catch (e) { if (e.code !== "ENOENT") this.log.error("recordatorio: recordatorios.json no se pudo leer, se empieza vacío:", e.message); }
    if (!this.datos || typeof this.datos !== "object" || Array.isArray(this.datos)) this.datos = { pendientes: {}, enviados: [] };
    if (!this.datos.pendientes || typeof this.datos.pendientes !== "object" || Array.isArray(this.datos.pendientes)) this.datos.pendientes = {};
    if (!Array.isArray(this.datos.enviados)) this.datos.enviados = [];
    this.enviadosSet = new Set(this.datos.enviados);
  }

  /**
   * Guarda en disco. Las escrituras no se pisan: si llegan varias a la vez (cientos de leads por minuto) se juntan en una
   * sola vuelta. Antes todas escribían el mismo .tmp a la vez y podían dejar el archivo roto, con lo que un reinicio
   * perdía la lista de pendientes Y la de enviados (y se podía repetir un correo).
   */
  guardar() {
    this.sucio = true;
    if (!this.guardando) {
      this.guardando = (async () => {
        try {
          while (this.sucio) {
            this.sucio = false;
            // .tmp propio de cada escritura: en un Deploy el contenedor viejo y el nuevo comparten /data unos segundos,
            // y con un .tmp común uno podía renombrar el archivo a medio escribir del otro.
            const tmp = `${this.archivo}.${process.pid}-${crypto.randomBytes(4).toString("hex")}.tmp`;
            await fs.writeFile(tmp, JSON.stringify(this.datos));
            await fs.rename(tmp, this.archivo);
          }
        } finally { this.guardando = null; }
      })();
    }
    return this.guardando;
  }

  /** Dejó sus datos sin terminar: se agenda (si ya estaba agendado, se respeta la primera hora). */
  async agendar(correo, nombre) {
    if (!this.activo() || this.ahora() >= this.cierre) return false;
    const c = String(correo).toLowerCase();
    if (this.enviadosSet.has(hash(c)) || this.datos.pendientes[c]) return false;
    if (Object.keys(this.datos.pendientes).length >= this.maxPendientes) return false; // tope: el archivo no crece sin límite
    this.datos.pendientes[c] = { nombre: String(nombre || "").slice(0, 60), desde: this.ahora() };
    await this.guardar();
    return true;
  }

  /** Terminó el registro: ya no se le escribe. */
  async completar(correo) {
    const c = String(correo).toLowerCase();
    if (!this.datos.pendientes[c]) return;
    delete this.datos.pendientes[c];
    await this.guardar();
  }

  async pedir(metodo, ruta, cuerpo) {
    const r = await this.fetchImpl(this.brevo.apiUrl.replace(/\/$/, "") + ruta, {
      method: metodo,
      headers: { "api-key": this.brevo.apiKey, accept: "application/json", ...(cuerpo ? { "content-type": "application/json" } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(this.brevo.timeoutMs || 10000), // sin esto, un Brevo colgado dejaba la vuelta trabada para siempre
    });
    let j = null;
    try { j = await r.json(); } catch {}
    return { status: r.status, j };
  }

  /** ¿No hay que escribirle? Ya terminó (por la web o desde otro lado), o se dio de baja en Brevo. Si Brevo falla, lanza. */
  async noEscribir(correo) {
    const r = await this.pedir("GET", "/contacts/" + encodeURIComponent(correo));
    if (r.status === 404) return false;
    if (r.status >= 300) throw new Error("brevo " + r.status);
    return (r.j?.listIds || []).includes(this.brevo.listId) || r.j?.attributes?.REGISTRO_COMPLETO === true || r.j?.emailBlacklisted === true;
  }

  /** Se mantiene por compatibilidad: ¿ya terminó? */
  async yaTermino(correo) {
    return this.noEscribir(correo);
  }

  vuelta() {
    if (this.corriendo || !this.activo()) return Promise.resolve();
    this.corriendo = true;
    return this._vuelta().finally(() => { this.corriendo = false; });
  }

  async _vuelta() {
    if (this.ahora() >= this.cierre) {
      // cerrado el registro ya no se escribe a nadie: se vacía todo y el archivo deja de crecer
      if (Object.keys(this.datos.pendientes).length || this.datos.enviados.length) { this.datos.pendientes = {}; this.datos.enviados = []; this.enviadosSet.clear(); await this.guardar(); }
      return;
    }
    let cambio = false;
    try {
      const listos = Object.entries(this.datos.pendientes).filter(([, p]) => this.ahora() - p.desde >= this.esperaMs).slice(0, this.lote);
      for (const [correo, p] of listos) {
        const ahora = this.ahora(), h = horaLima(ahora);
        if (ahora >= this.cierre || h < 8 || h >= 21) break; // de noche no se escribe: sale a la mañana siguiente
        if (!this.datos.pendientes[correo]) continue; // terminó mientras tanto
        try {
          if (await this.noEscribir(correo)) { delete this.datos.pendientes[correo]; cambio = true; continue; }
          const m = correoRecordatorio({ nombre: p.nombre, link: this.link, cfg: this.cfg });
          // Primero se anota como enviado (en disco) y recién después se manda: si el servidor se cae o se reinicia
          // en medio, no se repite (mejor que no llegue uno que llegue dos).
          const hc = hash(correo);
          delete this.datos.pendientes[correo];
          this.datos.enviados.push(hc); this.enviadosSet.add(hc);
          await this.guardar();
          const deshacer = async () => { this.datos.pendientes[correo] = p; this.datos.enviados = this.datos.enviados.filter((x) => x !== hc); this.enviadosSet.delete(hc); await this.guardar(); };
          let r;
          try {
            r = await this.pedir("POST", "/smtp/email", {
              sender: this.brevo.remitente,
              replyTo: this.cfg.legal?.contacto ? { email: this.cfg.legal.contacto } : undefined,
              to: [{ email: correo, ...(p.nombre ? { name: p.nombre } : {}) }],
              subject: m.asunto, htmlContent: m.html, textContent: m.texto,
              tags: ["bootcamp-dic-2026", "recordatorio-incompleto"],
            });
          } catch (e) {
            if (e?.name === "TimeoutError" || e?.name === "AbortError") { this.log.warn("recordatorio: Brevo no respondió al mandar; se deja como enviado para no repetirlo"); break; }
            await deshacer(); // ni salió: se reintenta
            this.log.warn("recordatorio:", e.message);
            break;
          }
          if (r.status < 300) {
            this.mandados++;
          } else if (r.status === 429 || r.status >= 500) {
            await deshacer();
            this.log.warn("recordatorio: brevo " + r.status + ", se reintenta en la próxima vuelta");
            break;
          } else {
            this.log.error("recordatorio: brevo " + r.status + " " + JSON.stringify(r.j).slice(0, 200)); // rechazado por el dato: no se reintenta
          }
        } catch (e) {
          this.log.warn("recordatorio:", e.message);
          break;
        }
      }
    } finally {
      if (cambio) await this.guardar();
    }
  }

  arrancar(cadaMs = 60000) {
    this.timer = setInterval(() => this.vuelta().catch((e) => this.log.error("recordatorio:", e)), cadaMs);
    this.timer.unref?.();
  }

  parar() {
    clearInterval(this.timer);
  }

  /** Política de conservación: después del evento no queda nada. */
  async purgar(fechaBorrado) {
    if (Date.now() < Date.parse(fechaBorrado + "T00:00:00-05:00")) return;
    await fs.rm(this.archivo, { force: true });
  }

  estado() {
    return { pendientes: Object.keys(this.datos.pendientes).length, enviados: this.datos.enviados.length };
  }
}
