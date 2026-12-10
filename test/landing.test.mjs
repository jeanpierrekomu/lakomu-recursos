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

async function levantar(env, opciones = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-"));
  const app = await crearApp({ DATA_DIR: dir, ...env }, { log: silencio, sinWorker: true, ...opciones });
  await new Promise((ok) => app.server.listen(0, ok));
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
    assert.equal((html.match(/<p class="cupos">cupos limitados<\/p>/g) || []).length, 2, "debajo de los dos contadores");
    assert.doesNotMatch(html, /\d+ cupos/, "sin número de cupos");
    assert.doesNotMatch(html, /\/assets\/fotos\//, "la galería de La Komu pasa a la página oficial");
    assert.doesNotMatch(html, /¿y qué es La Komu\?/);
    assert.doesNotMatch(html, /class="dest"|class="tarjeta"/, "la membresía pasa a la página oficial");
    assert.doesNotMatch(html, /class="ig revela"/, "solo bootcamp: el Instagram va en la landing de La Komu");
    assert.doesNotMatch(html, />la comunidad</, "el menú ya no lleva a «la comunidad»");
    assert.match(html, /<h2 id="h-reg">tu <span class="oro">camino al millón<\/span> empieza el martes 15<\/h2>/);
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
    assert.equal((html.match(/class="c-v"/g) || []).length, 1, "diciembre 2026 empieza martes");
    assert.match(html, /src="\/assets\/img\/rodrigo-jardin\.webp"/);
    assert.match(html, /class="hitos"/);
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

test("producción no muestra fotos sin permiso ni secciones sin aprobar", async () => {
  const env = { MODO: "produccion", SITE_URL: "https://x.lakomu.org", BREVO_API_KEY: "k", BREVO_LIST_ID: "1", WHATSAPP_GRUPO_URL: "https://chat.whatsapp.com/A", ADMIN_TOKEN: "x".repeat(24), PRIVACIDAD_APROBADA: "1", DATA_DIR: os.tmpdir() };
  await assert.rejects(crearApp(env, { log: silencio, sinWorker: true }), /registroFinal\.aprobado[\s\S]*formulario\.kasa\.aprobado/);
});

test("ronda 3: grupos repartidos parejo, el mismo correo no cambia de grupo, sin «otra cosa»", async () => {
  const grupos = ["A1", "A2", "B1", "B2", "C1", "C2"].map((x) => "https://chat.whatsapp.com/" + x);
  const app = await levantar({ WHATSAPP_GRUPOS: grupos.join(",") });
  try {
    const manda = async (correo, extra = {}) => (await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo, ...extra }) })).json();
    const r = [];
    for (let i = 0; i < 7; i++) r.push((await manda(`p${i}@ejemplo.com`)).grupo);
    assert.deepEqual(r, [2, 3, 2, 3, 2, 3, 2], "base es «negocio» → kasa del emprendedor, sus 2 grupos por turno");
    assert.equal((await manda("p1@ejemplo.com", { espera: "algo", marketing: true })).grupo, 3, "el último paso no mueve el reparto");
    assert.equal((await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, ocupacion: "otro" }) })).status, 422);
    const html = await (await fetch(app.url + "/")).text();
    assert.doesNotMatch(html, /otra cosa|prefiero no decirlo|no estoy seguro|saltar"/);
    assert.match(html, /descubre tu kasa/);
    assert.match(html, /<details class="leer"><summary>leer más<\/summary>/);
    assert.match(html, /solo para unirte al grupo privado del bootcamp/);
    assert.match(html, /team@lakomu\.org/);
    const g = await (await fetch(app.url + "/gracias/")).text();
    assert.match(g, /¡felicitaciones/);
    assert.match(g, /id="g-timer"/);
    assert.ok(g.includes(JSON.stringify(grupos)), "los 6 links van a la página de gracias");
  } finally { app.cerrar(); }
});


test("reunión 9-dic: la kasa la asigna el algoritmo, decide el grupo (2 por kasa) y va a Brevo", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  const k = cfg.formulario.kasa;
  assert.equal(asignarKasa("dependiente", { invertir: "primero_ordenarme", meta: "dinero" }, k), "ahorrador");
  assert.equal(asignarKasa("negocio", { meta: "ingresos" }, k), "emprendedor");
  assert.equal(asignarKasa("dependiente", { invertir: "ya", ahorroMes: "mas_2000", experiencia: "bolsa", meta: "bolsa" }, k), "inversionista");
  assert.equal(asignarKasa("dependiente", {}, k), "ahorrador", "empate: la primera");
  const grupos = ["A1", "A2", "B1", "B2", "C1", "C2"].map((x) => "https://chat.whatsapp.com/" + x);
  const app = await levantar({ WHATSAPP_GRUPOS: grupos.join(",") });
  try {
    const manda = async (correo, extra) => fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...base, correo, ocupacion: "negocio", perfil: { meta: "ingresos" }, ...extra }) });
    const r = [];
    for (let i = 0; i < 3; i++) r.push(await (await manda(`k${i}@ejemplo.com`)).json());
    assert.deepEqual(r.map((x) => x.kasa), ["emprendedor", "emprendedor", "emprendedor"]);
    assert.deepEqual(r.map((x) => x.grupo), [2, 3, 2], "los 2 grupos de la kasa del medio");
    assert.equal((await (await manda("z@ejemplo.com", { kasa: "inversionista" })).json()).kasa, "emprendedor", "no se puede elegir la kasa desde afuera");
  } finally { app.cerrar(); }
  const c = contactoBrevo({ ...base, correo: "a@b.co", utm: {}, kasa: "ahorrador", kasaAtributo: "KASA" }, { attrNombre: "N", attrWhatsapp: "W", attrFechaRegistro: "F", listId: 1 });
  assert.equal(c.attributes.KASA, "ahorrador");
  assert.equal(c.attributes.REGISTRO_COMPLETO, true);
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
});

test("reunión 9-dic (2ª parte): la kasa no se dice antes de tocar el botón; se revela en gracias y a los 10 s va al grupo", async () => {
  const app = await levantar({ WHATSAPP_GRUPOS: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2" });
  try {
    const html = await (await fetch(app.url + "/")).text();
    const final = html.slice(html.indexOf('data-paso="final"'), html.indexOf('id="f-enviar"'));
    assert.match(final, /Pablo ya eligió tu kasa/);
    assert.doesNotMatch(final, /Kasa del/, "el último paso no dice cuál es");
    assert.match(final, /class="kv kv-vacio"/, "espacio del video horizontal en revisión");
    assert.equal((html.match(/class="d-ico"/g) || []).length, 3, "el dolor con dibujitos");
    const g = await (await fetch(app.url + "/gracias/")).text();
    assert.match(g, /id="gk-revela"/);
    assert.match(g, /<span id="g-seg">10<\/span>/);
    const kasas = JSON.parse(g.match(/<script id="g-kasas" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.ok(kasas.every((k) => k.svg.startsWith("<svg") && k.grupo), "cada kasa con su dibujo y su mensaje");
  } finally { app.cerrar(); }
});
