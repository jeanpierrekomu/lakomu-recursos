import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BotWhatsapp, nombreCorregido, genero, esSi, linkGrupo, textoBienvenida, mensaje2, MARCA_BIENVENIDA, MARCA2 } from "../server/whatsapp.mjs";
import { botWhatsapp, mensajeBot } from "../server/render.mjs";
import { crearApp } from "../server/server.mjs";

const silencio = { log() {}, info() {}, warn() {}, error() {} };

test("bot de WhatsApp: textos de Darío (nombre, género, «sí», link)", () => {
  assert.equal(nombreCorregido("JUAN PEREZ"), "Juan");
  assert.equal(nombreCorregido("jose luis"), "José Luis");
  assert.equal(nombreCorregido("xd"), "");
  assert.equal(nombreCorregido("lalala"), "Lalala");
  assert.equal(genero("María"), "f");
  assert.equal(genero("Ross"), null);
  for (const t of ["Sí", "SIII", "hola si", "buenas tardes, sí", "👍", "👍🏽", "🙋‍♀️", "Okey gracias", "Claro que sí"]) assert.equal(esSi(t), true, t);
  for (const t of ["no", "mi meta es 10 mil", "hola", "gracias", "sí quiero 50 mil para una casa propia en lima ya"]) assert.equal(esSi(t), false, t);
  assert.equal(linkGrupo({ GRUPO: "Emprendedor 1" }), "https://lakomu.org/grupo/emprendedor%201");
  assert.equal(linkGrupo({ CASA: "inversionista" }), "https://lakomu.org/grupo/inversionista");
  assert.equal(linkGrupo({}), "https://lakomu.org/grupo/ahorrador");
  const b = textoBienvenida({ FIRSTNAME: "ana maria", GRUPO: "ahorrador 2" });
  assert.ok(b.startsWith("hola Ana María 👋 qué bueno que me escribiste, soy Darío, tu asistente de la komu,"));
  assert.ok(b.includes("https://lakomu.org/grupo/ahorrador%202"));
  assert.ok(textoBienvenida({ FIRSTNAME: "xd" }).startsWith("hola 👋 qué bueno que me escribiste"));
  assert.ok(mensaje2("María").startsWith("genial, María 🙌 ya estás confirmada"));
  assert.ok(mensaje2("Luis").includes("ya estás confirmado\n"));
  assert.ok(mensaje2("").startsWith("genial 🙌 tu lugar ya está confirmado"));
});

/** Un Wazend y un Brevo de mentira: los chats viven en memoria y sendText les agrega el mensaje. */
function falso({ registrados = {}, chats = {}, lids = {}, sesion = "WORKING" } = {}) {
  const enviados = [];
  let t = 1000;
  const fetchImpl = async (url, o = {}) => {
    const u = new URL(url);
    const ok = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { "content-type": "application/json" } });
    if (u.hostname === "brevo.test") {
      const num = decodeURIComponent(u.pathname.split("/").pop());
      assert.equal(u.searchParams.get("identifierType"), "whatsapp_id");
      return registrados[num] ? ok(registrados[num]) : ok({ message: "no" }, 404);
    }
    assert.equal(o.headers["X-Api-Key"], "llave");
    const p = u.pathname;
    if (p === "/api/sessions/LakomuBot") return ok({ status: sesion });
    if (p === "/api/LakomuBot/chats/overview") return ok(Object.entries(chats).map(([id, ms]) => ({ id, lastMessage: ms[ms.length - 1] })));
    let m = p.match(/^\/api\/LakomuBot\/lids\/(\d+)$/);
    if (m) return ok({ lid: m[1] + "@lid", pn: lids[m[1]] });
    m = p.match(/^\/api\/LakomuBot\/chats\/([^/]+)\/messages$/);
    if (m) return ok((chats[decodeURIComponent(m[1])] || []).slice(-15));
    if (p === "/api/contacts/check-exists") return ok({ numberExists: true, chatId: u.searchParams.get("phone") + "@c.us" });
    if (p === "/api/startTyping" || p === "/api/stopTyping") return ok({});
    if (p === "/api/sendText") {
      const b = JSON.parse(o.body);
      enviados.push(b);
      (chats[b.chatId] ||= []).push({ id: "m" + t, fromMe: true, body: b.text, timestamp: t++ });
      return ok({ id: "x" });
    }
    return ok({ error: "ruta " + p }, 404);
  };
  const escribe = (chat, body) => (chats[chat] ||= []).push({ id: "m" + t, fromMe: false, body, timestamp: t++ });
  return { fetchImpl, enviados, chats, escribe };
}

async function bot(f, extra = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-"));
  const b = new BotWhatsapp({
    dir, log: silencio, fetchImpl: f.fetchImpl, dormir: async () => {}, prendido: true, excluir: ["equipo@lakomu.org"],
    wazend: { baseUrl: "https://wz.test", apiKey: "llave", sesion: "LakomuBot" },
    brevo: { apiUrl: "https://brevo.test/v3", apiKey: "k", listId: 45 }, ...extra,
  });
  await b.iniciar();
  return b;
}

const ana = { email: "ana@x.com", listIds: [45], attributes: { FIRSTNAME: "ana", GRUPO: "emprendedor 1" } };
const beto = { email: "beto@x.com", listIds: [45], attributes: { FIRSTNAME: "Beto", GRUPO: "ahorrador 2" } };

test("bot de WhatsApp: responde a quien escribe, el «sí» una sola vez, y nunca escribe primero", async () => {
  const f = falso({
    registrados: { "51911111111": ana, "51922222222": beto, "51933333333": { email: "equipo@lakomu.org", listIds: [45], attributes: {} }, "51944444444": { email: "medias@x.com", listIds: [46], attributes: {} } },
    lids: { "777": "51922222222@c.us" },
  });
  f.escribe("51911111111@c.us", 'hola, soy Ana 👋 me acabo de registrar en lakomu.org al bootcamp "camino al millón" y quiero el link de mi grupo 🙌');
  f.escribe("777@lid", "hola");                       // por @lid: se busca su número
  f.escribe("51900000000@c.us", "hola, info?");       // no está registrado: lo atiende una persona
  f.escribe("51933333333@c.us", "prueba del equipo"); // excluido
  f.escribe("51944444444@c.us", "hola");              // solo en la lista de incompletos
  f.chats["51955555555@c.us"] = [{ id: "z", fromMe: true, body: "hola, ¿cómo vas?", timestamp: 1 }]; // lo último es nuestro
  f.chats["123@g.us"] = [{ id: "g", fromMe: false, body: "grupo", timestamp: 1 }];                    // grupo: nada

  const b = await bot(f);
  await b.vuelta();
  assert.deepEqual(f.enviados.map((e) => e.chatId).sort(), ["51911111111@c.us", "51922222222@c.us"]);
  assert.ok(f.enviados.every((e) => e.text.includes(MARCA_BIENVENIDA)));
  assert.ok(f.enviados.find((e) => e.chatId === "51911111111@c.us").text.includes("/grupo/emprendedor%201"));

  await b.vuelta(); // nada nuevo: no repite
  assert.equal(f.enviados.length, 2);

  f.escribe("51911111111@c.us", "Sííí 🙌");
  f.escribe("51922222222@c.us", "mi meta es tener 20 mil para mi negocio"); // otra cosa: la contesta una persona
  await b.vuelta();
  assert.equal(f.enviados.length, 3);
  assert.ok(f.enviados[2].text.includes(MARCA2) && f.enviados[2].text.startsWith("genial, Ana 🙌 ya estás confirmada"));

  f.escribe("51911111111@c.us", "sí");
  await b.vuelta(); // el mensaje 2 sale una sola vez
  assert.equal(f.enviados.length, 3);
  assert.deepEqual(b.estado().bienvenidas, 2);
  assert.deepEqual(b.estado().mensajes2, 1);

  // reinicio con el mismo /data: el chat manda (no repite nada)
  const b2 = new BotWhatsapp({ dir: path.dirname(b.archivo), log: silencio, fetchImpl: f.fetchImpl, dormir: async () => {}, prendido: true, excluir: ["equipo@lakomu.org"],
    wazend: { baseUrl: "https://wz.test", apiKey: "llave", sesion: "LakomuBot" }, brevo: b.brevo });
  await b2.iniciar();
  await b.parar(); // suelta el candado
  await b2.vuelta();
  assert.equal(f.enviados.length, 3);
  assert.equal(b2.estado().bienvenidas, 2);
});

test("bot de WhatsApp: apagado, sin sesión, después del corte o con el candado de otro contenedor no responde", async () => {
  const mk = () => { const f = falso({ registrados: { "51911111111": ana } }); f.escribe("51911111111@c.us", "hola"); return f; };
  let f = mk();
  let b = await bot(f, { prendido: false });
  await b.vuelta();
  assert.equal(f.enviados.length, 0);
  assert.equal(b.estado(), "apagado");

  f = mk(); b = await bot(f, { ahora: () => Date.parse("2026-12-17T20:00:00-05:00") });
  await b.vuelta();
  assert.equal(f.enviados.length, 0, "pasó el corte");

  f = falso({ registrados: { "51911111111": ana }, sesion: "FAILED" }); f.escribe("51911111111@c.us", "hola");
  b = await bot(f);
  await b.vuelta();
  assert.equal(f.enviados.length, 0, "sesión desconectada");
  assert.equal(b.estado().sesion, "desconectada");

  f = mk();
  const uno = await bot(f);
  const dos = new BotWhatsapp({ dir: path.dirname(uno.archivo), log: silencio, fetchImpl: f.fetchImpl, dormir: async () => {}, prendido: true, excluir: ["equipo@lakomu.org"],
    wazend: { baseUrl: "https://wz.test", apiKey: "llave", sesion: "LakomuBot" }, brevo: uno.brevo });
  await uno.tomarCandado();
  await dos.vuelta();
  assert.equal(f.enviados.length, 0, "el otro contenedor tiene el candado");
  await uno.vuelta();
  assert.equal(f.enviados.length, 1);
});

test("bot de WhatsApp: si el envío da error pero el mensaje sí llegó, no lo repite", async () => {
  const f = falso({ registrados: { "51911111111": ana } });
  f.escribe("51911111111@c.us", "hola");
  const base = f.fetchImpl;
  let veces = 0;
  const fetchImpl = async (url, o) => {
    if (String(url).endsWith("/api/sendText") && veces++ === 0) { await base(url, o); return new Response("{}", { status: 504 }); } // llegó, pero respondió 504
    return base(url, o);
  };
  const b = await bot({ ...f, fetchImpl });
  await b.vuelta();
  await b.vuelta();
  assert.equal(f.enviados.length, 1);
  assert.equal(b.estado().bienvenidas, 1);
});

test("gracias: el botón del bot sale solo con WHATSAPP_BOT=prendido, con el mensaje de Darío", async () => {
  const cfg = { whatsappBot: { numero: "51989246847", boton: "Recibe el link", mensaje: "hola, soy {nombre} 👋 quiero el link de mi grupo 🙌" } };
  assert.equal(botWhatsapp(cfg, {}).botWaHref, "");
  const b = botWhatsapp(cfg, { WHATSAPP_BOT: "prendido" });
  assert.equal(b.botWaHref, "https://wa.me/51989246847?text=" + encodeURIComponent("hola 👋 quiero el link de mi grupo 🙌"));
  assert.equal(mensajeBot(cfg.whatsappBot.mensaje, "Ana"), "hola, soy Ana 👋 quiero el link de mi grupo 🙌");

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-app-"));
  // 12-dic: config puede apagar el botón (botonEnGracias: false) aunque el bot siga prendido
  assert.equal(botWhatsapp({ whatsappBot: { ...cfg.whatsappBot, botonEnGracias: false } }, { WHATSAPP_BOT: "prendido" }).botWaHref, "");
  for (const [env, boton, sale] of [[{ WHATSAPP_BOT: "prendido" }, true, true], [{}, true, false], [{ WHATSAPP_BOT: "prendido" }, false, false]]) {
    const app = await crearApp({ DATA_DIR: dir, MODO: "prueba", WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/AH1", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/EM1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/IN1", ...env }, { log: silencio, sinWorker: true, ajustarCfg: (c) => { c.whatsappBot.botonEnGracias = boton; } });
    await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
    const html = await (await fetch(`http://127.0.0.1:${app.server.address().port}/gracias/`)).text();
    app.cerrar();
    assert.equal(html.includes('id="g-bot"'), sale);
    if (sale) assert.ok(html.includes("https://wa.me/51989246847?text="));
  }
});
