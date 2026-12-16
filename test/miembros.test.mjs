import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearApp } from "../server/server.mjs";
import { firmaWhop } from "../server/vip.mjs";
import { validarCatalogo, archivoValido, Miembros } from "../server/miembros.mjs";

const silencio = { log() {}, info() {}, warn() {}, error() {} };
const TOKEN = "clave-de-prueba-123";
const SECRETO = "ws_secreto_de_prueba_0123456789abcdef";

const catalogo = {
  cursos: [
    { id: "onboarding", titulo: "Onboarding", texto: "para todos", portada: "onboarding.jpg", nivel: "basico", secciones: [{ titulo: null, lecciones: [{ id: "l1", titulo: "Hola", texto: "bienvenido", video: "l1.mp4" }] }] },
    { id: "camino", titulo: "Camino al Millón", texto: "premium", portada: "camino.jpg", nivel: "premium", secciones: [{ titulo: "Prólogo", lecciones: [{ id: "p1", titulo: "Sesión 0", texto: "secreto", video: "p1.mp4", recursos: [{ titulo: "guía", archivo: "p1.pdf" }] }, { id: "p2", titulo: "Sesión 1", pendiente: true }] }] },
  ],
};

async function levantar(env = {}, otroFetch = null, ahora = null) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-miembros-"));
  const correos = [];
  const fetchImpl = async (url, init) => {
    if (String(url).endsWith("/smtp/email")) { correos.push(JSON.parse(init.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
    const otra = otroFetch?.(String(url), init);
    if (otra) return otra;
    return new Response("{}", { status: 200 });
  };
  const app = await crearApp({ DATA_DIR: dir, OFERTA_CUPOS_EXTRA: "0", OFERTA_QUEDAN_MAXIMO: "no", ADMIN_TOKEN: TOKEN, SITE_URL: "https://lakomu.test", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", MIEMBROS_REMITENTE: "rodrigo@usapablo.com", WHOP_WEBHOOK_SECRET: SECRETO, MEMBRESIA_WHOP: "prod_MEMB", ...env }, { log: silencio, sinWorker: true, fetchImpl, ...(ahora ? { ahora } : {}) });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const admin = (ruta, init = {}) => fetch(base + ruta, { ...init, headers: { authorization: "Bearer " + TOKEN, ...(init.headers || {}) } });
  return { app, dir, base, admin, correos };
}
const CLAVE = "clave-de-prueba-9";
const JSON_POST = (cuerpo) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
// el botón del correo («Crear mi contraseña») o, desde el panel, el link que entra directo
const linkDe = (correo) => correo.htmlContent.match(/href="(https:\/\/lakomu\.test\/miembros\/(?:entrar\/\?t=|\?crear=)[^"]+)"/)[1].replace(/&amp;/g, "&");
const galleta = (r) => { const c = (r.headers.get("set-cookie") || "").match(/lk_m=([^;]+)/); return c ? "lk_m=" + c[1] : ""; };
/** Entra con un link: el del correo crea la contraseña (CLAVE) y deja la sesión; el del panel entra directo. */
async function entrar(base, link, clave = CLAVE) {
  const crear = link.match(/[?&]crear=([^&]+)/);
  const r = crear ? await fetch(base + "/api/miembros/clave", JSON_POST({ t: crear[1], clave })) : await fetch(link.replace("https://lakomu.test", base), { redirect: "manual" });
  return { r, cookie: galleta(r) };
}
async function entrarConClave(base, correo, clave = CLAVE) {
  const r = await fetch(base + "/api/miembros/entrar", JSON_POST({ correo, clave }));
  return { r, cookie: galleta(r) };
}
async function subirTodo(admin) {
  for (const [n, b] of [["onboarding.jpg", "img"], ["camino.jpg", "img2"], ["l1.mp4", "0123456789".repeat(100)], ["p1.mp4", "premium-video"], ["p1.pdf", "pdf"]]) {
    const r = await admin("/api/admin/miembros/archivo/" + n, { method: "PUT", body: b });
    assert.equal(r.status, 200, n);
  }
  assert.equal((await admin("/api/admin/miembros/cursos", { method: "PUT", body: JSON.stringify(catalogo) })).status, 200);
}

test("catálogo: valida ids, archivos y links; los nombres de archivo no salen de la carpeta", () => {
  assert.equal(validarCatalogo(catalogo).cursos.length, 2);
  assert.throws(() => validarCatalogo({ cursos: [{ id: "Mal Id", secciones: [] }] }), /id inválido/);
  assert.throws(() => validarCatalogo({ cursos: [{ id: "a", secciones: [{ lecciones: [{ id: "x", video: "../secreto" }] }] }] }), /video inválido/);
  assert.throws(() => validarCatalogo({ cursos: [{ id: "a", secciones: [{ lecciones: [{ id: "x", videoExterno: "http://x.com" }] }] }] }), /https/);
  for (const malo of ["../x.mp4", ".env", "a/b.mp4", "x.exe", "secreto", ""]) assert.equal(archivoValido(malo), false, malo);
  assert.equal(archivoValido("4c96ab6f.mp4"), true);
});

test("login: al miembro le llega el correo para crear su contraseña, entra con cookie y ve según su nivel; los demás no", async () => {
  const { base, admin, correos, app } = await levantar();
  try {
    await subirTodo(admin);
    const imp = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [{ correo: "Ana@X.com", nombre: "Ana Pérez", nivel: "premium", origen: "skool" }, { correo: "beto@x.com", nivel: "basico" }, { correo: "malo" }] }) })).json();
    assert.deepEqual([imp.nuevos, imp.malos, imp.conteo.total], [2, 1, 2]);
    assert.equal(correos.length, 0, "importar no manda correos");

    // un correo que no es miembro: misma respuesta, ningún correo
    const no = await fetch(base + "/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ correo: "nadie@x.com" }) });
    assert.deepEqual([no.status, (await no.json()).ok], [200, true]);
    assert.equal(correos.length, 0);

    await fetch(base + "/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ correo: "ana@x.com" }) });
    assert.equal(correos.length, 1);
    assert.equal(correos[0].to[0].email, "ana@x.com");
    assert.equal(correos[0].sender.email, "rodrigo@usapablo.com");
    // un segundo pedido en el mismo minuto no manda otro correo
    await fetch(base + "/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ correo: "ana@x.com" }) });
    assert.equal(correos.length, 1);

    assert.match(linkDe(correos[0]), /\/miembros\/\?crear=/, "el correo trae el botón para crear la contraseña");
    const { r, cookie } = await entrar(base, linkDe(correos[0]));
    assert.equal(r.status, 200);
    assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    const yo = await (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).json();
    assert.deepEqual({ ...yo.yo, desde: undefined }, { nombre: "Ana Pérez", correo: "ana@x.com", nivel: "premium", desde: undefined });
    const cursos = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie } })).json()).cursos;
    assert.equal(cursos.every((c) => c.abierto), true);
    const p = cursos[1].secciones[0].lecciones;
    assert.equal(p[0].video, "/miembros/archivo/p1.mp4");
    assert.equal(p[0].recursos[0].url, "/miembros/archivo/p1.pdf");
    assert.equal(p[1].pendiente, true);

    // video con Range; sin sesión, 401
    const v = await fetch(base + "/miembros/archivo/l1.mp4", { headers: { cookie, range: "bytes=10-19" } });
    assert.deepEqual([v.status, v.headers.get("content-range"), await v.text()], [206, "bytes 10-19/1000", "0123456789"]);
    assert.equal((await fetch(base + "/miembros/archivo/l1.mp4")).status, 401);
    assert.equal((await fetch(base + "/miembros/archivo/no-esta.mp4", { headers: { cookie } })).status, 404);

    // el básico no ve el curso premium: ni su texto, ni su video
    const { link } = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "beto@x.com" }) })).json();
    const b = await entrar(base, link);
    const cb = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie: b.cookie } })).json()).cursos;
    assert.deepEqual(cb.map((c) => c.abierto), [true, false]);
    assert.equal(cb[1].secciones, undefined);
    assert.equal(JSON.stringify(cb).includes("secreto"), false);
    assert.equal((await fetch(base + "/miembros/archivo/p1.mp4", { headers: { cookie: b.cookie } })).status, 403);
    assert.equal((await fetch(base + "/miembros/archivo/camino.jpg", { headers: { cookie: b.cookie } })).status, 200, "las portadas se ven con candado");

    // dar de baja corta la sesión al momento
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "beto@x.com" }) });
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie: b.cookie } })).status, 401);
    // cookie inventada o link alterado
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie: cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A")) } })).status, 401);
    const malo = await fetch(base + "/miembros/entrar/?t=" + "x".repeat(40) + ".abc", { redirect: "manual" });
    assert.equal(malo.headers.get("location"), "/miembros/?enlace=vencido");
  } finally { app.cerrar(); }
});

test("panel: sin la clave no hay nada; un nombre de archivo raro no se sube", async () => {
  const { base, admin, app } = await levantar();
  try {
    for (const [m, r] of [["GET", "/api/admin/miembros"], ["PUT", "/api/admin/miembros/cursos"], ["PUT", "/api/admin/miembros/archivo/x.mp4"]]) assert.equal((await fetch(base + r, { method: m, body: m === "GET" ? undefined : "x" })).status, 401, r);
    assert.equal((await admin("/api/admin/miembros/archivo/..%2F..%2Fetc.mp4", { method: "PUT", body: "x" })).status, 400);
    assert.equal((await admin("/api/admin/miembros/archivo/x.sh", { method: "PUT", body: "x" })).status, 400);
    const r = await admin("/api/admin/miembros/cursos", { method: "PUT", body: JSON.stringify({ cursos: [{ id: "MAL" }] }) });
    assert.equal(r.status, 400);
  } finally { app.cerrar(); }
});

test("Whop: el pago de la membresía da de alta como premium y manda la bienvenida una sola vez; el reembolso quita el acceso", async () => {
  const { base, admin, correos, app } = await levantar();
  try {
    await subirTodo(admin);
    let n = 0;
    const aviso = async (ev) => {
      const id = "msg_" + ++n, ts = String(Math.floor(Date.now() / 1000)), cuerpo = JSON.stringify(ev);
      return fetch(base + "/api/whop", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo), "content-type": "application/json" }, body: cuerpo });
    };
    const pago = { type: "payment.succeeded", data: { id: "pay_M1", product_id: "prod_MEMB", plan_id: "plan_X", customer_email: "Caro@Y.com", user: { name: "Carolina" }, usd_total: 300 } };
    const r1 = await (await aviso(pago)).json();
    assert.equal(r1.membresia, true);
    assert.equal(correos.length, 1);
    assert.match(correos[0].subject, /Bienvenido/);
    await aviso(pago); // Whop puede repetir el aviso (otro webhook-id)
    assert.equal(correos.length, 1, "no se repite la bienvenida");
    const lista = (await (await admin("/api/admin/miembros")).json()).miembros;
    assert.deepEqual(lista.map((m) => [m.correo, m.nivel, m.origen, m.nombre]), [["caro@y.com", "premium", "whop", "Carolina"]]);
    const { cookie } = await entrar(base, linkDe(correos[0]));
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status, 200);
    // otro producto (Pablo) no da acceso
    await aviso({ type: "payment.succeeded", data: { id: "pay_P", product_id: "prod_PABLO", customer_email: "otro@y.com" } });
    assert.equal((await (await admin("/api/admin/miembros")).json()).miembros.length, 1);
    // reembolso
    await aviso({ type: "refund.created", data: { payment_id: "pay_M1", status: "succeeded", amount: 300 } });
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status, 401);
  } finally { app.cerrar(); }
});

test("un miembro de Skool que además paga no pierde el acceso si le reembolsan; la lista sobrevive a un reinicio", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-m2-"));
  const m = new Miembros({ dir, log: silencio });
  await m.iniciar();
  await m.anotar({ tipo: "alta", correo: "d@x.com", nivel: "vip", origen: "skool" });
  await m.anotar({ tipo: "alta", correo: "d@x.com", nivel: "premium", origen: "whop", pago: "pay_1" });
  assert.equal(m.get("d@x.com").nivel, "vip", "una segunda alta no baja el nivel");
  await m.anotar({ tipo: "baja", correo: "d@x.com", pago: "pay_1", motivo: "reembolso" });
  assert.ok(m.get("d@x.com"));
  const otra = new Miembros({ dir, log: silencio });
  await otra.iniciar();
  assert.equal(otra.get("d@x.com").origen, "skool+whop");
  assert.equal(otra.verificar(m.sesion("d@x.com"), "sesion")?.correo, "d@x.com", "mismo secreto después de reiniciar");
  assert.equal(otra.verificar(m.enlace("d@x.com"), "sesion"), null, "un link no sirve como sesión");
});

test("juego: puntos por clase vista, curso terminado, día y misiones; sube de nivel, racha y ranking", async () => {
  let ahora = Date.parse("2026-12-14T15:00:00Z");
  const { base, admin, app } = await levantar();
  app.juego.ahora = () => ahora;
  try {
    await subirTodo(admin);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [
      { correo: "ana@x.com", nombre: "Ana Torres", nivel: "premium", origen: "skool", skoolNivel: 3, skoolPts: 40 },
      { correo: "beto@x.com", nombre: "Beto", nivel: "basico", origen: "skool" },
    ] }) });
    const { cookie } = await entrar(base, "https://lakomu.test/miembros/entrar/?t=" + app.miembros.enlace("ana@x.com"));
    const h = { cookie, "content-type": "application/json" };
    // Skool: nivel 3 → arranca con 100 pts (el piso del nivel 3), y el primer día suma 5
    let j = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie } })).json()).juego;
    assert.equal(j.pts, 105);
    assert.equal(j.rango.n, 3);
    assert.equal(j.racha, 1);
    assert.equal(j.deSkool, true);
    // el mismo día no vuelve a sumar
    j = (await (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).json()).juego;
    assert.equal(j.pts, 105);
    // clase vista: +10 y la misión de la primera clase (+10); repetirla no suma
    const vista = (curso, leccion) => fetch(base + "/api/miembros/juego", { method: "POST", headers: h, body: JSON.stringify({ accion: "vista", curso, leccion }) });
    let r = await (await vista("onboarding", "l1")).json();
    assert.equal(r.ganados, 10 + 10 + 50 + 30); // y como Onboarding tiene una sola clase: curso terminado (+50) y la misión del primer curso (+30)
    assert.equal((await (await vista("onboarding", "l1")).json()).ganados, 0);
    assert.equal((await vista("onboarding", "nada")).status, 404);
    // perfil (kasa) y misiones que marca la persona; las automáticas no se pueden marcar a mano
    r = await (await fetch(base + "/api/miembros/juego", { method: "POST", headers: h, body: JSON.stringify({ accion: "perfil", kasa: "inversionista", meta: "invertir" }) })).json();
    assert.equal(r.ganados, 20);
    assert.equal(r.juego.perfil.kasa, "inversionista");
    assert.equal((await fetch(base + "/api/miembros/juego", { method: "POST", headers: h, body: JSON.stringify({ accion: "mision", id: "racha-3" }) })).status, 400);
    r = await (await fetch(base + "/api/miembros/juego", { method: "POST", headers: h, body: JSON.stringify({ accion: "mision", id: "pablo" }) })).json();
    assert.equal(r.ganados, 20);
    assert.equal(r.juego.pts, 105 + 100 + 20 + 20); // 245
    // tres días seguidos: racha 3 y su misión
    ahora += 86400000; await fetch(base + "/api/miembros/yo", { headers: { cookie } });
    ahora += 86400000;
    j = (await (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).json()).juego;
    assert.equal(j.racha, 3);
    assert.equal(j.misiones.find((m) => m.id === "racha-3").hecha, true);
    assert.equal(j.pts, 245 + 5 + 5 + 15); // 270 → nivel 4
    assert.equal(j.rango.n, 4);
    assert.equal(j.rango.titulo, "Nivel 4", "los niveles ya no tienen nombre");
    assert.equal(j.rango.emoji, undefined);
    // un día sin entrar corta la racha
    ahora += 2 * 86400000;
    j = (await (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).json()).juego;
    assert.equal(j.racha, 1);
    // ranking: los puntos de Skool no cuentan para el mes; se ve el nombre corto y no el correo
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "puntos", correo: "beto@x.com", pts: 500, motivo: "Fue a la clase en vivo" }) });
    const rk = await (await fetch(base + "/api/miembros/ranking?cual=mes", { headers: { cookie } })).json();
    assert.deepEqual(rk.top.map((f) => f.nombre), ["Beto", "Ana T."]);
    assert.equal(rk.yo.pos, 2);
    assert.equal(rk.yo.pts, j.pts - 100);
    assert.ok(!JSON.stringify(rk).includes("@"));
    assert.equal((await fetch(base + "/api/miembros/ranking")).status, 401);
    // el basico no puede marcar clases de un curso premium
    const b = await entrar(base, "https://lakomu.test/miembros/entrar/?t=" + app.miembros.enlace("beto@x.com"));
    assert.equal((await fetch(base + "/api/miembros/juego", { method: "POST", headers: { cookie: b.cookie, "content-type": "application/json" }, body: JSON.stringify({ accion: "vista", curso: "camino", leccion: "p1" }) })).status, 403);
    // y todo sobrevive a un reinicio
    await app.juego.leer();
    assert.equal(app.juego.estado("ana@x.com").pts, j.pts);
    // el panel ve los puntos
    const lista = await (await admin("/api/admin/miembros")).json();
    assert.equal(lista.miembros.find((m) => m.correo === "beto@x.com").pts, 500);
  } finally { await app.cerrar(); }
});

test("archivos por partes: se agregan en orden, 409 dice dónde quedó, y recién al completar se sirve", async () => {
  const { app, base } = await levantar();
  try {
    const h = { authorization: "Bearer " + TOKEN, "content-type": "application/octet-stream" };
    const url = (d, t) => `${base}/api/admin/miembros/archivo/partes.mp4?desde=${d}&total=${t}`;
    let r = await fetch(url(0, 10), { method: "PUT", headers: h, body: "01234" });
    assert.deepEqual(await r.json(), { ok: true, nombre: "partes.mp4", tiene: 5, total: 10 });
    const lista = await (await fetch(base + "/api/admin/miembros/archivos", { headers: h })).json();
    assert.ok(!lista.archivos.some((a) => a.nombre === "partes.mp4"), "a medias no aparece");
    r = await fetch(url(1, 10), { method: "PUT", headers: h, body: "x" });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).tiene, 5);
    r = await fetch(url(5, 10), { method: "PUT", headers: h, body: "56789" });
    assert.equal((await r.json()).completo, true);
    const lista2 = await (await fetch(base + "/api/admin/miembros/archivos", { headers: h })).json();
    assert.equal(lista2.archivos.find((a) => a.nombre === "partes.mp4").bytes, 10);
    r = await fetch(url(0, 4), { method: "PUT", headers: h, body: "123456" });
    assert.equal(r.status, 400);
  } finally { app.server.close(); }
});

test("kasa: propone la del bootcamp (CASA en Brevo), la copa suma por kasa y el nombre se puede cambiar", async () => {
  let consultas = 0;
  const { base, admin } = await levantar({}, (url) => {
    if (!url.includes("/contacts/")) return null;
    consultas++;
    if (url.includes("ana%40x.com")) return new Response(JSON.stringify({ attributes: { CASA: "inversionista" } }), { status: 200 });
    if (url.includes("beto%40x.com")) return new Response(JSON.stringify({ attributes: { CASA: "otra cosa" } }), { status: 200 });
    return new Response('{"code":"document_not_found"}', { status: 404 });
  });
  await subirTodo(admin);
  const sesion = async (correo, nombre) => {
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo, nombre, nivel: "premium" }) });
    const { link } = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo }) })).json();
    return (await entrar(base, link)).cookie;
  };
  const ana = await sesion("ana@x.com", "Ana Torres"), beto = await sesion("beto@x.com", "Beto"), caro = await sesion("caro@x.com", "");
  const pedir = (ruta, cookie, cuerpo) => fetch(base + ruta, { headers: { cookie, "content-type": "application/json" }, ...(cuerpo ? { method: "POST", body: JSON.stringify(cuerpo) } : {}) });

  assert.equal((await fetch(base + "/api/miembros/kasa")).status, 401, "sin sesión no se pregunta por nadie");
  assert.equal((await (await pedir("/api/miembros/kasa", ana)).json()).kasa, "inversionista");
  assert.equal((await (await pedir("/api/miembros/kasa", ana)).json()).kasa, "inversionista");
  assert.equal(consultas, 1, "la segunda vez sale de memoria");
  assert.equal((await (await pedir("/api/miembros/kasa", beto)).json()).kasa, "", "un valor que no es una kasa no se propone");
  assert.equal((await (await pedir("/api/miembros/kasa", caro)).json()).kasa, "", "quien no estuvo en el bootcamp no tiene kasa");

  // la copa: cada kasa suma los puntos de los suyos
  await pedir("/api/miembros/cursos", ana); await pedir("/api/miembros/cursos", beto); await pedir("/api/miembros/cursos", caro); // el día: +5 cada uno
  await pedir("/api/miembros/juego", ana, { accion: "perfil", kasa: "inversionista", meta: "x" }); // +20
  await pedir("/api/miembros/juego", beto, { accion: "perfil", kasa: "inversionista", meta: "x" }); // +20
  await pedir("/api/miembros/juego", caro, { accion: "perfil", kasa: "ahorrador", meta: "x" }); // +20
  await pedir("/api/miembros/juego", caro, { accion: "vista", curso: "onboarding", leccion: "l1" }); // +10 clase, +10 misión, +50 curso, +30 misión
  const rk = await (await pedir("/api/miembros/ranking?cual=mes", ana)).json();
  const copa = Object.fromEntries(rk.kasas.map((k) => [k.kasa, k]));
  const resumen = (k) => ({ kasa: k.kasa, puesto: k.puesto, pts: k.pts, miembros: k.miembros, top: k.top.length });
  assert.deepEqual(resumen(copa.inversionista), { kasa: "inversionista", puesto: 2, pts: 50, miembros: 2, top: 2 });
  assert.deepEqual(resumen(copa.ahorrador), { kasa: "ahorrador", puesto: 1, pts: 125, miembros: 1, top: 1 });
  assert.deepEqual(resumen(copa.emprendedor), { kasa: "emprendedor", puesto: 3, pts: 0, miembros: 0, top: 0 });
  assert.equal(copa.inversionista.yo.pos, 1, "su puesto dentro de su kasa");
  assert.equal(copa.ahorrador.yo, null);
  assert.equal(rk.top.find((f) => f.yo).kasa, "inversionista");

  // el nombre: se limpia, y es el que sale en el ranking
  assert.equal((await pedir("/api/miembros/juego", caro, { accion: "nombre", nombre: " " })).status, 400);
  const n = await (await pedir("/api/miembros/juego", caro, { accion: "nombre", nombre: "  <b>Carolina</b>   Díaz-Ñahui 🚀 " })).json();
  assert.equal(n.nombre, "bCarolinab Díaz-Ñahui");
  await pedir("/api/miembros/juego", caro, { accion: "nombre", nombre: "Carolina Díaz" });
  const yo = await (await pedir("/api/miembros/yo", caro)).json();
  assert.equal(yo.yo.nombre, "Carolina Díaz");
  assert.equal((await (await pedir("/api/miembros/ranking?cual=mes", caro)).json()).top[0].nombre, "Carolina D.");
});

test("lo que el miembro no debe ver: lecciones vacías u ocultas no salen ni cuentan para terminar el curso; el título va sin la barra de Skool", async () => {
  const { base, admin, app } = await levantar();
  try {
    await admin("/api/admin/miembros/archivo/a.mp4", { method: "PUT", body: "video" });
    const cat = { cursos: [
      { id: "uno", titulo: "Uno", nivel: "basico", secciones: [{ titulo: "A", lecciones: [{ id: "a", titulo: "💰 | Mira esto primero", video: "a.mp4" }, { id: "b", titulo: "Cómo usár Skool", texto: "ya no" }, { id: "c", titulo: "Solo un adjunto que falta" }] }, { titulo: "Vacía", lecciones: [{ id: "d", titulo: "Nueva página" }] }] },
      { id: "dos", titulo: "Marketplace", nivel: "basico", secciones: [{ titulo: null, lecciones: [{ id: "e", titulo: "Nueva página" }] }] },
      { id: "tres", titulo: "Tres", nivel: "basico", secciones: [{ titulo: null, lecciones: [{ id: "f", titulo: "Falta el video", video: "f.mp4" }] }] },
    ] };
    assert.equal((await admin("/api/admin/miembros/cursos", { method: "PUT", body: JSON.stringify(cat) })).status, 200);
    app.miembros.ponerOcultas(["Cómo usar Skool"]);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo: "ana@x.com", nombre: "Ana", nivel: "premium" }) });
    const { link } = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "ana@x.com" }) })).json();
    const { cookie } = await entrar(base, link);
    const cursos = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie } })).json()).cursos;
    assert.deepEqual(cursos.map((c) => c.lecciones), [1, 0, 1]);
    assert.deepEqual(cursos[0].secciones.map((s) => s.lecciones.map((l) => l.titulo)), [["💰 Mira esto primero"]]);
    // el panel sigue viendo el catálogo completo
    assert.equal((await (await admin("/api/admin/miembros/cursos")).json()).cursos[0].secciones.length, 2);
    const jugar = (cuerpo) => fetch(base + "/api/miembros/juego", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    assert.equal((await jugar({ accion: "vista", curso: "uno", leccion: "c" })).status, 404, "una lección que no se ve no da puntos");
    assert.equal((await jugar({ accion: "vista", curso: "tres", leccion: "f" })).status, 409, "ni una cuyo video todavía no está");
    const r = await (await jugar({ accion: "vista", curso: "uno", leccion: "a" })).json();
    assert.deepEqual(r.juego.cursos, ["uno"], "con su única clase visible, el curso queda terminado");
  } finally { app.cerrar(); }
});

test("cerrar sesión corta esa cookie en el servidor; un link que no venció sigue sirviendo; reimportar no revive una baja", async () => {
  const { base, admin, app } = await levantar();
  try {
    const lista = [{ correo: "ana@x.com", nombre: "Ana", nivel: "premium", origen: "skool" }, { correo: "beto@x.com", nombre: "", nivel: "premium", origen: "skool" }];
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista }) });
    const { link } = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "ana@x.com" }) })).json();
    const { cookie } = await entrar(base, link);
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status, 200);
    await new Promise((ok) => setTimeout(ok, 5));
    assert.equal((await fetch(base + "/api/miembros/salir", { method: "POST", headers: { cookie } })).status, 200);
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status, 401, "la cookie copiada ya no entra");
    await new Promise((ok) => setTimeout(ok, 5));
    const otra = await entrar(base, link);
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie: otra.cookie } })).status, 200, "el link sigue valiendo hasta que venza");
    // sin nombre, el ranking no muestra nada del correo
    const b = await entrar(base, (await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "beto@x.com" }) })).json()).link);
    await fetch(base + "/api/miembros/yo", { headers: { cookie: b.cookie } }); // el día: +5, ya sale en el ranking
    const rk = await (await fetch(base + "/api/miembros/ranking?cual=siempre", { headers: { cookie: b.cookie } })).json();
    assert.equal(rk.top.find((f) => f.yo).nombre, "Komunitario");
    // baja y reimportar
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "beto@x.com" }) });
    const imp = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista }) })).json();
    assert.deepEqual([imp.nuevos, imp.ya, imp.bajas], [0, 1, 1]);
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie: b.cookie } })).status, 401);
  } finally { app.cerrar(); }
});

test("membresía: un reembolso parcial o que falla no quita el acceso; el completo sí", async () => {
  const { base, app } = await levantar();
  try {
    const aviso = (tipo, data, id) => {
      const cuerpo = JSON.stringify({ type: tipo, data });
      const ts = String(Math.floor(Date.now() / 1000));
      return fetch(base + "/api/whop", { method: "POST", headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo) }, body: cuerpo });
    };
    assert.equal((await aviso("payment.succeeded", { id: "pay_M1", product_id: "prod_MEMB", customer_email: "caro@x.com", usd_total: 300, currency: "usd", user: { name: "Caro" } }, "m1")).status, 200);
    const activo = () => Boolean(app.miembros.get("caro@x.com"));
    assert.equal(activo(), true);
    await aviso("refund.created", { id: "ref_1", payment_id: "pay_M1", status: "succeeded", amount: 10 }, "m2");
    assert.equal(activo(), true, "le devolvieron los US$ 10 del Pase VIP: sigue adentro");
    await aviso("refund.created", { id: "ref_2", payment_id: "pay_M1", status: "pending", amount: 300 }, "m3");
    assert.equal(activo(), true, "pendiente todavía no es reembolso");
    await aviso("refund.updated", { id: "ref_2", payment_id: "pay_M1", status: "failed", amount: 300 }, "m4");
    assert.equal(activo(), true);
    await aviso("refund.updated", { id: "ref_3", payment_id: "pay_M1", status: "succeeded", amount: 300 }, "m5");
    assert.equal(activo(), false, "el reembolso completo y hecho sí quita el acceso");
  } finally { app.cerrar(); }
});

test("link corto: entra igual que el largo, aguanta mayúsculas, vence, y no sirve después de una baja", async () => {
  const { base, admin, app } = await levantar();
  try {
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo: "ana@x.com", nombre: "Ana", nivel: "premium" }) });
    const r = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "ana@x.com", corto: true }) })).json();
    assert.match(r.corto, /^https:\/\/lakomu\.test\/m\/[a-z2-9]{10}$/);
    const a = await entrar(base, r.corto);
    assert.deepEqual([a.r.status, a.r.headers.get("location")], [302, "/miembros/"]);
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie: a.cookie } })).status, 200);
    // el teclado del celular lo pone en mayúsculas
    assert.equal((await entrar(base, r.corto.replace(/[^/]+$/, (c) => c.toUpperCase()))).r.headers.get("location"), "/miembros/");
    // uno cortado o inventado: a la puerta, sin cookie
    const malo = await entrar(base, r.corto.slice(0, -3));
    assert.deepEqual([malo.r.headers.get("location"), malo.cookie], ["/miembros/?enlace=vencido", ""]);
    // sobrevive a un reinicio y muere con la baja
    await app.miembros.leer();
    assert.equal((await entrar(base, r.corto)).r.headers.get("location"), "/miembros/");
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "ana@x.com" }) });
    assert.equal((await entrar(base, r.corto)).r.headers.get("location"), "/miembros/?enlace=vencido");
    // sin «corto» no se crea ninguno
    assert.equal((await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "ana@x.com" }) })).json()).corto, undefined);
  } finally { app.cerrar(); }
});

test("una clase con video cuenta al 70 %: hace falta darle play y que pase el tiempo (a 2x como mucho); adelantarla no sirve", async () => {
  let ahora = Date.parse("2026-12-14T15:00:00Z");
  const { base, admin, app } = await levantar();
  app.juego.ahora = () => ahora;
  try {
    for (const [n, b] of [["v.mp4", "video"]]) assert.equal((await admin("/api/admin/miembros/archivo/" + n, { method: "PUT", body: b })).status, 200);
    const cat = { cursos: [{ id: "uno", titulo: "Uno", texto: "", nivel: "basico", secciones: [{ titulo: null, lecciones: [
      { id: "a", titulo: "Con video", video: "v.mp4", seg: 1000, recursos: [{ titulo: "Mejora tu plan", url: "https://www.skool.com/lakomu/plans" }, { titulo: "Plantilla", url: "https://docs.google.com/x" }] },
      { id: "b", titulo: "Solo texto", texto: "hola" },
    ] }] }] };
    assert.equal((await admin("/api/admin/miembros/cursos", { method: "PUT", body: JSON.stringify(cat) })).status, 200);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "alta", correo: "ana@x.com", nombre: "Ana", nivel: "basico" }) });
    const { cookie } = await entrar(base, "https://lakomu.test/miembros/entrar/?t=" + app.miembros.enlace("ana@x.com"));
    const jugar = (b) => fetch(base + "/api/miembros/juego", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(b) });
    // nada manda de vuelta a Skool
    const cursos = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie } })).json()).cursos;
    assert.deepEqual(cursos[0].secciones[0].lecciones[0].recursos.map((r) => r.titulo), ["Plantilla"]);
    // sin darle play no se puede marcar
    let r = await jugar({ accion: "vista", curso: "uno", leccion: "a" });
    assert.equal(r.status, 425);
    assert.ok((await r.json()).falta > 300);
    // le da play y la adelanta hasta el final: tampoco
    assert.equal((await jugar({ accion: "viendo", curso: "uno", leccion: "a" })).status, 200);
    ahora += 60000;
    assert.equal((await jugar({ accion: "vista", curso: "uno", leccion: "a" })).status, 425);
    // un segundo «play» no reinicia el reloj
    await jugar({ accion: "viendo", curso: "uno", leccion: "a" });
    // a 2x, el 70 % de 1.000 s son 350 s
    ahora += 290000;
    r = await (await jugar({ accion: "vista", curso: "uno", leccion: "a" })).json();
    assert.equal(r.ok, true);
    assert.equal(r.ganados, 10 + 10, "la clase y la misión de la primera clase");
    // una clase sin video (solo texto) se marca a mano, como antes
    assert.equal((await (await jugar({ accion: "vista", curso: "uno", leccion: "b" })).json()).ganados, 10 + 50 + 30);
    assert.equal((await jugar({ accion: "viendo", curso: "uno", leccion: "nada" })).status, 404);
    // el play sobrevive a un reinicio
    await app.juego.leer();
    assert.equal(app.juego.faltaVer("ana@x.com", "a", 1000), 0);
  } finally { await app.cerrar(); }
});

test("reto por kasa: cada quien marca los pasos de su kasa (+5 la primera vez); el ranking sale por kasas, con el top de cada una", async () => {
  const { base, admin, app } = await levantar();
  try {
    await subirTodo(admin);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [
      { correo: "ana@x.com", nombre: "Ana Torres", nivel: "premium", origen: "skool" },
      { correo: "beto@x.com", nombre: "Beto Ruiz", nivel: "premium", origen: "skool" },
      { correo: "caro@x.com", nombre: "Caro", nivel: "premium", origen: "skool" },
    ] }) });
    const sesion = async (correo) => { const { cookie } = await entrar(base, "https://lakomu.test/miembros/entrar/?t=" + app.miembros.enlace(correo)); return { cookie, jugar: (b) => fetch(base + "/api/miembros/juego", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(b) }) }; };
    const ana = await sesion("ana@x.com"), beto = await sesion("beto@x.com"), caro = await sesion("caro@x.com");
    await fetch(base + "/api/miembros/yo", { headers: { cookie: caro.cookie } });
    // sin kasa no hay reto que marcar
    assert.equal((await ana.jugar({ accion: "paso", id: "inv-base-colchon" })).status, 404);
    await ana.jugar({ accion: "perfil", kasa: "inversionista", meta: "" });
    await beto.jugar({ accion: "perfil", kasa: "ahorrador", meta: "" });
    // el club trae el checklist de la kasa
    const club = (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie: ana.cookie } })).json()).club;
    const ids = club.retoKasa.inversionista.secciones.flatMap((s) => s.items.map((i) => i.id));
    assert.ok(ids.length > 15 && new Set(ids).size === ids.length, "ids únicos");
    // marcar suma 5 una sola vez; desmarcar no quita puntos y volver a marcar no suma de nuevo
    let r = await (await ana.jugar({ accion: "paso", id: ids[0] })).json();
    assert.equal(r.ganados, 5);
    assert.deepEqual(r.juego.pasos, [ids[0]]);
    r = await (await ana.jugar({ accion: "paso", id: ids[0], hecho: false })).json();
    assert.equal(r.ganados, 0);
    assert.deepEqual(r.juego.pasos, []);
    assert.equal((await (await ana.jugar({ accion: "paso", id: ids[0] })).json()).ganados, 0);
    // un paso de otra kasa (o inventado) no existe para ella; la kasa sin checklist no tiene pasos
    assert.equal((await ana.jugar({ accion: "paso", id: "no-existe" })).status, 404);
    assert.equal((await beto.jugar({ accion: "paso", id: ids[0] })).status, 404);
    // completarlo todo: +50 del reto, una sola vez
    let total = 0;
    for (const id of ids.slice(1)) total += (await (await ana.jugar({ accion: "paso", id })).json()).ganados;
    assert.equal(total, (ids.length - 1) * 5 + 50);
    assert.deepEqual(app.juego.estado("ana@x.com").retos, ["inversionista"]);
    // ranking por kasas: la de Ana va primera; cada kasa con su top y sin correos; quien no eligió kasa no sale en ninguna
    const rk = await (await fetch(base + "/api/miembros/ranking?cual=siempre", { headers: { cookie: ana.cookie } })).json();
    assert.deepEqual(rk.kasas.map((k) => [k.kasa, k.puesto]), [["inversionista", 1], ["ahorrador", 2], ["emprendedor", 3]]);
    assert.equal(rk.kasas[0].top[0].nombre, "Ana T.");
    assert.equal(rk.kasas[0].yo.pos, 1);
    assert.equal(rk.kasas[1].top[0].nombre, "Beto R.");
    assert.equal(rk.kasas[1].yo, null);
    assert.equal(rk.kasas[2].top.length, 0);
    assert.ok(!JSON.stringify(rk.kasas).includes("Caro") && !JSON.stringify(rk).includes("@"));
    assert.ok(rk.kasas[0].pts > rk.kasas[1].pts);
    // sobrevive a un reinicio
    await app.juego.leer();
    assert.equal(app.juego.estado("ana@x.com").pasos.length, ids.length);
  } finally { await app.cerrar(); }
});

test("pago en cuotas: si la siguiente cuota no llega se corta el acceso; al pagarla vuelve a entrar; quien pagó todo o viene de Skool no se toca", async () => {
  let ahora = Date.parse("2026-12-15T20:00:00-05:00");
  const { base, admin, correos, app } = await levantar({ MEMBRESIA_WHOP: "prod_MEMB", MEMBRESIA_LINK: "plan_UNO", MEMBRESIA_LINK_2: "plan_DOS", MEMBRESIA_LINK_3: "plan_TRES" }, null, () => ahora);
  try {
    await subirTodo(admin);
    let n = 0;
    const aviso = async (ev) => {
      const id = "msg_c" + ++n, ts = String(Math.floor(ahora / 1000)), cuerpo = JSON.stringify(ev);
      return fetch(base + "/api/whop", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo), "content-type": "application/json" }, body: cuerpo });
    };
    const paga = (id, plan, correo, usd) => aviso({ type: "payment.succeeded", data: { id, product_id: "prod_MEMB", plan_id: plan, customer_email: correo, usd_total: usd } });
    await paga("pay_A1", "plan_TRES", "ana@y.com", 110); // 3 cuotas
    await paga("pay_B1", "plan_DOS", "beto@y.com", 150); // 2 cuotas
    await paga("pay_C1", "plan_UNO", "caro@y.com", 300); // 1 pago
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [{ correo: "dani@y.com", nombre: "Dani", nivel: "premium", origen: "skool" }] }) });
    await paga("pay_D1", "plan_TRES", "dani@y.com", 110); // viene de Skool y además paga en cuotas
    assert.equal(correos.length, 4);
    const { cookie: cAna } = await entrar(base, linkDe(correos.find((c) => c.to[0].email === "ana@y.com")));
    const { cookie: cBeto } = await entrar(base, linkDe(correos.find((c) => c.to[0].email === "beto@y.com")));
    const entra = async (cookie) => (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status;
    const fichas = async () => Object.fromEntries((await (await admin("/api/admin/miembros")).json()).miembros.map((m) => [m.correo, m]));
    let f = await fichas();
    assert.deepEqual([f["ana@y.com"].cuotas.pagadas, f["ana@y.com"].cuotas.total], [1, 3]);
    assert.equal(f["caro@y.com"].cuotas, null, "un solo pago no es en cuotas");
    // al mes Ana paga la segunda; Beto no
    ahora += 30 * 86400000;
    await paga("pay_A2", "plan_TRES", "ana@y.com", 110);
    assert.equal(correos.length, 4, "la segunda cuota no repite la bienvenida");
    // día 36: todavía en los días de gracia
    ahora += 6 * 86400000 - 60000;
    assert.equal(await app.revisarCuotas(), 0);
    assert.equal(await entra(cBeto), 200);
    // pasó la gracia: se corta solo Beto (Ana pagó, Caro pagó todo, Dani viene de Skool)
    ahora += 2 * 60000;
    assert.equal(await app.revisarCuotas(), 1);
    assert.equal(await entra(cBeto), 401);
    assert.equal(await entra(cAna), 200);
    f = await fichas();
    assert.deepEqual([f["beto@y.com"].activo, f["beto@y.com"].baja], [false, "cuota"]);
    assert.equal(f["dani@y.com"].activo, true);
    assert.equal(f["caro@y.com"].activo, true);
    assert.equal(await app.revisarCuotas(), 0, "no se anota dos veces");
    // Beto paga la que debía: vuelve a entrar con un link nuevo (no es otra bienvenida) y ya no debe nada
    await paga("pay_B2", "plan_DOS", "beto@y.com", 150);
    assert.equal(correos.length, 5);
    assert.doesNotMatch(correos[4].subject, /Bienvenido/);
    // ya tenía su contraseña: el botón del correo solo lo lleva a entrar, y entra con la de siempre
    assert.match(correos[4].htmlContent, /href="https:\/\/lakomu\.test\/miembros\/"[^>]*>Entrar a La Komu</);
    assert.doesNotMatch(correos[4].htmlContent, /crear=/);
    const { cookie: cBeto2 } = await entrarConClave(base, "beto@y.com");
    assert.equal(await entra(cBeto2), 200);
    f = await fichas();
    assert.deepEqual([f["beto@y.com"].activo, f["beto@y.com"].cuotas.pagadas, f["beto@y.com"].cuotas.vence], [true, 2, 0]);
    // Ana deja de pagar la tercera: se corta a los 36 días de su último pago
    ahora += 40 * 86400000;
    assert.equal(await app.revisarCuotas(), 1);
    assert.equal(await entra(cAna), 401);
    // sobrevive a un reinicio
    await app.miembros.leer();
    assert.equal(app.miembros.get("ana@y.com"), null);
    assert.ok(app.miembros.get("beto@y.com"));
  } finally { app.cerrar(); }
});

test("contenido de otro volumen (MIEMBROS_CONTENIDO_DE): sirve sus videos y copia su catálogo una sola vez; los miembros son de cada app", async () => {
  // la primera app (la copia de prueba) tiene el catálogo y los archivos
  const a = await levantar();
  let b;
  try {
    await subirTodo(a.admin);
    await a.admin("/api/admin/miembros", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "alta", correo: "solo-a@x.com", nombre: "Solo A", nivel: "premium" }) });
    // la segunda (producción) apunta a la carpeta de la primera
    b = await levantar({ MIEMBROS_CONTENIDO_DE: path.join(a.dir, "miembros") });
    const lista = await (await b.admin("/api/admin/miembros")).json();
    assert.equal(lista.faltan, 0);
    assert.ok(lista.archivos >= 5);
    assert.equal(lista.miembros.length, 0, "los miembros no se comparten");
    assert.equal((await (await b.admin("/api/admin/miembros/cursos")).json()).cursos.length, 2);
    // un miembro de la segunda ve el video que está en la carpeta de la primera
    await b.admin("/api/admin/miembros", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "alta", correo: "ana@x.com", nombre: "Ana", nivel: "premium" }) });
    await fetch(b.base + "/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json", origin: "https://lakomu.test" }, body: JSON.stringify({ correo: "ana@x.com" }) });
    const { cookie } = await entrar(b.base, linkDe(b.correos.at(-1)));
    const v = await fetch(b.base + "/miembros/archivo/p1.mp4", { headers: { cookie } });
    assert.equal(v.status, 200);
    assert.equal(await v.text(), "premium-video");
    // el catálogo que se sube después a la segunda es solo suyo
    assert.equal((await b.admin("/api/admin/miembros/cursos", { method: "PUT", body: JSON.stringify({ cursos: [catalogo.cursos[0]] }) })).status, 200);
    assert.equal((await (await a.admin("/api/admin/miembros/cursos")).json()).cursos.length, 2);
    assert.equal(JSON.parse(await fs.readFile(path.join(b.dir, "miembros", "cursos.json"), "utf8")).cursos.length, 1);
  } finally { a.app.cerrar(); b?.app.cerrar(); }
});

test("contraseña: se crea con el botón del correo (una sola vez por link), se entra con correo y contraseña, olvidarla manda otro correo y cambiarla cierra las otras sesiones", async () => {
  let ahora = Date.parse("2026-12-15T21:00:00-05:00");
  const { base, admin, correos, app, dir } = await levantar({}, null, () => ahora);
  const entra = async (cookie) => (await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status;
  const pide = async (cuerpo, ruta = "/api/miembros/entrar") => { const r = await fetch(base + ruta, JSON_POST(cuerpo)); return [r.status, await r.json().catch(() => ({})), galleta(r)]; };
  try {
    await subirTodo(admin);
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [{ correo: "ana@x.com", nombre: "Ana Pérez", nivel: "premium", origen: "skool" }, { correo: "beto@x.com", nivel: "basico" }] }) });

    // primera vez: escribe su correo y le llega el botón «Crear mi contraseña»; a quien no es miembro, la misma respuesta y ningún correo
    assert.deepEqual((await pide({ correo: "nadie@x.com" })).slice(0, 2), [200, { ok: true, paso: "correo" }]);
    assert.equal(correos.length, 0);
    assert.deepEqual((await pide({ correo: "Ana@X.com" })).slice(0, 2), [200, { ok: true, paso: "correo" }]);
    assert.equal(correos.length, 1);
    assert.match(correos[0].subject, /Crea tu contraseña/);
    assert.match(correos[0].htmlContent, />Crear mi contraseña</);
    assert.deepEqual(correos[0].tags, ["lakomu-miembros", "crear-clave"]);
    const t1 = linkDe(correos[0]).match(/crear=([^&]+)/)[1];

    // la página pregunta de quién es el link antes de mostrar el formulario
    assert.deepEqual((await pide({ t: t1 }, "/api/miembros/clave")).slice(0, 2), [200, { ok: true, correo: "ana@x.com", tiene: false }]);
    assert.equal((await pide({ t: t1.slice(0, -2) + "xx" }, "/api/miembros/clave"))[0], 410, "link alterado");
    assert.equal((await pide({ t: app.miembros.enlace("ana@x.com") }, "/api/miembros/clave"))[0], 410, "un link de otra clase no sirve para crear la contraseña");
    assert.equal((await pide({ t: t1, clave: "corta" }, "/api/miembros/clave"))[0], 400);
    assert.equal((await pide({ t: t1, clave: 12345678 }, "/api/miembros/clave"))[0], 400);
    assert.equal(await entra(""), 401);

    // crea su contraseña y queda adentro
    ahora += 60000;
    const [st, cuerpo, c1] = await pide({ t: t1, clave: "mi-clave-secreta" }, "/api/miembros/clave");
    assert.deepEqual([st, cuerpo], [200, { ok: true, paso: "dentro" }]);
    assert.equal(await entra(c1), 200);
    // ese link ya se usó: no sirve para cambiarla otra vez
    assert.equal((await pide({ t: t1, clave: "otra-clave-distinta" }, "/api/miembros/clave"))[0], 410);
    assert.equal((await pide({ t: t1 }, "/api/miembros/clave"))[0], 410);

    // en el disco y en el panel solo queda el hash: nunca la contraseña
    const disco = await fs.readFile(path.join(dir, "miembros", "miembros.jsonl"), "utf8");
    assert.equal(disco.includes("mi-clave-secreta"), false);
    assert.match(disco, /"tipo":"clave","correo":"ana@x.com","hash":"s1\$/);
    const panel = await (await admin("/api/admin/miembros")).text();
    assert.equal(panel.includes("s1$"), false, "el hash no sale en el panel");
    assert.deepEqual(JSON.parse(panel).miembros.map((m) => [m.correo, m.clave]).sort(), [["ana@x.com", true], ["beto@x.com", false]]);

    // desde ahora, con su correo le piden la contraseña (y no le llega ningún correo)
    ahora += 5 * 60000;
    assert.deepEqual((await pide({ correo: "ana@x.com" })).slice(0, 2), [200, { ok: true, paso: "clave" }]);
    assert.equal(correos.length, 1);
    assert.equal((await pide({ correo: "ana@x.com", clave: "no-es-esta" }))[0], 401);
    assert.equal((await pide({ correo: "beto@x.com", clave: "mi-clave-secreta" }))[0], 401, "Beto todavía no tiene contraseña");
    assert.equal((await pide({ correo: "nadie@x.com", clave: "mi-clave-secreta" }))[0], 401);
    const [st2, , c2] = await pide({ correo: " ANA@x.com ", clave: "mi-clave-secreta" });
    assert.equal(st2, 200);
    assert.equal(await entra(c2), 200);

    // la olvidó: otro correo, ahora para cambiarla; al cambiarla se cierran las sesiones que tenía abiertas
    assert.deepEqual((await pide({ correo: "ana@x.com", olvide: true })).slice(0, 2), [200, { ok: true, paso: "correo" }]);
    assert.equal(correos.length, 2);
    assert.match(correos[1].subject, /Cambia tu contraseña/);
    assert.deepEqual(correos[1].tags, ["lakomu-miembros", "cambiar-clave"]);
    const t2 = linkDe(correos[1]).match(/crear=([^&]+)/)[1];
    assert.deepEqual((await pide({ t: t2 }, "/api/miembros/clave"))[1], { ok: true, correo: "ana@x.com", tiene: true });
    ahora += 60000;
    const [, , c3] = await pide({ t: t2, clave: "la-nueva-clave-2" }, "/api/miembros/clave");
    assert.deepEqual([await entra(c1), await entra(c2), await entra(c3)], [401, 401, 200]);
    assert.equal((await pide({ correo: "ana@x.com", clave: "mi-clave-secreta" }))[0], 401, "la vieja ya no sirve");
    assert.equal((await pide({ correo: "ana@x.com", clave: "la-nueva-clave-2" }))[0], 200);

    // la contraseña sobrevive a un reinicio (se relee del disco)
    await app.miembros.leer();
    assert.equal(await app.miembros.claveOk("ana@x.com", "la-nueva-clave-2"), true);
    assert.equal(await app.miembros.claveOk("ana@x.com", "mi-clave-secreta"), false);

    // 8 intentos malos seguidos bloquean ese correo 15 minutos, aunque después llegue la buena
    for (let i = 0; i < 8; i++) assert.equal((await pide({ correo: "ana@x.com", clave: "adivinando-" + i }))[0], 401);
    assert.equal((await pide({ correo: "ana@x.com", clave: "la-nueva-clave-2" }))[0], 429);
    ahora += 15 * 60000 + 1000;
    assert.equal((await pide({ correo: "ana@x.com", clave: "la-nueva-clave-2" }))[0], 200);

    // desde el panel se puede sacar el mismo botón del correo, para mandárselo por WhatsApp a quien no le llega
    const delPanel = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enlace", correo: "beto@x.com" }) })).json();
    assert.match(delPanel.crear, /^https:\/\/lakomu\.test\/miembros\/\?crear=/);
    assert.deepEqual((await pide({ t: delPanel.crear.split("crear=")[1] }, "/api/miembros/clave"))[1], { ok: true, correo: "beto@x.com", tiene: false });

    // a quien se da de baja no le sirve ni su contraseña ni un link que tenía pendiente
    const tBeto = app.miembros.enlaceClave("beto@x.com");
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "ana@x.com" }) });
    await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "baja", correo: "beto@x.com" }) });
    assert.equal((await pide({ correo: "ana@x.com", clave: "la-nueva-clave-2" }))[0], 401);
    assert.equal((await pide({ t: tBeto, clave: "clave-de-beto-1" }, "/api/miembros/clave"))[0], 410);
    assert.deepEqual((await pide({ correo: "ana@x.com" })).slice(0, 2), [200, { ok: true, paso: "correo" }], "y ya no se le pide la contraseña");
  } finally { app.cerrar(); }
});

test("el correo de bienvenida al pagar trae el botón para crear la contraseña, que vale 7 días", async () => {
  let ahora = Date.parse("2026-12-15T21:00:00-05:00");
  const { base, correos, app } = await levantar({}, null, () => ahora);
  try {
    const id = "msg_b1", ts = String(Math.floor(ahora / 1000)), cuerpo = JSON.stringify({ type: "payment.succeeded", data: { id: "pay_B", product_id: "prod_MEMB", customer_email: "caro@y.com", usd_total: 300, user: { name: "Carolina" } } });
    await fetch(base + "/api/whop", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo), "content-type": "application/json" }, body: cuerpo });
    assert.equal(correos.length, 1);
    assert.match(correos[0].subject, /Bienvenido a La Komu: crea tu contraseña/);
    assert.match(correos[0].htmlContent, />Crear mi contraseña</);
    assert.match(correos[0].textContent, /vale 7 días/);
    const t = linkDe(correos[0]).match(/crear=([^&]+)/)[1];
    ahora += 6 * 86400000;
    assert.equal((await fetch(base + "/api/miembros/clave", JSON_POST({ t }))).status, 200, "a los 6 días todavía sirve");
    ahora += 2 * 86400000;
    assert.equal((await fetch(base + "/api/miembros/clave", JSON_POST({ t, clave: "ya-es-tarde-1" }))).status, 410, "a los 8 ya venció");
    // con su correo pide otro
    assert.equal((await (await fetch(base + "/api/miembros/entrar", JSON_POST({ correo: "caro@y.com" }))).json()).paso, "correo");
    assert.equal(correos.length, 2);
    const { cookie } = await entrar(base, linkDe(correos[1]));
    assert.equal((await fetch(base + "/api/miembros/yo", { headers: { cookie } })).status, 200);
  } finally { app.cerrar(); }
});

test("MIEMBROS_ACCESO_PRONTO: se vende pero la zona de miembros abre después; quien paga recibe la confirmación sin link y la página de venta no promete entrar al toque", async () => {
  const { base, admin, correos, app } = await levantar({ MEMBRESIA_WHOP: "prod_MEMB,plan_UNO", MEMBRESIA_LINK: "plan_UNO", MEMBRESIA_LINK_2: "plan_DOS", MIEMBROS_ACCESO_PRONTO: "1" });
  try {
    await subirTodo(admin);
    const ts = String(Math.floor(Date.now() / 1000));
    const aviso = (id, data) => { const cuerpo = JSON.stringify({ type: "payment.succeeded", data }); return fetch(base + "/api/whop", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + firmaWhop(SECRETO, id, ts, cuerpo), "content-type": "application/json" }, body: cuerpo }); };
    // el aviso real puede traer solo el plan (sin producto): también cuenta
    const r = await (await aviso("msg_pr1", { id: "pay_PR1", plan: { id: "plan_UNO" }, customer_email: "lia@z.com", user: { name: "Lía Paz" }, usd_total: 300 })).json();
    assert.equal(r.membresia, true);
    assert.equal(correos.length, 1);
    assert.equal(correos[0].to[0].email, "lia@z.com");
    assert.match(correos[0].subject, /confirmado/);
    assert.match(correos[0].htmlContent, /Hola, Lía/);
    assert.match(correos[0].textContent, /próxima semana/);
    assert.doesNotMatch(correos[0].htmlContent + correos[0].textContent, /href=|crear=|entrar\/\?t=|contraseña con este botón/, "sin link ni botón");
    assert.deepEqual(correos[0].tags, ["lakomu-miembros", "confirmacion"]);
    // igual queda como miembro y ocupa su cupo: el acceso se le manda después
    const lista = (await (await admin("/api/admin/miembros")).json());
    assert.equal(lista.accesoPronto, true);
    assert.equal(lista.miembros.find((m) => m.correo === "lia@z.com").origen, "whop");
    assert.equal((await (await fetch(base + "/api/oferta")).json()).tomados, 1);
    // la página de venta y la de «pago listo»
    const venta = await (await fetch(base + "/unete/")).text();
    assert.match(venta, /Entras la próxima semana/);
    assert.doesNotMatch(venta, /Creas tu contraseña|<b>Entras a la aldea<\/b>/); // los pasos de «cómo entras»
    assert.match(venta, /tu lugar queda asegurado\. La próxima semana abrimos/);
    assert.doesNotMatch(venta, /entras de inmediato/);
    const listo = await (await fetch(base + "/unete/listo/")).text();
    assert.match(listo, /tu lugar quedó asegurado/);
    assert.doesNotMatch(listo, /href="\/miembros\/"/, "sin botón para entrar");
    // cuando toque abrirle, el equipo le manda el acceso desde el panel: ese sí lleva el botón para crear la contraseña
    const e = await (await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "enviar", correo: "lia@z.com" }) })).json();
    assert.equal(e.enviado, "ok");
    assert.equal(correos.length, 2);
    assert.match(correos[1].htmlContent, /crear=/);
    assert.match(correos[1].subject, /crea tu contraseña/i);
  } finally { app.cerrar(); }
});

test("sin MIEMBROS_ACCESO_PRONTO todo sigue igual: la página de venta promete entrar al pagar y «pago listo» tiene su botón", async () => {
  const { base, app } = await levantar({ MEMBRESIA_WHOP: "prod_MEMB", MEMBRESIA_LINK: "plan_UNO" });
  try {
    const venta = await (await fetch(base + "/unete/")).text();
    assert.match(venta, /Creas tu contraseña/);
    assert.doesNotMatch(venta, /Entras la próxima semana|tu lugar queda asegurado/);
    assert.match(await (await fetch(base + "/unete/listo/")).text(), /<a class="btn grande" href="\/miembros\/">Entrar a la aldea<\/a>/);
  } finally { app.cerrar(); }
});

test("Pablo se activa a mano (16-dic): el botón abre el WhatsApp del equipo con «quiero activar a Pablo» y el correo del miembro; sin número, el link de siempre", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  const sin = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mensaje = cfg.miembros.beneficios.find((b) => b.id === "pablo").whatsapp;
  assert.ok(cfg.whatsappBot.noResponder.some((f) => sin(mensaje).includes(f)), "el bot no tiene que contestarle a quien escribe para activar Pablo");
  const linkDePablo = async (env) => {
    const { base, admin, app } = await levantar(env);
    try {
      await subirTodo(admin);
      await admin("/api/admin/miembros", { method: "POST", body: JSON.stringify({ accion: "importar", lista: [{ correo: "ana+k@x.com", nombre: "Ana", nivel: "premium", origen: "skool" }] }) });
      const { cookie } = await entrar(base, "https://lakomu.test/miembros/entrar/?t=" + app.miembros.enlace("ana+k@x.com"));
      return (await (await fetch(base + "/api/miembros/cursos", { headers: { cookie } })).json()).club.links.pablo;
    } finally { app.cerrar(); }
  };
  const conVenta = new URL(await linkDePablo({ OFERTA_WHATSAPP: "+51 906 021 067" }));
  assert.equal(conVenta.origin + conVenta.pathname, "https://wa.me/51906021067");
  assert.equal(conVenta.searchParams.get("text"), mensaje.replace("{correo}", "ana+k@x.com"));
  assert.match(sin(conVenta.searchParams.get("text")), /quiero activar a pablo/);
  // un número propio para Pablo manda sobre el de la página de venta
  assert.match(await linkDePablo({ OFERTA_WHATSAPP: "51906021067", MIEMBROS_PABLO_WHATSAPP: "51911222333" }), /^https:\/\/wa\.me\/51911222333\?text=/);
  // apagado a propósito, o sin ningún número: el link de siempre
  assert.equal(await linkDePablo({ OFERTA_WHATSAPP: "51906021067", MIEMBROS_PABLO_WHATSAPP: "no" }), "https://usapablo.com");
  assert.equal(await linkDePablo({ MIEMBROS_LINK_PABLO: "https://app.usapablo.com/x" }), "https://app.usapablo.com/x");
});
