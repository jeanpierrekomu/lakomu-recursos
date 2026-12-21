// Pruebas del backend del registro: cola, Brevo caído o raro, registro a medias, recordatorio, validación, reparto y límites.
// Brevo se simula con un servidor local (BREVO_API_URL) que imita lo que hace el real: crea o actualiza el contacto,
// suma listas, y rechaza con 400 un WhatsApp que ya tiene otro contacto. Las claves y correos son inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { crearApp } from "../server/server.mjs";
import { validarRegistro, normalizarWhatsapp } from "../server/validar.mjs";
import { casaDe } from "../server/casas.mjs";
import { Recordatorios } from "../server/recordatorio.mjs";

const silencio = { log() {}, warn() {}, error() {} };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { "content-type": "application/json" };
const base = { nombre: "Ana", correo: "ana@ejemplo.com", whatsapp: "987654321", pais: "51", ocupacion: "negocio", mayor18: true, ms: 5000 };
const GRUPOS = { WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E1,https://chat.whatsapp.com/E2", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1,https://chat.whatsapp.com/I2" };

/** Brevo de mentira. `modo` se cambia sobre la marcha: fallo(status), retraso(ms), lentoLead(ms). */
async function brevoFalso() {
  const b = { contactos: new Map(), correos: [], llamadas: [], modo: {}, hechos: 0 };
  b.server = http.createServer(async (req, res) => {
    const partes = []; for await (const c of req) partes.push(c);
    const cuerpo = partes.length ? JSON.parse(Buffer.concat(partes).toString()) : null;
    const url = new URL(req.url, "http://x");
    b.llamadas.push({ metodo: req.method, ruta: url.pathname, cuerpo });
    const responder = (st, obj, h = {}) => { res.writeHead(st, { "content-type": "application/json", ...h }); res.end(obj === null ? undefined : JSON.stringify(obj)); };
    if (b.modo.colgar) return; // nunca responde
    if (b.modo.retraso) await pausa(b.modo.retraso);
    if (b.modo.fallo && !(b.modo.soloRuta && !url.pathname.includes(b.modo.soloRuta))) { const f = b.modo.fallo; if (typeof f === "function") { const r = f(cuerpo, url); if (r) return responder(r.status, r.cuerpo || {}, r.headers); } else return responder(f, { code: "x", message: "falla de prueba" }); }
    if (req.method === "POST" && url.pathname === "/v3/contacts") {
      if (cuerpo.incompleto === undefined && b.modo.lentoLead && cuerpo.attributes?.REGISTRO_COMPLETO === false) await pausa(b.modo.lentoLead);
      const wa = cuerpo.attributes?.WHATSAPP;
      if (wa) for (const [mail, c] of b.contactos) if (mail !== cuerpo.email && c.attributes.WHATSAPP === wa) return responder(400, { code: "duplicate_parameter", message: "SMS is already associated with another Contact" });
      if (!/^[^\s@]+@[^\s@]+$/.test(cuerpo.email)) return responder(400, { code: "invalid_parameter", message: "Invalid email address" });
      const c = b.contactos.get(cuerpo.email) || { attributes: {}, listIds: [] };
      Object.assign(c.attributes, cuerpo.attributes);
      c.listIds = [...new Set([...c.listIds, ...(cuerpo.listIds || [])])];
      b.contactos.set(cuerpo.email, c);
      b.hechos++;
      return responder(201, { id: b.contactos.size });
    }
    if (req.method === "GET" && url.pathname.startsWith("/v3/contacts/")) {
      const c = b.contactos.get(decodeURIComponent(url.pathname.split("/").pop()));
      return c ? responder(200, { ...c, emailBlacklisted: c.emailBlacklisted || false }) : responder(404, { code: "document_not_found" });
    }
    if (req.method === "PUT" && url.pathname.startsWith("/v3/contacts/")) {
      const c = b.contactos.get(decodeURIComponent(url.pathname.split("/").pop()));
      if (c) c.listIds = c.listIds.filter((l) => !(cuerpo.unlinkListIds || []).includes(l));
      return responder(204, null);
    }
    if (req.method === "POST" && url.pathname === "/v3/smtp/email") { b.correos.push(cuerpo); return responder(201, { messageId: "m" }); }
    responder(404, {});
  });
  await new Promise((r) => b.server.listen(0, "127.0.0.1", r));
  b.server.unref();
  b.url = `http://127.0.0.1:${b.server.address().port}/v3`;
  b.cerrar = () => { b.server.closeAllConnections?.(); b.server.close(); };
  return b;
}

// las pruebas corren «antes del bootcamp» (10-dic): el registro cerró el 16-dic y, con el reloj real, el formulario ya solo pide la llamada 1 a 1
const T0 = Date.now(), enFecha = () => Date.parse("2026-12-10T12:00:00-05:00") + (Date.now() - T0);
async function levantar(env, opciones = {}) {
  const dir = env.DATA_DIR || (await fs.mkdtemp(path.join(os.tmpdir(), "lkb-")));
  const app = await crearApp({ DATA_DIR: dir, ...GRUPOS, ...env }, { log: silencio, sinWorker: true, ahora: enFecha, ...opciones });
  // 127.0.0.1 y no el comodín: en macOS otro programa puede tomar 127.0.0.1:<mismo puerto> mientras la prueba escucha en «::», y entonces las peticiones a 127.0.0.1 le llegan a él (404 «not found»)
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  // unref: si una prueba falla a medias y no llega a cerrar el servidor, el proceso de la prueba igual termina (falla, no se cuelga)
  app.server.unref();
  return { ...app, url: `http://127.0.0.1:${app.server.address().port}`, dir };
}
const envBrevo = (b, extra = {}) => ({ BREVO_API_KEY: "clave-de-prueba", BREVO_LIST_ID: "45", BREVO_LIST_ID_INCOMPLETOS: "46", BREVO_API_URL: b.url, ...extra });
const post = (app, ruta, cuerpo, headers = {}) => fetch(app.url + ruta, { method: "POST", headers: { ...J, ...headers }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });
const lead = (app, o = {}) => post(app, "/api/lead", { nombre: "Ana Pérez", correo: "ana@ejemplo.com", whatsapp: "987654321", mayor18: true, ms: 5000, ...o });
const waDe = (correo) => "9" + String([...correo].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100000000, 7)).padStart(8, "0");
const registro = (app, o = {}) => post(app, "/api/registro", { ...base, whatsapp: waDe(o.correo || base.correo), ...o });
const drenar = async (app, max = 30) => { for (let i = 0; i < max; i++) { app.cola.pausaHasta = 0; await app.cola.vuelta(); if (!(await app.cola.estado()).cola) return; } };

// ---------------------------------------------------------------- 1. pérdida de registros

test("registro a medias: el lead nunca pisa a quien ya terminó (aunque el lead sea lento o llegue después)", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    b.modo.lentoLead = 150; // el POST del lead tarda más que el del registro completo, y salen en paralelo
    await lead(app);
    await registro(app);
    await drenar(app);
    assert.equal(b.contactos.get("ana@ejemplo.com").attributes.REGISTRO_COMPLETO, true, "terminó: no puede quedar como incompleto");
    // un lead que llega tarde (celular lento, reintento del navegador) tampoco lo cambia
    await lead(app);
    await drenar(app);
    assert.equal(b.contactos.get("ana@ejemplo.com").attributes.REGISTRO_COMPLETO, true);
    assert.equal((await app.cola.estado()).fallidos, 0);
  } finally { app.cerrar(); b.cerrar(); }
});

test("el que terminó el registro y sigue «completo» después de reiniciar la web: un lead tardío tampoco lo pisa", async () => {
  const b = await brevoFalso();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  let app = await levantar(envBrevo(b, { DATA_DIR: dir }));
  await registro(app);
  await drenar(app);
  app.cerrar();
  app = await levantar(envBrevo(b, { DATA_DIR: dir }));
  try {
    await lead(app);
    await drenar(app);
    assert.equal(b.contactos.get("ana@ejemplo.com").attributes.REGISTRO_COMPLETO, true);
  } finally { app.cerrar(); b.cerrar(); }
});

test("un WhatsApp que Brevo ya tiene en OTRO contacto no hace perder el registro: entra sin ese dato", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    await registro(app, { correo: "mama@ejemplo.com", whatsapp: "987654321" });
    await drenar(app);
    const r = await registro(app, { nombre: "Luis", correo: "hijo@ejemplo.com", whatsapp: "987654321" }); // comparten número
    assert.equal(r.status, 200);
    await drenar(app);
    const est = await app.cola.estado();
    assert.equal(est.fallidos, 0, "no se pierde en fallidos/");
    assert.equal(est.cola, 0);
    const c = b.contactos.get("hijo@ejemplo.com");
    assert.ok(c, "el contacto existe");
    assert.deepEqual(c.listIds, [45]);
    assert.equal("WHATSAPP" in c.attributes, false);
    assert.equal(c.attributes.CASA, "emprendedor");
    // queda anotado para completarlo a mano
    const nota = await fs.readFile(path.join(app.dir, "degradados.jsonl"), "utf8");
    assert.match(nota, /hijo@ejemplo\.com/);
  } finally { app.cerrar(); b.cerrar(); }
});

test("si Brevo rechaza con 400 por otro dato, igual entra el contacto mínimo; solo va a fallidos si ni así", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    // rechaza cualquier atributo que no sea el nombre
    b.modo.fallo = (c) => (Object.keys(c.attributes).some((k) => k !== "NOMBRE") ? { status: 400, cuerpo: { code: "invalid_parameter", message: "atributo raro" } } : null);
    await registro(app);
    await drenar(app);
    assert.ok(b.contactos.get("ana@ejemplo.com"), "entró con lo mínimo");
    assert.equal((await app.cola.estado()).fallidos, 0);
    // ni el mínimo: ahí sí se aparta para revisarlo a mano (con aviso en el log y en healthz)
    b.modo.fallo = 400;
    await registro(app, { correo: "otra@ejemplo.com" });
    await drenar(app);
    assert.equal((await app.cola.estado()).fallidos, 1);
  } finally { app.cerrar(); b.cerrar(); }
});

test("402, 404, 408 o 3xx de Brevo no mandan el registro a fallidos: se reintenta", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    await registro(app);
    for (const st of [402, 404, 408, 302, 401, 403, 500, 503]) {
      b.modo.fallo = st;
      app.cola.pausaHasta = 0;
      app.cola.noAntes?.clear();
      await app.cola.vuelta();
      const est = await app.cola.estado();
      assert.equal(est.fallidos, 0, "status " + st + " no debe perder el registro");
      assert.equal(est.cola, 1, "sigue en la cola con " + st);
    }
    b.modo.fallo = null;
    await drenar(app);
    assert.ok(b.contactos.has("ana@ejemplo.com"));
  } finally { app.cerrar(); b.cerrar(); }
});

test("un archivo ilegible en la cola no frena a los demás (ni siquiera si va primero)", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    await fs.writeFile(path.join(app.dir, "cola", "0000000000000-corrupto.json"), "{no es json");
    await fs.writeFile(path.join(app.dir, "cola", "0000000000001-viejo.json"), JSON.stringify({ correo: "viejo@ejemplo.com", nombre: "Viejo" })); // formato sin utm
    for (let i = 0; i < 3; i++) await registro(app, { correo: `ok${i}@ejemplo.com` });
    await drenar(app, 5);
    for (let i = 0; i < 3; i++) assert.ok(b.contactos.has(`ok${i}@ejemplo.com`), "ok" + i);
    const est = await app.cola.estado();
    assert.equal(est.cola, 0);
    assert.equal(est.fallidos, 2, "los dos raros quedan aparte para revisarlos");
  } finally { app.cerrar(); b.cerrar(); }
});

test("Brevo colgado (nunca responde): la cola no se traba para siempre y el registro sigue en disco", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    await registro(app);
    b.modo.colgar = true;
    app.cola.brevo.timeoutMs = 1500; // en producción son 10 s; acá se acorta para no esperar de más
    const t0 = Date.now();
    await app.cola.vuelta();
    assert.ok(Date.now() - t0 < 15000, "la vuelta termina por el tiempo límite");
    assert.equal((await app.cola.estado()).cola, 1);
    b.modo.colgar = false;
    await drenar(app);
    assert.ok(b.contactos.has("ana@ejemplo.com"));
  } finally { app.cerrar(); b.cerrar(); }
});

test("reinicio con la cola pendiente: lo que quedó en disco sale al volver a arrancar", async () => {
  const b = await brevoFalso();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  b.modo.fallo = 503;
  let app = await levantar(envBrevo(b, { DATA_DIR: dir }));
  for (let i = 0; i < 5; i++) await registro(app, { correo: `r${i}@ejemplo.com` });
  await app.cola.vuelta();
  assert.equal((await app.cola.estado()).cola, 5);
  app.cerrar();
  b.modo.fallo = null;
  app = await levantar(envBrevo(b, { DATA_DIR: dir }));
  try {
    await drenar(app);
    for (let i = 0; i < 5; i++) assert.ok(b.contactos.has(`r${i}@ejemplo.com`));
  } finally { app.cerrar(); b.cerrar(); }
});

test("carga: 2.000 registros a la vez de 2.000 IPs distintas; ninguno se pierde ni se duplica", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b, { LIMITE_POR_MINUTO: "5" }));
  try {
    const N = 2000;
    const t0 = Date.now();
    const rs = [];
    for (let t = 0; t < N; t += 200) { // tandas de 200 peticiones simultáneas
      rs.push(...(await Promise.all(Array.from({ length: 200 }, (_, j) => { const i = t + j; return post(app, "/api/registro", { ...base, correo: `u${i}@ejemplo.com`, whatsapp: "9" + String(10000000 + i), ocupacion: ["dependiente", "negocio", "estudiante"][i % 3] }, { "x-forwarded-for": `10.${i >> 8}.${i & 255}.7` }); }))));
    }
    const tRecibir = Date.now() - t0;
    assert.equal(rs.filter((r) => r.status === 200).length, N, "todos aceptados");
    assert.equal((await app.cola.estado()).cola, N, "todos en disco antes de hablar con Brevo");
    const t1 = Date.now();
    await drenar(app, 400);
    const tEnviar = Date.now() - t1;
    assert.equal(b.contactos.size, N);
    assert.equal((await app.cola.estado()).fallidos, 0);
    console.log(`  carga: ${N} registros aceptados en ${tRecibir} ms (${Math.round(N / (tRecibir / 1000))}/s); enviados a Brevo en ${tEnviar} ms (${Math.round(N / (tEnviar / 1000))}/s)`);
  } finally { app.cerrar(); b.cerrar(); }
});

// ---------------------------------------------------------------- 2. recordatorio y abuso de /api/lead

const entorno = (b, extra = {}) => envBrevo(b, { RECORDATORIO_REMITENTE: "rodrigo@usapablo.com", SITE_URL: "https://lakomu.org", ...extra });
const mails = (b) => b.correos.length;

test("recordatorio: guardar en paralelo no corrompe recordatorios.json y todo sobrevive a un reinicio", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  const sinTopes = { LIMITE_POR_MINUTO: "100000", LEADS_POR_IP_HORA: "100000" };
  // Con el log en silencio, un error al guardar (que lead() atrapa y responde 200 igual) era invisible: se guarda para el mensaje.
  const errores = [];
  const log = { log() {}, warn() {}, error: (...a) => errores.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(" ")) };
  let app = await levantar(entorno(b, { DATA_DIR: dir, ...sinTopes }), { ahora: () => reloj, log });
  try {
    const estados = [];
    for (let t = 0; t < 300; t += 100) estados.push(...(await Promise.all(Array.from({ length: 100 }, (_, j) => lead(app, { correo: `p${t + j}@ejemplo.com` }).then(async (r) => { await r.text(); return r.status; })))));
    const diag = () => JSON.stringify({ estados: estados.filter((s) => s !== 200).length + " sin 200", enMemoria: app.recordatorios.estado(), errores: errores.slice(0, 5) });
    assert.equal(estados.filter((s) => s === 200).length, 300, diag());
    assert.deepEqual(errores, [], "ningún error al guardar: " + diag());
    const txt = await fs.readFile(path.join(dir, "recordatorios.json"), "utf8");
    assert.equal(Object.keys(JSON.parse(txt).pendientes).length, 300, "el archivo es JSON válido y tiene los 300");
    app.cerrar();
    app = await levantar(entorno(b, { DATA_DIR: dir, ...sinTopes }), { ahora: () => reloj });
    assert.equal(app.recordatorios.estado().pendientes, 300, "tras reiniciar siguen todos");
  } finally { app.cerrar(); b.cerrar(); }
});

test("recordatorio: nunca dos veces, aunque se caiga justo al mandar o se reinicie", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  let app = await levantar(entorno(b, { DATA_DIR: dir }), { ahora: () => reloj });
  try {
    await lead(app, { correo: "uno@ejemplo.com" });
    await drenar(app);
    reloj += 3 * 3600000;
    // vueltas en paralelo (un temporizador y una llamada a mano, por ejemplo)
    await Promise.all([app.recordatorios.vuelta(), app.recordatorios.vuelta(), app.recordatorios.vuelta()]);
    assert.equal(mails(b), 1);
    // reinicio: lo mandado queda registrado en disco
    app.cerrar();
    app = await levantar(entorno(b, { DATA_DIR: dir }), { ahora: () => reloj });
    await lead(app, { correo: "uno@ejemplo.com" });
    reloj += 5 * 3600000;
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 1, "nunca dos veces");
    // el correo se marca como enviado ANTES de pedirle a Brevo: un corte en medio no lo repite
    await lead(app, { correo: "dos@ejemplo.com" });
    reloj += 3 * 3600000;
    const antes = app.recordatorios.fetchImpl;
    app.recordatorios.fetchImpl = async (u, o) => { if (String(u).endsWith("/smtp/email")) { const enDisco = JSON.parse(await fs.readFile(path.join(dir, "recordatorios.json"), "utf8")); assert.equal(enDisco.enviados.length, 2, "ya estaba anotado en disco antes de mandar"); } return antes(u, o); };
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 2);
  } finally { app.cerrar(); b.cerrar(); }
});

test("recordatorio: si Brevo falla al consultar el contacto o al mandar, no se manda a ciegas y se reintenta", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const app = await levantar(entorno(b), { ahora: () => reloj });
  try {
    await lead(app);
    await drenar(app);
    reloj += 3 * 3600000;
    b.modo.fallo = 500; b.modo.soloRuta = "/contacts/";
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 0, "sin saber si terminó, no se manda");
    assert.equal(app.recordatorios.estado().pendientes, 1);
    b.modo.soloRuta = "/smtp/";
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 0);
    assert.equal(app.recordatorios.estado().pendientes, 1, "sigue pendiente");
    assert.equal(app.recordatorios.estado().enviados, 0, "y no quedó marcado como enviado");
    b.modo.fallo = null;
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 1);
  } finally { app.cerrar(); b.cerrar(); }
});

test("recordatorio: Brevo colgado no deja la vuelta trabada para siempre", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const app = await levantar(entorno(b), { ahora: () => reloj });
  try {
    await lead(app);
    await drenar(app);
    reloj += 3 * 3600000;
    b.modo.colgar = true;
    app.recordatorios.brevo.timeoutMs = 1500; // en producción son 10 s; acá se acorta para no esperar de más
    const t0 = Date.now();
    await app.recordatorios.vuelta();
    assert.ok(Date.now() - t0 < 15000);
    assert.equal(app.recordatorios.corriendo, false);
    b.modo.colgar = false;
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 1);
  } finally { app.cerrar(); b.cerrar(); }
});

test("recordatorio: no escribe a quien se dio de baja en Brevo, de noche, ni después del cierre", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const app = await levantar(entorno(b), { ahora: () => reloj });
  try {
    await lead(app, { correo: "baja@ejemplo.com" });
    await lead(app, { correo: "ok@ejemplo.com" });
    await drenar(app);
    b.contactos.get("baja@ejemplo.com").emailBlacklisted = true;
    reloj = Date.parse("2026-12-11T03:30:00Z"); // 10:30 p. m. Lima
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 0, "de noche no");
    reloj = Date.parse("2026-12-11T13:00:00Z"); // 8:00 a. m.
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 1);
    assert.equal(b.correos[0].to[0].email, "ok@ejemplo.com", "el que se dio de baja no recibe");
    // después del cierre (15-dic 7:30 p. m. Lima = 16-dic 00:30 UTC) no sale nada y se limpia lo pendiente
    reloj = Date.parse("2026-12-15T23:00:00Z"); // 6:00 p. m. del 15
    await lead(app, { correo: "tarde@ejemplo.com" });
    reloj = Date.parse("2026-12-16T00:29:00Z");
    await app.recordatorios.vuelta(); // 7:29 p. m.: lleva solo 1,5 h, todavía no le toca
    assert.equal(mails(b), 1);
    reloj = Date.parse("2026-12-16T00:31:00Z");
    await app.recordatorios.vuelta();
    assert.equal(mails(b), 1, "cerrado el registro, nada");
    assert.equal(app.recordatorios.estado().pendientes, 0);
  } finally { app.cerrar(); b.cerrar(); }
});

test("abuso de /api/lead: una IP no puede disparar cientos de correos a terceros", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-10T14:00:00Z");
  const app = await levantar(entorno(b, { LIMITE_POR_MINUTO: "1000", LEADS_POR_IP_HORA: "10" }), { ahora: () => reloj });
  try {
    for (let i = 0; i < 100; i++) { const r = await lead(app, { correo: `victima${i}@ejemplo.com` }); assert.equal(r.status, 200, "al atacante no se le avisa"); }
    assert.equal(app.recordatorios.estado().pendientes, 10, "solo 10 correos distintos por IP y hora");
    // otra persona desde otra IP sí entra, y el mismo correo repetido no gasta cupo
    await lead(app, { correo: "legitimo@ejemplo.com" }, {});
    const r = await post(app, "/api/lead", { nombre: "Eva", correo: "eva@ejemplo.com", whatsapp: "987654322", mayor18: true, ms: 5000 }, { "x-forwarded-for": "203.0.113.9" });
    assert.equal(r.status, 200);
    assert.equal(app.recordatorios.estado().pendientes, 11);
    // pasada la hora vuelve a funcionar
    reloj += 3700000;
    await lead(app, { correo: "despues@ejemplo.com" });
    assert.equal(app.recordatorios.estado().pendientes, 12);
  } finally { app.cerrar(); b.cerrar(); }
});

test("recordatorio: los pendientes tienen tope para que el archivo no crezca sin límite", async () => {
  const b = await brevoFalso();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  const r = new Recordatorios({ dir, cfg: JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8")), sitio: "https://lakomu.org", log: silencio, brevo: { apiKey: "k", listId: 45, listIdIncompletos: 46, apiUrl: b.url, remitente: { email: "r@x.co", name: "R" } }, ahora: () => Date.parse("2026-12-10T14:00:00Z"), maxPendientes: 50 });
  await r.iniciar();
  for (let i = 0; i < 80; i++) await r.agendar(`m${i}@ejemplo.com`, "X");
  assert.equal(r.estado().pendientes, 50);
  b.cerrar();
});

// ---------------------------------------------------------------- 3. validación y robustez

test("cuerpos raros nunca tumban el servidor ni dan 500: null, arrays, tipos inesperados, JSON roto, enormes", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    const casos = ["null", "[]", "123", '"hola"', "true", "{", "", '{"nombre":null,"correo":null}', '{"nombre":[],"correo":{},"whatsapp":[1],"ocupacion":{},"mayor18":[],"perfil":"x","pais":{}}',
      '{"nombre":{"toString":1},"perfil":[1,2],"utm_source":{"a":1},"ms":{"a":1},"espera":[1]}', JSON.stringify({ ...base, nombre: "😀".repeat(200) }), JSON.stringify({ ...base, nombre: "<script>alert(1)</script>" }), JSON.stringify({ ...base, nombre: "x".repeat(5000) }),
      JSON.stringify({ ...base, perfil: { invertir: { a: 1 }, ahorroMes: ["menos_300"] } }), JSON.stringify({ ...base, __proto__: { x: 1 }, constructor: { prototype: 1 } })];
    for (const ruta of ["/api/registro", "/api/lead"]) {
      for (const c of casos) {
        const r = await post(app, ruta, c, { "x-forwarded-for": "198.51.100." + Math.floor(Math.random() * 250) });
        assert.ok(r.status < 500, `${ruta} ${c.slice(0, 40)} → ${r.status}`);
        await r.text();
      }
      const grande = await post(app, ruta, JSON.stringify({ ...base, espera: "x".repeat(200000) }));
      assert.equal(grande.status, 413);
    }
    // form-urlencoded raro y content-type ausente
    const f = await fetch(app.url + "/api/registro", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "nombre=%E0%A4%A&correo=%%%" });
    assert.ok(f.status < 500);
    const sin = await fetch(app.url + "/api/registro", { method: "POST", body: "{}" });
    assert.ok(sin.status < 500);
    // el servidor sigue vivo
    assert.equal((await fetch(app.url + "/healthz")).status, 200);
    assert.equal((await registro(app, { correo: "vivo@ejemplo.com" })).status, 200);
  } finally { app.cerrar(); b.cerrar(); }
});

test("correos: mayúsculas, espacios, alias y puntos entran normalizados; los inválidos o con unicode se rechazan con mensaje", () => {
  const ok = (c) => validarRegistro({ ...base, correo: c });
  assert.equal(ok("  ANA.Perez+bootcamp@Gmail.COM  ").datos.correo, "ana.perez+bootcamp@gmail.com");
  assert.equal(ok("ana@correo.edu.pe").ok, true);
  assert.equal(ok("a_b-c@mi-empresa.com.pe").ok, true);
  for (const mal of ["ana", "ana@", "@x.com", "ana@x", "ana@x.c", "ana..perez@x.com", ".ana@x.com", "ana.@x.com", "ana@x..com", "ana@-x.com", "ana perez@x.com", "ana@x.com.", "añ@x.com", "ana@ñandú.pe", "ana@x.com,otro@y.com", "<ana@x.com>", "a@b@c.com", "a".repeat(70) + "@x.com", "ana@" + "x".repeat(130) + ".com"]) {
    const v = ok(mal);
    assert.ok(v.errores.correo, "debería rechazar " + mal);
  }
});

test("WhatsApp: Perú, otros países y formas comunes de escribirlo", () => {
  assert.equal(normalizarWhatsapp("987654321"), "+51987654321");
  assert.equal(normalizarWhatsapp("(+51) 987 654 321"), "+51987654321");
  assert.equal(normalizarWhatsapp("51987654321", "51"), "+51987654321", "con el 51 delante pero sin el +");
  assert.equal(normalizarWhatsapp("0051987654321"), "+51987654321");
  assert.equal(normalizarWhatsapp("987654321", "+51"), "+51987654321", "país escrito con +");
  assert.equal(normalizarWhatsapp("0987654321", "51"), "+51987654321");
  assert.equal(normalizarWhatsapp("+34 612 345 678"), "+34612345678");
  assert.equal(normalizarWhatsapp("+1 (305) 555-0100"), "+13055550100");
  assert.equal(normalizarWhatsapp("3001234567", "57"), "+573001234567");
  for (const mal of ["+51 887654321", "12345", "abc", "+", "+51 98765432", "++51987654321", "987654321x", "+0123456789", "+999999999999999999"]) assert.equal(normalizarWhatsapp(mal), null, mal);
  assert.equal(normalizarWhatsapp(undefined), "");
  assert.equal(normalizarWhatsapp({}), null);
  assert.equal(normalizarWhatsapp({ toString: 1 }), null);
});

test("campo trampa y tiempo: el bot recibe ok pero no se guarda; un humano rápido con autocompletar sí entra", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    for (const extra of [{ web: "http://spam" }, { ms: 100 }, { ms: 1499 }]) {
      const r = await registro(app, { correo: "bot@ejemplo.com", ...extra });
      assert.equal(r.status, 200);
    }
    assert.equal((await app.cola.estado()).cola, 0);
    assert.equal((await registro(app, { correo: "h1@ejemplo.com", ms: 1500 })).status, 200);
    assert.equal((await registro(app, { correo: "h2@ejemplo.com", ms: "no es número" })).status, 200);
    assert.equal((await registro(app, { correo: "h3@ejemplo.com", ms: undefined })).status, 200);
    assert.equal((await app.cola.estado()).cola, 3);
  } finally { app.cerrar(); b.cerrar(); }
});

// ---------------------------------------------------------------- 4. casas y grupos

test("casaDe: toda combinación de respuestas cae en una de las 3 casas", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  const casas = cfg.formulario.casas;
  const ids = new Set(casas.lista.map((c) => c.id));
  const preguntas = cfg.formulario.onboarding.preguntas;
  const { OCUPACIONES } = await import("../server/validar.mjs");
  let combos = 0;
  const contar = {};
  for (const ocupacion of OCUPACIONES) {
    // todas las combinaciones de respuestas (incluida «sin contestar») respetando qué preguntas le tocan
    const recorrer = (i, perfil) => {
      if (i === preguntas.length) { const c = casaDe(casas, ocupacion, perfil); assert.ok(ids.has(c), `${ocupacion} ${JSON.stringify(perfil)} → «${c}»`); contar[c] = (contar[c] || 0) + 1; combos++; return; }
      const q = preguntas[i];
      const aplica = !q.si || Object.entries(q.si).every(([campo, vals]) => vals.includes(campo === "ocupacion" ? ocupacion : perfil[campo]));
      recorrer(i + 1, perfil);
      if (aplica) for (const [v] of q.opciones) recorrer(i + 1, { ...perfil, [q.id]: v });
    };
    recorrer(0, {});
  }
  assert.ok(combos > 100);
  for (const id of ids) assert.ok(contar[id] > 0, "la casa " + id + " es alcanzable");
  assert.equal(casaDe(casas, "ocupacion-inventada", {}), "ahorrador");
  assert.equal(casaDe(casas, undefined, undefined), "ahorrador");
});

test("reparto (12-dic): llena primero el grupo 1 hasta el cupo y después el 2; el mismo correo no cambia y tras reiniciar sigue la cuenta", async () => {
  const b = await brevoFalso();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  const dep = (i) => ({ ocupacion: "dependiente", perfil: { invertir: "primero_ordenarme", emprender: "no" }, correo: `d${i}@ejemplo.com` });
  const grupoDe = async (app, o) => (await (await registro(app, o)).json()).grupo;
  let app = await levantar(envBrevo(b, { DATA_DIR: dir, GRUPO_CUPO: "6" }));
  const vistos = {};
  for (let i = 0; i < 10; i++) vistos[i] = await grupoDe(app, dep(i));
  assert.deepEqual(Object.values(vistos), [0, 0, 0, 0, 0, 0, 1, 1, 1, 1], "6 al grupo 1 (el cupo) y recién ahí al 2");
  assert.equal(await grupoDe(app, dep(3)), vistos[3], "el que vuelve sigue en su grupo");
  app.cerrar();
  app = await levantar(envBrevo(b, { DATA_DIR: dir, GRUPO_CUPO: "6" }));
  try {
    assert.equal(await grupoDe(app, dep(3)), vistos[3], "tras reiniciar, el mismo correo no cambia de grupo");
    assert.equal(await grupoDe(app, dep(7)), vistos[7]);
    const nuevos = [];
    for (let i = 100; i < 106; i++) nuevos.push(await grupoDe(app, dep(i)));
    assert.deepEqual(nuevos, [1, 1, 0, 1, 0, 1], "recuerda la cuenta: llena el 2 hasta 6 y, con los 2 en el cupo, va al que tenga menos");
  } finally { app.cerrar(); b.cerrar(); }
});

// ---------------------------------------------------------------- 5. IP y límites

test("límite por IP: la cabecera x-forwarded-for falsificada no sirve para saltarlo (se toma la IP que agregó el proxy)", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b, { LIMITE_POR_MINUTO: "5" }));
  try {
    // detrás de Traefik la IP real es la última de la cadena; el atacante solo controla lo de la izquierda
    const estados = [];
    for (let i = 0; i < 12; i++) estados.push((await post(app, "/api/registro", { ...base, correo: `f${i}@ejemplo.com` }, { "x-forwarded-for": `1.1.1.${i}, 203.0.113.50` })).status);
    assert.equal(estados.filter((s) => s === 429).length > 0, true, "con la misma IP real se corta aunque cambie la cabecera falsa");
    // otra IP real no se ve afectada
    assert.equal((await post(app, "/api/registro", { ...base, correo: "otro@ejemplo.com" }, { "x-forwarded-for": "203.0.113.77" })).status, 200);
  } finally { app.cerrar(); b.cerrar(); }
});

test("límite por IP: /api/lead y /api/registro tienen cada uno su cuenta (el lead no deja sin registrarse a quien comparte IP)", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b, { LIMITE_POR_MINUTO: "5" }));
  try {
    for (let i = 0; i < 20; i++) await lead(app, { correo: `l${i}@ejemplo.com` });
    assert.equal((await registro(app, { correo: "real@ejemplo.com" })).status, 200, "el registro sigue pasando");
  } finally { app.cerrar(); b.cerrar(); }
});

test("IPv6: una misma persona que cambia de dirección dentro de su /64 comparte la cuenta", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b, { LIMITE_POR_MINUTO: "3" }));
  try {
    const st = [];
    for (let i = 0; i < 6; i++) st.push((await post(app, "/api/registro", { ...base, correo: `v6${i}@ejemplo.com` }, { "x-forwarded-for": `2800:200:1:2:${i}:${i}:${i}:${i}` })).status);
    assert.ok(st.includes(429), JSON.stringify(st));
  } finally { app.cerrar(); b.cerrar(); }
});

// ---------------------------------------------------------------- 6. robustez del servidor

test("rutas raras: path traversal, métodos y caracteres extraños no filtran archivos ni dan 500", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b));
  try {
    for (const ruta of ["/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/assets/../../server/server.mjs", "/%00", "/%", "/%E0%A4%A", "//evil.com/x", "/api/admin/../../etc/passwd", "/\\..\\package.json", "/" + "a".repeat(5000)]) {
      const r = await fetch(app.url + ruta, { redirect: "manual" }).catch(() => null);
      if (!r) continue;
      const t = await r.text();
      assert.ok(r.status < 500, ruta + " → " + r.status);
      assert.doesNotMatch(t, /"name": "lakomu-recursos"|crearApp/, ruta + " no debe mostrar archivos del servidor");
    }
    for (const m of ["PUT", "DELETE", "PATCH", "OPTIONS"]) assert.ok((await fetch(app.url + "/api/registro", { method: m })).status < 500);
    const raw = await new Promise((ok) => { import("node:net").then(({ default: net }) => { const s = net.connect(app.server.address().port, "127.0.0.1", () => s.write("GET http://[::bad HTTP/1.1\r\nHost: x\r\n\r\n")); let d = ""; s.on("data", (c) => (d += c)); s.on("close", () => ok(d)); s.on("error", () => ok(d)); setTimeout(() => { s.destroy(); ok(d); }, 800); }); });
    assert.doesNotMatch(raw.split("\r\n")[0], / 500 /);
    assert.equal((await fetch(app.url + "/healthz")).status, 200);
  } finally { app.cerrar(); b.cerrar(); }
});

test("panel: el CSV de respuestas no ejecuta fórmulas al abrirse en Excel y tolera líneas rotas", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b, { ADMIN_TOKEN: "clave-inventada-1234" }));
  try {
    await registro(app, { espera: '=HYPERLINK("http://malo","clic")' });
    await registro(app, { correo: "b@ejemplo.com", espera: "+5 y -3 y @x" });
    await fs.appendFile(path.join(app.dir, "respuestas.jsonl"), "{linea rota\n");
    const r = await fetch(app.url + "/api/admin/respuestas.csv", { headers: { authorization: "Bearer clave-inventada-1234" } });
    assert.equal(r.status, 200);
    const csv = await r.text();
    assert.doesNotMatch(csv, /(^|,)"[=+@-]/m, "ninguna celda empieza con = + - @");
    assert.match(csv, /HYPERLINK/);
  } finally { app.cerrar(); b.cerrar(); }
});

// Procesos hijo de la prueba de SIGTERM: si la prueba falla a medias, igual mueren al terminar este archivo (antes un hijo
// suelto quedaba escuchando en el puerto fijo 4201 y colgaba esta corrida y las siguientes).
const hijos = new Set();
process.on("exit", () => { for (const h of hijos) try { h.kill("SIGKILL"); } catch {} });
const puertoLibre = () => new Promise((ok, mal) => { const s = net.createServer(); s.once("error", mal); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

test("SIGTERM en pleno despliegue: no se pierde ningún registro (lo que no salió a Brevo queda en disco y sale al volver)", async () => {
  const b = await brevoFalso();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lkb-"));
  const puerto = await puertoLibre(); // nunca un puerto fijo: otra corrida (u otra carpeta) puede estar usándolo
  const env = { ...process.env, PORT: String(puerto), DATA_DIR: dir, BREVO_API_KEY: "clave-de-prueba", BREVO_LIST_ID: "45", BREVO_API_URL: b.url, SITE_URL: "https://lakomu.org", ...GRUPOS, LIMITE_POR_MINUTO: "100000" };
  const arrancar = async () => {
    const p = spawn(process.execPath, ["server/server.mjs"], { env, cwd: path.resolve(import.meta.dirname, ".."), stdio: "ignore" });
    hijos.add(p);
    // la salida se escucha desde el principio: si el hijo muere antes de que se pida (puerto ocupado), igual se sabe
    p.salida = new Promise((ok) => p.once("exit", (code, sig) => { hijos.delete(p); ok({ code, sig }); }));
    for (let i = 0; i < 150 && p.exitCode === null && p.signalCode === null; i++) {
      await pausa(100);
      try { if ((await fetch(`http://127.0.0.1:${puerto}/healthz`)).ok && p.exitCode === null) return p; } catch {}
    }
    p.kill("SIGKILL");
    throw new Error("el servidor no arrancó: " + JSON.stringify({ code: p.exitCode, sig: p.signalCode }));
  };
  let p = await arrancar();
  try {
    b.modo.retraso = 200;
    const N = 60;
    const rs = await Promise.all(Array.from({ length: N }, (_, i) => fetch(`http://127.0.0.1:${puerto}/api/registro`, { method: "POST", headers: J, body: JSON.stringify({ ...base, correo: `t${i}@ejemplo.com`, whatsapp: "9" + String(20000000 + i) }) })));
    assert.equal(rs.filter((r) => r.status === 200).length, N);
    await pausa(1300); // la cola ya está mandando
    const t0 = Date.now();
    p.kill("SIGTERM");
    const fin = await p.salida;
    assert.equal(fin.code, 0, "sale ordenado y solo (no por el SIGKILL de Docker): " + JSON.stringify(fin));
    assert.ok(Date.now() - t0 < 10000, "sale antes de los 10 s de docker stop");
    const enCola = (await fs.readdir(path.join(dir, "cola"))).filter((f) => f.endsWith(".json")).length;
    assert.equal(enCola + b.contactos.size >= N, true, `cola ${enCola} + enviados ${b.contactos.size} debe cubrir los ${N}`);
    b.modo.retraso = 0;
    p = await arrancar();
    for (let i = 0; i < 60 && b.contactos.size < N; i++) await pausa(500);
    assert.equal(b.contactos.size, N, "al volver salen todos, sin duplicados");
  } finally { for (const h of hijos) h.kill("SIGKILL"); b.cerrar(); }
});

test("cupos cerrados: desde sala.cierreRegistro ya no registra (410 en JSON, 303 al formulario), antes sí", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-16T19:59:00-05:00");
  // LLAMADA=no: sin el formulario de «agenda tu llamada» (18-dic), que vuelve a abrirlo después del cierre
  const app = await levantar(envBrevo(b, { LLAMADA: "no" }), { ahora: () => reloj });
  try {
    let r = await registro(app, { correo: "antes@ejemplo.com" });
    assert.equal(r.status, 200, "un minuto antes del cierre todavía entra");
    reloj = Date.parse("2026-12-16T20:00:00-05:00");
    r = await registro(app, { correo: "tarde@ejemplo.com" });
    assert.equal(r.status, 410);
    const j = await r.json();
    assert.equal(j.cerrado, true);
    assert.ok(j.error.length > 10, "trae el mensaje para la persona");
    r = await fetch(app.url + "/api/registro", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "nombre=Ana&correo=sinjs%40ejemplo.com" });
    assert.equal(r.status, 303);
    await drenar(app);
    assert.ok(b.contactos.has("antes@ejemplo.com"));
    assert.ok(!b.contactos.has("tarde@ejemplo.com"), "después del cierre nada llega a Brevo");
  } finally { app.cerrar(); b.cerrar(); }
});

test("llamada 1 a 1 (18-dic): cerrado el registro, el formulario guarda a la persona en su propia lista, sin grupo y sin tocar su registro al bootcamp", async () => {
  const b = await brevoFalso();
  let reloj = Date.parse("2026-12-16T19:59:00-05:00");
  const app = await levantar(envBrevo(b, { BREVO_LIST_ID_LLAMADAS: "52", OFERTA_WHATSAPP: "51906021067" }), { ahora: () => reloj });
  try {
    assert.equal((await registro(app, { correo: "bootcamp@ejemplo.com" })).status, 200);
    await drenar(app);
    const antes = b.llamadas.filter((x) => x.metodo === "POST" && x.ruta === "/v3/contacts").at(-1).cuerpo;
    assert.deepEqual(antes.listIds, [45]);
    assert.ok(antes.attributes.GRUPO && antes.attributes.WEBINAR_DIC_FECHA_REGISTRO && antes.attributes.LLAMADA === undefined);
    reloj = Date.parse("2026-12-18T10:00:00-05:00");
    const antesResp = (await fs.readFile(path.join(app.dir, "respuestas.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean).length;
    const r = await registro(app, { correo: "nueva@ejemplo.com", espera: "Quiero ordenar mis deudas antes de invertir" });
    assert.equal(r.status, 200, "después del cierre el formulario sigue recibiendo: ahora pide la llamada");
    const j = await r.json();
    assert.deepEqual([j.ok, j.llamada, j.grupo], [true, true, undefined], "sin grupo de WhatsApp del bootcamp");
    assert.ok(j.kasa, "la kasa se sigue calculando (sirve para la llamada)");
    assert.equal((await registro(app, { correo: "bootcamp@ejemplo.com" })).status, 200, "quien ya estaba en el bootcamp también puede pedirla");
    await drenar(app);
    const envios = b.llamadas.filter((x) => x.metodo === "POST" && x.ruta === "/v3/contacts").map((x) => x.cuerpo);
    for (const correo of ["nueva@ejemplo.com", "bootcamp@ejemplo.com"]) {
      const c = envios.filter((x) => x.email === correo).at(-1);
      assert.deepEqual(c.listIds, [52], correo + ": a la lista de llamadas, no a la del bootcamp (que dispara el correo de bienvenida con el grupo)");
      assert.deepEqual([c.attributes.LLAMADA, c.attributes.LLAMADA_FECHA, c.attributes.GRUPO, c.attributes.WEBINAR_DIC_FECHA_REGISTRO], [true, "2026-12-18", undefined, undefined]);
      assert.ok(c.attributes.CASA && c.attributes.OCUPACION);
    }
    // lo que quiere resolver va con la persona (así lo dice el aviso de ese formulario) y no entra al archivo sin nombre del bootcamp
    assert.equal(envios.filter((x) => x.email === "nueva@ejemplo.com").at(-1).attributes.LLAMADA_TEMA, "Quiero ordenar mis deudas antes de invertir");
    assert.equal((await fs.readFile(path.join(app.dir, "respuestas.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean).length, antesResp);
    // la portada trae los textos del modo llamada y la página de llegada existe, sin indexar, con el WhatsApp del equipo
    const html = await (await fetch(app.url + "/")).text();
    const datos = JSON.parse(html.match(/<script id="datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(datos.llamada.url, "/llamada/");
    for (const k of ["boton", "botonCorto", "titulo", "abrir", "pregunta", "botonFinal", "felicitaciones", "avisoCorto"]) assert.ok(datos.llamada[k], "falta el texto " + k);
    assert.match(datos.llamada.avisoCorto, /se guarda junto a tus datos/);
    assert.equal(/\{borrado\}/.test(datos.llamada.avisoCorto), false, "la fecha de borrado va escrita");
    // 18-dic (audio de Rodrigo, 1:29 p. m.): en modo llamada la portada no anuncia el bootcamp. «Así es tu llamada» y sus preguntas van
    // ocultas en el HTML (landing.js las destapa al cerrar el registro) y las preguntas del bootcamp quedan marcadas para esconderse
    for (const k of ["tituloPagina", "nav", "dolorPuente", "preguntasTitulo"]) assert.ok(datos.llamada[k], "falta el texto " + k);
    assert.match(html, /<section class="como osc" id="como" aria-labelledby="h-como" hidden>/);
    assert.equal((html.match(/<ol class="como-pasos[^>]*>([\s\S]*?)<\/ol>/)[1].match(/<li>/g) || []).length, 3, "tres pasos");
    assert.match(html, /<div class="medidor" data-medidor hidden><\/div>/, "el lugar de «6 de 30 cupos disponibles» bajo el botón");
    assert.equal((html.match(/<details data-llamada hidden>/g) || []).length, 3);
    assert.equal((html.match(/<details data-bootcamp>/g) || []).length, 7);
    assert.ok(html.indexOf('id="como"') > html.indexOf('id="fecha"') && html.indexOf('id="como"') < html.indexOf('id="preguntas"'), "en el lugar de la fecha del bootcamp");
    const jsLl = await (await fetch(app.url + html.match(/src="(\/assets\/js\/landing\.js[^"]*)"/)[1])).text();
    assert.match(jsLl, /details\[data-bootcamp\]/);
    // 20-dic: lo que leen Google y la vista previa de WhatsApp sale del servidor. Cerrado el registro, la portada ya no anuncia el bootcamp
    // gratis ni sus fechas; antes del cierre sigue igual
    assert.match(html, /<title>Agenda tu llamada 1 a 1 con Rodrigo · La Komu<\/title>/);
    assert.match(html, /property="og:title" content="Agenda tu llamada 1 a 1 con Rodrigo"/);
    assert.match(html, /property="og:image" content="[^"]*\/assets\/img\/og-llamada-1200x630\.jpg"/);
    const cabeza = html.slice(0, html.indexOf("</head>")).replace(/<style>[\s\S]*?<\/style>/, "");
    assert.equal(/gratis|15, 16 y 17|EventSeries|"Event"/i.test(cabeza), false, "la cabecera ya no habla del bootcamp");
    assert.match(cabeza, /"@type":"Organization"/);
    assert.equal((await fetch(app.url + "/assets/img/og-llamada-1200x630.jpg")).status, 200);
    assert.match(await (await fetch(app.url + "/bootcamp/")).text(), /property="og:title" content="Agenda tu llamada 1 a 1 con Rodrigo"/);
    const horaReal = reloj; reloj = Date.parse("2026-12-16T19:59:00-05:00");
    const antesCierre = await (await fetch(app.url + "/")).text();
    assert.match(antesCierre, /property="og:title" content="[^"]*bootcamp gratis con /, "antes del cierre la vista previa es la del bootcamp");
    assert.match(antesCierre, /"@type":"EventSeries"/);
    reloj = horaReal;
    // con la oferta cerrada, la página de venta ofrece la llamada (su estado «ya cerró» va oculto en el HTML hasta que cierra)
    assert.match(await (await fetch(app.url + "/unete/")).text(), /id="of-cerrada" hidden>[\s\S]*?<a class="btn g-bot" href="\/#registro" data-cta="oferta-cerrada-llamada">Agenda tu llamada 1 a 1<\/a>/);
    // y la puerta de miembros ya no manda al bootcamp a quien no es miembro
    const puerta = await (await fetch(app.url + "/miembros/")).text();
    assert.match(puerta, /¿No eres miembro todavía\? <a href="\/">Mira cómo entrar a La Komu<\/a>/);
    assert.equal(/se abre en el bootcamp/.test(puerta), false);
    const priv = await (await fetch(app.url + "/privacidad/")).text();
    assert.match(priv, /Si pides una llamada 1 a 1/);
    assert.match(priv, /se guarda junto a tu nombre y tu correo/);
    assert.match(priv, /se guardan separadas de tu nombre y correo/, "lo del bootcamp no cambia");
    const ll = await fetch(app.url + "/llamada/");
    assert.deepEqual([ll.status, ll.headers.get("x-robots-tag")], [200, "noindex"]);
    const pag = await ll.text();
    assert.match(pag, /href="https:\/\/wa\.me\/51906021067"[^>]*data-msg="[^"]*llamada 1 a 1/);
    assert.equal(/\[(PENDIENTE|CONFIRMAR|LINK|URL)/.test(pag.replace(/<(script|style)[\s\S]*?<\/\1>/g, "")), false);
    const sin = await fetch(app.url + "/llamada", { redirect: "manual" });
    assert.deepEqual([sin.status, sin.headers.get("location")], [301, "/llamada/"]);
  } finally { app.cerrar(); b.cerrar(); }
});

test("llamada 1 a 1: en producción no se abre sin su lista de Brevo; con LLAMADA_LINK el botón lleva a elegir día y hora", async () => {
  const { llamadaActiva, llamadaCtx } = await import("../server/render.mjs");
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  assert.equal(llamadaActiva(cfg, { MODO: "produccion" }), false);
  assert.equal(llamadaActiva(cfg, { MODO: "produccion", BREVO_LIST_ID_LLAMADAS: "52" }), true);
  assert.equal(llamadaActiva(cfg, { MODO: "produccion", BREVO_LIST_ID_LLAMADAS: "52", LLAMADA: "no" }), false);
  assert.equal(llamadaActiva({ ...cfg, sala: { ...cfg.sala, cierreRegistro: "" } }, {}), false, "sin cierre del registro no hay modo llamada");
  assert.match(llamadaCtx(cfg, { LLAMADA_LINK: "https://calendly.com/ejemplo/llamada" }).llBotonHtml, /href="https:\/\/calendly\.com\/ejemplo\/llamada"[^>]*>Elegir día y hora</);
  assert.equal(llamadaCtx(cfg, { LLAMADA_LINK: "javascript:alert(1)" }).llBotonHtml, "", "un link que no es https no sale; sin WhatsApp, sin botón");
});

test("cupos cerrados: con cierreRegistro vacío no cierra nunca", async () => {
  const b = await brevoFalso();
  const app = await levantar(envBrevo(b), { ahora: () => Date.parse("2027-01-10T12:00:00Z"), ajustarCfg: (c) => { c.sala.cierreRegistro = ""; } });
  try {
    const r = await registro(app, { correo: "enero@ejemplo.com" });
    assert.equal(r.status, 200);
  } finally { app.cerrar(); b.cerrar(); }
});
