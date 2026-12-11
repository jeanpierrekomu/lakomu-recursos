// Pase VIP (llamada con Rodrigo del 2026-12-10): US$ 10, uno por kasa, cobrado con Whop.
// - /api/vip: el botón de gracias. Manda a la persona al pago de Whop de su kasa (con su correo y kasa como metadata si hay WHOP_API_KEY).
// - /api/whop: el aviso de Whop (webhook payment.succeeded, firma Standard Webhooks con el secreto ws_…).
//   Se anota el pago en /data/vip.jsonl y se marca al contacto en Brevo (PASE_VIP, PASE_VIP_FECHA).
// Lo que cuenta es el webhook, nunca la página de vuelta (esa se abre aunque el pago falle).
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { diaLima } from "./metricas.mjs";

const RE_PLAN = /^plan_[A-Za-z0-9]+$/;
const RE_LINK = /^https:\/\/(?:[a-z0-9-]+\.)?whop\.com\/[^\s]*$/i;

/** Lo que se cobra en cada kasa: VIP_WHOP_<KASA> = plan_… (el id del precio en Whop) o el link de pago https://whop.com/…  */
export function cobrosVip(casas, env) {
  const out = {};
  for (const c of casas || []) {
    const v = String(env["VIP_WHOP_" + c.toUpperCase()] || "").trim();
    if (RE_PLAN.test(v)) out[c] = { plan: v, link: `https://whop.com/checkout/${v}/` };
    else if (RE_LINK.test(v)) out[c] = { plan: (v.match(/plan_[A-Za-z0-9]+/) || [""])[0], link: v };
  }
  return out;
}

/** Firma de Whop: HMAC-SHA256 con los bytes del secreto ws_… entero (sin decodificar) sobre «id.timestamp.cuerpo», en base64. */
export function firmaWhop(secreto, id, ts, cuerpo) {
  return crypto.createHmac("sha256", Buffer.from(String(secreto), "utf8")).update(`${id}.${ts}.${cuerpo}`).digest("base64");
}

/** true si el aviso viene de Whop: firma válida y hecha hace menos de 5 minutos. */
export function verificarWhop(headers, cuerpo, secreto, ahoraMs = Date.now(), toleranciaS = 300) {
  const id = String(headers["webhook-id"] || ""), ts = String(headers["webhook-timestamp"] || ""), firmas = String(headers["webhook-signature"] || "");
  if (!secreto || !id || !/^\d{1,12}$/.test(ts) || !firmas) return false;
  if (toleranciaS && Math.abs(ahoraMs / 1000 - Number(ts)) > toleranciaS) return false;
  const esperada = Buffer.from(firmaWhop(secreto, id, ts, cuerpo));
  return firmas.split(/\s+/).some((f) => {
    const [ver, sig] = f.split(",");
    if (ver !== "v1" || !sig) return false;
    const b = Buffer.from(sig);
    return b.length === esperada.length && crypto.timingSafeEqual(b, esperada);
  });
}

const dinero = (m) => {
  if (m === null || m === undefined) return null;
  if (typeof m === "number" || typeof m === "string") return Number(m);
  return Number(m.amount);
};

/** Lo que importa de un pago de Whop (payment.succeeded). */
export function leerPago(data, cobros) {
  const d = data || {};
  const meta = d.metadata && typeof d.metadata === "object" ? d.metadata : {};
  const plan = d.variant_id || d.plan_id || d.plan?.id || d.line_items?.[0]?.variant_id || "";
  let kasa = String(meta.kasa || "").toLowerCase();
  if (!cobros[kasa]) kasa = Object.keys(cobros).find((k) => cobros[k].plan && cobros[k].plan === plan) || "";
  const correo = String(meta.correo || d.customer_email || d.user?.email || d.email || "").trim().toLowerCase();
  const monto = [d.total, d.amount_charged, d.subtotal, d.usd_total, d.final_amount].map(dinero).find((x) => Number.isFinite(x) && x > 0) ?? null;
  const moneda = String(d.currency || d.total?.currency || d.amount_charged?.currency || "usd").toLowerCase();
  return { pago: String(d.id || ""), plan, kasa, correo: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? correo : "", correoWhop: String(d.customer_email || "").toLowerCase(), monto, moneda };
}

/** Pagos del Pase VIP en disco (una línea por hecho: pago, marca en Brevo, reembolso). */
export class Vip {
  constructor({ dir, log = console }) {
    this.archivo = path.join(dir, "vip.jsonl");
    this.log = log;
    this.pagos = new Map(); // pago → {pago, correo, kasa, monto, moneda, fecha, brevo, reembolsado}
    this.avisos = new Set(); // webhook-id ya procesados (Whop puede repetir)
  }
  async iniciar() {
    await fsp.mkdir(path.dirname(this.archivo), { recursive: true });
    let txt = "";
    try { txt = await fsp.readFile(this.archivo, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    for (const l of txt.split("\n")) {
      if (!l.trim()) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      this.aplicar(x);
    }
  }
  aplicar(x) {
    if (x.aviso) this.avisos.add(x.aviso);
    if (x.tipo === "pago" && x.pago && !this.pagos.has(x.pago)) this.pagos.set(x.pago, { pago: x.pago, correo: x.correo || "", kasa: x.kasa || "", monto: x.monto ?? null, moneda: x.moneda || "usd", fecha: x.fecha, brevo: false, reembolsado: false });
    const p = this.pagos.get(x.pago);
    if (p && x.tipo === "brevo") p.brevo = true;
    if (p && x.tipo === "reembolso") p.reembolsado = true;
  }
  async anotar(x) {
    this.aplicar(x);
    await fsp.appendFile(this.archivo, JSON.stringify(x) + "\n");
  }
  yaVisto(aviso) { return this.avisos.has(aviso); }
  /** Para el panel: solo números, sin correos. */
  resumen() {
    const vivos = [...this.pagos.values()].filter((p) => !p.reembolsado);
    const porKasa = {}, porDia = {};
    let monto = 0;
    for (const p of vivos) {
      porKasa[p.kasa || "sin_kasa"] = (porKasa[p.kasa || "sin_kasa"] || 0) + 1;
      const d = diaLima(p.fecha) || "";
      porDia[d] = (porDia[d] || 0) + 1;
      if (Number.isFinite(p.monto)) monto += p.monto;
    }
    return { pases: vivos.length, monto: Math.round(monto * 100) / 100, moneda: (vivos[0]?.moneda || "usd").toUpperCase(), porKasa, porDia, reembolsados: this.pagos.size - vivos.length };
  }
  /** Correos con Pase VIP (para marcar la lista de registrados). */
  correos() { return new Set([...this.pagos.values()].filter((p) => !p.reembolsado && p.correo).map((p) => p.correo)); }
}

/** Marca al contacto en Brevo. Sin lista: si pagó con otro correo, no debe entrar a la lista 45 (le llegaría la bienvenida y contaría como registro). */
export async function marcarBrevo({ correo, kasa, fecha }, brevo, fetchImpl = fetch) {
  if (!brevo?.apiKey || !correo) return false;
  try {
    const r = await fetchImpl(brevo.apiUrl.replace(/\/$/, "") + "/contacts", {
      method: "POST",
      headers: { "api-key": brevo.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email: correo, updateEnabled: true, attributes: { PASE_VIP: true, PASE_VIP_FECHA: diaLima(fecha), ...(kasa ? { PASE_VIP_KASA: kasa } : {}) } }),
      signal: AbortSignal.timeout(10000),
    });
    return r.status < 300;
  } catch { return false; }
}

/** Crea el pago en Whop con la metadata (correo y kasa) y la página de vuelta. null si no se pudo: entonces se usa el link fijo. */
export async function crearCheckout({ plan, correo, kasa, volver }, whop, fetchImpl = fetch) {
  if (!whop?.apiKey || !plan) return null;
  try {
    const r = await fetchImpl((whop.apiUrl || "https://api.whop.com/api/v1").replace(/\/$/, "") + "/checkout_configurations", {
      method: "POST",
      headers: { authorization: "Bearer " + whop.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ...(whop.cuenta ? { account_id: whop.cuenta } : {}), variant_id: plan, metadata: { correo: correo || "", kasa, origen: "lakomu-gracias" }, redirect_url: volver }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.status >= 300) return null;
    const j = await r.json().catch(() => null);
    const url = j?.purchase_url;
    return typeof url === "string" && RE_LINK.test(url) ? url : null;
  } catch { return null; }
}

