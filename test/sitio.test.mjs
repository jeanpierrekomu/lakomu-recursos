// Lo que se ve desde afuera: rangos (video en iPhone), cabeceras, redirecciones con UTM, 404, noindex, JSON-LD y apagado ordenado.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";

const silencio = { log() {}, warn() {}, error() {} };
const aprobarTodo = (c) => { c.dolor.aprobado = true; c.registroFinal.aprobado = true; c.formulario.kasa.aprobado = true; c.komu.perfil.aprobado = true; };
const ENV_PROD = { MODO: "produccion", SITE_URL: "https://x.lakomu.org", BREVO_API_KEY: "k", BREVO_LIST_ID: "1", ADMIN_TOKEN: "x".repeat(24), PRIVACIDAD_APROBADA: "1", META_PIXEL_ID: "1025306667248567",
  WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I" };

// las pruebas corren «antes del bootcamp» (10-dic): el registro cerró el 16-dic y, con el reloj real, el formulario ya solo pide la llamada 1 a 1
const T0 = Date.now(), enFecha = () => Date.parse("2026-12-10T12:00:00-05:00") + (Date.now() - T0);
async function levantar(env = ENV_PROD, opciones = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-sitio-"));
  const app = await crearApp({ DATA_DIR: dir, ...env }, { log: silencio, sinWorker: true, ahora: enFecha, ajustarCfg: aprobarTodo, ...opciones });
  // 127.0.0.1 y no el comodín: en macOS otro programa puede tomar 127.0.0.1:<mismo puerto> mientras la prueba escucha en «::», y entonces las peticiones a 127.0.0.1 le llegan a él (404 «not found»)
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  // unref: si una prueba falla a medias y no llega a cerrar el servidor, el proceso de la prueba igual termina (falla, no se cuelga)
  app.server.unref();
  return { ...app, url: `http://127.0.0.1:${app.server.address().port}`, dir };
}

// Un «video» de prueba de 1000 bytes conocidos. Va en una carpeta temporal que se sirve como si fuera parte de public/
// (opción publicoExtra): escribirlo dentro de public/ hacía fallar a las otras pruebas, que leen public/ al mismo tiempo.
const bytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
async function conVideo(fn) {
  const extra = await fs.mkdtemp(path.join(os.tmpdir(), "lk-sitio-pub-"));
  await fs.mkdir(path.join(extra, "assets/video"), { recursive: true });
  await fs.writeFile(path.join(extra, "assets/video/_prueba-sitio.mp4"), bytes);
  const app = await levantar(ENV_PROD, { publicoExtra: extra });
  try { await fn(app, app.url + "/assets/video/_prueba-sitio.mp4"); }
  finally { app.cerrar(); await fs.rm(extra, { recursive: true, force: true }); }
}

test("public/: un archivo que desaparece mientras se lee al arrancar no tumba el arranque; extensión en mayúsculas", async () => {
  const extra = await fs.mkdtemp(path.join(os.tmpdir(), "lk-sitio-pub-"));
  await fs.mkdir(path.join(extra, "assets/video"), { recursive: true });
  // un link roto se ve igual que un archivo que se borró entre readdir y stat: antes daba ENOENT y crearApp fallaba
  await fs.symlink(path.join(extra, "ya-no-existe.mp4"), path.join(extra, "assets/video/borrado.mp4"));
  await fs.writeFile(path.join(extra, "assets/video/IPHONE.MP4"), bytes);
  const app = await levantar(ENV_PROD, { publicoExtra: extra });
  try {
    assert.equal((await fetch(app.url + "/bootcamp/")).status, 200);
    assert.equal((await fetch(app.url + "/assets/video/borrado.mp4")).status, 404);
    assert.equal((await fetch(app.url + "/assets/video/IPHONE.MP4")).headers.get("content-type"), "video/mp4");
  } finally { app.cerrar(); await fs.rm(extra, { recursive: true, force: true }); }
});

test("video: tipo video/mp4, Accept-Ranges y rangos 206 (lo que pide Safari de iPhone)", async () => {
  await conVideo(async (app, url) => {
    const todo = await fetch(url);
    assert.equal(todo.status, 200);
    assert.equal(todo.headers.get("content-type"), "video/mp4");
    assert.equal(todo.headers.get("accept-ranges"), "bytes");
    assert.deepEqual(Buffer.from(await todo.arrayBuffer()), bytes);
    // Safari empieza con bytes=0-1 para saber el tamaño total
    const r = await fetch(url, { headers: { range: "bytes=0-1" } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get("content-range"), "bytes 0-1/1000");
    assert.equal(r.headers.get("content-length"), "2");
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes.subarray(0, 2));
    const medio = await fetch(url, { headers: { range: "bytes=100-199" } });
    assert.equal(medio.headers.get("content-range"), "bytes 100-199/1000");
    assert.deepEqual(Buffer.from(await medio.arrayBuffer()), bytes.subarray(100, 200));
    const abierto = await fetch(url, { headers: { range: "bytes=900-" } });
    assert.equal(abierto.headers.get("content-range"), "bytes 900-999/1000");
    const cola = await fetch(url, { headers: { range: "bytes=-10" } });
    assert.equal(cola.headers.get("content-range"), "bytes 990-999/1000");
    assert.deepEqual(Buffer.from(await cola.arrayBuffer()), bytes.subarray(990));
    const pasado = await fetch(url, { headers: { range: "bytes=0-99999" } });
    assert.equal(pasado.headers.get("content-range"), "bytes 0-999/1000");
    const fuera = await fetch(url, { headers: { range: "bytes=5000-6000" } });
    assert.equal(fuera.status, 416);
    assert.equal(fuera.headers.get("content-range"), "bytes */1000");
    // varios rangos o basura: se manda el archivo entero
    assert.equal((await fetch(url, { headers: { range: "bytes=0-1,5-6" } })).status, 200);
    assert.equal((await fetch(url, { headers: { range: "pepe" } })).status, 200);
    // If-Range con otro ETag: archivo entero
    assert.equal((await fetch(url, { headers: { range: "bytes=0-1", "if-range": '"otro"' } })).status, 200);
    assert.equal((await fetch(url, { headers: { range: "bytes=0-1", "if-range": todo.headers.get("etag") } })).status, 206);
    // HEAD con rango: cabeceras sin cuerpo
    const h = await fetch(url, { method: "HEAD", headers: { range: "bytes=0-9" } });
    assert.equal(h.status, 206);
    assert.equal(h.headers.get("content-length"), "10");
    assert.equal((await h.arrayBuffer()).byteLength, 0);
    // ETag: 304 también con el formato débil
    const et = todo.headers.get("etag");
    assert.equal((await fetch(url, { headers: { "if-none-match": et } })).status, 304);
    assert.equal((await fetch(url, { headers: { "if-none-match": "W/" + et } })).status, 304);
  });
});

test("las páginas siguen yendo comprimidas y con Accept-Ranges; un rango se corta del original", async () => {
  const app = await levantar();
  try {
    const r = await fetch(app.url + "/bootcamp/", { headers: { "accept-encoding": "br" } });
    assert.equal(r.headers.get("content-encoding"), "br");
    assert.equal(r.headers.get("accept-ranges"), "bytes");
    const p = await fetch(app.url + "/robots.txt", { headers: { range: "bytes=0-9", "accept-encoding": "identity" } });
    assert.equal(p.status, 206);
    assert.equal((await p.text()).length, 10);
  } finally { app.cerrar(); }
});

test("el ?v= vuelve inmutables a los archivos pero no a las páginas", async () => {
  const app = await levantar();
  try {
    const js = await fetch(app.url + "/assets/js/landing.js?v=abc");
    assert.match(js.headers.get("cache-control"), /immutable/);
    const pag = await fetch(app.url + "/bootcamp/?v=1&utm_source=email");
    assert.doesNotMatch(pag.headers.get("cache-control"), /immutable/);
    assert.match(pag.headers.get("cache-control"), /max-age=60/);
  } finally { app.cerrar(); }
});

test("redirecciones: conservan las UTM (con llaves y %), en un solo salto, también con mayúsculas", async () => {
  const app = await levantar();
  try {
    const q = "?utm_source=meta&utm_campaign={{campaign.name}}&utm_content=a%20b&fbclid=IwAR1";
    const ir = async (ruta) => { const r = await fetch(app.url + ruta, { redirect: "manual" }); return [r.status, r.headers.get("location")]; };
    const qEsperada = new URL("http://x/" + q).search;
    assert.deepEqual(await ir("/bootcamp" + q), [301, "/bootcamp/" + qEsperada]);
    assert.deepEqual(await ir("/Bootcamp" + q), [301, "/bootcamp/" + qEsperada], "mayúscula: un solo salto, con UTM");
    assert.deepEqual(await ir("/GRACIAS"), [301, "/gracias/"]);
    assert.deepEqual(await ir("/Bootcamp/?utm_source=email"), [301, "/bootcamp/?utm_source=email"]);
    assert.deepEqual(await ir("/promo?utm_source=email"), [302, "/?utm_source=email"], "una ruta de página mal escrita va a la landing sin perder las UTM");
    assert.deepEqual(await ir("/promo"), [302, "/"]);
    // la página sirve 200 con UTM y sin cadenas
    assert.equal((await fetch(app.url + "/bootcamp/" + q)).status, 200);
  } finally { app.cerrar(); }
});

test("404 de verdad para archivos, APIs y escáneres; /api/lead con GET es 405", async () => {
  const app = await levantar();
  try {
    for (const ruta of ["/wp-login.php", "/.env", "/assets/img/no-existe.webp", "/assets/video/nada.mp4", "/apple-touch-icon-precomposed.png", "/api/otra", "/.well-known/security.txt", "/wp-admin/"]) {
      const r = await fetch(app.url + ruta, { redirect: "manual" });
      assert.equal(r.status, 404, ruta);
      assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
    }
    assert.equal((await fetch(app.url + "/api/lead")).status, 405);
    assert.equal((await fetch(app.url + "/api/registro")).status, 405);
    assert.equal((await fetch(app.url + "/gracias/")).status, 200);
  } finally { app.cerrar(); }
});

test("noindex por cabecera (no solo robots.txt) en /gracias/, /admin/, /privacidad/ y las APIs; la landing sí se indexa", async () => {
  const app = await levantar();
  try {
    for (const ruta of ["/gracias/", "/admin/", "/privacidad/", "/api/admin/metricas", "/healthz"]) {
      assert.match((await fetch(app.url + ruta)).headers.get("x-robots-tag") || "", /noindex/, ruta);
    }
    for (const ruta of ["/", "/bootcamp/"]) assert.equal((await fetch(app.url + ruta)).headers.get("x-robots-tag"), null, ruta);
  } finally { app.cerrar(); }
});

test("bóvedas (17-dic): las 2 páginas sueltas salen tal cual, ocultas (noindex, sin enlaces) y solo sus propios scripts pueden correr", async () => {
  const app = await levantar();
  try {
    const cspPortada = (await fetch(app.url + "/")).headers.get("content-security-policy");
    assert.equal(/sha256-/.test(cspPortada), false, "la portada no cambia su política");
    for (const ruta of ["/boveda-tarjetas-de-credito/", "/boveda-fuentes-de-ingresos/"]) {
      const r = await fetch(app.url + ruta);
      assert.equal(r.status, 200, ruta);
      assert.match(r.headers.get("content-type"), /text\/html/);
      assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", ruta);
      const html = await r.text();
      assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
      const csp = r.headers.get("content-security-policy");
      assert.equal(/unsafe-inline|unsafe-eval/.test(csp.split("; ").find((d) => d.startsWith("script-src"))), false, "nada de scripts sueltos permitidos");
      assert.equal(csp.replace(/ 'sha256-[A-Za-z0-9+\/=]+'/g, ""), cspPortada, "lo único que cambia son las huellas");
      // cada script que se ejecuta está con su huella; los bloques de datos (JSON) no hacen falta
      const scripts = [...html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
      const corren = scripts.filter((m) => !/application\/json/i.test(m[1] || ""));
      assert.ok(corren.length >= 1, ruta + " trae al menos un script");
      for (const m of corren) assert.ok(csp.includes("'sha256-" + crypto.createHash("sha256").update(m[2], "utf8").digest("base64") + "'"), "falta la huella de un script de " + ruta);
      assert.equal((csp.match(/'sha256-/g) || []).length, corren.length, "ni una huella de más");
      // lo que la página pide (fuentes e imagen de la portada) existe en el sitio, y no pide nada de fuera
      const pedidos = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), ...html.matchAll(/url\((\/assets\/[^)]+)\)/g)].map((m) => m[1]);
      assert.ok(pedidos.length >= 3, ruta);
      for (const a of pedidos) assert.equal((await fetch(app.url + a)).status, 200, a);
      assert.equal(/<(script|link|img|iframe)[^>]+(src|href)="https?:/i.test(html), false, ruta + " no carga nada de otro sitio");
      // sin la barra final llega igual, con lo que traiga el link
      const sb = await fetch(app.url + ruta.slice(0, -1) + "?utm_source=taller", { redirect: "manual" });
      assert.deepEqual([sb.status, sb.headers.get("location")], [301, ruta + "?utm_source=taller"]);
    }
    // ocultas: nadie las enlaza
    for (const otra of ["/", "/gracias/", "/unete/", "/miembros/", "/sitemap.xml", "/robots.txt"]) assert.equal(/boveda/.test(await (await fetch(app.url + otra)).text()), false, otra + " no las menciona");
  } finally { app.cerrar(); }
});

test("sitemap: solo la URL canónica, sin duplicados ni páginas noindex", async () => {
  const app = await levantar();
  try {
    const xml = await (await fetch(app.url + "/sitemap.xml")).text();
    assert.equal((xml.match(/<loc>/g) || []).length, 1);
    assert.match(xml, /<loc>https:\/\/x\.lakomu\.org\/<\/loc>/);
    const html = await (await fetch(app.url + "/")).text();
    assert.match(html, /<link rel="canonical" href="https:\/\/x\.lakomu\.org\/">/);
  } finally { app.cerrar(); }
});

test("JSON-LD: serie con las 3 noches, gratis, con imagen y oferta de US$ 0", async () => {
  const app = await levantar();
  try {
    const html = await (await fetch(app.url + "/")).text();
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld["@type"], "EventSeries");
    assert.equal(ld.subEvent.length, 3);
    assert.deepEqual(ld.subEvent.map((e) => e.startDate), ["2026-12-16T01:00:00.000Z", "2026-12-17T01:00:00.000Z", "2026-12-18T01:00:00.000Z"]);
    for (const e of ld.subEvent) {
      assert.equal(e.offers.price, 0);
      assert.equal(e.eventStatus, "https://schema.org/EventScheduled");
      assert.equal(e.image[0], "https://x.lakomu.org/assets/img/og-1200x630.jpg");
      assert.ok(Date.parse(e.endDate) > Date.parse(e.startDate));
    }
  } finally { app.cerrar(); }
});

test("CSP: deja pasar el píxel y el video propio (sin media-src, rige default-src 'self')", async () => {
  const app = await levantar();
  try {
    const csp = (await fetch(app.url + "/")).headers.get("content-security-policy");
    assert.match(csp, /default-src 'self'/);
    assert.doesNotMatch(csp, /media-src/);
    assert.match(csp, /script-src 'self' https:\/\/connect\.facebook\.net/);
    assert.match(csp, /img-src 'self' data: https:\/\/www\.facebook\.com/);
    assert.match(csp, /connect-src 'self' https:\/\/www\.facebook\.com/);
  } finally { app.cerrar(); }
});

test("límite por minuto: /api/lead apagado no gasta la cuenta del registro", async () => {
  const app = await levantar({ ...ENV_PROD, LIMITE_POR_MINUTO: "3" });
  try {
    const cab = { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" };
    for (let i = 0; i < 8; i++) assert.equal((await fetch(app.url + "/api/lead", { method: "POST", headers: cab, body: "{}" })).status, 200, "lead apagado: nunca 429");
    const malo = { nombre: "", correo: "x", whatsapp: "1" };
    const estados = [];
    for (let i = 0; i < 5; i++) estados.push((await fetch(app.url + "/api/registro", { method: "POST", headers: cab, body: JSON.stringify(malo) })).status);
    assert.deepEqual(estados, [422, 422, 422, 429, 429]);
  } finally { app.cerrar(); }
});

test("apagado ordenado (Deploy): lo que viene en vuelo se responde y el registro queda en disco", async () => {
  const app = await levantar();
  const { port } = app.server.address();
  const cuerpo = JSON.stringify({ nombre: "Ana", correo: "ana@ejemplo.com", whatsapp: "987654321", pais: "51", ocupacion: "negocio", mayor18: true, ms: 5000 });
  const sock = net.connect(port, "127.0.0.1");
  const respuesta = new Promise((ok) => { let t = ""; sock.on("data", (d) => (t += d)); sock.on("close", () => ok(t)); });
  // la petición llega a medias (cabeceras y parte del cuerpo)
  sock.write(`POST /api/registro HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${cuerpo.length}\r\n\r\n${cuerpo.slice(0, 20)}`);
  await new Promise((ok) => setTimeout(ok, 100));
  const apagando = app.apagar(3000);
  await new Promise((ok) => setTimeout(ok, 100));
  sock.write(cuerpo.slice(20)); // el resto llega con el servidor ya apagándose
  const texto = await respuesta;
  await apagando;
  assert.match(texto, /^HTTP\/1\.1 200/, "la petición en vuelo se contestó");
  assert.match(texto, /connection: close/i);
  assert.equal((await fs.readdir(path.join(app.dir, "cola"))).filter((f) => f.endsWith(".json")).length, 1, "el registro quedó guardado");
  await assert.rejects(fetch(app.url + "/healthz"), "ya no acepta conexiones nuevas");
});
