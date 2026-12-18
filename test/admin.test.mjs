// Pruebas del panel /admin: números, Brevo, visitas y seguridad. Todo con Brevo simulado; las claves son inventadas.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";
import { resumen, diaLima, Visitas, contactosDeLista, rangoPeriodo, fichas } from "../server/metricas.mjs";
import zlib from "node:zlib";
import { calcularFuente, limpiarUtm, claveLink, textoLink } from "../server/fuente.mjs";

const silencio = { log() {}, warn() {}, error() {} };
const TOKEN = "clave-de-prueba-123";
const GRUPOS = { WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1" };

// las pruebas corren «antes del bootcamp» (10-dic): el registro cerró el 16-dic y, con el reloj real, el formulario ya solo pide la llamada 1 a 1
const T0 = Date.now(), enFecha = () => Date.parse("2026-12-10T12:00:00-05:00") + (Date.now() - T0);
async function levantar(env, opciones = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-adm-"));
  const app = await crearApp({ DATA_DIR: dir, BREVO_API_KEY: "k", BREVO_LIST_ID: "45", ADMIN_TOKEN: TOKEN, ...GRUPOS, ...env }, { log: silencio, sinWorker: true, ahora: enFecha, ...opciones });
  // 127.0.0.1 y no el comodín: en macOS otro programa puede tomar 127.0.0.1:<mismo puerto> mientras la prueba escucha en «::», y entonces las peticiones a 127.0.0.1 le llegan a él (404 «not found»)
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  // unref: si una prueba falla a medias y no llega a cerrar el servidor, el proceso de la prueba igual termina (falla, no se cuelga)
  app.server.unref();
  return { ...app, url: `http://127.0.0.1:${app.server.address().port}`, dir };
}
const conClave = (t = TOKEN, extra = {}) => ({ headers: { authorization: "Bearer " + t, ...extra } });

const CASAS = [{ id: "ahorrador", nombre: "casa del ahorrador" }, { id: "emprendedor", nombre: "casa del emprendedor" }, { id: "inversionista", nombre: "casa del inversionista" }];
const CFG = { meta: 10000, maxPorGrupo: 1024, casas: CASAS, grupos: { ahorrador: 2, emprendedor: 2, inversionista: 2 }, preguntas: [], attrFecha: "FECHA", hoy: "2026-12-10" };
const contacto = (n, attrs = {}, createdAt = "2026-12-09T15:00:00Z") => ({ id: n, email: `p${n}@ejemplo.com`, createdAt, attributes: attrs });

// ---------- números ----------

test("día en Lima: 4:59 p. m. y 7:59 p. m. del 9 son del 9; medianoche de Lima es del 10; fecha ilegible no rompe", () => {
  assert.equal(diaLima("2026-12-10T04:59:59Z"), "2026-12-09"); // 11:59:59 p. m. en Lima
  assert.equal(diaLima("2026-12-10T05:00:00Z"), "2026-12-10"); // 12:00 a. m. en Lima
  assert.equal(diaLima("2026-12-09T05:00:00Z"), "2026-12-09");
  assert.equal(diaLima("no es una fecha"), "");
  assert.equal(diaLima(NaN), "");
});

test("resumen: contactos sin fecha ni createdAt no tumban el panel y cuentan en «todo»", () => {
  const sinNada = { id: 1, email: "a@b.co" }; // sin attributes ni createdAt
  const raro = { id: 2, email: "c@d.co", createdAt: "ayer", attributes: { FECHA: "cualquier cosa" } };
  const bien = contacto(3, { FECHA: "2026-12-10" });
  const r = resumen([sinNada, raro, bien], {}, CFG);
  assert.equal(r.avance.total, 3);
  assert.equal(r.periodo.registros, 3, "«todo» cuenta a todos, también los de fecha ilegible");
  assert.equal(resumen([sinNada, raro, bien], {}, { ...CFG, periodo: "hoy" }).periodo.registros, 1);
});

test("resumen: periodos hoy/ayer/7d/30d, vacíos y sin división entre cero", () => {
  assert.deepEqual(rangoPeriodo("7d", "2026-12-10"), { id: "7d", desde: "2026-12-04", hasta: "2026-12-10" });
  assert.deepEqual(rangoPeriodo("ayer", "2026-12-01"), { id: "ayer", desde: "2026-11-30", hasta: "2026-11-30" });
  assert.deepEqual(rangoPeriodo("30d", "2026-12-10"), { id: "30d", desde: "2026-11-11", hasta: "2026-12-10" });
  for (const periodo of ["hoy", "ayer", "7d", "30d", "todo"]) {
    const r = resumen([], {}, { ...CFG, periodo });
    assert.equal(r.periodo.registros, 0);
    assert.equal(r.periodo.conversion, null, "sin visitas no hay conversión (no NaN ni Infinity)");
    assert.ok(r.serie.length >= 1);
    assert.ok(JSON.stringify(r).indexOf("NaN") < 0 && JSON.stringify(r).indexOf("null") >= 0);
  }
});

test("resumen: la conversión no se infla con registros de antes de que existiera el contador de visitas", () => {
  // 100 se registraron el 8 (sin contador). El contador empezó el 9: 10 visitantes y 5 registros.
  const contactos = [...Array.from({ length: 100 }, (_, i) => contacto(i, { FECHA: "2026-12-08", FUENTE: "organico" })), ...Array.from({ length: 5 }, (_, i) => contacto(200 + i, { FECHA: "2026-12-09", FUENTE: "organico" }))];
  const dias = { "2026-12-09": { vistas: 12, unicas: 10, fuentes: { organico: 10 } } };
  const r = resumen(contactos, dias, CFG);
  assert.equal(r.periodo.registros, 105);
  assert.equal(r.periodo.conversion, 0.5, "5 registros de 10 visitantes, no 105 de 10");
  assert.equal(r.porFuente.find((f) => f.valor === "organico").conversion, 0.5);
  assert.equal(r.avance.total, 105);
});

test("resumen: casi lleno desde el 90 % se decide con n y max; registrados sin GRUPO quedan aparte", () => {
  const g = (n, grupo) => Array.from({ length: n }, (_, i) => contacto(grupo + i, { CASA: "ahorrador", GRUPO: grupo, FECHA: "2026-12-09" }));
  const r = resumen([...g(922, "ahorrador 1"), ...g(10, "ahorrador 2"), contacto(9999, { CASA: "ahorrador" })], {}, CFG);
  const a1 = r.grupos.find((x) => x.valor === "ahorrador 1");
  assert.equal(a1.n, 922); assert.equal(a1.max, 1024);
  assert.ok(a1.n >= a1.max * 0.9, "922 de 1024 ya es «casi lleno» (>= 921,6)");
  assert.equal(r.grupos.find((x) => x.valor === "ahorrador 2").n, 10);
  const sin = r.grupos.find((x) => x.casa === null);
  assert.equal(sin.n, 1);
  assert.match(sin.texto, /sin grupo/);
});

test("resumen: UTM con mayúsculas, espacios y valores raros se agrupan sin romper nada", () => {
  const cs = [{ UTM_SOURCE: "Meta" }, { UTM_SOURCE: "meta" }, { UTM_SOURCE: " META " }, { UTM_SOURCE: "campaign.name" }, { UTM_SOURCE: "x".repeat(100) }].map((a, i) => contacto(i, { ...a, FECHA: "2026-12-09" }));
  const r = resumen(cs, {}, CFG);
  assert.equal(r.utmSource.find((x) => x.valor === "meta").n, 3);
  // el texto vuelve tal cual (sin HTML): admin.js lo escapa al dibujar
  const xss = resumen([contacto(1, { UTM_CONTENT: '<img src=x onerror=alert(1)>', FECHA: "2026-12-09" })], {}, CFG);
  assert.equal(xss.utmContent[0].valor, "<img src=x onerror=alert(1)>");
});

test("fuente: mayúsculas, espacios, {{sin reemplazar}} y acentos de Meta", () => {
  assert.equal(calcularFuente({ utm_source: "META " }), "anuncio");
  assert.equal(calcularFuente({ utm_source: "Email" }), "correo");
  assert.equal(calcularFuente({ utm_source: "{{campaign.name}}" }), "organico");
  assert.equal(calcularFuente({ utm_source: "instagram" }), "organico");
  assert.equal(calcularFuente({ utm_source: "manychat", utm_content: "kw-millon" }), "manychat");
  assert.equal(limpiarUtm("Bootcamp Dic – Camión"), "Bootcamp Dic  Camión", "los acentos de los nombres de campaña de Meta se conservan");
  assert.equal(limpiarUtm("a<script>alert(1)</script>b"), "ascriptalert1scriptb");
  assert.equal(limpiarUtm("x".repeat(500)).length, 100);
});

// ---------- Brevo ----------

function brevoFalso(total, { duplicarAlCorrer = false } = {}) {
  const todos = Array.from({ length: total }, (_, i) => contacto(i + 1, { CASA: ["ahorrador", "emprendedor", "inversionista"][i % 3], GRUPO: `ahorrador ${(i % 2) + 1}`, FUENTE: i % 4 ? "organico" : "anuncio", FECHA: "2026-12-09" }));
  const llamadas = [];
  const impl = async (u, o = {}) => {
    llamadas.push(u);
    const m = String(u).match(/contacts\/lists\/(\d+)\/contacts\?limit=(\d+)&offset=(\d+)/);
    if (!m) return Response.json({ totalSubscribers: 42 });
    let off = Number(m[3]);
    if (duplicarAlCorrer && off > 0) off -= 1; // entró un registro mientras se leía: Brevo corrió la página
    return Response.json({ contacts: todos.slice(off, off + Math.min(500, Number(m[2]))), count: total });
  };
  return { impl, llamadas, todos };
}

test("Brevo: 10.000 contactos se leen en 20 peticiones y el resumen sale rápido", async () => {
  const b = brevoFalso(10000);
  const lista = await contactosDeLista({ apiUrl: "https://x/v3", apiKey: "k", listId: 45 }, b.impl);
  assert.equal(lista.length, 10000);
  assert.equal(b.llamadas.length, 20);
  const t = performance.now();
  const r = resumen(lista, {}, CFG);
  assert.ok(performance.now() - t < 500, "resumen de 10.000 en menos de medio segundo");
  assert.equal(r.avance.total, 10000);
});

test("Brevo: un tamaño múltiplo de 500 no pide de más, y si entra un registro a media lectura no se cuenta doble", async () => {
  const exacto = brevoFalso(1000);
  assert.equal((await contactosDeLista({ apiUrl: "https://x/v3", apiKey: "k", listId: 45 }, exacto.impl)).length, 1000);
  assert.equal(exacto.llamadas.length, 2, "con `count` no hace falta una tercera página vacía");
  const corrida = brevoFalso(1300, { duplicarAlCorrer: true });
  const lista = await contactosDeLista({ apiUrl: "https://x/v3", apiKey: "k", listId: 45 }, corrida.impl);
  assert.equal(new Set(lista.map((c) => c.id)).size, lista.length, "sin repetidos");
});

test("Brevo: un error a mitad de la lista falla en vez de dar números a medias", async () => {
  let n = 0;
  const impl = async () => (++n === 3 ? new Response("{}", { status: 429 }) : Response.json({ contacts: Array.from({ length: 500 }, (_, i) => contacto(n * 1000 + i)), count: 5000 }));
  await assert.rejects(contactosDeLista({ apiUrl: "https://x/v3", apiKey: "k", listId: 45 }, impl), /429/);
});

test("API del panel: peticiones simultáneas comparten una sola lectura de Brevo; si Brevo cae, se muestra lo último con aviso", async () => {
  const b = brevoFalso(1200);
  let caer = false;
  const impl = async (u, o) => { if (caer) return new Response("{}", { status: 503 }); await new Promise((r) => setTimeout(r, 30)); return b.impl(u, o); };
  const app = await levantar({ METRICAS_CACHE_SEG: "0" }, { fetchImpl: impl });
  try {
    const cinco = await Promise.all(Array.from({ length: 5 }, () => fetch(app.url + "/api/admin/metricas", conClave()).then((r) => r.json())));
    assert.ok(cinco.every((m) => m.ok && m.avance.total === 1200));
    assert.equal(b.llamadas.filter((u) => /\/contacts\?/.test(u)).length, 3, "5 pedidos a la vez = una sola lectura (3 páginas)");
    caer = true;
    const m = await (await fetch(app.url + "/api/admin/metricas", conClave())).json();
    assert.equal(m.ok, true);
    assert.equal(m.avance.total, 1200);
    assert.match(m.aviso, /última lectura/);
  } finally { app.cerrar(); }
});

test("API del panel: sin lectura previa y con Brevo caído responde 502 claro, no se cuelga", async () => {
  const app = await levantar({}, { fetchImpl: async () => new Response("{}", { status: 500 }) });
  try {
    const r = await fetch(app.url + "/api/admin/metricas", conClave());
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /Brevo respondió 500/);
  } finally { app.cerrar(); }
});

test("los incompletos NO entran en registrados; el panel muestra cuántos dejaron datos y cuántos correos van", async () => {
  const pedidas = [];
  const impl = async (u) => {
    pedidas.push(String(u));
    if (/lists\/45\/contacts/.test(u)) return Response.json({ contacts: [contacto(1, { CASA: "ahorrador", FECHA: "2026-12-09", REGISTRO_COMPLETO: true })], count: 1 });
    if (/lists\/46$/.test(u)) return Response.json({ totalSubscribers: 7 });
    return new Response("{}", { status: 404 });
  };
  // fecha fija: los recordatorios dejan de agendarse el 15-dic a las 7:30 p. m., y con el reloj de verdad esta prueba fallaba desde esa hora
  const app = await levantar({ BREVO_LIST_ID_INCOMPLETOS: "46", RECORDATORIO_REMITENTE: "rodrigo@ejemplo.com" }, { fetchImpl: impl, ahora: () => Date.parse("2026-12-10T15:00:00-05:00") });
  try {
    await app.recordatorios.agendar("a@ejemplo.com", "Ana");
    const m = await (await fetch(app.url + "/api/admin/metricas", conClave())).json();
    assert.equal(m.avance.total, 1, "solo la lista principal cuenta como registrados");
    assert.deepEqual(m.incompletos, { activo: true, dejaronDatos: 7, correoActivo: true, pendientes: 1, correosEnviados: 0 });
    assert.ok(!pedidas.some((u) => /lists\/46\/contacts/.test(u)), "nunca se leen los contactos de la lista de incompletos");
    assert.equal(JSON.stringify(m).includes("@"), false);
  } finally { app.cerrar(); }
  const sin = await levantar({}, { fetchImpl: impl });
  try {
    assert.deepEqual((await (await fetch(sin.url + "/api/admin/metricas", conClave())).json()).incompletos, { activo: false });
  } finally { sin.cerrar(); }
});

test("API del panel: métricas nunca devuelve correos ni nombres; respuestas sí (emparejamiento de Rodrigo, 18-dic); todo va con no-store", async () => {
  const impl = async () => Response.json({ contacts: [{ id: 1, email: "ana@ejemplo.com", createdAt: "2026-12-09T15:00:00Z", attributes: { NOMBRE: "Ana Quispe", FIRSTNAME: "Ana", WHATSAPP: "+51987654321", CASA: "ahorrador", GRUPO: "ahorrador 1", FECHA: "2026-12-09" } }], count: 1 });
  const app = await levantar({}, { fetchImpl: impl });
  try {
    await fs.writeFile(app.cola.respuestas, JSON.stringify({ fecha: "2026-12-09", ocupacion: "negocio", fuente: "anuncio", respuesta: "ordenarme" }) + "\n");
    for (const ruta of ["/api/admin/metricas", "/api/admin/metricas?periodo=hoy"]) {
      const r = await fetch(app.url + ruta, conClave());
      const txt = await r.text();
      assert.equal(r.status, 200, ruta);
      assert.equal(r.headers.get("cache-control"), "no-store", ruta);
      assert.doesNotMatch(txt, /ana@ejemplo|Quispe|987654321|"Ana"/, ruta);
    }
    // Respuestas ahora devuelven nombre y correo del registrado emparejado (pedido de Rodrigo, 18-dic)
    for (const ruta of ["/api/admin/respuestas", "/api/admin/respuestas.csv"]) {
      const r = await fetch(app.url + ruta, conClave());
      const txt = await r.text();
      assert.equal(r.status, 200, ruta);
      assert.equal(r.headers.get("cache-control"), "no-store", ruta);
      assert.match(txt, /Ana/, ruta + ": nombre emparejado");
      assert.match(txt, /ana@ejemplo/, ruta + ": correo emparejado");
      assert.doesNotMatch(txt, /987654321/, ruta + ": el WhatsApp no sale");
    }
    assert.equal((await fetch(app.url + "/api/admin/metricas")).headers.get("cache-control"), "no-store", "también el 401");
  } finally { app.cerrar(); }
});

// ---------- registrados (el CRM del panel) ----------

test("fichas: nombre (con apellido), correo en minúsculas, WhatsApp, kasa y UTM; del más nuevo al más viejo; «aparte» se salta", () => {
  const lista = fichas([
    { id: 1, email: "Ana@Ejemplo.com", modifiedAt: "2026-12-09T20:00:00Z", attributes: { FIRSTNAME: "Ana", LASTNAME: "Quispe", WHATSAPP: "+51 987 654 321", CASA: "ahorrador", GRUPO: "ahorrador 2", FUENTE: "anuncio", UTM_SOURCE: "Meta", UTM_CAMPAIGN: "bootcamp", UTM_CONTENT: "reel-1", OCUPACION: "negocio", MARKETING_OK: true, FECHA: "2026-12-09" } },
    { id: 2, email: "beto@ejemplo.com", modifiedAt: "2026-12-10T15:00:00Z", attributes: { FIRSTNAME: "Beto", FECHA: "2026-12-10" } },
    { id: 3, email: "cata@ejemplo.com", modifiedAt: "2026-12-09T23:00:00Z", attributes: { FIRSTNAME: "Cata", FECHA: "2026-12-09" } },
    { id: 4, email: "fuera@ejemplo.com" },
  ], { attrNombre: "FIRSTNAME", attrWhatsapp: "WHATSAPP", attrFecha: "FECHA", aparte: new Set(["fuera@ejemplo.com"]) });
  assert.deepEqual(lista.map((x) => x.n), ["Beto", "Cata", "Ana Quispe"]);
  const ana = lista[2];
  assert.deepEqual(ana, { d: "2026-12-09", t: "2026-12-09T20:00:00Z", n: "Ana Quispe", e: "ana@ejemplo.com", w: "+51 987 654 321", k: "ahorrador", g: "ahorrador 2", f: "anuncio", o: "negocio", us: "meta", uca: "bootcamp", uc: "reel-1", m: true });
  // sin fecha de registro (los a medias): el día sale de modifiedAt en Lima
  assert.equal(fichas([{ email: "x@y.co", modifiedAt: "2026-12-10T03:00:00Z", attributes: {} }], {})[0].d, "2026-12-09");
  assert.deepEqual(fichas(null), []);
});

test("fichas (11-dic): trae lo que contestó en cada pregunta del registro, solo las que contestó", () => {
  const preguntas = [{ id: "emprender", atributo: "QUIERE_EMPRENDER" }, { id: "invertir", atributo: "INVERTIR_AHORA" }, { id: "dolor", atributo: "DOLOR_PLATA" }];
  const [x] = fichas([{ email: "a@b.co", attributes: { OCUPACION: "dependiente", QUIERE_EMPRENDER: "idea", INVERTIR_AHORA: "ya" } }], { preguntas });
  assert.deepEqual(x.r, { emprender: "idea", invertir: "ya" });
  assert.equal("r" in fichas([{ email: "c@d.co", attributes: {} }], { preguntas })[0], false, "sin respuestas no hay r");
});

test("API registrados (18-dic): quien pidió su llamada 1 a 1 sale marcado; el que no estuvo en el bootcamp va primero, como nuevo, y no entra en las métricas", async () => {
  const impl = async (u) => {
    if (/lists\/45\/contacts/.test(u)) return Response.json({ contacts: [
      { id: 1, email: "ana@ejemplo.com", createdAt: "2026-12-09T15:00:00Z", attributes: { FIRSTNAME: "Ana", CASA: "ahorrador", GRUPO: "ahorrador 1", WEBINAR_DIC_FECHA_REGISTRO: "2026-12-09", ORIGEN: "bootcamp" } },
      { id: 2, email: "beto@ejemplo.com", createdAt: "2026-12-10T15:00:00Z", attributes: { FIRSTNAME: "Beto", CASA: "inversionista", WEBINAR_DIC_FECHA_REGISTRO: "2026-12-10", LLAMADA: true, LLAMADA_FECHA: "2026-12-18" } },
    ], count: 2 });
    if (/lists\/52\/contacts/.test(u)) return Response.json({ contacts: [
      { id: 2, email: "beto@ejemplo.com", createdAt: "2026-12-10T15:00:00Z", attributes: { FIRSTNAME: "Beto", LLAMADA: true, LLAMADA_FECHA: "2026-12-18" } },
      { id: 3, email: "caro@ejemplo.com", createdAt: "2026-12-18T16:00:00Z", attributes: { FIRSTNAME: "Caro", WHATSAPP: "+51911222333", CASA: "emprendedor", LLAMADA: true, LLAMADA_FECHA: "2026-12-18", LLAMADA_TEMA: "Salir de deudas" } },
    ], count: 2 });
    return new Response("{}", { status: 404 });
  };
  const app = await levantar({ BREVO_LIST_ID_LLAMADAS: "52", BREVO_ATTR_NOMBRE: "FIRSTNAME" }, { fetchImpl: impl });
  try {
    const j = await (await fetch(app.url + "/api/admin/registrados", conClave())).json();
    assert.deepEqual(j.registrados.map((x) => [x.e, x.ll || "", !!x.nb, x.d]), [
      ["caro@ejemplo.com", "2026-12-18", true, "2026-12-18"],
      ["beto@ejemplo.com", "2026-12-18", false, "2026-12-10"],
      ["ana@ejemplo.com", "", false, "2026-12-09"],
    ]);
    const m = await (await fetch(app.url + "/api/admin/metricas", conClave())).json();
    assert.deepEqual(j.registrados.map((x) => x.lt || ""), ["Salir de deudas", "", ""], "lo que quiere resolver en su llamada viene con la persona");
    assert.equal(m.avance.total, 2, "las métricas del bootcamp siguen contando solo su lista");
  } finally { app.server.close(); }
});

test("API registrados: pide la clave, trae nombre y WhatsApp, «a medias» sin los que ya terminaron, comprimido y no-store", async () => {
  const pedidas = [];
  const impl = async (u) => {
    pedidas.push(String(u));
    if (/lists\/45\/contacts/.test(u)) return Response.json({ contacts: [{ id: 1, email: "ana@ejemplo.com", createdAt: "2026-12-09T15:00:00Z", attributes: { FIRSTNAME: "Ana", WHATSAPP: "+51987654321", CASA: "ahorrador", GRUPO: "ahorrador 1", WEBINAR_DIC_FECHA_REGISTRO: "2026-12-09" } }], count: 1 });
    if (/lists\/46\/contacts/.test(u)) return Response.json({ contacts: [
      { id: 1, email: "ana@ejemplo.com", modifiedAt: "2026-12-09T15:00:00Z", attributes: { FIRSTNAME: "Ana" } },
      { id: 2, email: "luis@ejemplo.com", modifiedAt: "2026-12-09T16:00:00Z", attributes: { FIRSTNAME: "Luis", WHATSAPP: "+51911222333", REGISTRO_COMPLETO: false } },
    ], count: 2 });
    if (/lists\/46$/.test(u)) return Response.json({ totalSubscribers: 2 });
    return new Response("{}", { status: 404 });
  };
  const app = await levantar({ BREVO_LIST_ID_INCOMPLETOS: "46", BREVO_ATTR_NOMBRE: "FIRSTNAME" }, { fetchImpl: impl });
  try {
    const sin = await fetch(app.url + "/api/admin/registrados");
    assert.equal(sin.status, 401);
    assert.equal(sin.headers.get("cache-control"), "no-store");
    assert.equal((await fetch(app.url + "/api/admin/registrados", conClave("otra-clave-123"))).status, 401);

    const r = await fetch(app.url + "/api/admin/registrados", conClave());
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const j = await r.json();
    assert.equal(j.registrados.length, 1);
    assert.equal(j.registrados[0].n, "Ana");
    // CRM: con los registrados llegan los puntos para calificar a cada lead, sin las notas de la config
    assert.equal(j.calificacion.ocupacion.negocio, 3);
    assert.ok(j.calificacion.a > j.calificacion.b && !("_nota" in j.calificacion));
    assert.equal(j.registrados[0].w, "+51987654321");
    assert.equal(j.registrados[0].g, "ahorrador 1");
    assert.deepEqual(j.aMedias.map((x) => x.n), ["Luis"], "Ana ya terminó: no sale en a medias");
    // 11-dic: el panel recibe las preguntas (con sus opciones) y la regla de las kasas para mostrar el recorrido y el porqué
    assert.ok(j.preguntas.some((q) => q.id === "emprender" && q.opciones.some((o) => o[0] === "idea")));
    assert.deepEqual(j.reglas.lista.map((c) => c.id), ["emprendedor", "inversionista", "ahorrador"]);
    assert.equal(j.reglas.porDefecto, "ahorrador");

    // con gzip (lo que pide el navegador) llega comprimido y se lee igual
    const crudo = await new Promise((ok, mal) => {
      import("node:http").then(({ default: http }) => http.get(app.url + "/api/admin/registrados", { headers: { authorization: "Bearer " + TOKEN, "accept-encoding": "gzip" } }, (res) => {
        const partes = []; res.on("data", (d) => partes.push(d)); res.on("end", () => ok({ h: res.headers, b: Buffer.concat(partes) }));
      }).on("error", mal));
    });
    assert.equal(crudo.h["content-encoding"], "gzip");
    assert.equal(JSON.parse(zlib.gunzipSync(crudo.b)).registrados[0].e, "ana@ejemplo.com");

    // las métricas siguen sin datos personales y sin leer los contactos de la lista 46
    const antes = pedidas.length;
    const m = await (await fetch(app.url + "/api/admin/metricas", conClave())).text();
    assert.doesNotMatch(m, /ana@ejemplo|987654321|Luis/);
    assert.ok(!pedidas.slice(antes).some((u) => /lists\/46\/contacts/.test(u)));
  } finally { app.cerrar(); }

  const solo45 = await levantar({}, { fetchImpl: impl });
  try {
    assert.equal((await (await fetch(solo45.url + "/api/admin/registrados", conClave())).json()).aMedias, null, "sin lista de incompletos no hay pestaña «a medias»");
  } finally { solo45.cerrar(); }
});

// ---------- visitas ----------

test("visitas: bots nuevos (Meta, Google, librerías) no cuentan; personas con navegador de Instagram sí", () => {
  const v = new Visitas({ dir: os.tmpdir(), log: silencio });
  const t = Date.parse("2026-12-10T15:00:00Z");
  for (const ua of ["meta-externalads/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)", "facebookexternalhit/1.1", "Mozilla/5.0 (compatible; Google-InspectionTool/1.0)", "axios/1.6.0", "Java/17.0.1", "Mozilla/5.0 AppleWebKit HeadlessChrome/120"]) {
    assert.equal(v.contar({ ip: "9.9.9.9", ua, ahora: t }), false, ua);
  }
  assert.equal(v.contar({ ip: "1.1.1.1", ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148 Instagram 350.0 (iPhone14,5)", ahora: t }), true);
});

test("visitas: el día cambia a medianoche de Lima, no de UTC", () => {
  const v = new Visitas({ dir: os.tmpdir(), log: silencio });
  const ua = "Mozilla/5.0 Safari";
  v.contar({ ip: "1.1.1.1", ua, ahora: Date.parse("2026-12-10T04:59:00Z") }); // 11:59 p. m. del 9
  v.contar({ ip: "1.1.1.1", ua, ahora: Date.parse("2026-12-10T05:01:00Z") }); // 12:01 a. m. del 10
  assert.equal(v.dias["2026-12-09"].unicas, 1);
  assert.equal(v.dias["2026-12-10"].unicas, 1, "la misma persona es una visita única en cada día");
  clearTimeout(v.pendiente);
});

test("visitas: archivo corrupto o con forma rara arranca en cero; dos guardados a la vez no se pisan", async () => {
  for (const contenido of ["{no es json", "null", '{"dias":[1,2]}', '"hola"', ""]) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-vis-"));
    await fs.writeFile(path.join(dir, "visitas.json"), contenido);
    const v = new Visitas({ dir, log: silencio });
    await v.iniciar();
    assert.deepEqual(v.dias, {}, JSON.stringify(contenido));
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-vis-"));
  const v = new Visitas({ dir, log: silencio });
  await v.iniciar();
  v.contar({ ip: "1.1.1.1", ua: "Mozilla/5.0", ahora: Date.parse("2026-12-10T15:00:00Z") });
  clearTimeout(v.pendiente); v.pendiente = null;
  await Promise.all([v.guardar(), v.guardar(), v.guardar()]);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "visitas.json"), "utf8")).dias["2026-12-10"].vistas, 1);
});

test("visitas: /bootcamp/ y / cuentan; HEAD y otras rutas no", async () => {
  const app = await levantar({}, { fetchImpl: async () => Response.json({ contacts: [], count: 0 }) });
  try {
    const ua = { "user-agent": "Mozilla/5.0 Safari" };
    await fetch(app.url + "/", { headers: ua });
    await fetch(app.url + "/bootcamp/", { headers: { ...ua, "x-forwarded-for": "5.5.5.5" } });
    await fetch(app.url + "/bootcamp/", { method: "HEAD", headers: ua });
    await fetch(app.url + "/privacidad/", { headers: ua });
    await fetch(app.url + "/assets/js/admin.js", { headers: ua });
    const d = Object.values(app.visitas.dias)[0];
    assert.equal(d.vistas, 2);
  } finally { app.cerrar(); }
});

// ---------- seguridad ----------

test("seguridad: inventar x-forwarded-for no salta el bloqueo de 10 intentos", async () => {
  const app = await levantar({});
  try {
    const pedir = (clave, xf) => fetch(app.url + "/api/admin/respuestas", conClave(clave, { "x-forwarded-for": xf }));
    // el proxy agrega la IP real al final; quien llama escribe lo que quiera al principio
    for (let i = 0; i < 10; i++) assert.equal((await pedir("mala" + i, `10.0.0.${i}, 8.8.8.8`)).status, 401);
    assert.equal((await pedir("mala-otra", "10.0.0.99, 8.8.8.8")).status, 429, "es la misma IP real aunque cambie el principio");
    assert.equal((await pedir(TOKEN, "10.0.0.50, 8.8.8.8")).status, 429);
    assert.equal((await pedir(TOKEN, "7.7.7.7")).status, 200, "otra IP real sí entra");
  } finally { app.cerrar(); }
});

test("seguridad: nadie puede bloquear a otra IP escribiendo su dirección en x-forwarded-for", async () => {
  const app = await levantar({});
  try {
    for (let i = 0; i < 12; i++) await fetch(app.url + "/api/admin/respuestas", conClave("mala" + i, { "x-forwarded-for": "6.6.6.6, 9.9.9.9" }));
    const dueno = await fetch(app.url + "/api/admin/respuestas", conClave(TOKEN, { "x-forwarded-for": "6.6.6.6" }));
    assert.equal(dueno.status, 200, "6.6.6.6 es otra persona: el atacante era 9.9.9.9");
  } finally { app.cerrar(); }
});

test("seguridad: con PROXY_SALTOS=2 la IP es la penúltima (Cloudflare + Traefik)", async () => {
  const app = await levantar({ PROXY_SALTOS: "2" });
  try {
    for (let i = 0; i < 10; i++) await fetch(app.url + "/api/admin/respuestas", conClave("mala" + i, { "x-forwarded-for": "4.4.4.4, 172.70.0.1" }));
    assert.equal((await fetch(app.url + "/api/admin/respuestas", conClave(TOKEN, { "x-forwarded-for": "4.4.4.4, 172.70.0.1" }))).status, 429);
    assert.equal((await fetch(app.url + "/api/admin/respuestas", conClave(TOKEN, { "x-forwarded-for": "3.3.3.3, 172.70.0.1" }))).status, 200, "otro cliente detrás del mismo Cloudflare");
  } finally { app.cerrar(); }
});

test("seguridad: una clave con tildes o emojis da 401 (y cuenta como fallo), no un error 500", async () => {
  const app = await levantar({ ADMIN_TOKEN: "abcdefgh1234" }); // 12 caracteres
  try {
    // 12 caracteres, pero «é» ocupa 2 bytes en UTF-8: con la comparación anterior esto lanzaba RangeError (500) sin contar el fallo
    assert.equal((await fetch(app.url + "/api/admin/respuestas", conClave("abcdefgh123é"))).status, 401);
    assert.equal((await fetch(app.url + "/api/admin/respuestas", conClave("abcdefgh1234"))).status, 200);
  } finally { app.cerrar(); }
});

test("CSV: una respuesta que empieza con = + - @ no se abre como fórmula, una línea dañada no rompe la descarga, y el CSV trae nombre y correo", async () => {
  const app = await levantar({});
  try {
    const L = (respuesta) => JSON.stringify({ fecha: "2026-12-09", ocupacion: "negocio", fuente: "organico", respuesta });
    await fs.writeFile(app.cola.respuestas, [L('=HYPERLINK("http://malo","clic")'), "{linea dañada", L("+51 hola"), L("-2+3"), L("@SUM(A1)"), L('dijo "hola", y siguió'), L("normal")].join("\n") + "\n");
    const r = await fetch(app.url + "/api/admin/respuestas.csv", conClave());
    assert.equal(r.status, 200);
    const csv = await r.text();
    assert.match(csv, /fecha,nombre,correo,ocupacion,fuente,respuesta/, "cabecera con nombre y correo");
    const filas = csv.split("\n").slice(1);
    assert.equal(filas.length, 6, "la línea dañada se salta");
    const peligrosas = filas.filter((f) => /,"'[=+\-@]/.test(f));
    assert.equal(peligrosas.length, 4, "las 4 respuestas peligrosas están protegidas");
    assert.match(csv, /"dijo ""hola"", y siguió"/);
    assert.doesNotMatch(csv, /,"[=+\-@]/, "ninguna celda empieza con un carácter peligroso sin proteger");
    const j = await (await fetch(app.url + "/api/admin/respuestas", conClave())).json();
    assert.equal(j.total, 6, "el JSON también se salta la línea dañada");
  } finally { app.cerrar(); }
});

test("respuestas abiertas: la fecha es el día de Lima (una respuesta a las 9 p. m. no cae en el día siguiente)", async () => {
  const app = await levantar({});
  const RealDate = Date;
  try {
    const t0 = RealDate.parse("2026-12-10T02:00:00Z"); // 9 p. m. del 9 en Lima
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t0])); } static now() { return t0; } };
    await app.cola.guardarRespuesta({ respuesta: "x", ocupacion: "negocio", fuente: "organico" });
  } finally { globalThis.Date = RealDate; app.cerrar(); }
  assert.equal(JSON.parse(await fs.readFile(app.cola.respuestas, "utf8")).fecha, "2026-12-09");
});

test("admin.js: escapa el texto que viene de UTM y respuestas, y tiene sintaxis válida", async () => {
  const src = await fs.readFile(new URL("../public/assets/js/admin.js", import.meta.url), "utf8");
  new Function(src); // solo compila
  const esc = new Function("return " + src.match(/var esc = (function[^\n]*\});/)[1])();
  assert.equal(esc('<img src=x onerror="a()">&\''), "&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;");
  assert.equal(esc(null), "");
  // ningún valor del servidor entra a innerHTML sin pasar por esc(): se revisa que las plantillas de las tablas lo usen
  for (const campo of ["f.texto", "r.respuesta", "s.dia", "q.pregunta", "o.l", "r.n", "r.e", "r.w", "utm"]) assert.ok(new RegExp("esc\\(" + campo.replace(".", "\\.")).test(src) || campo === "s.dia", campo);
});

// ---------- por link (2026-12-10: Rodrigo tiene que ver de qué Instagram, de qué correo o de qué anuncio llega cada uno) ----------

test("por link: los links que se le dieron a Rodrigo tienen nombre claro, sin importar mayúsculas", () => {
  assert.equal(textoLink(claveLink("instagram", "bio-rodrigo")), "Bio de Instagram de Rodrigo");
  assert.equal(textoLink(claveLink("Instagram", "Bio-LaKomu")), "Bio de Instagram de La Komu");
  assert.equal(textoLink(claveLink("email", "invitacion-1")), "Correo a la lista · invitación 1");
  assert.equal(textoLink(claveLink("email", "recordatorio-2")), "Correo a la lista · recordatorio 2");
  assert.equal(textoLink(claveLink("manychat", "kw-millon")), "ManyChat · palabra «millon»");
  assert.equal(textoLink(claveLink("dario", "")), "DMs de Darío");
  assert.equal(textoLink(claveLink("meta", "Reel 1")), "Anuncio de Meta · reel 1");
  assert.equal(textoLink(claveLink("", "")), "Sin link (entró directo o se lo pasaron)");
});

test("por link: cada visitante único cuenta en su link; las visitas repetidas no; un día con demasiados links distintos los junta en «otros»", () => {
  const v = new Visitas({ dir: os.tmpdir(), log: silencio });
  const t = Date.parse("2026-12-10T15:00:00Z"), ua = "Mozilla/5.0 (iPhone) Instagram 350.0";
  v.contar({ ip: "1.1.1.1", ua, utm_source: "instagram", utm_content: "bio-rodrigo", ahora: t });
  v.contar({ ip: "1.1.1.1", ua, utm_source: "instagram", utm_content: "bio-rodrigo", ahora: t }); // recargó: no es otro visitante
  v.contar({ ip: "2.2.2.2", ua, utm_source: "instagram", utm_content: "bio-rodrigo", ahora: t });
  v.contar({ ip: "3.3.3.3", ua, utm_source: "instagram", utm_content: "bio-lakomu", ahora: t });
  v.contar({ ip: "4.4.4.4", ua, ahora: t });
  assert.deepEqual(v.dias["2026-12-10"].links, { "instagram|bio-rodrigo": 2, "instagram|bio-lakomu": 1, "|": 1 });
  for (let i = 0; i < 320; i++) v.contar({ ip: "10.0." + Math.floor(i / 250) + "." + (i % 250), ua, utm_source: "x", utm_content: "basura-" + i, ahora: t });
  const links = v.dias["2026-12-10"].links;
  assert.ok(Object.keys(links).length <= 301, "tope de links distintos por día");
  assert.ok(links["otros|"] > 0);
});

test("por link: el resumen da visitantes, registrados y conversión de cada link, ordenados por registrados", () => {
  const dias = { "2026-12-10": { vistas: 30, unicas: 25, fuentes: { organico: 15, correo: 10 }, links: { "instagram|bio-rodrigo": 10, "instagram|bio-lakomu": 5, "email|invitacion-1": 10 } } };
  const reg = (n, s, c) => contacto(n, { FECHA: "2026-12-10", UTM_SOURCE: s, UTM_CONTENT: c, FUENTE: calcularFuente({ utm_source: s, utm_content: c }) });
  const contactos = [reg(1, "instagram", "bio-rodrigo"), reg(2, "instagram", "bio-rodrigo"), reg(3, "Instagram", "Bio-Rodrigo"), reg(4, "email", "invitacion-1"), reg(5, "instagram", "bio-lakomu")];
  const r = resumen(contactos, dias, { ...CFG, periodo: "hoy" });
  const fila = (texto) => r.porLink.find((l) => l.texto === texto);
  assert.equal(r.porLink[0].texto, "Bio de Instagram de Rodrigo");
  assert.deepEqual([fila("Bio de Instagram de Rodrigo").n, fila("Bio de Instagram de Rodrigo").visitas], [3, 10]);
  assert.equal(fila("Bio de Instagram de Rodrigo").conversion, 0.3);
  assert.equal(fila("Bio de Instagram de Rodrigo").fuente, "Orgánico (Rodrigo y referidos)");
  assert.equal(fila("Correo a la lista · invitación 1").conversion, 0.1);
  assert.equal(fila("Correo a la lista · invitación 1").fuente, "Correo");
  assert.equal(fila("Bio de Instagram de La Komu").n, 1);
  assert.equal(r.linksDesde, "2026-12-10");
});

test("por link: los registros de antes de contar visitas por link no inflan la conversión", () => {
  const dias = { "2026-12-09": { vistas: 5, unicas: 5, fuentes: { correo: 5 } }, "2026-12-10": { vistas: 4, unicas: 4, fuentes: { correo: 4 }, links: { "email|invitacion-1": 4 } } };
  const reg = (n, dia) => contacto(n, { FECHA: dia, UTM_SOURCE: "email", UTM_CONTENT: "invitacion-1", FUENTE: "correo" });
  const r = resumen([reg(1, "2026-12-09"), reg(2, "2026-12-09"), reg(3, "2026-12-09"), reg(4, "2026-12-10")], dias, { ...CFG, periodo: "todo" });
  const l = r.porLink.find((x) => x.clave === "email|invitacion-1");
  assert.equal(l.n, 4, "registrados: todos los del periodo");
  assert.equal(l.conversion, 0.25, "conversión: solo los del 10 (1) sobre las 4 visitas de ese día");
});
