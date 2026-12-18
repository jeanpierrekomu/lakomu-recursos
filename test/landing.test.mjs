import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { calcularFuente } from "../server/fuente.mjs";
import { validarRegistro, normalizarWhatsapp, asignarKasa } from "../server/validar.mjs";
import { contactoBrevo } from "../server/brevo.mjs";
import { inicioNoche, googleCalUrl, ics } from "../server/render.mjs";
import { crearApp } from "../server/server.mjs";

const silencio = { log() {}, warn() {}, error() {} };

test("FUENTE sigue la regla del paquete v1.6 §5.3", () => {
  assert.equal(calcularFuente({ utm_source: "instagram", utm_content: "kw-webinar-ram" }), "manychat");
  assert.equal(calcularFuente({ utm_source: "", utm_content: "kw-webinar-lakomu" }), "manychat");
  assert.equal(calcularFuente({ utm_source: "manychat" }), "manychat");
  assert.equal(calcularFuente({ utm_source: "email" }), "correo");
  assert.equal(calcularFuente({ utm_source: "meta" }), "anuncio");
  assert.equal(calcularFuente({ utm_source: "dario" }), "dario");
  assert.equal(calcularFuente({ utm_source: "referido" }), "organico");
  assert.equal(calcularFuente({}), "organico");
});

test("WhatsApp: +51 con 9 dígitos que empiezan en 9", () => {
  assert.equal(normalizarWhatsapp("987 654 321", "51"), "+51987654321");
  assert.equal(normalizarWhatsapp("+51 987-654-321"), "+51987654321");
  assert.equal(normalizarWhatsapp("12345", "51"), null);
  assert.equal(normalizarWhatsapp("3001234567", "57"), "+573001234567");
  assert.equal(normalizarWhatsapp("", "51"), "");
});

const base = { nombre: "Ana", correo: "Ana@Ejemplo.com", whatsapp: "987654321", pais: "51", ocupacion: "negocio", mayor18: true, ms: 5000 };

test("validación: datos buenos pasan y el correo se normaliza", () => {
  const v = validarRegistro(base);
  assert.equal(v.ok, true);
  assert.equal(v.datos.correo, "ana@ejemplo.com");
  assert.equal(v.datos.marketing, false);
});

test("validación: sin mayor de 18, sin WhatsApp obligatorio u ocupación inventada fallan", () => {
  assert.ok(validarRegistro({ ...base, mayor18: false }).errores.mayor18);
  assert.ok(validarRegistro({ ...base, whatsapp: "" }).errores.whatsapp);
  assert.equal(validarRegistro({ ...base, whatsapp: "" }, { waObligatorio: false }).ok, true);
  assert.ok(validarRegistro({ ...base, ocupacion: "rey" }).errores.ocupacion);
});

test("validación: trampa y envío instantáneo se marcan como bot", () => {
  assert.equal(validarRegistro({ ...base, web: "http://spam" }).bot, true);
  assert.equal(validarRegistro({ ...base, ms: 200 }).bot, true);
});

const brevoCfg = { attrNombre: "NOMBRE", attrWhatsapp: "WHATSAPP", attrFechaRegistro: "WEBINAR_DIC_FECHA_REGISTRO", listId: 7 };

test("Brevo: MARKETING_OK solo se manda si marcó la casilla (nunca baja de sí a no)", () => {
  const reg = { nombre: "Ana", correo: "a@b.co", whatsapp: "", ocupacion: "otro", marketing: false, utm: { utm_source: "", utm_medium: "", utm_campaign: "", utm_content: "" }, fuente: "organico", fecha: "x", casillaVersion: "v1" };
  const c = contactoBrevo(reg, brevoCfg);
  assert.equal("MARKETING_OK" in c.attributes, false);
  assert.equal("WHATSAPP" in c.attributes, false);
  assert.deepEqual(c.listIds, [7]);
  assert.equal(c.updateEnabled, true);
  const c2 = contactoBrevo({ ...reg, marketing: true }, brevoCfg);
  assert.equal(c2.attributes.MARKETING_OK, true);
  assert.equal(c2.attributes.CASILLA_MARKETING_VERSION, "v1");
});

test("horas: 15-dic 20:00 Lima = 16-dic 01:00 UTC; calendario con 3 noches y aviso 30 min", async () => {
  assert.equal(inicioNoche("2026-12-15", "20:00", -5), "2026-12-16T01:00:00.000Z");
  assert.equal(inicioNoche("2026-12-15", "19:30", -5), "2026-12-16T00:30:00.000Z");
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url)));
  const g = new URL(googleCalUrl(cfg));
  assert.equal(g.searchParams.get("dates").split("/")[0], "20261216T010000Z");
  assert.equal(g.searchParams.get("recur"), "RRULE:FREQ=DAILY;COUNT=3");
  const i = ics(cfg);
  assert.match(i, /DTSTART:20261216T010000Z/);
  assert.match(i, /TRIGGER:-PT30M/);
});

// Lo que falta aprobar en el config (9-dic): para probar producción se marca como aprobado solo en la prueba.
const aprobarTodo = (c) => { c.dolor.aprobado = true; c.registroFinal.aprobado = true; c.formulario.kasa.aprobado = true; c.komu.perfil.aprobado = true; };

// las pruebas corren «antes del bootcamp» (10-dic): el registro cerró el 16-dic y, con el reloj real, el formulario ya solo pide la llamada 1 a 1
const T0 = Date.now(), enFecha = () => Date.parse("2026-12-10T12:00:00-05:00") + (Date.now() - T0);
async function levantar(env, opciones = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-"));
  const app = await crearApp({ DATA_DIR: dir, ...env }, { log: silencio, sinWorker: true, ahora: enFecha, ...opciones });
  // 127.0.0.1 y no el comodín: en macOS otro programa puede tomar 127.0.0.1:<mismo puerto> mientras la prueba escucha en «::», y entonces las peticiones a 127.0.0.1 le llegan a él (404 «not found»)
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  // unref: si una prueba falla a medias y no llega a cerrar el servidor, el proceso de la prueba igual termina (falla, no se cuelga)
  app.server.unref();
  const url = `http://127.0.0.1:${app.server.address().port}`;
  return { ...app, url, dir };
}

test("de punta a punta: registro → cola → Brevo (simulado) con UTM y FUENTE", async () => {
  const llamadas = [];
  const fetchFalso = async (u, o) => { llamadas.push({ u, cuerpo: JSON.parse(o.body), key: o.headers["api-key"] }); return new Response(null, { status: 201 }); };
  const app = await levantar({ BREVO_API_KEY: "clave-prueba", BREVO_LIST_ID: "12" }, { fetchImpl: fetchFalso });
  try {
    const r = await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, espera: "ordenar mis deudas", marketing: true, utm_source: "meta", utm_medium: "paid", utm_campaign: "webinar_dic_2026", utm_content: "ad-v1" }) });
    assert.equal(r.status, 200);
    assert.equal((await app.cola.estado()).cola, 1);
    await app.cola.vuelta();
    assert.equal(llamadas.length, 1);
    const c = llamadas[0].cuerpo;
    assert.equal(llamadas[0].u, "https://api.brevo.com/v3/contacts");
    assert.equal(llamadas[0].key, "clave-prueba");
    assert.equal(c.email, "ana@ejemplo.com");
    assert.deepEqual(c.listIds, [12]);
    assert.equal(c.attributes.FUENTE, "anuncio");
    assert.equal(c.attributes.UTM_CONTENT, "ad-v1");
    assert.equal(c.attributes.WHATSAPP, "+51987654321");
    assert.equal(c.attributes.MARKETING_OK, true);
    assert.equal(JSON.stringify(c).includes("ordenar mis deudas"), false, "la respuesta abierta no va al contacto");
    assert.equal((await app.cola.estado()).cola, 0);
    const resp = await fs.readFile(path.join(app.dir, "respuestas.jsonl"), "utf8");
    assert.match(resp, /ordenar mis deudas/);
    assert.equal(resp.includes("ana@"), false, "la respuesta se guarda sin correo");
  } finally { app.cerrar(); }
});

test("si Brevo responde 429 o se cae, el registro se queda en la cola y se reintenta", async () => {
  let n = 0;
  const fetchFalso = async () => (++n === 1 ? new Response("{}", { status: 429, headers: { "x-sib-ratelimit-reset": "0" } }) : new Response(null, { status: 204 }));
  const app = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "1" }, { fetchImpl: fetchFalso });
  try {
    await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(base) });
    await app.cola.vuelta();
    assert.equal((await app.cola.estado()).cola, 1);
    app.cola.pausaHasta = 0;
    await app.cola.vuelta();
    assert.equal((await app.cola.estado()).cola, 0);
  } finally { app.cerrar(); }
});

test("un bot recibe ok pero no se guarda nada; datos malos devuelven 422", async () => {
  const app = await levantar({});
  try {
    const r = await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, web: "x" }) });
    assert.equal(r.status, 200);
    assert.equal((await app.cola.estado()).cola, 0);
    const r2 = await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, mayor18: false }) });
    assert.equal(r2.status, 422);
  } finally { app.cerrar(); }
});

test("sin JavaScript: el formulario normal redirige a /gracias/", async () => {
  const app = await levantar({});
  try {
    const body = new URLSearchParams({ nombre: "Luis", correo: "luis@ejemplo.com", whatsapp: "912345678", pais: "51", ocupacion: "estudiante", mayor18: "si" });
    const r = await fetch(app.url + "/api/registro", { method: "POST", body, redirect: "manual" });
    assert.equal(r.status, 303);
    assert.equal(r.headers.get("location"), "/gracias/");
    assert.equal((await app.cola.estado()).cola, 1);
  } finally { app.cerrar(); }
});

test("páginas: Open Graph, textos legales y sin marcas pendientes visibles", async () => {
  const app = await levantar({ SITE_URL: "https://webinar.lakomu.org", WHATSAPP_GRUPO_URL: "https://chat.whatsapp.com/ABC123" });
  try {
    const html = await (await fetch(app.url + "/?utm_source=email")).text();
    assert.match(html, /og:image" content="https:\/\/webinar\.lakomu\.org\/assets\/img\/og-1200x630\.jpg"/);
    assert.match(html, /KOMU AI E\.I\.R\.L\. · RUC 20616368185 · solo mayores de 18/, "ronda 3: «solo mayores de 18» se queda");
    assert.match(html, /martes 15, miércoles 16 y jueves 17 de diciembre/);
    assert.doesNotMatch(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ""), /\[(PENDIENTE|CONFIRMAR)/);
    assert.match(html, /name="marketing" value="si">/, "la casilla de marketing va sin marcar");
    const g = await (await fetch(app.url + "/gracias/")).text();
    assert.ok(g.indexOf("chat.whatsapp.com/ABC123") < g.indexOf("Google Calendar"), "el grupo va antes que el calendario");
    assert.match(g, /utm_content%3Dgracias-compartir/);
    assert.equal((await fetch(app.url + "/gracias", { redirect: "manual" })).status, 301);
  } finally { app.cerrar(); }
});

test("producción no arranca si falta algo", async () => {
  await assert.rejects(crearApp({ MODO: "produccion", DATA_DIR: os.tmpdir() }, { log: silencio, sinWorker: true }), /falta/);
});

test("ronda 2 y 4: cupos limitados, Rodrigo + Instagram, sin galería ni membresía, titular propio al final", async () => {
  const app = await levantar({});
  try {
    const html = await (await fetch(app.url + "/")).text();
    assert.equal((html.match(/<p class="cupos">Cupos limitados<\/p>/g) || []).length, 1, "debajo del contador de la fecha (15-dic: en la portada lo dice la franja de arriba)");
    assert.match(html, /<em data-aviso-cupos>Últimos cupos<\/em>/, "la franja de arriba avisa de los cupos");
    // 18-dic: los datos de la página sí llevan los textos de los cupos de La Komu (los pinta landing.js cuando ya cerró el registro); lo que se ve del bootcamp sigue sin número
    assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ""), /\d+ cupos/, "sin número de cupos");
    assert.doesNotMatch(html, /\/assets\/fotos\//, "la galería de La Komu pasa a la página oficial");
    assert.doesNotMatch(html, /¿y qué es La Komu\?/);
    assert.doesNotMatch(html, /class="dest"|class="tarjeta"/, "la membresía pasa a la página oficial");
    assert.doesNotMatch(html, /class="ig revela"/, "solo bootcamp: el Instagram va en la landing de La Komu");
    assert.doesNotMatch(html, />la comunidad</, "el menú ya no lleva a «la comunidad»");
    assert.match(html, /<h2 id="h-reg">Tu <span class="oro">camino al millón<\/span> empieza el martes 15<\/h2>/);
    assert.match(html, /data-paso="correo"[\s\S]*data-paso="whatsapp"[\s\S]*id="analiza"[\s\S]*data-paso="final"/, "correo y WhatsApp separados; Pablo analiza antes del final");
    assert.doesNotMatch(html, /data-paso="kasa"/, "la kasa ya no se elige");
    assert.ok(html.indexOf('id="dolor"') > 0 && html.indexOf('id="dolor"') < html.indexOf('id="webinar"'), "el dolor va antes de las 3 noches");
    assert.equal((html.match(/class="c-dolor"/g) || []).length, 3, "cada noche abre con su problema");
    assert.match(html, /class="hero-cd" data-cd/);
  } finally { app.cerrar(); }
});

test("calendario de diciembre, perfil de Rodrigo y onboarding por pasos", async () => {
  const app = await levantar({});
  try {
    const html = await (await fetch(app.url + "/")).text();
    assert.equal((html.match(/class="c-d c-n"/g) || []).length, 3, "las 3 noches marcadas");
    assert.match(html, /data-f="2026-12-15" data-noche="0"/);
    assert.equal((html.match(/class="c-d[ "]/g) || []).length, 7, "solo la semana del bootcamp, de lunes a domingo (15-dic)");
    assert.match(html, /data-f="2026-12-14">14</, "la semana empieza el lunes 14");
    assert.match(html, /src="\/assets\/img\/rodrigo-libertad\.webp"/, "la foto del jardín espera el permiso del otro expositor");
    assert.match(html, /class="rodrigo ficha"[\s\S]*?<h2 id="h-kom">Rodrigo Solís<\/h2>/, "Rodrigo va como ficha de presentación (15-dic)");
    assert.equal((html.match(/class="r-cifras">[\s\S]*?<\/ul>/)[0].match(/<li>/g) || []).length, 3, "las 3 cifras de su historia");
    for (const paso of ["nombre", "correo", "whatsapp", "ocupacion", "negocioEtapa", "rubro", "ahorroMes", "invertir", "experiencia", "dolor", "meta", "final"]) assert.match(html, new RegExp(`data-paso="${paso}"`));
    assert.match(html, /name="p_ahorroMes" value="300_800"/);
    assert.match(html, /data-paso="negocioEtapa" data-perfil data-si='\{&quot;ocupacion&quot;:\[&quot;negocio&quot;/);
    assert.match(html, /name="ocupacion" value="dependiente" id="f-ocup" required/);
  } finally { app.cerrar(); }
});

test("onboarding con ramas: solo se guarda lo que le tocaba contestar y va a Brevo con su atributo", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  const preguntas = cfg.formulario.onboarding.preguntas;
  const base = { nombre: "Ana", correo: "ana@example.com", whatsapp: "987654321", ocupacion: "negocio", mayor18: true };
  const brevoCfg = { attrNombre: "NOMBRE", attrWhatsapp: "WHATSAPP", attrFechaRegistro: "F", listId: 1 };
  const sin = validarRegistro(base, { preguntas });
  assert.ok(sin.ok);
  assert.deepEqual(sin.datos.perfil, {});
  const v = validarRegistro({ ...base, perfil: {
    negocioEtapa: "1_3", negocioFreno: "clientes",
    rubro: "marketing",              // rama de dependientes: a una dueña de negocio no le tocaba
    ahorroMes: "800_2000", invertir: "ya", experiencia: "fondos",
    dolor: "deudas",                 // rama de «primero ordenarme»: no le tocaba
    meta: "un_millon",               // no es una opción
  } }, { preguntas });
  assert.deepEqual(v.datos.perfil, { negocioEtapa: "1_3", negocioFreno: "clientes", ahorroMes: "800_2000", invertir: "ya", experiencia: "fondos" });
  const atributos = Object.fromEntries(preguntas.filter((q) => v.datos.perfil[q.id]).map((q) => [q.atributo, v.datos.perfil[q.id]]));
  const a = contactoBrevo({ ...v.datos, perfilAtributos: atributos, fecha: "x" }, brevoCfg).attributes;
  assert.equal(a.NEGOCIO_ETAPA, "1_3");
  assert.equal(a.INVIRTIO_ANTES, "fondos");
  assert.equal(a.RUBRO, undefined);
  assert.equal(a.DOLOR_PLATA, undefined);
  // sin JS el formulario manda p_<id>
  assert.deepEqual(validarRegistro({ ...base, ocupacion: "dependiente", p_rubro: "ingenieria" }, { preguntas }).datos.perfil, { rubro: "ingenieria" });
});

test("producción: con todo aprobado arranca, sin noindex y sin las fotos que no tienen permiso", async () => {
  const env = { MODO: "produccion", SITE_URL: "https://x.lakomu.org", BREVO_API_KEY: "k", BREVO_LIST_ID: "1", ADMIN_TOKEN: "x".repeat(24), PRIVACIDAD_APROBADA: "1", META_PIXEL_ID: "1025306667248567",
    WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I" };
  await assert.rejects(crearApp({ ...env, DATA_DIR: os.tmpdir() }, { log: silencio, sinWorker: true, ajustarCfg: (c) => { c.dolor.aprobado = false; c.registroFinal.aprobado = false; } }), /dolor\.aprobado[\s\S]*registroFinal\.aprobado/, "sin el ok de Rodrigo no arranca");
  const app = await levantar(env, { ajustarCfg: aprobarTodo });
  try {
    const html = await (await fetch(app.url + "/")).text();
    assert.doesNotMatch(html, /name="robots" content="noindex"/);
    assert.doesNotMatch(html, /komu-terraza|komu-local|komu-grupo-jardin/, "las fotos sin permiso escrito no salen");
    assert.doesNotMatch(html, /vista de revisión/);
    assert.equal((await fetch(app.url + "/assets/fotos/komu-terraza.jpg", { redirect: "manual" })).status, 404);
    assert.match(await (await fetch(app.url + "/robots.txt")).text(), /Allow: \//);
  } finally { app.cerrar(); }
  // sin las aprobaciones, no arranca
  const cfgPath = new URL("../config/evento.json", import.meta.url);
  const cfg = JSON.parse(await fs.readFile(cfgPath, "utf8"));
  assert.equal(cfg.membresia.aprobado && cfg.formulario.onboarding.aprobadoLegal, true);
  await assert.rejects(crearApp({ ...env, PRIVACIDAD_APROBADA: "0", DATA_DIR: os.tmpdir() }, { log: silencio, sinWorker: true, ajustarCfg: aprobarTodo }), /PRIVACIDAD_APROBADA/);
});

test("ronda 3: grupos repartidos parejo, el mismo correo no cambia de grupo, sin «otra cosa»", async () => {
  const grupos = ["E1", "E2"].map((x) => "https://chat.whatsapp.com/" + x);
  const app = await levantar({ WHATSAPP_GRUPOS_EMPRENDEDOR: grupos.join(","), WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1" });
  try {
    const manda = async (correo, extra = {}) => (await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo, ...extra }) })).json();
    const r = [];
    for (let i = 0; i < 7; i++) r.push((await manda(`p${i}@ejemplo.com`)).grupo);
    assert.deepEqual(r, [0, 0, 0, 0, 0, 0, 0], "base es «negocio» → kasa del emprendedor; llena primero su grupo 1");
    assert.equal((await manda("p1@ejemplo.com", { espera: "algo", marketing: true })).grupo, 0, "el último paso no mueve el reparto");
    assert.equal((await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, ocupacion: "otro" }) })).status, 422);
    const html = await (await fetch(app.url + "/")).text();
    assert.doesNotMatch(html, /otra cosa|prefiero no decirlo|no estoy seguro|saltar"/);
    assert.match(html, /Descubre tu kasa/);
    assert.match(html, /<details class="leer"><summary>Leer más<\/summary>/);
    assert.match(html, /Solo para unirte al grupo privado del bootcamp/);
    assert.match(html, /team@lakomu\.org/);
    const g = await (await fetch(app.url + "/gracias/")).text();
    assert.match(g, /¡Felicitaciones/);
    assert.match(g, /id="g-timer"/);
    assert.ok(g.includes(JSON.stringify(grupos)), "los links de la kasa van a la página de gracias");
  } finally { app.cerrar(); }
});

test("casas: la regla del config manda a cada uno a su casa", async () => {
  const { casaDe } = await import("../server/casas.mjs");
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8")).formulario.casas;
  assert.equal(casaDe(cfg, "negocio", { negocioEtapa: "1_3", invertir: "ya" }), "emprendedor", "tener negocio pesa más que querer invertir");
  assert.equal(casaDe(cfg, "independiente", { invertir: "primero_ordenarme" }), "emprendedor");
  assert.equal(casaDe(cfg, "dependiente", { emprender: "idea", invertir: "pronto" }), "emprendedor");
  assert.equal(casaDe(cfg, "dependiente", { emprender: "sin_idea", invertir: "ya" }), "inversionista");
  assert.equal(casaDe(cfg, "estudiante", { emprender: "no", invertir: "pronto" }), "inversionista");
  assert.equal(casaDe(cfg, "dependiente", { emprender: "no", invertir: "primero_ordenarme" }), "ahorrador");
  assert.equal(casaDe(cfg, "sin_trabajo", { busca: "propio" }), "emprendedor");
  assert.equal(casaDe(cfg, "sin_trabajo", {}), "ahorrador", "sin respuestas: la casa por defecto");
});

test("casas: cada casa reparte entre sus grupos, la casa va a Brevo y gracias la revela", async () => {
  const env = {
    WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1,https://chat.whatsapp.com/AH2",
    WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1,https://chat.whatsapp.com/EM2",
    WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1,https://chat.whatsapp.com/IN2",
  };
  const app = await levantar({ ...env, GRUPO_CUPO: "2" });
  try {
    const manda = async (correo, extra) => (await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo, ...extra }) })).json();
    const inv = { ocupacion: "dependiente", perfil: { rubro: "sistemas", emprender: "no", ahorroMes: "300_800", invertir: "ya", experiencia: "nunca", meta: "bolsa" } };
    const aho = { ocupacion: "dependiente", perfil: { rubro: "sistemas", emprender: "no", ahorroMes: "menos_300", invertir: "primero_ordenarme", dolor: "deudas", meta: "dinero" } };
    const r1 = await manda("i1@ejemplo.com", inv), r2 = await manda("i2@ejemplo.com", inv), r3 = await manda("i3@ejemplo.com", inv);
    const a1 = await manda("a1@ejemplo.com", aho);
    assert.deepEqual([r1.casa, r1.grupo, r2.grupo, r3.grupo], ["inversionista", 0, 0, 1], "con cupo 2: los 2 primeros al grupo 1, el 3.º al grupo 2");
    assert.deepEqual([a1.casa, a1.grupo], ["ahorrador", 0], "cada casa lleva su propia cuenta");
    assert.equal((await manda("i3@ejemplo.com", { ...inv, espera: "algo" })).grupo, 1, "el último paso no lo cambia de grupo");
    const cola = await fs.readdir(path.join(app.dir, "cola"));
    const regs = await Promise.all(cola.map(async (f) => JSON.parse(await fs.readFile(path.join(app.dir, "cola", f), "utf8"))));
    const i1 = regs.find((x) => x.correo === "i1@ejemplo.com");
    assert.equal(contactoBrevo(i1, { attrNombre: "NOMBRE", attrWhatsapp: "WHATSAPP", attrFechaRegistro: "F", listId: 1 }).attributes.CASA, "inversionista");
    const g = await (await fetch(app.url + "/gracias/")).text();
    const kasas = JSON.parse(g.match(/<script id="g-kasas" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    const ki = kasas.find((k) => k.id === "inversionista");
    assert.deepEqual(ki.grupos, ["https://chat.whatsapp.com/IN1", "https://chat.whatsapp.com/IN2"], "gracias revela la kasa y lleva a sus grupos");
    assert.match(ki.nombre, /Kasa del Inversionista/);
  } finally { app.cerrar(); }
});

test("casas: producción no arranca si una casa no tiene grupo", async () => {
  const env = { MODO: "produccion", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A", DATA_DIR: os.tmpdir() };
  await assert.rejects(crearApp(env, { log: silencio, sinWorker: true }), /WHATSAPP_GRUPOS_EMPRENDEDOR, WHATSAPP_GRUPOS_INVERSIONISTA/);
});

test("píxel de Meta: apagado sin META_PIXEL_ID; con él se carga y la CSP lo deja pasar", async () => {
  const sin = await levantar({});
  try {
    const r = await fetch(sin.url + "/");
    assert.doesNotMatch(await r.text(), /pixel\.js|fbq|facebook/);
    assert.doesNotMatch(r.headers.get("content-security-policy"), /facebook/);
  } finally { sin.cerrar(); }
  const con = await levantar({ META_PIXEL_ID: "1025306667248567" });
  try {
    const r = await fetch(con.url + "/");
    const html = await r.text();
    assert.match(html, /<script src="\/assets\/js\/pixel\.js\?v=\w+" data-pixel="1025306667248567" defer><\/script>/);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self' https:\/\/connect\.facebook\.net/);
    assert.match(await (await fetch(con.url + "/gracias/")).text(), /data-pixel="1025306667248567"/);
    assert.equal((await fetch(con.url + "/assets/js/pixel.js")).status, 200);
  } finally { con.cerrar(); }
  const malo = await levantar({ META_PIXEL_ID: "<script>" });
  try { assert.doesNotMatch(await (await fetch(malo.url + "/")).text(), /pixel\.js/); } finally { malo.cerrar(); }
});

// ---- panel /admin ----
import { resumen, diaLima, Visitas } from "../server/metricas.mjs";

test("diaLima: el día es el de Lima (UTC-5), y Brevo recibe ese día", () => {
  assert.equal(diaLima("2026-12-10T01:30:00Z"), "2026-12-09"); // 8:30 p. m. del 9 en Lima
  assert.equal(diaLima("2026-12-10T05:00:00Z"), "2026-12-10");
  const reg = { nombre: "Ana", correo: "a@b.co", ocupacion: "otro", utm: {}, fuente: "organico", fecha: "2026-12-16T01:10:00.000Z" };
  assert.equal(contactoBrevo(reg, brevoCfg).attributes.WEBINAR_DIC_FECHA_REGISTRO, "2026-12-15");
});

test("panel: resumen cuenta por día, casa, grupo (con tope), fuente con conversión y respuestas", () => {
  const c = (a, createdAt = "2026-12-09T15:00:00Z") => ({ email: "x", createdAt, attributes: a });
  const contactos = [
    c({ WEBINAR_DIC_FECHA_REGISTRO: "2026-12-08", CASA: "ahorrador", GRUPO: "ahorrador 1", FUENTE: "anuncio", UTM_SOURCE: "meta", UTM_CONTENT: "ad-1", OCUPACION: "dependiente", INVERTIR_AHORA: "primero_ordenarme", MARKETING_OK: true }),
    c({ WEBINAR_DIC_FECHA_REGISTRO: "2026-12-09", CASA: "ahorrador", GRUPO: "ahorrador 2", FUENTE: "anuncio", UTM_SOURCE: "meta", UTM_CONTENT: "ad-2", OCUPACION: "dependiente", INVERTIR_AHORA: "ya" }),
    c({ WEBINAR_DIC_FECHA_REGISTRO: "2026-12-09", CASA: "emprendedor", GRUPO: "emprendedor 1", FUENTE: "organico", OCUPACION: "negocio" }),
    c({ CASA: "inversionista" }, "2026-12-10T02:00:00Z"), // sin fecha propia: usa createdAt en hora de Lima (9 de dic.)
  ];
  const dias = { "2026-12-08": { vistas: 30, unicas: 20, fuentes: { anuncio: 10, organico: 10 } }, "2026-12-09": { vistas: 12, unicas: 10, fuentes: { anuncio: 5, organico: 5 } } };
  const casas = [{ id: "ahorrador", nombre: "casa del ahorrador" }, { id: "emprendedor", nombre: "casa del emprendedor" }, { id: "inversionista", nombre: "casa del inversionista" }];
  const preguntas = [{ id: "invertir", atributo: "INVERTIR_AHORA", pregunta: "¿quieres empezar ya?", opciones: [["ya", "sí, ya"], ["pronto", "pronto"], ["primero_ordenarme", "primero ordenarme"]] }];
  const r = resumen(contactos, dias, { meta: 10000, maxPorGrupo: 2, casas, grupos: { ahorrador: 2, emprendedor: 2, inversionista: 2 }, preguntas, ocupaciones: { dependiente: "trabajo en una empresa" }, attrFecha: "WEBINAR_DIC_FECHA_REGISTRO", hoy: "2026-12-10" });
  assert.equal(r.avance.total, 4);
  assert.equal(r.periodo.registros, 4);
  assert.equal(r.anterior, null, "«todo» no tiene periodo anterior");
  assert.equal(r.hoy, 0);
  assert.equal(r.ayer, 3);
  assert.equal(r.periodo.marketingOk, 1);
  assert.deepEqual(r.serie.map((s) => [s.dia, s.registros, s.visitas]), [["2026-12-08", 1, 20], ["2026-12-09", 3, 10], ["2026-12-10", 0, 0]]);
  assert.equal(r.periodo.visitantes, 30);
  assert.equal(r.periodo.conversion, 4 / 30);
  assert.deepEqual(r.casas.map((c) => c.id), ["ahorrador", "emprendedor", "inversionista"]);
  assert.deepEqual(r.porCasa.map((x) => [x.valor, x.texto, x.n]), [["ahorrador", "casa del ahorrador", 2], ["emprendedor", "casa del emprendedor", 1], ["inversionista", "casa del inversionista", 1]]);
  // los 6 grupos aparecen aunque estén vacíos; los registros sin GRUPO quedan aparte
  assert.equal(r.grupos.length, 7);
  assert.deepEqual(r.grupos.slice(0, 3).map((g) => [g.valor, g.n, g.max]), [["ahorrador 1", 1, 2], ["ahorrador 2", 1, 2], ["emprendedor 1", 1, 2]]);
  assert.equal(r.grupos.at(-1).n, 1);
  const anuncio = r.porFuente.find((f) => f.valor === "anuncio");
  assert.equal(anuncio.n, 2); assert.equal(anuncio.visitas, 15); assert.equal(anuncio.conversion, 2 / 15);
  assert.equal(r.ocupacion[0].texto, "trabajo en una empresa");
  assert.deepEqual(r.preguntas[0].opciones.map((o) => o.n), [1, 0, 1]);
  assert.equal(r.preguntas[0].respondieron, 2);
  assert.equal(JSON.stringify(r).includes("@"), false, "el panel no lleva correos");
});

test("visitas: cuenta personas distintas por día, sin bots, y lo guarda en disco", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-v-"));
  const v = new Visitas({ dir, log: silencio });
  await v.iniciar();
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
  const t = Date.parse("2026-12-09T18:00:00Z");
  assert.equal(v.contar({ ip: "1.1.1.1", ua, utm_source: "meta", ahora: t }), true);
  v.contar({ ip: "1.1.1.1", ua, ahora: t + 1000 });
  v.contar({ ip: "2.2.2.2", ua, ahora: t + 2000 });
  assert.equal(v.contar({ ip: "3.3.3.3", ua: "facebookexternalhit/1.1", ahora: t }), false);
  assert.equal(v.contar({ ip: "3.3.3.3", ua: "", ahora: t }), false);
  assert.deepEqual(v.dias["2026-12-09"], { vistas: 3, unicas: 2, fuentes: { anuncio: 1, organico: 1 }, links: { "meta|": 1, "|": 1 } });
  await v.parar();
  const otra = new Visitas({ dir, log: silencio });
  await otra.iniciar();
  assert.equal(otra.dias["2026-12-09"].unicas, 2);
});

test("panel de punta a punta: /admin, clave, Brevo simulado, GRUPO en el contacto y visitas", async () => {
  const enviados = [];
  const lista = [{ email: "x", createdAt: "2026-12-09T15:00:00Z", attributes: { CASA: "ahorrador", GRUPO: "ahorrador 1", FUENTE: "anuncio", WEBINAR_DIC_FECHA_REGISTRO: "2026-12-09" } }];
  const leidas = [];
  const fetchFalso = async (u, o = {}) => {
    if (o.method === "POST") { enviados.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
    leidas.push(u);
    return Response.json({ contacts: lista, count: lista.length });
  };
  const token = "t".repeat(32);
  const app = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "45", ADMIN_TOKEN: token,
    WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1" }, { fetchImpl: fetchFalso });
  try {
    const pagina = await fetch(app.url + "/admin/");
    assert.equal(pagina.status, 200);
    const html = await pagina.text();
    assert.match(html, /noindex/);
    assert.match(html, /admin\.js/);
    assert.equal((await fetch(app.url + "/admin", { redirect: "manual" })).headers.get("location"), "/admin/");
    assert.equal((await fetch(app.url + "/api/admin/metricas")).status, 401);
    assert.equal((await fetch(app.url + "/api/admin/metricas", { headers: { authorization: "Bearer " + "x".repeat(32) } })).status, 401);

    // dos visitas de una persona y una de un bot: 1 visitante
    const navegador = { "user-agent": "Mozilla/5.0 (Macintosh)" };
    await fetch(app.url + "/?utm_source=meta", { headers: navegador });
    await fetch(app.url + "/", { headers: navegador });
    await fetch(app.url + "/", { headers: { "user-agent": "Googlebot/2.1" } });

    // el registro lleva su grupo a Brevo
    const r = await (await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, ocupacion: "dependiente", perfil: { invertir: "primero_ordenarme" } }) })).json();
    assert.equal(r.casa, "ahorrador");
    await app.cola.vuelta();
    assert.equal(enviados[0].attributes.CASA, "ahorrador");
    assert.equal(enviados[0].attributes.GRUPO, "ahorrador " + (r.grupo + 1));

    const m = await (await fetch(app.url + "/api/admin/metricas", { headers: { authorization: "Bearer " + token } })).json();
    assert.equal(m.ok, true);
    assert.equal(m.avance.total, 1);
    assert.equal(m.periodo.id, "todo");
    assert.equal(m.periodo.visitantes, 1);
    assert.equal(m.periodo.vistas, 2);
    const hoy = await (await fetch(app.url + "/api/admin/metricas?periodo=hoy", { headers: { authorization: "Bearer " + token } })).json();
    assert.equal(hoy.periodo.id, "hoy");
    assert.equal(hoy.periodo.visitantes, 1);
    assert.equal((await (await fetch(app.url + "/api/admin/metricas?periodo=xx", { headers: { authorization: "Bearer " + token } })).json()).periodo.id, "todo", "un periodo inventado vuelve a «todo»");
    // la pregunta abierta: sin correo, la más nueva primero
    await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo: "b@ejemplo.com", espera: "aprender a invertir" }) });
    assert.equal((await fetch(app.url + "/api/admin/respuestas")).status, 401);
    const resp = await (await fetch(app.url + "/api/admin/respuestas", { headers: { authorization: "Bearer " + token } })).json();
    assert.equal(resp.respuestas[0].respuesta, "aprender a invertir");
    assert.equal(JSON.stringify(resp).includes("@"), false);
    assert.deepEqual(m.grupos.map((g) => g.valor).sort(), ["ahorrador 1", "ahorrador 2", "emprendedor 1", "inversionista 1"], "los grupos salen en el orden de las casas de la config");
    assert.match(leidas[0], /\/contacts\/lists\/45\/contacts\?limit=500&offset=0$/);
    // con caché: no vuelve a Brevo en la siguiente vista
    await fetch(app.url + "/api/admin/metricas", { headers: { authorization: "Bearer " + token } });
    assert.equal(leidas.length, 1);
  } finally { app.cerrar(); }
});

test("producción: robots.txt cierra /admin/ y apunta al sitemap", async () => {
  const app = await levantar({ MODO: "produccion", SITE_URL: "https://x.lakomu.org", BREVO_API_KEY: "k", BREVO_LIST_ID: "1", ADMIN_TOKEN: "x".repeat(24), PRIVACIDAD_APROBADA: "1",
    WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I" }, { ajustarCfg: aprobarTodo });
  try {
    const robots = await (await fetch(app.url + "/robots.txt")).text();
    assert.match(robots, /Disallow: \/admin\//);
    assert.match(robots, /Sitemap: https:\/\/x\.lakomu\.org\/sitemap\.xml/);
    const sm = await fetch(app.url + "/sitemap.xml");
    assert.match(sm.headers.get("content-type"), /xml/);
    const xml = await sm.text();
    assert.match(xml, /<loc>https:\/\/x\.lakomu\.org\/<\/loc>/);
    assert.doesNotMatch(xml, /admin|gracias/);
  } finally { app.cerrar(); }
});

test("panel: los periodos cuentan solo sus días y se comparan con los días de antes", () => {
  const c = (dia, a = {}) => ({ email: "x", createdAt: dia + "T15:00:00Z", attributes: { WEBINAR_DIC_FECHA_REGISTRO: dia, CASA: "ahorrador", GRUPO: "ahorrador 1", ...a } });
  const contactos = [c("2026-12-01"), c("2026-12-03"), c("2026-12-08"), c("2026-12-09", { CASA: "inversionista" }), c("2026-12-10"), c("2026-12-10")];
  const dias = { "2026-12-09": { vistas: 10, unicas: 8, fuentes: {} }, "2026-12-10": { vistas: 30, unicas: 20, fuentes: { organico: 20 } } };
  const cfg = { meta: 100, metaFecha: "2026-12-15", maxPorGrupo: 1024, casas: [{ id: "ahorrador", nombre: "a" }, { id: "inversionista", nombre: "i" }], grupos: { ahorrador: 1 }, preguntas: [], attrFecha: "WEBINAR_DIC_FECHA_REGISTRO", hoy: "2026-12-10" };
  const hoy = resumen(contactos, dias, { ...cfg, periodo: "hoy" });
  assert.deepEqual([hoy.periodo.desde, hoy.periodo.hasta, hoy.periodo.registros, hoy.periodo.visitantes], ["2026-12-10", "2026-12-10", 2, 20]);
  assert.deepEqual([hoy.anterior.desde, hoy.anterior.registros, hoy.anterior.visitantes], ["2026-12-09", 1, 8]);
  assert.equal(hoy.serie.length, 14, "un día: el gráfico muestra los últimos 14 con ese día marcado");
  assert.deepEqual(hoy.serie.filter((s) => s.sel).map((s) => s.dia), ["2026-12-10"]);
  assert.deepEqual(hoy.porCasa.map((x) => [x.valor, x.n]), [["ahorrador", 2]]);
  assert.equal(hoy.grupos[0].n, 6, "los grupos se cuentan desde el inicio");
  assert.equal(hoy.avance.total, 6, "el avance a la meta es desde el inicio");
  const sem = resumen(contactos, dias, { ...cfg, periodo: "7d" });
  assert.deepEqual([sem.periodo.desde, sem.periodo.registros, sem.anterior.desde, sem.anterior.hasta, sem.anterior.registros], ["2026-12-04", 4, "2026-11-27", "2026-12-03", 2]);
  // al ritmo de los últimos 7 días (4 ÷ 7 por día), faltan 5 días para el 15
  assert.equal(sem.avance.proyeccion, Math.round(6 + (4 / 7) * 5));
});

test("panel: acepta una clave corta y bloquea a quien prueba muchas claves", async () => {
  const app = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "45", ADMIN_TOKEN: "corta-2026x" });
  try {
    const pedir = (clave, ip) => fetch(app.url + "/api/admin/respuestas", { headers: { authorization: "Bearer " + clave, "x-forwarded-for": ip } });
    assert.equal((await pedir("corta-2026x", "1.1.1.1")).status, 200);
    for (let i = 0; i < 10; i++) assert.equal((await pedir("otra" + i, "2.2.2.2")).status, 401);
    assert.equal((await pedir("corta-2026x", "2.2.2.2")).status, 429, "después de 10 fallos esa IP espera aunque acierte");
    assert.equal((await pedir("corta-2026x", "1.1.1.1")).status, 200, "las demás IP siguen entrando");
  } finally { await app.cerrar(); }
});

test("/bootcamp/ es la misma landing, conserva las UTM y cuenta la visita", async () => {
  const app = await levantar({});
  try {
    const r = await fetch(app.url + "/bootcamp?utm_source=email&utm_campaign=x", { redirect: "manual" });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get("location"), "/bootcamp/?utm_source=email&utm_campaign=x");
    const [raiz, boot] = await Promise.all([fetch(app.url + "/").then((x) => x.text()), fetch(app.url + "/bootcamp/?utm_source=email", { headers: { "user-agent": "Mozilla/5.0 Safari" } }).then((x) => x.text())]);
    assert.equal(boot, raiz);
  } finally { await app.cerrar(); }
});


test("reunión 9-dic: la kasa la deciden las reglas aprobadas (formulario.casas), va a Brevo como CASA y no se elige desde afuera", async () => {
  const app = await levantar({ WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E1,https://chat.whatsapp.com/E2", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1" });
  try {
    const manda = async (correo, extra) => fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo, ocupacion: "negocio", perfil: { meta: "ingresos" }, ...extra }) });
    const r = [];
    for (let i = 0; i < 3; i++) r.push(await (await manda(`k${i}@ejemplo.com`)).json());
    assert.deepEqual(r.map((x) => [x.kasa, x.casa]), Array(3).fill(["emprendedor", "emprendedor"]));
    assert.deepEqual(r.map((x) => x.grupo), [0, 0, 0], "primero se llena el grupo 1 de su kasa");
    assert.equal((await (await manda("z@ejemplo.com", { kasa: "inversionista", casa: "inversionista" })).json()).kasa, "emprendedor", "no se puede elegir la kasa desde afuera");
  } finally { app.cerrar(); }
  const c = contactoBrevo({ ...base, correo: "a@b.co", utm: {}, perfilAtributos: { CASA: "ahorrador", GRUPO: "ahorrador 1" } }, { attrNombre: "N", attrWhatsapp: "W", attrFechaRegistro: "F", listId: 1 });
  assert.equal(c.attributes.CASA, "ahorrador");
  assert.equal("KASA" in c.attributes, false, "el panel cuenta CASA");
  assert.equal("REGISTRO_COMPLETO" in c.attributes, false, "sin la lista de incompletos, Brevo no tiene ese atributo");
  assert.equal(contactoBrevo({ ...base, correo: "a@b.co", utm: {} }, { attrNombre: "N", attrWhatsapp: "W", attrFechaRegistro: "F", listId: 1, listIdIncompletos: 9 }).attributes.REGISTRO_COMPLETO, true);
});

test("reunión 9-dic: quien abandona después del WhatsApp queda como incompleto, en su propia lista", async () => {
  const llamadas = [];
  const fetchFalso = async (u, o) => { llamadas.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); };
  const app = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "7", BREVO_LIST_ID_INCOMPLETOS: "9" }, { fetchImpl: fetchFalso });
  try {
    const r = await fetch(app.url + "/api/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre: "Ana", correo: "ana@ejemplo.com", whatsapp: "987654321", mayor18: true, ms: 5000 }) });
    assert.equal(r.status, 200);
    await app.cola.vuelta();
    assert.deepEqual(llamadas[0].listIds, [9]);
    assert.equal(llamadas[0].attributes.REGISTRO_COMPLETO, false);
    assert.equal("OCUPACION" in llamadas[0].attributes, false);
    assert.equal((await fetch(app.url + "/api/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre: "Ana", correo: "x", whatsapp: "1" }) })).status, 422);
  } finally { app.cerrar(); }
  // sin BREVO_LIST_ID_INCOMPLETOS (hoy en producción) no se guarda nada antes de terminar
  const llamadas2 = [];
  const apagado = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "7" }, { fetchImpl: async (u, o) => { llamadas2.push(o); return new Response(null, { status: 204 }); } });
  try {
    const r = await fetch(apagado.url + "/api/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre: "Ana", correo: "ana@ejemplo.com", whatsapp: "987654321", mayor18: true, ms: 5000 }) });
    assert.equal(r.status, 200);
    await apagado.cola.vuelta();
    assert.equal(llamadas2.length, 0);
  } finally { apagado.cerrar(); }
});

test("reunión 9-dic (2ª parte): la kasa no se dice antes de tocar el botón; se revela en gracias y a los 10 s va al grupo", async () => {
  const app = await levantar({ WHATSAPP_GRUPOS: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2" });
  try {
    const html = await (await fetch(app.url + "/")).text();
    const final = html.slice(html.indexOf('data-paso="final"'), html.indexOf('id="f-enviar"'));
    assert.match(final, /Pablo ya eligió tu kasa/);
    assert.doesNotMatch(final, /Kasa del/, "el último paso no dice cuál es");
    assert.match(final, /<div class="kv"><video src="\/assets\/video\/rodrigo-kasa\.mp4" poster=/, "el video corto de Rodrigo en el último paso (11-dic)");
    assert.match(html, /id="video"[\s\S]*?<video src="\/assets\/video\/rodrigo-vsl\.mp4"[^>]*muted[^>]*preload="none"/, "el video largo en la landing, sin bajar nada hasta que se vea");
    assert.ok(html.indexOf('id="inicio"') < html.indexOf('id="video"') && html.indexOf('id="video"') < html.indexOf('id="dolor"') && html.indexOf('id="video"') < html.indexOf('id="webinar"'), "es la 2ª sección, justo después de la portada");
    assert.equal((html.match(/class="vsl-lista[\s\S]*?<\/ul>/)[0].match(/<li>/g) || []).length, 3, "la lista de lo práctico bajo el video (15-dic)");
    assert.doesNotMatch(html, /class="vsl-salio/, "sin medios cargados, «dónde ha salido» no se muestra");
    assert.doesNotMatch(html, /La historia de Rodrigo en 2 minutos/);
    assert.match(html, /<p class="sub">La metodología práctica/, "el subtítulo de la portada");
    assert.match(html, /data-cta="hero">Reserva mi asiento gratuito</);
    assert.match(html, /<h2 id="h-lleva">Qué aprenderás<\/h2>/);
    assert.ok(html.indexOf('data-cta="hero"') < html.indexOf('<p class="cuando">'), "la fecha y la hora van debajo del botón");
    assert.match(html, /class="aviso"[^>]*><b>Bootcamp gratuito en vivo<\/b>/, "la franja de arriba");
    assert.match(html, /<span class="ceja">Tres noches en vivo con Rodrigo<\/span>/);
    assert.match(html, /<h2 id="h-vsl">De perder mis ahorros[\s\S]*?<p class="vsl-firma">Rodrigo Solís, fundador de La Komu<\/p>/);
    assert.equal((html.match(/class="apr-lista">[\s\S]*?<\/ol>/)[0].match(/<li>/g) || []).length, 3, "«Qué aprenderás»: un punto por noche");
    assert.match(html, /<section class="rod osc" id="rodrigo"/, "la ficha de Rodrigo va en fondo azul");
    assert.match(html, /<section class="kom cla" id="komunidad" aria-label="La Komu" hidden>\s*<div class="wrap">\s*<\/div>/, "la sección de La Komu, que quedó sin nada, no se muestra");
    assert.equal((html.match(/<a href="#rodrigo">Con Rodrigo<\/a>/g) || []).length, 2, "«Con Rodrigo» (menú y pie) lleva a la ficha");
    const D15 = JSON.parse(html.match(/<script id="datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual(D15.etapas.map((e) => [e.desde, e.cta]), [["2026-12-15T20:00:00-05:00", "Reservar mi lugar para mañana"], ["2026-12-16T00:00:00-05:00", "Reservar mi lugar para hoy"]], "desde la noche 1 invita a la noche 2: «mañana» el martes y «hoy» el miércoles");
    assert.ok(Date.parse(D15.etapas.at(-1).desde) < Date.parse(D15.cierre), "la última etapa empieza antes de que cierre el registro");
    assert.ok(html.indexOf("Fundó La Komu") < html.indexOf("Creó Pablo"), "La Komu (abril 2025) va antes que Pablo (marzo 2026)");
    assert.match(html, /data-movil="\/assets\/video\/rodrigo-vsl-movil\.mp4"/, "la versión liviana para celular");
    for (const f of ["/assets/video/rodrigo-kasa.mp4", "/assets/video/rodrigo-vsl.mp4", "/assets/video/rodrigo-vsl-movil.mp4", "/assets/img/rodrigo-vsl-poster.webp"]) assert.equal((await fetch(app.url + f, { headers: { range: "bytes=0-99" } })).status, 206, f);
    assert.equal((html.match(/class="d-ico"/g) || []).length, 3, "el dolor con dibujitos");
    const g = await (await fetch(app.url + "/gracias/")).text();
    assert.match(g, /id="gk-revela"/);
    assert.match(g, /<span id="g-seg">10<\/span>/);
    const kasas = JSON.parse(g.match(/<script id="g-kasas" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.ok(kasas.every((k) => k.svg.startsWith("<svg") && k.grupo), "cada kasa con su dibujo y su mensaje");
  } finally { app.cerrar(); }
});

test("registro a medias: a las 3 horas le llega un solo correo «te falta un paso», salvo que haya terminado", async () => {
  const { horaLima, cierreRegistro } = await import("../server/recordatorio.mjs");
  let reloj = Date.parse("2026-12-10T14:00:00Z"); // 9 a. m. en Lima
  const llamadas = [];
  const enLista45 = new Set();
  const fetchFalso = async (u, o = {}) => {
    const url = new URL(u);
    llamadas.push({ metodo: o.method || "GET", ruta: url.pathname, cuerpo: o.body ? JSON.parse(o.body) : null });
    if (url.pathname.startsWith("/v3/contacts/") && (o.method || "GET") === "GET") {
      const correo = decodeURIComponent(url.pathname.split("/").pop());
      return new Response(JSON.stringify({ email: correo, listIds: enLista45.has(correo) ? [7, 9] : [9], attributes: { REGISTRO_COMPLETO: enLista45.has(correo) } }), { status: 200 });
    }
    return new Response(JSON.stringify({ messageId: "x" }), { status: 201 });
  };
  const env = { BREVO_API_KEY: "k", BREVO_LIST_ID: "7", BREVO_LIST_ID_INCOMPLETOS: "9", RECORDATORIO_REMITENTE: "rodrigo@usapablo.com", SITE_URL: "https://lakomu.org" };
  const app = await levantar(env, { fetchImpl: fetchFalso, ahora: () => reloj });
  try {
    const lead = (correo, nombre = "Ana Pérez") => fetch(app.url + "/api/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre, correo, whatsapp: "987654321", mayor18: true, ms: 5000 }) });
    await lead("ana@ejemplo.com");
    await lead("ana@ejemplo.com"); // volvió a empezar: no se agenda dos veces
    await lead("beto@ejemplo.com", "Beto");
    await lead("caro@ejemplo.com", "Caro");
    // Caro terminó el registro en la web; Beto terminó desde otro lado (Brevo ya lo tiene en la lista de registrados)
    await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo: "caro@ejemplo.com" }) });
    enLista45.add("beto@ejemplo.com");
    assert.equal(app.recordatorios.estado().pendientes, 2);
    await app.recordatorios.vuelta();
    assert.equal(llamadas.filter((l) => l.ruta === "/v3/smtp/email").length, 0, "antes de las 3 horas no sale nada");
    reloj += 3 * 3600000;
    await app.recordatorios.vuelta();
    const correos = llamadas.filter((l) => l.ruta === "/v3/smtp/email");
    assert.equal(correos.length, 1, "solo a Ana: Beto y Caro ya terminaron");
    const c = correos[0].cuerpo;
    assert.deepEqual(c.to, [{ email: "ana@ejemplo.com", name: "Ana Pérez" }]);
    assert.deepEqual(c.sender, { email: "rodrigo@usapablo.com", name: "Rodrigo de La Komu" });
    assert.match(c.subject, /^Ana, te falta un paso/);
    assert.match(c.htmlContent, /https:\/\/lakomu\.org\/bootcamp\/\?utm_source=email&amp;utm_medium=correo&amp;utm_campaign=bootcamp-dic-2026&amp;utm_content=recordatorio-incompleto/);
    assert.equal(app.recordatorios.estado().pendientes, 0);
    await lead("ana@ejemplo.com");
    reloj += 4 * 3600000;
    await app.recordatorios.vuelta();
    assert.equal(llamadas.filter((l) => l.ruta === "/v3/smtp/email").length, 1, "nunca dos veces a la misma persona");
    const salud = await (await fetch(app.url + "/healthz")).text();
    assert.doesNotMatch(salud, /@/, "healthz no muestra correos");
  } finally { app.cerrar(); }
  // de noche no se escribe y después del cierre del registro ya no se manda nada
  assert.equal(horaLima(Date.parse("2026-12-11T03:00:00Z")), 22);
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  assert.equal(new Date(cierreRegistro(cfg)).toISOString(), "2026-12-16T00:30:00.000Z", "7:30 p. m. del 15 en Lima");
  // sin remitente queda apagado
  const apagado = await levantar({ BREVO_API_KEY: "k", BREVO_LIST_ID: "7", BREVO_LIST_ID_INCOMPLETOS: "9" }, { fetchImpl: fetchFalso });
  try { assert.equal(apagado.recordatorios.activo(), false); } finally { apagado.cerrar(); }
});

test("links cortos: /rodrigo, /komu, /correo… llevan a la landing con sus UTM, conservan lo que traiga el link y no tapan otras rutas", async () => {
  const { destinoCorto } = await import("../server/fuente.mjs");
  assert.equal(destinoCorto("/rodrigo"), "/bootcamp/?utm_campaign=bootcamp-dic-2026&utm_source=instagram&utm_medium=organico&utm_content=bio-rodrigo");
  assert.equal(destinoCorto("/Komu/"), "/bootcamp/?utm_campaign=bootcamp-dic-2026&utm_source=instagram&utm_medium=organico&utm_content=bio-lakomu");
  assert.equal(destinoCorto("/correo"), "/bootcamp/?utm_campaign=bootcamp-dic-2026&utm_source=email&utm_medium=correo&utm_content=invitacion-1");
  assert.equal(destinoCorto("/rodrigo", "?fbclid=abc"), "/bootcamp/?utm_campaign=bootcamp-dic-2026&utm_source=instagram&utm_medium=organico&utm_content=bio-rodrigo&fbclid=abc");
  for (const r of ["/", "/bootcamp/", "/gracias/", "/admin", "/toString", "/__proto__", "/rodrigo/x"]) assert.equal(destinoCorto(r), null, r);
});

test("/grupo/ (correo de bienvenida): «ahorrador 1» va al grupo 1 de su kasa, sin número a uno de su kasa, y lo desconocido a la kasa por defecto", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-g-"));
  const env = { DATA_DIR: dir, WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1,https://chat.whatsapp.com/AH2", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1,https://chat.whatsapp.com/EM2", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1,https://chat.whatsapp.com/IN2" };
  const app = await crearApp(env, { log: silencio, sinWorker: true });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const a = async (r) => { const x = await fetch(base + r, { redirect: "manual" }); assert.equal(x.status, 302, r); assert.equal(x.headers.get("cache-control"), "no-store"); return x.headers.get("location"); };
  try {
    assert.equal(await a("/grupo/ahorrador%201"), "https://chat.whatsapp.com/AH1");
    assert.equal(await a("/grupo/inversionista%202"), "https://chat.whatsapp.com/IN2");
    assert.equal(await a("/grupo/Emprendedor-1"), "https://chat.whatsapp.com/EM1");
    assert.equal(await a("/grupo/emprendedor+2"), "https://chat.whatsapp.com/EM2");
    assert.match(await a("/grupo/inversionista"), /IN[12]$/);
    assert.match(await a("/grupo/inversionista%209"), /IN[12]$/, "un número que no existe no rompe: toca uno de su kasa");
    for (const r of ["/grupo/", "/grupo", "/grupo/cualquiera", "/grupo/%E0%A4%A"]) assert.match(await a(r), /AH[12]$/, r);
  } finally { await app.cerrar?.(); app.server.close(); }
});
