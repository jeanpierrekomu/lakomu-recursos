import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { firmaWhop, verificarWhop, leerPago, cobrosVip } from "../server/vip.mjs";
import { vipGracias } from "../server/render.mjs";
import { crearApp } from "../server/server.mjs";

const silencio = { log() {}, info() {}, warn() {}, error() {} };

test("firma de Whop: el vector de prueba de su documentación", () => {
  const secreto = "ws_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const id = "msg_bQPHmO2eBnHYtWWuxAN9K3Xd", ts = "1786381404";
  const cuerpo = '{"id":"msg_bQPHmO2eBnHYtWWuxAN9K3Xd","type":"payment.succeeded","api_version":"v1"}';
  assert.equal(firmaWhop(secreto, id, ts, cuerpo), "046B11XXOpx7zrQSTM+XYW8FwYZ+NqHCuvMDAF5Wr/A=");
  const h = { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1,046B11XXOpx7zrQSTM+XYW8FwYZ+NqHCuvMDAF5Wr/A=" };
  assert.equal(verificarWhop(h, cuerpo, secreto, Number(ts) * 1000), true);
  assert.equal(verificarWhop(h, cuerpo + " ", secreto, Number(ts) * 1000), false, "cuerpo cambiado");
  assert.equal(verificarWhop(h, cuerpo, secreto, (Number(ts) + 600) * 1000), false, "más de 5 minutos");
  assert.equal(verificarWhop({ ...h, "webhook-signature": "v1,xxx v1,046B11XXOpx7zrQSTM+XYW8FwYZ+NqHCuvMDAF5Wr/A=" }, cuerpo, secreto, Number(ts) * 1000), true, "varias firmas separadas por espacio");
  assert.equal(verificarWhop(h, cuerpo, "", Number(ts) * 1000), false, "sin secreto no pasa nada");
});

test("cobros del pase VIP: plan_… o link de Whop por kasa; lo demás se ignora", () => {
  const c = cobrosVip(["ahorrador", "emprendedor", "inversionista"], { VIP_WHOP_AHORRADOR: "plan_ABC123", VIP_WHOP_EMPRENDEDOR: "https://whop.com/checkout/plan_XYZ9/", VIP_WHOP_INVERSIONISTA: "https://malo.com/pago" });
  assert.deepEqual(c.ahorrador, { plan: "plan_ABC123", link: "https://whop.com/checkout/plan_ABC123/" });
  assert.deepEqual(c.emprendedor, { plan: "plan_XYZ9", link: "https://whop.com/checkout/plan_XYZ9/" });
  assert.equal(c.inversionista, undefined);
});

test("leerPago: la metadata manda; sin ella, la kasa sale del plan y el correo del de Whop", () => {
  const cobros = { ahorrador: { plan: "plan_A" }, emprendedor: { plan: "plan_E" } };
  const con = leerPago({ id: "pay_1", metadata: { correo: "Ana@x.com", kasa: "ahorrador" }, customer_email: "otro@y.com", total: { amount: "10.00", currency: "usd" }, currency: "usd" }, cobros);
  assert.deepEqual([con.pago, con.kasa, con.correo, con.monto, con.moneda], ["pay_1", "ahorrador", "ana@x.com", 10, "usd"]);
  const sin = leerPago({ id: "pay_2", metadata: null, customer_email: "Beto@y.com", line_items: [{ variant_id: "plan_E" }], amount_charged: { amount: "10.00" } }, cobros);
  assert.deepEqual([sin.kasa, sin.correo, sin.monto], ["emprendedor", "beto@y.com", 10]);
});

test("gracias: el pase VIP solo sale en las kasas con cobro y con «incluye»", () => {
  const cfg = { sala: { cierreRegistro: "2026-12-15T20:00:00-05:00" }, vip: { mostrar: true, titulo: "t", kasas: { ahorrador: { bajada: "b", incluye: ["presupuesto", "grabación"] }, emprendedor: { incluye: [] }, inversionista: { incluye: ["x"] } } } };
  const v = vipGracias(cfg, { VIP_WHOP_AHORRADOR: "plan_A", VIP_WHOP_EMPRENDEDOR: "plan_E" });
  assert.deepEqual(Object.keys(v.kasas), ["ahorrador"]);
  assert.deepEqual(v.kasas.ahorrador.incluye, ["presupuesto", "grabación"]);
  assert.equal(v.hasta, Date.parse("2026-12-15T20:00:00-05:00"));
  assert.equal(vipGracias(cfg, {}), null, "sin ningún cobro no se muestra");
  assert.equal(vipGracias({ ...cfg, vip: { ...cfg.vip, mostrar: false } }, { VIP_WHOP_AHORRADOR: "plan_A" }), null);
});

async function levantar(env, fetchImpl, ahora) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-vip-"));
  const app = await crearApp({ DATA_DIR: dir, WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", ...env }, { log: silencio, sinWorker: true, fetchImpl, ahora });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  return { app, dir, base: `http://127.0.0.1:${app.server.address().port}` };
}

test("/api/vip: con WHOP_API_KEY crea el pago con correo y kasa; sin ella o si Whop falla, el link fijo; después del cierre, 410", async () => {
  const pedidos = [];
  let falla = false;
  const fetchImpl = async (u, o) => {
    pedidos.push({ u: String(u), o });
    if (falla) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ id: "ch_1", purchase_url: "https://whop.com/checkout/plan_A/?session=ch_1" }), { status: 201 });
  };
  let reloj = Date.parse("2026-12-11T15:00:00Z");
  const { app, base } = await levantar({ VIP_WHOP_AHORRADOR: "plan_A", WHOP_API_KEY: "k_prueba", SITE_URL: "https://lakomu.org" }, fetchImpl, () => reloj);
  const pedir = (b) => fetch(base + "/api/vip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  try {
    let r = await pedir({ kasa: "ahorrador", correo: "Ana@X.com" });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).url, "https://whop.com/checkout/plan_A/?session=ch_1");
    const enviado = JSON.parse(pedidos[0].o.body);
    assert.equal(pedidos[0].u, "https://api.whop.com/api/v1/checkout_configurations");
    assert.equal(pedidos[0].o.headers.authorization, "Bearer k_prueba");
    assert.deepEqual([enviado.variant_id, enviado.metadata.correo, enviado.metadata.kasa, enviado.redirect_url], ["plan_A", "ana@x.com", "ahorrador", "https://lakomu.org/vip/listo/?k=ahorrador"]);
    falla = true;
    r = await pedir({ kasa: "ahorrador" });
    assert.equal((await r.json()).url, "https://whop.com/checkout/plan_A/", "si Whop falla, el link fijo");
    assert.equal((await pedir({ kasa: "emprendedor" })).status, 404, "kasa sin cobro ni «incluye»");
    reloj = Date.parse("2026-12-16T02:00:00Z");
    assert.equal((await pedir({ kasa: "ahorrador" })).status, 410);
  } finally { app.server.close(); }
});

test("/api/whop: firma válida → anota el pase una vez, marca a la persona en Brevo y el panel lo cuenta; firma mala → 401", async () => {
  const secreto = "ws_secreto_de_prueba_1234567890";
  const brevo = [];
  const fetchImpl = async (u, o) => {
    if (String(u).includes("/contacts") && o?.method === "POST") { brevo.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); }
    return new Response(JSON.stringify({ contacts: [], count: 0 }), { status: 200 });
  };
  const ahora = Date.parse("2026-12-11T15:00:00Z");
  const { app, base, dir } = await levantar({ VIP_WHOP_AHORRADOR: "plan_A", WHOP_WEBHOOK_SECRET: secreto, BREVO_API_KEY: "b", BREVO_LIST_ID: "45", ADMIN_TOKEN: "clave-de-prueba" }, fetchImpl, () => ahora);
  const mandar = (id, ev, firma) => {
    const cuerpo = JSON.stringify(ev), ts = String(Math.floor(ahora / 1000));
    return fetch(base + "/api/whop", { method: "POST", headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": firma || "v1," + firmaWhop(secreto, id, ts, cuerpo) }, body: cuerpo });
  };
  const pago = { type: "payment.succeeded", data: { id: "pay_9", metadata: { correo: "ana@x.com", kasa: "ahorrador" }, total: { amount: "10.00", currency: "usd" }, currency: "usd" } };
  try {
    assert.equal((await mandar("msg_0", pago, "v1,firmamala")).status, 401);
    assert.equal((await mandar("msg_1", pago)).status, 200);
    assert.equal((await mandar("msg_1", pago)).status, 200, "el mismo aviso repetido");
    assert.equal((await mandar("msg_2", pago)).status, 200, "otro aviso del mismo pago");
    assert.equal(brevo.length, 1, "Brevo se marca una sola vez");
    assert.deepEqual([brevo[0].email, brevo[0].attributes.PASE_VIP, brevo[0].attributes.PASE_VIP_KASA, brevo[0].listIds], ["ana@x.com", true, "ahorrador", undefined]);
    const lineas = (await fs.readFile(path.join(dir, "vip.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lineas.filter((l) => l.tipo === "pago").length, 1);
    const m = await (await fetch(base + "/api/admin/metricas", { headers: { authorization: "Bearer clave-de-prueba" } })).json();
    assert.equal(m.vip.pases, 1);
    assert.equal(m.vip.monto, 10);
    assert.equal(m.vip.porKasa.ahorrador, 1);
    assert.equal(JSON.stringify(m.vip).includes("ana@"), false, "las métricas no llevan correos");
    assert.equal((await mandar("msg_otro", { type: "payment.succeeded", data: { id: "pay_pablo", customer_email: "beto@y.com", variant_id: "plan_PABLO", total: { amount: "9.00" } } })).status, 200);
    assert.equal(brevo.length, 1, "un pago de otro producto (Pablo) no marca a nadie");
    assert.equal((await (await fetch(base + "/api/admin/metricas", { headers: { authorization: "Bearer clave-de-prueba" } })).json()).vip.pases, 1, "ni se cuenta");
    assert.equal((await mandar("msg_3", { type: "refund.created", data: { id: "re_1", payment_id: "pay_9" } })).status, 200);
    const m2 = await (await fetch(base + "/api/admin/metricas?refrescar", { headers: { authorization: "Bearer clave-de-prueba" } })).json();
    assert.deepEqual([m2.vip.pases, m2.vip.reembolsados], [0, 1]);
  } finally { app.server.close(); }
});

test("/api/whop (QA 11-dic): un pago con la forma real de Whop v1 (variant_id, customer_email, montos como objeto, cobrado en soles) se cuenta en dólares", () => {
  const cobros = { ahorrador: { plan: "plan_A" } };
  const x = leerPago({ id: "pay_real", variant_id: "plan_A", product_id: "prod_1", customer_email: "Ana@x.com", user: { id: "user_1", name: "Ana", username: "ana" }, metadata: {}, currency: "usd",
    total: { amount: "10.00", currency: "usd", decimals: 2 }, usd_total: { amount: "10.00", currency: "usd" }, presentment_total: { amount: "35.76", currency: "pen" }, status: "paid" }, cobros);
  assert.deepEqual([x.pago, x.kasa, x.correo, x.monto, x.moneda, x.producto], ["pay_real", "ahorrador", "ana@x.com", 10, "usd", "prod_1"]);
});

test("/api/whop (QA 11-dic): sin correo o con Brevo rechazando no se queda en 500 para siempre; con Brevo caído sí reintenta; reembolsos raros", async () => {
  const secreto = "ws_secreto_de_prueba_1234567890";
  let modo = 204; const brevo = [];
  const fetchImpl = async (u, o) => {
    if (String(u).includes("/contacts") && o?.method === "POST") { brevo.push(JSON.parse(o.body)); return new Response(modo === 204 ? null : "{}", { status: modo }); }
    return new Response(JSON.stringify({ contacts: [{ email: "ana@x.com", attributes: {} }], count: 1 }), { status: 200 });
  };
  const ahora = Date.parse("2026-12-11T15:00:00Z");
  const { app, base, dir } = await levantar({ VIP_WHOP_AHORRADOR: "plan_A", WHOP_WEBHOOK_SECRET: secreto, BREVO_API_KEY: "b", BREVO_LIST_ID: "45", ADMIN_TOKEN: "clave-de-prueba" }, fetchImpl, () => ahora);
  const mandar = (id, ev) => {
    const cuerpo = JSON.stringify(ev), ts = String(Math.floor(ahora / 1000));
    return fetch(base + "/api/whop", { method: "POST", headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(secreto, id, ts, cuerpo) }, body: cuerpo });
  };
  const pago = (id, extra = {}) => ({ type: "payment.succeeded", data: { id, variant_id: "plan_A", total: { amount: "10.00", currency: "usd" }, currency: "usd", ...extra } });
  const metricas = async () => (await (await fetch(base + "/api/admin/metricas", { headers: { authorization: "Bearer clave-de-prueba" } })).json()).vip;
  try {
    // el reembolso llega ANTES que su pago: cuando el pago llega, ya nace reembolsado
    assert.equal((await mandar("m_r0", { type: "refund.created", data: { id: "rf_0", payment: { id: "pay_antes" }, amount: 10, status: "succeeded" } })).status, 200);
    assert.equal((await mandar("m_p0", pago("pay_antes", { customer_email: "x@y.com" }))).status, 200);
    assert.deepEqual([(await metricas()).pases, (await metricas()).reembolsados], [0, 1]);
    // sin correo: 200 (antes 500 para siempre), el pase cuenta y no se llama a Brevo
    const n = brevo.length;
    assert.equal((await mandar("m_1", pago("pay_sin", { user: { id: "user_1" } }))).status, 200);
    assert.equal(brevo.length, n);
    assert.equal((await metricas()).pases, 1);
    // Brevo rechaza el correo (400): 200 y no se insiste en el siguiente aviso del mismo pago
    modo = 400;
    assert.equal((await mandar("m_2", pago("pay_400", { customer_email: "raro@x.com" }))).status, 200);
    const n2 = brevo.length;
    assert.equal((await mandar("m_2b", pago("pay_400", { customer_email: "raro@x.com" }))).status, 200);
    assert.equal(brevo.length, n2, "no se vuelve a llamar a Brevo");
    // Brevo caído (503): 500 para que Whop reintente; cuando vuelve, se marca y el pase no se duplica
    modo = 503;
    assert.equal((await mandar("m_3", pago("pay_503", { customer_email: "ana@x.com" }))).status, 500);
    modo = 204;
    assert.equal((await mandar("m_3", pago("pay_503", { customer_email: "ana@x.com" }))).status, 200);
    assert.equal((await metricas()).pases, 3);
    // reembolso fallido o parcial: el pase sigue vivo; el completo sí lo quita
    assert.equal((await mandar("m_r1", { type: "refund.created", data: { id: "rf_1", payment: { id: "pay_503" }, amount: 10, status: "failed" } })).status, 200);
    assert.equal((await mandar("m_r2", { type: "refund.created", data: { id: "rf_2", payment: { id: "pay_503" }, amount: 2, status: "succeeded" } })).status, 200);
    assert.equal((await metricas()).pases, 3);
    assert.equal((await mandar("m_r3", { type: "refund.created", data: { id: "rf_3", payment: { id: "pay_503" }, amount: 10, status: "succeeded" } })).status, 200);
    assert.deepEqual([(await metricas()).pases, (await metricas()).reembolsados], [2, 2]);
    // el panel de personas dice qué pases no se pudieron unir a un registrado (pagó con otro correo o sin correo)
    const reg = await (await fetch(base + "/api/admin/registrados", { headers: { authorization: "Bearer clave-de-prueba" } })).json();
    assert.deepEqual(reg.vipSueltos.map((x) => x.e).sort(), ["", "raro@x.com"]);
    // otro contenedor escribe en el mismo archivo (deploy): este lo ve sin reiniciar
    await fs.appendFile(path.join(dir, "vip.jsonl"), JSON.stringify({ tipo: "pago", pago: "pay_otro", correo: "z@z.com", kasa: "ahorrador", monto: 10, moneda: "usd", fecha: new Date(ahora).toISOString() }) + "\nnull\n");
    assert.equal((await metricas()).pases, 3);
  } finally { app.server.close(); }
});

test("/api/whop sin WHOP_WEBHOOK_SECRET: 404 (apagado)", async () => {
  const { app, base } = await levantar({}, undefined);
  try { assert.equal((await fetch(base + "/api/whop", { method: "POST", body: "{}" })).status, 404); } finally { app.server.close(); }
});

test("/vip/listo/: página sin indexar, con el texto de confirmación y el script que marca la compra", async () => {
  const { app, base } = await levantar({}, undefined);
  try {
    const r = await fetch(base + "/vip/listo/?k=ahorrador");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    const html = await r.text();
    assert.match(html, /¡Ya eres VIP!/);
    assert.match(html, /\/assets\/js\/vip\.js/);
    assert.equal((await fetch(base + "/vip/listo", { redirect: "manual" })).status, 301);
  } finally { app.server.close(); }
});

test("/vip/: página de venta para el correo, sin indexar, con el pase de cada kasa y el script de venta", async () => {
  const { app, base } = await levantar({ VIP_WHOP_AHORRADOR: "plan_A", VIP_WHOP_EMPRENDEDOR: "plan_E", VIP_WHOP_INVERSIONISTA: "plan_I" }, undefined);
  try {
    const r = await fetch(base + "/vip/?k=ahorrador");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    const html = await r.text();
    assert.match(html, /Vive el bootcamp en VIP/);
    assert.match(html, /\/assets\/js\/vip-venta\.js/);
    const datos = JSON.parse(html.match(/<script id="g-vip-datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual(Object.keys(datos.kasas).sort(), ["ahorrador", "emprendedor", "inversionista"]);
    assert.equal((await fetch(base + "/vip", { redirect: "manual" })).status, 301);
    assert.equal((await fetch(base + "/assets/js/vip-venta.js")).status, 200);
  } finally { app.server.close(); }
});
