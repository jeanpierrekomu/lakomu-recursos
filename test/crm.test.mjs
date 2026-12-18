// Pruebas del CRM del panel: el seguimiento de cada registrado. Correos y clave inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";
import { Crm, fichaCrm, ESTADOS } from "../server/crm.mjs";

const silencio = { log() {}, warn() {}, error() {} };
const TOKEN = "clave-de-prueba-123";

async function levantar(dir) {
  dir = dir || (await fs.mkdtemp(path.join(os.tmpdir(), "lk-crm-")));
  const app = await crearApp({ DATA_DIR: dir, BREVO_API_KEY: "k", BREVO_LIST_ID: "45", ADMIN_TOKEN: TOKEN }, { log: silencio, sinWorker: true, fetchImpl: async () => Response.json({ contacts: [], count: 0 }) });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  return { ...app, url: `http://127.0.0.1:${app.server.address().port}`, dir };
}
const clave = { authorization: "Bearer " + TOKEN };
const guardar = (app, cuerpo, headers = clave) => fetch(app.url + "/api/admin/crm", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });

test("fichaCrm: limpia el correo y la nota; rechaza estado, fecha o correo que no valen", () => {
  assert.deepEqual(fichaCrm({ correo: "  Ana@Ejemplo.COM ", estado: "interesado", sigue: "2026-12-20", nota: "  llamar\n\tdespués  " }), { correo: "ana@ejemplo.com", estado: "interesado", sigue: "2026-12-20", nota: "llamar después", quien: "", por: "" });
  assert.deepEqual(fichaCrm({ correo: "a@b.co", quien: "  Dario\n ", por: "R".repeat(60) }), { correo: "a@b.co", estado: "nuevo", sigue: "", nota: "", quien: "Dario", por: "R".repeat(40) });
  assert.equal(fichaCrm({ correo: "a@b.co", estado: "intento" }).estado, "intento", "«No responde» es un estado");
  assert.equal(fichaCrm({ correo: "a@b.co", nota: "x".repeat(900) }).nota.length, 500);
  for (const mal of [null, [], "a@b.co", { correo: "sin-arroba" }, { correo: "a@b.co", estado: "vendido" }, { correo: "a@b.co", sigue: "mañana" }, { correo: "a@b.co", sigue: "2026-02-31" }, { correo: "a".repeat(260) + "@b.co" }])
    assert.equal(fichaCrm(mal), null, JSON.stringify(mal));
  assert.equal(ESTADOS[0][0], "nuevo", "el primer estado es el de quien no tiene seguimiento");
});

test("Crm: gana el último cambio, sobrevive a reiniciar, salta líneas dañadas y volver a «sin contactar» vacío borra la ficha", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-crm-"));
  let reloj = Date.parse("2026-12-14T15:00:00Z");
  const a = new Crm({ dir, log: silencio, ahora: () => reloj });
  await a.iniciar();
  assert.deepEqual(a.todas(), {});
  await a.guardar({ correo: "ana@ejemplo.com", estado: "contactado", nota: "le escribí" });
  reloj += 60000;
  assert.deepEqual(await a.guardar({ correo: "ANA@ejemplo.com", estado: "interesado", sigue: "2026-12-18", nota: "quiere cuotas" }), { s: "interesado", f: "2026-12-18", n: "quiere cuotas", q: "", t: "2026-12-14T15:01:00.000Z" });
  await a.guardar({ correo: "beto@ejemplo.com", estado: "pago" });
  assert.equal(await a.guardar({ correo: "beto@ejemplo.com", estado: "otro" }), null, "lo que no vale no se guarda");
  await fs.appendFile(path.join(dir, "crm.jsonl"), "{esto no es json\nnull\n");
  const b = new Crm({ dir, log: silencio });
  await b.iniciar();
  assert.deepEqual(Object.keys(b.todas()).sort(), ["ana@ejemplo.com", "beto@ejemplo.com"]);
  assert.equal(b.todas()["ana@ejemplo.com"].s, "interesado");
  // dos contenedores sobre el mismo archivo: lo que escribe uno lo ve el otro al refrescar
  await b.guardar({ correo: "beto@ejemplo.com", estado: "nuevo" });
  await a.refrescar();
  assert.deepEqual(Object.keys(a.todas()), ["ana@ejemplo.com"]);
});

test("API del CRM: pide la clave, guarda y devuelve el seguimiento, y queda guardado al reiniciar", async () => {
  const app = await levantar();
  try {
    assert.equal((await fetch(app.url + "/api/admin/crm")).status, 401, "sin clave no se lee");
    assert.equal((await guardar(app, { correo: "ana@ejemplo.com", estado: "pago" }, {})).status, 401, "sin clave no se guarda");
    assert.equal((await guardar(app, { correo: "ana@ejemplo.com", estado: "pago" }, { authorization: "Bearer otra-clave-999" })).status, 401);
    const vacio = await fetch(app.url + "/api/admin/crm", { headers: clave });
    assert.equal(vacio.status, 200);
    assert.equal(vacio.headers.get("cache-control"), "no-store");
    assert.match(vacio.headers.get("x-robots-tag") || "", /noindex/);
    const j0 = await vacio.json();
    assert.deepEqual(j0.fichas, {});
    assert.deepEqual(j0.estados.map((e) => e[0]), ["nuevo", "intento", "contactado", "interesado", "pago", "no"]);

    const r = await guardar(app, { correo: "Ana@Ejemplo.com", estado: "interesado", sigue: "2026-12-20", nota: "quiere pagar en cuotas", admin: true });
    assert.equal(r.status, 200);
    const f = (await r.json()).ficha;
    assert.deepEqual({ s: f.s, f: f.f, n: f.n }, { s: "interesado", f: "2026-12-20", n: "quiere pagar en cuotas" });
    assert.equal((await guardar(app, { correo: "ana@ejemplo.com", estado: "vendido" })).status, 400, "estado desconocido");
    assert.equal((await guardar(app, { correo: "ana@ejemplo.com", sigue: "20/12/2026" })).status, 400, "fecha en otro formato");
    assert.equal((await guardar(app, "{no es json")).status, 400);
    assert.equal((await guardar(app, { correo: "ana@ejemplo.com", nota: "x".repeat(6000) })).status, 413, "cuerpo demasiado grande");
    assert.equal((await fetch(app.url + "/api/admin/crm", { method: "DELETE", headers: clave })).status, 405);
    const j1 = await (await fetch(app.url + "/api/admin/crm", { headers: clave })).json();
    assert.deepEqual(Object.keys(j1.fichas), ["ana@ejemplo.com"]);
    assert.equal(j1.fichas["ana@ejemplo.com"].s, "interesado", "los intentos rechazados no pisaron lo guardado");
  } finally { app.cerrar(); }
  const otra = await levantar(app.dir);
  try {
    const j = await (await fetch(otra.url + "/api/admin/crm", { headers: clave })).json();
    assert.equal(j.fichas["ana@ejemplo.com"].n, "quiere pagar en cuotas");
  } finally { otra.cerrar(); }
});

test("Crm: responsable y historial — cada cambio queda con quién lo hizo, del más nuevo al más viejo, solo de esa persona", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-crm-"));
  let reloj = Date.parse("2026-12-14T15:00:00Z");
  const c = new Crm({ dir, log: silencio, ahora: () => (reloj += 60000) });
  await c.iniciar();
  await c.guardar({ correo: "ana@ejemplo.com", estado: "intento", quien: "Dario", por: "Dario" });
  await c.guardar({ correo: "anabel@ejemplo.com", estado: "pago", por: "Rosa" });
  await c.guardar({ correo: "ana@ejemplo.com", estado: "contactado", sigue: "2026-12-16", nota: "pide info", quien: "Rosa", por: "Rosa" });
  assert.equal(c.todas()["ana@ejemplo.com"].q, "Rosa", "el responsable es el del último cambio");
  const h = await c.historial(" ANA@ejemplo.com ");
  assert.deepEqual(h.map((x) => [x.s, x.q, x.p]), [["contactado", "Rosa", "Rosa"], ["intento", "Dario", "Dario"]]);
  assert.equal(h[0].t, "2026-12-14T15:03:00.000Z");
  assert.deepEqual(await c.historial("nadie@ejemplo.com"), []);
  assert.equal(await c.historial("no es un correo"), null);
  // asignada a alguien pero todavía sin contactar: se conserva; sin responsable, fecha ni nota, se borra
  await c.guardar({ correo: "beto@ejemplo.com", quien: "Dario" });
  assert.equal(c.todas()["beto@ejemplo.com"].q, "Dario");
  await c.guardar({ correo: "beto@ejemplo.com" });
  assert.equal("beto@ejemplo.com" in c.todas(), false);
  const vacio = new Crm({ dir: await fs.mkdtemp(path.join(os.tmpdir(), "lk-crm-")), log: silencio });
  await vacio.iniciar();
  assert.deepEqual(await vacio.historial("ana@ejemplo.com"), [], "sin archivo todavía no falla");
});

test("API del historial: pide la clave, va por POST con el correo en el cuerpo y trae los cambios con su autor", async () => {
  const app = await levantar();
  const pedir = (cuerpo, headers = clave, method = "POST") => fetch(app.url + "/api/admin/crm/historial", { method, headers: { ...headers, "content-type": "application/json" }, body: method === "POST" ? JSON.stringify(cuerpo) : undefined });
  try {
    await guardar(app, { correo: "ana@ejemplo.com", estado: "intento", quien: "Dario", por: "Dario" });
    await guardar(app, { correo: "ana@ejemplo.com", estado: "interesado", nota: "quiere cuotas", quien: "Dario", por: "Rosa" });
    assert.equal((await pedir({ correo: "ana@ejemplo.com" }, {})).status, 401);
    assert.equal((await pedir(null, clave, "GET")).status, 405);
    assert.equal((await pedir({ correo: "sin-arroba" })).status, 400);
    const r = await pedir({ correo: "ana@ejemplo.com" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const { historial } = await r.json();
    assert.deepEqual(historial.map((x) => [x.s, x.n, x.q, x.p]), [["interesado", "quiere cuotas", "Dario", "Rosa"], ["intento", "", "Dario", "Dario"]]);
    const j = await (await fetch(app.url + "/api/admin/crm", { headers: clave })).json();
    assert.equal(j.fichas["ana@ejemplo.com"].q, "Dario");
  } finally { app.cerrar(); }
});

test("el panel trae la pestaña CRM y el script sabe pintarla", async () => {
  const app = await levantar();
  try {
    const html = await (await fetch(app.url + "/admin/")).text();
    assert.match(html, /data-v="crm"[^>]*>.*?<span>CRM<\/span>/s);
    assert.match(html, /data-view="crm"/);
    for (const id of ["k-est", "k-q", "k-k", "k-r", "k-yo", "k-nombres", "k-rows", "k-mas", "n-crm"]) assert.ok(html.includes(`id="${id}"`), "falta #" + id);
    const js = await fs.readFile(new URL("../public/assets/js/admin.js", import.meta.url), "utf8");
    assert.match(js, /crm: pCrm/);
    assert.match(js, /\/api\/admin\/crm/);
    assert.match(js, /\/api\/admin\/crm\/historial/);
    // 18-dic (Rodrigo): la ficha de la persona se abre en una ventana encima, y la vista «Casas y grupos» ya no está
    assert.match(html, /<dialog[^>]*id="pf"/);
    assert.match(js, /function abrirFicha\(/);
    assert.doesNotMatch(js, /tr class=\\"ficha\\"/, "la tabla ya no se expande hacia abajo");
    assert.doesNotMatch(html, /data-v(iew)?="cas"|data-go="cas"/);
  } finally { app.cerrar(); }
});

test("15-dic: cambiar un solo campo no borra lo que otra persona guardó mientras tanto (nota, fecha y responsable)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-crm-"));
  const crm = new Crm({ dir, log: silencio });
  await crm.iniciar();
  // Darío anota; Rodrigo, que tenía el panel abierto desde antes, cambia solo el estado
  await crm.cambiar({ correo: "juan@ejemplo.com", cambios: { nota: "Quiere pagar en 3 cuotas" }, por: "Darío" });
  await crm.cambiar({ correo: "juan@ejemplo.com", cambios: { sigue: "2026-12-17" }, por: "Darío" });
  const f = await crm.cambiar({ correo: " Juan@Ejemplo.com ", cambios: { estado: "interesado" }, por: "Rodrigo" });
  assert.deepEqual({ s: f.s, f: f.f, n: f.n, q: f.q }, { s: "interesado", f: "2026-12-17", n: "Quiere pagar en 3 cuotas", q: "Darío" }, "se conserva la nota, la fecha y quien ya la llevaba");
  // el responsable se cambia (o se quita) solo cuando se manda ese campo
  assert.equal((await crm.cambiar({ correo: "juan@ejemplo.com", cambios: { quien: "" }, por: "Rodrigo" })).q, "", "quitar al responsable se respeta");
  assert.equal((await crm.cambiar({ correo: "juan@ejemplo.com", cambios: { nota: "Ya le escribí" }, por: "Rodrigo" })).q, "Rodrigo", "sin responsable, quien la mueve se la queda");
  // dos cambios que llegan a la vez sobre la misma persona: quedan los dos
  await Promise.all([crm.cambiar({ correo: "ana@ejemplo.com", cambios: { nota: "nota de A" }, por: "A" }), crm.cambiar({ correo: "ana@ejemplo.com", cambios: { sigue: "2026-12-18" }, por: "B" })]);
  assert.deepEqual([crm.todas()["ana@ejemplo.com"].n, crm.todas()["ana@ejemplo.com"].f, crm.todas()["ana@ejemplo.com"].q], ["nota de A", "2026-12-18", "A"]);
  // otro contenedor (un deploy) escribió en el mismo archivo: el cambio parte de lo que hay en disco
  const otro = new Crm({ dir, log: silencio });
  await otro.iniciar();
  await otro.cambiar({ correo: "ana@ejemplo.com", cambios: { estado: "contactado" }, por: "C" });
  const g = await crm.cambiar({ correo: "ana@ejemplo.com", cambios: { nota: "nota nueva" }, por: "A" });
  assert.deepEqual([g.s, g.n, g.f], ["contactado", "nota nueva", "2026-12-18"]);
  // lo que no vale no guarda nada
  for (const mal of [{ correo: "juan@ejemplo.com" }, { correo: "juan@ejemplo.com", cambios: {} }, { correo: "juan@ejemplo.com", cambios: { estado: "vendido" } }, { correo: "juan@ejemplo.com", cambios: { sigue: "mañana" } }, { correo: "juan@ejemplo.com", cambios: { correo: "otro@x.com" } }, { correo: "sin-arroba", cambios: { nota: "x" } }, { correo: "juan@ejemplo.com", cambios: [] }])
    assert.equal(await crm.cambiar(mal), null, JSON.stringify(mal));
  assert.equal((await crm.historial("juan@ejemplo.com")).length, 5, "cada cambio queda en el historial");
});

test("15-dic: la API cambia un solo campo y dice quién ya pagó la membresía (sale de la lista de miembros, no de lo que se marque)", async () => {
  const app = await levantar();
  try {
    let r = await guardar(app, { correo: "juan@ejemplo.com", cambios: { nota: "llamar el jueves", sigue: "2026-12-17" }, por: "Darío" });
    assert.equal(r.status, 200);
    r = await guardar(app, { correo: "juan@ejemplo.com", cambios: { estado: "contactado" }, por: "Rodrigo" });
    assert.deepEqual((({ s, f, n, q }) => ({ s, f, n, q }))((await r.json()).ficha), { s: "contactado", f: "2026-12-17", n: "llamar el jueves", q: "Darío" });
    assert.equal((await guardar(app, { correo: "juan@ejemplo.com", cambios: { estado: "vendido" } })).status, 400);
    assert.equal((await guardar(app, { correo: "juan@ejemplo.com", cambios: { nota: "x" } }, {})).status, 401, "sin la clave no guarda");
    // nadie pagó todavía
    let j = await (await fetch(app.url + "/api/admin/crm", { headers: clave })).json();
    assert.deepEqual(j.pagos, {});
    // una venta anotada a mano en Miembros y un miembro que no pagó la oferta (viene de otro lado)
    const alta = (b) => fetch(app.url + "/api/admin/miembros", { method: "POST", headers: { ...clave, "content-type": "application/json" }, body: JSON.stringify({ accion: "alta", nivel: "premium", ...b }) });
    assert.equal((await alta({ correo: "Juan@ejemplo.com", nombre: "Juan", venta: true })).status, 200);
    assert.equal((await alta({ correo: "skool@ejemplo.com", nombre: "De Skool" })).status, 200);
    j = await (await fetch(app.url + "/api/admin/crm", { headers: clave })).json();
    assert.deepEqual(Object.keys(j.pagos), ["juan@ejemplo.com"], "solo quien pagó; el correo, en minúsculas");
    assert.deepEqual((({ o, c, v }) => ({ o, c, v }))(j.pagos["juan@ejemplo.com"]), { o: "venta", c: null, v: false });
    // con el pago van el nombre y el día: el CRM lista también a quien pagó con un correo que no está entre los registrados del bootcamp
    assert.equal(j.pagos["juan@ejemplo.com"].n, "Juan");
    assert.match(j.pagos["juan@ejemplo.com"].d, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(j.fichas["juan@ejemplo.com"].s, "contactado", "lo anotado por el equipo no se toca: el panel lo muestra como «Pagó»");
    // si se le da de baja, deja de figurar como pago
    await fetch(app.url + "/api/admin/miembros", { method: "POST", headers: { ...clave, "content-type": "application/json" }, body: JSON.stringify({ accion: "baja", correo: "juan@ejemplo.com" }) });
    j = await (await fetch(app.url + "/api/admin/crm", { headers: clave })).json();
    assert.deepEqual(j.pagos, {});
    assert.equal((await fetch(app.url + "/api/admin/crm")).status, 401);
  } finally { app.cerrar(); }
});
