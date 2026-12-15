import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";
import { firmaWhop } from "../server/vip.mjs";
import { cobroOferta, horasOferta, estadoOferta, cuposTomados, whatsappOferta, ofertaPublica } from "../server/oferta.mjs";

const silencio = { log() {}, info() {}, warn() {}, error() {} };
const TOKEN = "clave-de-prueba-123";
const SECRETO = "ws_secreto_de_prueba_0123456789abcdef";
const ABRE = Date.parse("2026-12-15T20:00:00-05:00"), CIERRA = Date.parse("2026-12-21T23:59:00-05:00");

test("oferta: el cobro sale de MEMBRESIA_LINK o del plan de MEMBRESIA_WHOP; un producto solo no alcanza", () => {
  assert.deepEqual(cobroOferta({ MEMBRESIA_LINK: "plan_ABC1" }), { plan: "plan_ABC1", link: "https://whop.com/checkout/plan_ABC1/" });
  assert.deepEqual(cobroOferta({ MEMBRESIA_LINK: "https://whop.com/usapablo/la-komu-membresia-1-ano" }), { plan: "", link: "https://whop.com/usapablo/la-komu-membresia-1-ano" });
  assert.deepEqual(cobroOferta({ MEMBRESIA_WHOP: "prod_X, plan_Z9" }), { plan: "plan_Z9", link: "https://whop.com/checkout/plan_Z9/" });
  assert.equal(cobroOferta({ MEMBRESIA_WHOP: "prod_X" }), null);
  assert.equal(cobroOferta({ MEMBRESIA_LINK: "https://malo.com/pago" }), null);
});

test("oferta: antes, abierta y cerrada según la hora; las variables de Dokploy mandan sobre el archivo", () => {
  const cfg = { oferta: { abre: "2026-12-15T20:00:00-05:00", cierra: "2026-12-21T23:59:00-05:00" } };
  const h = horasOferta(cfg, {});
  assert.deepEqual(h, { abre: ABRE, cierra: CIERRA });
  assert.equal(estadoOferta(h, ABRE - 1), "antes");
  assert.equal(estadoOferta(h, ABRE), "abierta");
  assert.equal(estadoOferta(h, CIERRA - 1), "abierta");
  assert.equal(estadoOferta(h, CIERRA), "cerrada");
  assert.equal(horasOferta(cfg, { OFERTA_ABRE: "2026-12-15T20:40:00-05:00" }).abre, ABRE + 40 * 60000);
  assert.equal(estadoOferta(horasOferta({ oferta: {} }, {}), 1), "abierta", "sin horas, siempre abierta");
});

test("oferta: cuentan como cupo los pagos de Whop y las ventas a mano que siguen activas; Skool y las altas del panel no", () => {
  const lista = [
    { activo: true, origen: "whop", pagos: ["pay_1"] },
    { activo: true, origen: "skool+whop", pagos: ["pay_2"] },
    { activo: true, origen: "venta", pagos: [] },
    { activo: true, origen: "skool", pagos: [] },
    { activo: true, origen: "admin", pagos: [] },
    { activo: false, origen: "whop", pagos: [] }, // reembolsado
    { activo: true, origen: "skool+whop", pagos: [] }, // pagó y se le devolvió, pero sigue por Skool
  ];
  assert.equal(cuposTomados(lista, {}), 3);
  assert.equal(cuposTomados(lista, { OFERTA_CUPOS_EXTRA: "4" }), 7);
  assert.equal(cuposTomados(lista, { OFERTA_CUPOS_EXTRA: "-2" }), 3);
});

test("oferta: el WhatsApp de las cuotas solo sale con un número válido", () => {
  assert.equal(whatsappOferta({ OFERTA_WHATSAPP: "+51 999 888 777" }), "51999888777");
  assert.equal(whatsappOferta({ OFERTA_WHATSAPP: "123" }), "");
  const cfg = { oferta: { mostrar: true, cupos: 50, cuotas: { texto: "t", boton: "b", mensaje: "hola quiero" } } };
  assert.equal(ofertaPublica(cfg, {}).cuotas, null);
  assert.equal(ofertaPublica(cfg, { OFERTA_WHATSAPP: "51999888777" }).cuotas.url, "https://wa.me/51999888777?text=hola%20quiero");
  assert.equal(ofertaPublica({ oferta: { mostrar: false } }, {}), null);
});

async function levantar(env = {}, reloj = { t: ABRE + 60000 }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-oferta-"));
  const pedidos = [];
  const fetchImpl = async (url, init) => {
    pedidos.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    if (String(url).endsWith("/checkout_configurations")) return new Response(JSON.stringify({ purchase_url: "https://whop.com/checkout/cfg_1/" }), { status: 200 });
    return new Response('{"messageId":"x"}', { status: 201 });
  };
  const app = await crearApp({ DATA_DIR: dir, ADMIN_TOKEN: TOKEN, SITE_URL: "https://lakomu.test", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", MIEMBROS_REMITENTE: "rodrigo@usapablo.com", WHOP_WEBHOOK_SECRET: SECRETO, MEMBRESIA_WHOP: "prod_MEMB,plan_MEMB", ...env }, { log: silencio, sinWorker: true, fetchImpl, ahora: () => reloj.t });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const admin = (ruta, init = {}) => fetch(base + ruta, { ...init, headers: { authorization: "Bearer " + TOKEN, ...(init.headers || {}) } });
  let n = 0;
  const aviso = async (ev) => {
    const id = "msg_of_" + ++n, ts = String(Math.floor(reloj.t / 1000)), cuerpo = JSON.stringify(ev);
    return fetch(base + "/api/whop", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo), "content-type": "application/json" }, body: cuerpo });
  };
  return { app, base, admin, aviso, pedidos, reloj };
}

test("/unete/: la página y su vuelta existen, no se indexan y traen los datos de la oferta", async () => {
  const { app, base } = await levantar();
  try {
    const r = await fetch(base + "/unete/");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    const html = await r.text();
    assert.match(html, /US\$ 300/);
    const datos = JSON.parse(html.match(/<script id="of-datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual([datos.cupos, datos.abre, datos.cierra, datos.link, datos.cuotas], [50, ABRE, CIERRA, "https://whop.com/checkout/plan_MEMB/", null]);
    assert.equal(/\[(PENDIENTE|CONFIRMAR|LINK|URL)/.test(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "")), false);
    const sin = await fetch(base + "/unete?utm_source=zoom", { redirect: "manual" });
    assert.deepEqual([sin.status, sin.headers.get("location")], [301, "/unete/?utm_source=zoom"]);
    const listo = await fetch(base + "/unete/listo/");
    assert.equal(listo.status, 200);
    assert.match(await listo.text(), /Bienvenido a La Komu/);
  } finally { app.cerrar(); }
});

test("/api/oferta/pago: 410 antes de abrir y después de cerrar; abierta devuelve el pago de Whop", async () => {
  const reloj = { t: ABRE - 60000 };
  const { app, base, pedidos } = await levantar({}, reloj);
  try {
    const pagar = () => fetch(base + "/api/oferta/pago", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    let r = await pagar();
    assert.deepEqual([r.status, (await r.json()).estado], [410, "antes"]);
    assert.equal((await (await fetch(base + "/api/oferta")).json()).estado, "antes");
    reloj.t = ABRE + 1000;
    r = await pagar();
    assert.deepEqual([r.status, (await r.json()).url], [200, "https://whop.com/checkout/plan_MEMB/"], "sin WHOP_API_KEY, el link fijo");
    assert.equal(pedidos.some((p) => p.url.includes("checkout_configurations")), false);
    reloj.t = CIERRA + 1000;
    r = await pagar();
    assert.deepEqual([r.status, (await r.json()).estado], [410, "cerrada"]);
    assert.equal((await fetch(base + "/api/oferta/pago")).status, 405);
  } finally { app.cerrar(); }
});

test("/api/oferta/pago: con WHOP_API_KEY crea el pago con la vuelta a /unete/listo/", async () => {
  const { app, base, pedidos } = await levantar({ WHOP_API_KEY: "apik_prueba" });
  try {
    const r = await fetch(base + "/api/oferta/pago", { method: "POST", body: "{}" });
    assert.equal((await r.json()).url, "https://whop.com/checkout/cfg_1/");
    const p = pedidos.find((x) => x.url.includes("checkout_configurations"));
    assert.deepEqual([p.body.variant_id, p.body.redirect_url], ["plan_MEMB", "https://lakomu.test/unete/listo/"]);
  } finally { app.cerrar(); }
});

test("/api/oferta: el contador sube con un pago de Whop y con una venta a mano, y baja con el reembolso; nunca muestra a nadie", async () => {
  const { app, base, admin, aviso } = await levantar();
  try {
    const cupos = async () => { const r = await fetch(base + "/api/oferta"); const t = await r.text(); assert.equal(/@/.test(t), false, "sin correos"); return JSON.parse(t); };
    assert.deepEqual(await cupos(), { ok: true, cupos: 50, tomados: 0, quedan: 50, estado: "abierta" });
    await aviso({ type: "payment.succeeded", data: { id: "pay_O1", product_id: "prod_MEMB", plan_id: "plan_MEMB", customer_email: "ana@x.com", usd_total: 300 } });
    await aviso({ type: "payment.succeeded", data: { id: "pay_O2", product_id: "prod_MEMB", plan_id: "plan_MEMB", customer_email: "beto@x.com", usd_total: 300 } });
    assert.equal((await cupos()).tomados, 2);
    // otro producto de la misma cuenta de Whop (Pablo) no ocupa cupo
    await aviso({ type: "payment.succeeded", data: { id: "pay_P", product_id: "prod_PABLO", customer_email: "otro@y.com" } });
    assert.equal((await cupos()).tomados, 2);
    // venta cerrada por WhatsApp (cuotas): se da de alta en el panel marcada como venta
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo: "caro@x.com", nivel: "premium", venta: true }) });
    // alta normal del panel (alguien del equipo): no ocupa cupo
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo: "equipo@x.com", nivel: "vip" }) });
    assert.deepEqual(await cupos(), { ok: true, cupos: 50, tomados: 3, quedan: 47, estado: "abierta" });
    const panel = await (await admin("/api/admin/miembros")).json();
    assert.deepEqual(panel.oferta, { cupos: 50, tomados: 3, quedan: 47, estado: "abierta" });
    await aviso({ type: "refund.created", data: { payment_id: "pay_O1", status: "succeeded", amount: 300 } });
    assert.equal((await cupos()).tomados, 2);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "caro@x.com" }) });
    assert.equal((await cupos()).tomados, 1);
  } finally { app.cerrar(); }
});
