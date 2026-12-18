import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";
import { firmaWhop } from "../server/vip.mjs";
import { cobroOferta, planesOferta, horasOferta, estadoOferta, cuposTomados, cuposProgramados, whatsappOferta, ofertaPublica } from "../server/oferta.mjs";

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
  // las cuotas: cada plan con su variable; no heredan el cobro del pago único
  assert.deepEqual(cobroOferta({ MEMBRESIA_LINK: "plan_A", MEMBRESIA_LINK_2: "plan_B" }, "2"), { plan: "plan_B", link: "https://whop.com/checkout/plan_B/" });
  assert.equal(cobroOferta({ MEMBRESIA_LINK: "plan_A" }, "3"), null);
});

test("oferta: salen solo los planes de pago que tienen cobro; sin ninguno (vista de prueba), todos", () => {
  const cfg = { oferta: { mostrar: true, planes: [{ id: "1", titulo: "1 pago", valor: 300 }, { id: "2", titulo: "2 cuotas", valor: 300 }, { id: "3", titulo: "3 cuotas", valor: 330 }] } };
  assert.deepEqual(planesOferta(cfg, {}).map((p) => [p.id, p.cobro]), [["1", null], ["2", null], ["3", null]]);
  assert.deepEqual(planesOferta(cfg, { MEMBRESIA_LINK: "plan_A", MEMBRESIA_LINK_3: "plan_C" }).map((p) => [p.id, p.cobro.plan, p.valor]), [["1", "plan_A", 300], ["3", "plan_C", 330]]);
  assert.deepEqual(ofertaPublica(cfg, { MEMBRESIA_LINK_2: "plan_B" }).planes.map((p) => [p.id, p.link]), [["2", "https://whop.com/checkout/plan_B/"]]);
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
  assert.equal(cuposTomados(lista, {}, 8), 11);
  assert.equal(cuposTomados(lista, { OFERTA_CUPOS_EXTRA: "4" }, 8), 7);
  assert.equal(cuposTomados(lista, { OFERTA_CUPOS_EXTRA: "" }, 8), 11);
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
  const app = await crearApp({ DATA_DIR: dir, ADMIN_TOKEN: TOKEN, SITE_URL: "https://lakomu.test", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", MIEMBROS_REMITENTE: "rodrigo@usapablo.com", WHOP_WEBHOOK_SECRET: SECRETO, MEMBRESIA_WHOP: "prod_MEMB,plan_MEMB", OFERTA_CUPOS_EXTRA: "0", OFERTA_QUEDAN_MAXIMO: "no", ...env }, { log: silencio, sinWorker: true, fetchImpl, ahora: () => reloj.t });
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
    assert.deepEqual([datos.cupos, datos.abre, datos.cierra, datos.cuotas], [30, ABRE, CIERRA, null]);
    assert.deepEqual(datos.planes.map((p) => [p.id, p.link]), [["1", "https://whop.com/checkout/plan_MEMB/"]], "sin MEMBRESIA_LINK_2 ni _3, solo el pago único");
    assert.equal(/\[(PENDIENTE|CONFIRMAR|LINK|URL)/.test(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "")), false);
    const sin = await fetch(base + "/unete?utm_source=zoom", { redirect: "manual" });
    assert.deepEqual([sin.status, sin.headers.get("location")], [301, "/unete/?utm_source=zoom"]);
    const listo = await fetch(base + "/unete/listo/");
    assert.equal(listo.status, 200);
    assert.match(await listo.text(), /Bienvenido a La Komu/);
  } finally { app.cerrar(); }
});

test("portada (18-dic): con la oferta lleva los textos de los cupos hacia /unete/, y el navegador los pide a /api/oferta cuando ya cerró el registro", async () => {
  const { app, base } = await levantar();
  try {
    const html = await (await fetch(base + "/")).text();
    const datos = JSON.parse(html.match(/<script id="datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(datos.oferta.url, "/unete/");
    for (const k of ["ceja", "cupos", "cupo", "boton", "nota", "aviso", "aviso1", "avisoLlenos", "avisoCuando", "barra", "llenos"]) assert.ok(datos.oferta[k], "falta el texto " + k);
    assert.ok(datos.oferta.aviso.includes("{n}"));
    // «6 de 30 cupos disponibles» junto al botón (18-dic, audio de Rodrigo de la 1:29 p. m.): la frase lleva los que quedan y el total
    assert.equal(datos.oferta.medidor, "{n} de {t} cupos disponibles");
    for (const k of ["medidor1", "medidorDetalle", "barraCupos"]) assert.ok(datos.oferta[k], "falta el texto " + k);
    assert.ok(datos.cierre, "sin cierre del registro la portada nunca pasa a mostrar los cupos");
    const js = await (await fetch(base + html.match(/src="(\/assets\/js\/landing\.js[^"]*)"/)[1])).text();
    assert.match(js, /fetch\("\/api\/oferta"/);
    assert.match(js, /insertBefore\(ofCaja, acc\.nextSibling\)/, "el medidor va justo debajo del botón de la portada");
    const cupos = await (await fetch(base + "/api/oferta")).json();
    assert.deepEqual([cupos.ok, cupos.estado, typeof cupos.quedan, cupos.cupos], [true, "abierta", "number", 30], "lo que lee la portada");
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

test("/unete/: el pago dentro de la página: la ruta de pago da el plan de Whop y solo esa página deja entrar a Whop; OFERTA_PAGO_EMBEBIDO=no lo apaga", async () => {
  const reloj = { t: ABRE + 1000 };
  let { app, base } = await levantar({}, reloj);
  try {
    const j = await (await fetch(base + "/api/oferta/pago", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
    assert.equal(j.plan, "plan_MEMB", "el plan_… para montar el cobro en la página");
    assert.equal(j.url, "https://whop.com/checkout/plan_MEMB/", "y el link de siempre, como plan B");
    const r = await fetch(base + "/unete/");
    const csp = r.headers.get("content-security-policy");
    for (const d of ["script-src", "frame-src"]) assert.ok(csp.split("; ").find((x) => x.startsWith(d + " ")).includes("https://cdn.whop.com"), d);
    assert.ok(csp.split("; ").find((x) => x.startsWith("connect-src ")).includes("https://api.whop.com"));
    assert.ok(csp.includes("worker-src 'self' blob:") && csp.includes("frame-ancestors 'none'"));
    const html = await r.text();
    assert.ok(html.includes('id="of-cobro"') && html.includes('id="of-cobro-whop"') && html.includes('id="of-cobro-fuera"'));
    for (const otra of ["/", "/unete/listo/", "/gracias/", "/miembros/", "/admin/"]) assert.equal(/whop/.test((await fetch(base + otra)).headers.get("content-security-policy")), false, otra + " no abre nada a Whop");
  } finally { app.cerrar(); }
  ({ app, base } = await levantar({ OFERTA_PAGO_EMBEBIDO: "no" }, reloj));
  try {
    const j = await (await fetch(base + "/api/oferta/pago", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
    assert.deepEqual([j.ok, j.url, "plan" in j], [true, "https://whop.com/checkout/plan_MEMB/", false]);
    assert.equal(/whop/.test((await fetch(base + "/unete/")).headers.get("content-security-policy")), false);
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

test("/api/oferta/pago: cada plan lleva a su cobro; un plan que no existe o sin cobro no devuelve nada", async () => {
  const { app, base } = await levantar({ MEMBRESIA_LINK_2: "plan_DOS", MEMBRESIA_LINK_3: "https://whop.com/usapablo/tres-cuotas" });
  try {
    const pagar = async (plan) => { const r = await fetch(base + "/api/oferta/pago", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(plan === undefined ? {} : { plan }) }); return [r.status, (await r.json()).url]; };
    assert.deepEqual(await pagar(), [200, "https://whop.com/checkout/plan_MEMB/"]);
    assert.deepEqual(await pagar("1"), [200, "https://whop.com/checkout/plan_MEMB/"]);
    assert.deepEqual(await pagar("2"), [200, "https://whop.com/checkout/plan_DOS/"]);
    assert.deepEqual(await pagar("3"), [200, "https://whop.com/usapablo/tres-cuotas"]);
    assert.deepEqual(await pagar("9"), [404, undefined]);
    const html = await (await fetch(base + "/unete/")).text();
    // 15-dic (pedido de Rodrigo): cada forma de pago tiene su link; la página de US$ 300 no ofrece ni menciona las cuotas
    assert.doesNotMatch(html, /of-planes|Elige cómo pagar/, "ya no hay selector de planes");
    assert.match(html, /<details data-ver="cuotas" hidden><summary>¿Cómo funcionan las cuotas\?/, "la pregunta de las cuotas existe, oculta: la muestran los links de cuotas");
    assert.match(html, /<details data-ver="pago"><summary>¿Se renueva sola\?<\/summary><p>No\. Pagas una vez y tienes/);
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<details data-ver="cuotas" hidden>[\s\S]*?<\/details>/g, "").replace(/<[^>]+>/g, " "); // solo el texto que se lee
    assert.doesNotMatch(visible, /cuota/i, "sin ?plan=, nada de lo que se ve habla de cuotas");
    const datos = JSON.parse(html.match(/<script id="of-datos"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual(datos.planes.map((x) => [x.id, x.cuotas, x.precio]), [["1", 1, "US$ 300"], ["2", 2, "US$ 150"], ["3", 3, "US$ 110"]], "la página sabe qué mostrar con ?plan=2 y ?plan=3");
    assert.match(html, /<title>[^<]*· US\$ 300<\/title>/);
    assert.match(html, /property="og:title" content="Entra a La Komu por US\$ 300"/);
    // los links de cuotas traen su precio desde el servidor: es lo que lee WhatsApp para armar la vista previa del link
    const r2 = await fetch(base + "/unete/?plan=2&utm_source=dario"), dos = await r2.text(), tres = await (await fetch(base + "/unete/?plan=3")).text();
    assert.equal(r2.headers.get("x-robots-tag"), "noindex");
    assert.match(dos, /<title>[^<]*· 2 cuotas de US\$ 150<\/title>/);
    assert.match(dos, /property="og:title" content="Entra a La Komu en 2 cuotas de US\$ 150"/);
    assert.match(dos, /<b>US\$ 150<\/b>/);
    assert.match(dos, /<p class="of-nota" id="of-nota">Hoy US\$ 150 y el otro mes US\$ 150 · total US\$ 300<\/p>/, "debajo del precio va cuánto se paga hoy y el total");
    assert.doesNotMatch(dos.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<p class="of-nota"[\s\S]*?<\/p>/, ""), /US\$ 300|US\$ 110/, "fuera de ese detalle, el link de 2 cuotas solo habla de US$ 150");
    assert.match(tres, /property="og:title" content="Entra a La Komu en 3 cuotas de US\$ 110"/);
    assert.equal(await (await fetch(base + "/unete/?plan=9")).text(), html, "un plan que no existe muestra la página de 1 pago");
    assert.equal(await (await fetch(base + "/unete/?plan=1")).text(), html);
    const js = await (await fetch(base + "/assets/js/oferta.js")).text();
    assert.match(js, /q\.get\("plan"\)/);
    assert.doesNotMatch(js, /type = "radio"/, "sin selector");
  } finally { app.cerrar(); }
});

test("membresía en cuotas: la primera cuota da el acceso y ocupa un cupo; las siguientes no ocupan otro", async () => {
  const { app, base, aviso, pedidos } = await levantar();
  try {
    const cuota = (n) => aviso({ type: "payment.succeeded", data: { id: "pay_C" + n, product_id: "prod_MEMB", plan_id: "plan_TRES", customer_email: "dana@x.com", usd_total: 110 } });
    await cuota(1); await cuota(2); await cuota(3);
    assert.equal(pedidos.filter((p) => p.url.endsWith("/smtp/email")).length, 1, "la bienvenida sale una sola vez");
    assert.equal((await (await fetch(base + "/api/oferta")).json()).tomados, 1);
    // se devuelve una cuota: sigue siendo miembro por las otras dos
    await aviso({ type: "refund.created", data: { payment_id: "pay_C2", status: "succeeded", amount: 110 } });
    assert.equal((await (await fetch(base + "/api/oferta")).json()).tomados, 1);
  } finally { app.cerrar(); }
});

test("OFERTA_CUPOS_PROGRAMADOS: las ventas de fuera se restan de a una, a su hora, y /api/oferta las va mostrando", async () => {
  const prog = "2026-12-16T20:07:00-05:00, 2026-12-16T20:16:00-05:00,no-es-fecha,,2026-12-16T20:31:00-05:00";
  const a = (h) => Date.parse(`2026-12-16T${h}:00-05:00`);
  assert.deepEqual(["20:00", "20:07", "20:20", "23:00"].map((h) => cuposProgramados({ OFERTA_CUPOS_PROGRAMADOS: prog }, a(h))), [0, 1, 2, 3]);
  assert.equal(cuposProgramados({}, a("23:00")), 0);
  assert.equal(cuposTomados([], { OFERTA_CUPOS_EXTRA: "10", OFERTA_CUPOS_PROGRAMADOS: prog }, 8, a("20:20")), 12);
  const reloj = { t: a("20:00") };
  const { app, base, aviso } = await levantar({ OFERTA_CUPOS_EXTRA: "10", OFERTA_CUPOS_PROGRAMADOS: prog, OFERTA_QUEDAN_MAXIMO: "19" }, reloj);
  try {
    const quedan = async () => (await (await fetch(base + "/api/oferta")).json()).quedan;
    assert.equal(await quedan(), 19, "tope de 19 y todavía ninguna programada");
    await aviso({ type: "payment.succeeded", data: { id: "pay_P1", product_id: "prod_MEMB", plan_id: "plan_MEMB", customer_email: "ana@x.com", usd_total: 300 } });
    assert.equal(await quedan(), 19, "30 - 1 de la web - 10 de fuera");
    reloj.t = a("20:08"); assert.equal(await quedan(), 18);
    reloj.t = a("20:40"); assert.equal(await quedan(), 16);
    await aviso({ type: "payment.succeeded", data: { id: "pay_P2", product_id: "prod_MEMB", plan_id: "plan_MEMB", customer_email: "beto@x.com", usd_total: 300 } });
    assert.equal(await quedan(), 15, "una venta de la web sigue bajando el contador");
  } finally { app.cerrar(); }
});

test("/api/oferta: el contador sube con un pago de Whop y con una venta a mano, y baja con el reembolso; nunca muestra a nadie", async () => {
  const { app, base, admin, aviso } = await levantar();
  try {
    const cupos = async () => { const r = await fetch(base + "/api/oferta"); const t = await r.text(); assert.equal(/@/.test(t), false, "sin correos"); return JSON.parse(t); };
    assert.deepEqual(await cupos(), { ok: true, cupos: 30, tomados: 0, quedan: 30, estado: "abierta" });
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
    assert.deepEqual(await cupos(), { ok: true, cupos: 30, tomados: 3, quedan: 27, estado: "abierta" });
    const panel = await (await admin("/api/admin/miembros")).json();
    assert.deepEqual(panel.oferta, { cupos: 30, tomados: 3, quedan: 27, estado: "abierta" });
    await aviso({ type: "refund.created", data: { payment_id: "pay_O1", status: "succeeded", amount: 300 } });
    assert.equal((await cupos()).tomados, 2);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "caro@x.com" }) });
    assert.equal((await cupos()).tomados, 1);
  } finally { app.cerrar(); }
});

test("oferta.quedanMaximo: /api/oferta nunca muestra más cupos libres que el tope, y si las ventas bajan más, manda la cuenta real", async () => {
  const { app, base, aviso } = await levantar({ OFERTA_QUEDAN_MAXIMO: "19" });
  try {
    const cupos = async () => (await fetch(base + "/api/oferta")).json();
    assert.deepEqual(await cupos(), { ok: true, cupos: 30, tomados: 11, quedan: 19, estado: "abierta" });
    await aviso({ type: "payment.succeeded", data: { id: "pay_T1", product_id: "prod_MEMB", plan_id: "plan_MEMB", customer_email: "ana@x.com", usd_total: 300 } });
    assert.equal((await cupos()).quedan, 19, "1 venta real no baja de 19 mientras lo real (29) sea más");
    // la vista previa del link (WhatsApp) dice lo mismo que la página, no los 30 del inicio
    assert.match(await (await fetch(base + "/unete/")).text(), /<meta property="og:description" content="[^"]*Solo quedan 19 cupos, hasta el /);
  } finally { app.cerrar(); }
  const r = await levantar({ OFERTA_QUEDAN_MAXIMO: "19", OFERTA_CUPOS_EXTRA: "15" });
  try { assert.equal((await (await fetch(r.base + "/api/oferta")).json()).quedan, 15, "si lo real es menos, manda lo real"); } finally { r.app.cerrar(); }
});
