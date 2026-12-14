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

async function levantar(env = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-miembros-"));
  const correos = [];
  const fetchImpl = async (url, init) => {
    if (String(url).endsWith("/smtp/email")) { correos.push(JSON.parse(init.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
    return new Response("{}", { status: 200 });
  };
  const app = await crearApp({ DATA_DIR: dir, ADMIN_TOKEN: TOKEN, SITE_URL: "https://lakomu.test", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", MIEMBROS_REMITENTE: "rodrigo@usapablo.com", WHOP_WEBHOOK_SECRET: SECRETO, MEMBRESIA_WHOP: "prod_MEMB", ...env }, { log: silencio, sinWorker: true, fetchImpl });
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  app.server.unref();
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const admin = (ruta, init = {}) => fetch(base + ruta, { ...init, headers: { authorization: "Bearer " + TOKEN, ...(init.headers || {}) } });
  return { app, dir, base, admin, correos };
}
const linkDe = (correo) => correo.htmlContent.match(/href="(https:\/\/lakomu\.test\/miembros\/entrar\/\?t=[^"]+)"/)[1].replace(/&amp;/g, "&");
async function entrar(base, link) {
  const r = await fetch(link.replace("https://lakomu.test", base), { redirect: "manual" });
  const c = (r.headers.get("set-cookie") || "").match(/lk_m=([^;]+)/);
  return { r, cookie: c ? "lk_m=" + c[1] : "" };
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

test("login por link: miembro recibe el correo, entra con cookie y ve según su nivel; los demás no", async () => {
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

    const { r, cookie } = await entrar(base, linkDe(correos[0]));
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location"), "/miembros/");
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
    assert.equal(j.pts, 245 + 5 + 5 + 15); // 270 → Komunitario
    assert.equal(j.rango.titulo, "Komunitario");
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
