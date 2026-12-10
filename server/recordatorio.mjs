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
  constructor({ dir, brevo, cfg, sitio, log = console, fetchImpl = fetch, horas = 3, ahora = () => Date.now() }) {
    this.archivo = path.join(dir, "recordatorios.json");
    this.brevo = brevo;
    this.cfg = cfg;
    this.log = log;
    this.fetchImpl = fetchImpl;
    this.esperaMs = horas * 3600000;
    this.ahora = ahora;
    this.cierre = cierreRegistro(cfg);
    this.link = `${String(sitio || "").replace(/\/+$/, "")}/bootcamp/?utm_source=email&utm_medium=correo&utm_campaign=bootcamp-dic-2026&utm_content=recordatorio-incompleto`;
    this.datos = { pendientes: {}, enviados: [] };
    this.corriendo = false;
    this.mandados = 0;
  }

  activo() {
    return Boolean(this.brevo.apiKey && this.brevo.listIdIncompletos && this.brevo.remitente);
  }

  async iniciar() {
    try { this.datos = { pendientes: {}, enviados: [], ...JSON.parse(await fs.readFile(this.archivo, "utf8")) }; } catch {}
  }

  async guardar() {
    const tmp = this.archivo + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(this.datos));
    await fs.rename(tmp, this.archivo);
  }

  /** Dejó sus datos sin terminar: se agenda (si ya estaba agendado, se respeta la primera hora). */
  async agendar(correo, nombre) {
    if (!this.activo() || this.ahora() >= this.cierre) return;
    const c = String(correo).toLowerCase();
    if (this.datos.enviados.includes(hash(c)) || this.datos.pendientes[c]) return;
    this.datos.pendientes[c] = { nombre: String(nombre || "").slice(0, 60), desde: this.ahora() };
    await this.guardar();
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
    });
    let j = null;
    try { j = await r.json(); } catch {}
    return { status: r.status, j };
  }

  /** ¿Ya terminó? Se le pregunta a Brevo (por si terminó desde otro celular o después de reiniciar la web). */
  async yaTermino(correo) {
    const r = await this.pedir("GET", "/contacts/" + encodeURIComponent(correo));
    if (r.status === 404) return false;
    if (r.status >= 300) throw new Error("brevo " + r.status);
    return (r.j?.listIds || []).includes(this.brevo.listId) || r.j?.attributes?.REGISTRO_COMPLETO === true;
  }

  async vuelta() {
    if (this.corriendo || !this.activo()) return;
    const ahora = this.ahora();
    if (ahora >= this.cierre) {
      if (Object.keys(this.datos.pendientes).length) { this.datos.pendientes = {}; await this.guardar(); }
      return;
    }
    const h = horaLima(ahora);
    if (h < 8 || h >= 21) return; // de noche no se escribe: sale a la mañana siguiente
    this.corriendo = true;
    let cambio = false;
    try {
      const listos = Object.entries(this.datos.pendientes).filter(([, p]) => ahora - p.desde >= this.esperaMs).slice(0, 20);
      for (const [correo, p] of listos) {
        try {
          if (await this.yaTermino(correo)) { delete this.datos.pendientes[correo]; cambio = true; continue; }
          const m = correoRecordatorio({ nombre: p.nombre, link: this.link, cfg: this.cfg });
          const r = await this.pedir("POST", "/smtp/email", {
            sender: this.brevo.remitente,
            replyTo: this.cfg.legal?.contacto ? { email: this.cfg.legal.contacto } : undefined,
            to: [{ email: correo, ...(p.nombre ? { name: p.nombre } : {}) }],
            subject: m.asunto, htmlContent: m.html, textContent: m.texto,
            tags: ["bootcamp-dic-2026", "recordatorio-incompleto"],
          });
          if (r.status < 300) {
            delete this.datos.pendientes[correo];
            this.datos.enviados.push(hash(correo));
            this.mandados++;
            cambio = true;
          } else if (r.status === 429 || r.status >= 500) {
            this.log.warn("recordatorio: brevo " + r.status + ", se reintenta en la próxima vuelta");
            break;
          } else {
            this.log.error("recordatorio: brevo " + r.status + " " + JSON.stringify(r.j).slice(0, 200));
            delete this.datos.pendientes[correo];
            cambio = true;
          }
        } catch (e) {
          this.log.warn("recordatorio:", e.message);
          break;
        }
      }
    } finally {
      this.corriendo = false;
      if (cambio) await this.guardar();
    }
  }

  arrancar(cadaMs = 5 * 60000) {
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
