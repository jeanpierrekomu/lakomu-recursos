import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BotWhatsapp, pideAsistir, nombreCorregido, genero, esSi, linkGrupo, textoBienvenida, textoRecuperado, mensaje2, MARCA_BIENVENIDA, MARCA_LINK, MARCA_RECUP, MARCA2 } from "../server/whatsapp.mjs";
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

// El bot deja de responder a su hora de corte (17-dic, 8 p. m.) y solo trabaja de 9 a. m. a medianoche: las pruebas corren con el reloj
// puesto en el 14-dic a las 3 p. m., para que no dependan del día ni de la hora en que se ejecutan
const T0 = Date.now(), enFecha = () => Date.parse("2026-12-14T15:00:00-05:00") + (Date.now() - T0);
async function bot(f, extra = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-"));
  const b = new BotWhatsapp({
    ahora: enFecha, dir, log: silencio, fetchImpl: f.fetchImpl, dormir: async () => {}, prendido: true, excluir: ["equipo@lakomu.org"],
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

test("bot (13-dic): firma de Rodrigo, y el texto del recuperado es la bienvenida sin saludo ni «SÍ»", () => {
  const b = textoBienvenida({ FIRSTNAME: "ana", GRUPO: "ahorrador 1" }, undefined, "Rodrigo de la komu");
  assert.ok(b.startsWith("hola Ana 👋 qué bueno que me escribiste, soy Rodrigo de la komu,\nya estás dentro"));
  assert.ok(!b.includes("Darío") && b.includes(MARCA_LINK));
  assert.ok(textoBienvenida({ FIRSTNAME: "ana" }, undefined, "").includes("soy Darío, tu asistente de la komu,"), "firma vacía = Darío");
  const r = textoRecuperado({ FIRSTNAME: "ana", GRUPO: "ahorrador 1" }, undefined, "Rodrigo de la komu");
  assert.ok(r.startsWith("listo 🙌\n\n📅 martes 15"));
  assert.ok(r.endsWith("ahí mandaremos el link de zoom: https://lakomu.org/grupo/ahorrador%201"));
  assert.ok(r.includes("guárdame en tus contactos") && !r.includes("respóndeme") && !r.includes("hola"));
  assert.ok(textoRecuperado({ FIRSTNAME: "ana" }, undefined, "").includes("guárdame como *La Komu*"));
});

test("bot (13-dic): no repite la bienvenida a quien ya la tiene firmada por Rodrigo ni a los recuperados; a ellos, solo el link y nunca la tarea", async () => {
  const carla = { email: "carla@x.com", listIds: [45], attributes: { FIRSTNAME: "carla", GRUPO: "inversionista 1" } };
  const dani = { email: "dani@x.com", listIds: [45], attributes: { FIRSTNAME: "dani", GRUPO: "ahorrador 1" } };
  const eva = { email: "eva@x.com", listIds: [45], attributes: { FIRSTNAME: "eva", GRUPO: "emprendedor 2" } };
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto, "51933333333": carla, "51944444444": dani, "51955555555": eva } });
  const nuestro = (chat, body) => (f.chats[chat] ||= []).push({ id: "n" + chat + (f.chats[chat]?.length || 0), fromMe: true, body, timestamp: 1 });
  // Ana: ya tiene la bienvenida firmada por Rodrigo (sin «tu asistente de la komu») y escribe otra cosa
  nuestro("51911111111@c.us", textoBienvenida(ana.attributes, undefined, "Rodrigo de la komu"));
  f.escribe("51911111111@c.us", "gracias!! a qué hora es?");
  // Beto: recuperado (Rodrigo le escribió primero, sin link) y responde «sí»
  nuestro("51922222222@c.us", 'hola Beto, soy rodrigo 👋\nte felicito, ya estás dentro del bootcamp "*camino al millón*" 🐷 nos vemos el martes 15 a las 8 p. m.\n\nrespóndeme con un "SÍ" y te paso el link de tu grupo');
  f.escribe("51922222222@c.us", "Sí");
  // Carla: recuperada que ya recibió su link (uno de los 48) y vuelve a decir «sí»
  nuestro("51933333333@c.us", "hola carla, soy rodrigo 👋 ... respóndeme con un \"SÍ\" y te paso el link de tu grupo");
  nuestro("51933333333@c.us", textoRecuperado(carla.attributes, undefined, "Rodrigo de la komu"));
  f.escribe("51933333333@c.us", "sí, gracias");
  // Dani: tiene la bienvenida vieja de Darío y dice «sí»: le toca el mensaje 2 como antes
  nuestro("51944444444@c.us", textoBienvenida(dani.attributes, undefined, ""));
  f.escribe("51944444444@c.us", "ok");
  // Eva: nueva, escribe desde el botón
  f.escribe("51955555555@c.us", "hola, quiero el link de mi grupo");

  const b = await bot(f); // sin firma: va la de Rodrigo (número 989)
  await b.vuelta();
  const a = (chat) => f.enviados.filter((e) => e.chatId === chat).map((e) => e.text);
  assert.deepEqual(a("51911111111@c.us"), [], "Ana ya tenía la bienvenida firmada por Rodrigo");
  assert.equal(a("51922222222@c.us").length, 1);
  assert.ok(a("51922222222@c.us")[0].startsWith("listo 🙌") && a("51922222222@c.us")[0].includes("/grupo/ahorrador%202"));
  assert.deepEqual(a("51933333333@c.us"), [], "la recuperada con link no recibe la tarea");
  assert.equal(a("51944444444@c.us").length, 1);
  assert.ok(a("51944444444@c.us")[0].includes(MARCA2));
  assert.equal(a("51955555555@c.us").length, 1);
  assert.ok(a("51955555555@c.us")[0].includes("soy Rodrigo de la komu,"));
  assert.deepEqual([b.estado().bienvenidas, b.estado().recuperados, b.estado().mensajes2], [1, 1, 1]);

  f.escribe("51922222222@c.us", "sí");  // Beto ya tiene su link: nunca la tarea
  f.escribe("51955555555@c.us", "Sí 🙌"); // Eva: la tarea, como siempre
  await b.vuelta();
  assert.equal(a("51922222222@c.us").length, 1);
  assert.equal(a("51955555555@c.us").length, 2);
  assert.ok(a("51955555555@c.us")[1].includes(MARCA2));
});

test("bot (13-dic): WHATSAPP_BOT_FIRMA vacía firma como Darío; sin la variable, como Rodrigo", async () => {
  for (const [firma, espera] of [[undefined, "soy Rodrigo de la komu,"], ["", "soy Darío, tu asistente de la komu,"]]) {
    const f = falso({ registrados: { "51911111111": ana } });
    f.escribe("51911111111@c.us", "hola");
    const b = await bot(f, firma === undefined ? {} : { firma });
    await b.vuelta();
    assert.ok(f.enviados[0].text.includes(espera), String(firma));
  }
  assert.equal(MARCA_BIENVENIDA, MARCA_LINK);
  assert.ok(MARCA_RECUP.length > 0);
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
    if (sale) assert.ok(html.includes("https://wa.me/51906021067?text="));
  }
});

test("bot (14-dic): contra el baneo, horario de Lima y tope por hora; cada número con su archivo", async () => {
  // 1 a. m. de Lima: no responde; 9 a. m.: sí
  let f = falso({ registrados: { "51911111111": ana } }); f.escribe("51911111111@c.us", "hola");
  let reloj = Date.parse("2026-12-14T01:00:00-05:00");
  let b = await bot(f, { horario: [9, 24], ahora: () => reloj });
  assert.equal(b.enHorario(), false);
  await b.vuelta();
  assert.equal(f.enviados.length, 0, "de madrugada no responde");
  reloj = Date.parse("2026-12-14T09:00:00-05:00");
  await b.vuelta();
  assert.equal(f.enviados.length, 1, "a las 9 a. m. sí");
  reloj = Date.parse("2026-12-14T23:59:00-05:00");
  assert.equal(b.enHorario(), true);

  // tope de 2 por hora: el 3.º espera a la hora siguiente
  const regs = {}; f = falso({ registrados: regs });
  for (const n of ["51911111111", "51922222222", "51933333333"]) { regs[n] = { email: n + "@x.com", listIds: [45], attributes: { FIRSTNAME: "Ana" } }; f.escribe(n + "@c.us", "hola"); }
  reloj = Date.parse("2026-12-14T10:00:00-05:00");
  b = await bot(f, { porHora: 2, ahora: () => reloj });
  await b.vuelta();
  assert.equal(f.enviados.length, 2);
  await b.vuelta();
  assert.equal(f.enviados.length, 2, "tope de la hora");
  assert.equal(b.estado().ultimaHora, 2);
  reloj += 3600001;
  await b.vuelta();
  assert.equal(f.enviados.length, 3);

  // el 2.º número guarda aparte (no pisa el archivo ni el candado del 989)
  const dir = path.dirname(b.archivo);
  const otro = new BotWhatsapp({ dir, log: silencio, sufijo: "LAKOMUOFI", wazend: { sesion: "LAKOMUOFI" } });
  assert.equal(path.basename(otro.archivo), "whatsapp-bot-LAKOMUOFI.json");
  assert.equal(path.basename(otro.candado), "whatsapp-bot-LAKOMUOFI.lock");
  assert.equal(path.basename(b.archivo), "whatsapp-bot.json");
});

test("bot (14-dic): con WAZEND_SESSION_2 atiende 2 números, el 2.º firma «La Komu»", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-2-"));
  const base = { DATA_DIR: dir, MODO: "prueba", WAZEND_APIKEY: "llave", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", WHATSAPP_BOT: "prendido", WAZEND_SESSION: "LakomuBot" };
  let app = await crearApp({ ...base, WAZEND_SESSION_2: "LAKOMUOFI" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots.length, 2);
  assert.equal(app.bots[0].firma, "Rodrigo de la komu");
  assert.equal(app.bots[1].firma, "La Komu");
  assert.equal(app.bots[1].wz.sesion, "LAKOMUOFI");
  assert.deepEqual(app.bots[0].pausa, [20000, 40000]);
  assert.equal(app.bots[0].porHora, 40);
  assert.equal(app.bots[1].porHora, 40);
  assert.deepEqual(app.bots[1].pausa, [20000, 40000]);
  assert.deepEqual(app.bots[1].horario, [9, 24]);
  assert.ok(textoBienvenida(ana.attributes, "https://lakomu.org", app.bots[1].firma).startsWith("hola Ana 👋 qué bueno que me escribiste, soy La Komu,\nya estás dentro"));
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_POR_HORA: "30", WHATSAPP_BOT_PAUSA: "30-60", WHATSAPP_BOT_HORARIO: "siempre" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots.length, 1);
  assert.equal(app.bots[0].porHora, 30);
  assert.deepEqual(app.bots[0].pausa, [30000, 60000]);
  assert.equal(app.bots[0].horario, null);
  app.cerrar();
});

test("bot (14-dic): un número que Brevo rechaza con 400 no traba a los demás", async () => {
  const f = falso({ registrados: { "51911111111": ana } });
  f.escribe("123456789012345678@c.us", "hola"); // Brevo responde 400
  f.escribe("51911111111@c.us", "hola");
  const base = f.fetchImpl;
  const fetchImpl = async (url, o) => (String(url).includes("/contacts/123456789012345678") ? new Response('{"code":"invalid_parameter"}', { status: 400 }) : base(url, o));
  const b = await bot({ ...f, fetchImpl });
  await b.vuelta();
  assert.deepEqual(f.enviados.map((e) => e.chatId), ["51911111111@c.us"]);
  assert.equal(b.ultima.ok, true);
});

test("bot (14-dic): en el 906, al que escribe sin registro le llega la bienvenida con el grupo 1 de Emprendedor o Inversionista", async () => {
  const f = falso({ registrados: { "51911111111": ana } });
  const nuevos = ["51900000001", "51900000002", "51900000003", "51900000004", "51900000005", "51900000006"];
  for (const n of nuevos) f.escribe(n + "@c.us", "voy");
  f.escribe("51911111111@c.us", "hola");
  f.escribe("51999999999@c.us", "hola, soy del equipo");
  const b = await bot(f, { gruposSinRegistro: ["emprendedor 1", "inversionista 1"], excluir: ["equipo@lakomu.org", "999999999"] });
  await b.vuelta();
  const sin = f.enviados.filter((e) => nuevos.includes(e.chatId.split("@")[0]));
  assert.equal(sin.length, 6);
  for (const e of sin) {
    assert.ok(e.text.startsWith("hola 👋 qué bueno que me escribiste"), "sin nombre");
    assert.ok(/\/grupo\/(emprendedor|inversionista)%201/.test(e.text), e.text);
    assert.ok(!e.text.includes("ahorrador"));
  }
  assert.ok(new Set(sin.map((e) => e.text.match(/grupo\/(\w+)/)[1])).size === 2, "se reparten entre los 2 grupos");
  assert.ok(f.enviados.find((e) => e.chatId === "51911111111@c.us").text.includes("/grupo/emprendedor%201"), "el registrado sigue con su grupo");
  assert.ok(!f.enviados.some((e) => e.chatId === "51999999999@c.us"), "excluido por número");
  assert.equal(b.estado().sinRegistro, 6);
  // el mismo número cae siempre en el mismo grupo, y con «sí» le llega la tarea sin nombre
  const b2 = await bot(falso(), { gruposSinRegistro: ["emprendedor 1", "inversionista 1"] });
  f.escribe("51900000001@c.us", "sí");
  await b.vuelta();
  const ult = f.enviados[f.enviados.length - 1];
  assert.equal(ult.chatId, "51900000001@c.us");
  assert.ok(ult.text.startsWith("genial 🙌"));
  await b2.parar();

  // sin la opción (el 989), al no registrado no se le responde
  const g = falso(); g.escribe("51900000001@c.us", "voy");
  const b3 = await bot(g);
  await b3.vuelta();
  assert.equal(g.enviados.length, 0);
});

test("bot (14-dic): WHATSAPP_BOT_SIN_REGISTRO solo prende la respuesta a no registrados en ese número", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-sr-"));
  const app = await crearApp({ DATA_DIR: dir, MODO: "prueba", WAZEND_APIKEY: "llave", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", WHATSAPP_BOT: "prendido",
    WAZEND_SESSION: "LakomuBot", WAZEND_SESSION_2: "LAKOMUOFI", WHATSAPP_BOT_SIN_REGISTRO: "LAKOMUOFI" }, { log: silencio, sinWorker: true });
  assert.deepEqual(app.bots[0].gruposSinRegistro, []);
  assert.deepEqual(app.bots[1].gruposSinRegistro, ["emprendedor 1", "inversionista 1"]);
  app.cerrar();
});

test("bot (14-dic): a quien escribe desde la página de venta no le responde (lo atiende una persona), ni aunque después diga «sí»", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  const frases = cfg.whatsappBot.noResponder;
  const sin = (x) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  assert.ok(frases.some((f) => sin(cfg.oferta.cuotas.mensaje).includes(f)), "la frase tiene que estar dentro del mensaje de la página de venta");
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto } });
  f.escribe("51911111111@c.us", cfg.oferta.cuotas.mensaje);            // registrada, pregunta por la membresía
  f.escribe("51900000009@c.us", "Hola, QUIERO ENTRAR a la Komu, ¿hay cuotas?"); // no registrado, con otras mayúsculas
  f.escribe("51922222222@c.us", "hola");                                // el de siempre: sí recibe su bienvenida
  const b = await bot(f, { gruposSinRegistro: ["emprendedor 1", "inversionista 1"], noResponder: frases });
  await b.vuelta();
  assert.deepEqual(f.enviados.map((e) => e.chatId), ["51922222222@c.us"]);
  f.escribe("51911111111@c.us", "sí");
  b.vistos.clear();
  await b.vuelta();
  assert.equal(f.enviados.filter((e) => e.chatId === "51911111111@c.us").length, 0);
});

const SALA = "https://zoom.test/j/123456?pwd=abc"; // inventado: el link real va por variable, nunca en el repo

test("bot (15-dic): «asistiré» se reconoce con o sin tilde, en mayúsculas o dentro de una frase", () => {
  for (const t of ["asistiré", "ASISTIRÉ", "Asistire", "asistiré 🙌", "hola, sí asistiré!", "voy a asistir", "ASISTIRE"]) assert.equal(pideAsistir(t), true, t);
  for (const t of ["hola", "sí", "quiero entrar a la komu", "", null, "desistiré"]) assert.equal(pideAsistir(t), false, String(t));
});

test("bot (15-dic): a quien escribe «asistiré» le manda el link de la sala, una sola vez, esté o no registrado", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  assert.ok(cfg.whatsappBot.asistire.texto.includes("{link}"));
  assert.doesNotMatch(JSON.stringify(cfg.whatsappBot), /zoom\.us|meet\.google/, "el link de la sala no va en el repo");
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto } });
  f.escribe("51911111111@c.us", "asistiré");            // registrada, sin bienvenida todavía
  f.escribe("51900000009@c.us", "ASISTIRE");            // no registrado
  f.escribe("51922222222@c.us", "hola");                // no lo pidió: su bienvenida de siempre
  const b = await bot(f, { asistire: { link: SALA, texto: cfg.whatsappBot.asistire.texto } });
  await b.vuelta();
  const a = (chat) => f.enviados.filter((e) => e.chatId === chat);
  assert.equal(a("51911111111@c.us").length, 1);
  assert.ok(a("51911111111@c.us")[0].text.includes(SALA));
  assert.doesNotMatch(a("51911111111@c.us")[0].text, /\{link\}|chat\.whatsapp|\/grupo\//);
  assert.equal(a("51900000009@c.us").length, 1);
  assert.ok(a("51900000009@c.us")[0].text.includes(SALA));
  assert.equal(a("51922222222@c.us").length, 1);
  assert.ok(a("51922222222@c.us")[0].text.includes(MARCA_LINK));
  assert.ok(!a("51922222222@c.us")[0].text.includes(SALA));
  assert.equal(b.estado().salas, 2);
  // vuelven a escribir: ni el link otra vez, ni la bienvenida del grupo encima, ni la tarea por decir «sí»
  f.escribe("51911111111@c.us", "gracias");
  f.escribe("51911111111@c.us", "sí asistiré");
  f.escribe("51900000009@c.us", "asistiré");
  b.vistos.clear();
  await b.vuelta();
  assert.equal(f.enviados.length, 3);
  // otro contenedor (sin memoria) tampoco repite: lo ve en el chat
  const c = await bot(f, { asistire: { link: SALA } });
  f.escribe("51900000009@c.us", "asistire");
  await c.vuelta();
  assert.equal(f.enviados.length, 3);
  // quien ya tenía la bienvenida y dice «sí asistiré» recibe la sala y no la tarea
  f.escribe("51922222222@c.us", "sí asistiré");
  b.vistos.clear();
  await b.vuelta();
  assert.equal(a("51922222222@c.us").length, 2);
  assert.ok(a("51922222222@c.us")[1].text.includes(SALA));
  f.escribe("51922222222@c.us", "gracias");
  b.vistos.clear();
  await b.vuelta();
  assert.equal(a("51922222222@c.us").length, 2, "«sí asistiré» no es el «sí» de la tarea");
  f.escribe("51922222222@c.us", "sí");
  b.vistos.clear();
  await b.vuelta();
  assert.ok(a("51922222222@c.us")[2].text.includes(MARCA2), "un «sí» normal sigue trayendo la tarea");
});

test("bot (16-dic): «CONFIRMO» también trae el link de la sala con la clave; «te confirmo…» no", async () => {
  for (const t of ["CONFIRMO", "confirmo 🙌", "Confirmo!", "hola, confirmo", "sí confirmo", "Confirmado", "confirmamos los dos", "asistiré", "confirmo asistencia"]) assert.equal(pideAsistir(t), true, t);
  for (const t of ["te confirmo la reunión de mañana", "le confirmo el pago", "no confirmo todavía", "confirmación de pedido", "hola", "sí"]) assert.equal(pideAsistir(t), false, t);
  const f = falso({ registrados: { "51922222222": beto } });
  f.escribe("51900000201@c.us", "CONFIRMO");                 // no está registrado: igual recibe la sala
  f.escribe("51922222222@c.us", "confirmo 🙌");              // registrado: la sala, no la bienvenida de su grupo
  f.escribe("51900000202@c.us", "te confirmo mañana, bro"); // otra conversación
  const texto = "tu link:\n" + SALA + "\n\nCódigo de acceso: 60k";
  const b = await bot(f, { asistire: { link: SALA, texto } });
  await b.vuelta();
  const a = (id) => f.enviados.filter((e) => e.chatId === id);
  assert.equal(a("51900000201@c.us").length, 1);
  assert.ok(a("51900000201@c.us")[0].text.includes(SALA) && a("51900000201@c.us")[0].text.includes("Código de acceso: 60k"));
  assert.equal(a("51922222222@c.us").length, 1);
  assert.ok(a("51922222222@c.us")[0].text.includes(SALA) && !a("51922222222@c.us")[0].text.includes(MARCA_LINK));
  assert.equal(a("51900000202@c.us").filter((e) => e.text.includes(SALA)).length, 0, "«te confirmo…» no pide la sala");
  // una vez por persona
  f.escribe("51900000201@c.us", "confirmo");
  b.vistos.clear();
  await b.vuelta();
  assert.equal(a("51900000201@c.us").length, 1);
});

test("bot (15-dic): el link de la sala tiene su propio tope por hora y no gasta el de las bienvenidas; otra noche, otro link", async () => {
  const f = falso({ registrados: { "51922222222": beto } });
  for (let i = 1; i <= 5; i++) f.escribe(`5190000010${i}@c.us`, "asistiré");
  f.escribe("51922222222@c.us", "hola");
  let hora = Date.parse("2026-12-15T18:00:00-05:00");
  const b = await bot(f, { ahora: () => hora, porHora: 1, asistire: { link: SALA, porHora: 3 } });
  await b.vuelta();
  const conSala = () => f.enviados.filter((e) => e.text.includes(SALA)).length;
  assert.equal(conSala(), 3, "tope de 3 por hora para la sala");
  assert.equal(f.enviados.filter((e) => e.text.includes(MARCA_LINK)).length, 1, "la bienvenida salió con su propio tope");
  await b.vuelta();
  assert.equal(conSala(), 3);
  hora += 3600001;
  await b.vuelta();
  assert.equal(conSala(), 5, "a la hora siguiente salen los que faltaban");
  // noche 2: cambia el link y quien vuelve a escribir recibe el nuevo
  const SALA2 = "https://zoom.test/j/999";
  const d = await bot(f, { ahora: () => hora, asistire: { link: SALA2 } });
  f.escribe("51900000101@c.us", "asistiré");
  await d.vuelta();
  assert.equal(f.enviados.filter((e) => e.chatId === "51900000101@c.us" && e.text.includes(SALA2)).length, 1);
});

test("bot (15-dic): sin WHATSAPP_BOT_ASISTIRE_LINK no cambia nada; con él, solo responde el 2.º número (el 906)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-as-"));
  const base = { DATA_DIR: dir, MODO: "prueba", WAZEND_APIKEY: "llave", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", WHATSAPP_BOT: "prendido", WAZEND_SESSION: "LakomuBot", WAZEND_SESSION_2: "LAKOMUOFI" };
  let app = await crearApp(base, { log: silencio, sinWorker: true });
  assert.equal(app.bots[0].asistire, null);
  assert.equal(app.bots[1].asistire, null);
  assert.equal("salas" in app.bots[1].estado(), false);
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_ASISTIRE_LINK: "http://sin-https.test/x" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots[1].asistire, null, "un link que no es https no se manda");
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_ASISTIRE_LINK: SALA }, { log: silencio, sinWorker: true });
  assert.equal(app.bots[0].asistire, null);
  assert.equal(app.bots[1].asistire.link, SALA);
  assert.ok(app.bots[1].asistire.texto.includes(SALA) && !app.bots[1].asistire.texto.includes("{link}"));
  assert.equal(app.bots[1].asistire.porHora, 300);
  assert.deepEqual(app.bots[1].asistire.pausa, [4000, 9000]);
  assert.equal(app.bots[1].estado().salas, 0);
  const salud = JSON.stringify(app.bots.map((x) => x.estado()));
  assert.ok(!salud.includes("zoom.test"), "/healthz no muestra el link");
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_ASISTIRE_LINK: SALA, WHATSAPP_BOT_ASISTIRE_EN: "LakomuBot,LAKOMUOFI", WHATSAPP_BOT_ASISTIRE_POR_HORA: "120", WHATSAPP_BOT_ASISTIRE_PAUSA: "8-15" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots[0].asistire.porHora, 120);
  assert.deepEqual(app.bots[1].asistire.pausa, [8000, 15000]);
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_ASISTIRE_LINK: SALA, WHATSAPP_BOT_ASISTIRE_ID: "111 2222 3333", WHATSAPP_BOT_ASISTIRE_CODIGO: "9999" }, { log: silencio, sinWorker: true });
  assert.ok(app.bots[1].asistire.texto.includes(SALA + "\n\nID de reunión: 111 2222 3333\nCódigo de acceso: 9999\n\nempezamos"), app.bots[1].asistire.texto);
  app.cerrar();
});

test("bot (15-dic): quien escribió «asistiré» antes de que hubiera link (y recibió la bienvenida) también recibe la sala", async () => {
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto } });
  f.escribe("51911111111@c.us", "asistiré");
  f.escribe("51922222222@c.us", "hola");
  const antes = await bot(f, { ahora: () => 2000000 });        // todavía sin link: los dos reciben la bienvenida
  await antes.vuelta();
  assert.equal(f.enviados.length, 2);
  assert.ok(f.enviados.every((e) => e.text.includes(MARCA_LINK)));
  const b = await bot(f, { ahora: () => 2000000, asistire: { link: SALA } }); // se pone el link
  await b.vuelta();
  const con = f.enviados.filter((e) => e.text.includes(SALA));
  assert.deepEqual(con.map((e) => e.chatId), ["51911111111@c.us"], "solo a quien lo pidió");
  await b.vuelta();
  b.vistos.clear();
  await b.vuelta();
  assert.equal(f.enviados.length, 3, "no repite");
  // una bienvenida de hace más de un día ya no se revisa
  const g = falso({ registrados: { "51911111111": ana } });
  g.escribe("51911111111@c.us", "asistiré");
  const g1 = await bot(g, { ahora: () => 2000000 });
  await g1.vuelta();
  const g2 = await bot(g, { ahora: () => 2000000 + 25 * 3600000, asistire: { link: SALA } });
  await g2.vuelta();
  assert.equal(g.enviados.length, 1);
});

test("bot (15-dic): con «a todos», el link de la sala va a todos los que le han escrito, de a pocos por vuelta y primero a quien lo pide", async () => {
  const cfg = JSON.parse(await fs.readFile(new URL("../config/evento.json", import.meta.url), "utf8"));
  assert.ok(cfg.whatsappBot.asistire.textoTodos.includes("{link}"));
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto } });
  f.escribe("51911111111@c.us", "hola");
  f.escribe("51922222222@c.us", "hola");
  f.escribe("51900000001@c.us", "buenas");
  const antes = await bot(f, { gruposSinRegistro: ["emprendedor 1"] }); // los 3 ya tienen su bienvenida: lo último es nuestro
  await antes.vuelta();
  assert.equal(f.enviados.length, 3);
  f.escribe("51911111111@c.us", "sí");                                   // y Ana ya recibió la tarea
  await antes.vuelta();
  assert.equal(f.enviados.length, 4);
  f.chats["51900000002@c.us"] = [{ id: "x1", fromMe: true, body: "hola, te escribe Darío", timestamp: 5 }]; // le escribimos nosotros y nunca contestó
  f.chats["120363000000000000@g.us"] = [{ id: "g1", fromMe: false, body: "hola grupo", timestamp: 6 }];     // un grupo
  f.escribe("51900000003@c.us", "quiero entrar a la komu, ¿hay cuotas?");                                  // de la página de venta
  f.escribe("51900000004@c.us", "gracias");                                                                // escribió y nadie le contestó
  f.escribe("51900000005@c.us", "asistiré");                                                               // lo pide
  f.escribe("51977777777@c.us", "hola");                                                                   // del equipo
  const opciones = { noResponder: ["quiero entrar a la komu"], excluir: ["51977777777"], gruposSinRegistro: [],
    asistire: { link: SALA, texto: cfg.whatsappBot.asistire.texto, textoTodos: cfg.whatsappBot.asistire.textoTodos, todos: true, porVuelta: 2 } };
  const b = await bot(f, opciones);
  const sala = () => f.enviados.filter((e) => e.text.includes(SALA));
  await b.vuelta();
  assert.equal(sala().filter((e) => e.text.startsWith("hola 👋 te paso el link")).length, 2, "2 por vuelta a quien no lo pidió");
  assert.equal(sala().filter((e) => e.text.startsWith("¡listo!")).map((e) => e.chatId).join(), "51900000005@c.us", "quien lo pide recibe su texto, fuera del tope de la vuelta");
  assert.equal(b.quedan, false); // sin temporizador no se relanza sola
  await b.vuelta();
  await b.vuelta();
  const quienes = sala().map((e) => e.chatId).sort();
  assert.deepEqual(quienes, ["51900000001@c.us", "51900000004@c.us", "51900000005@c.us", "51911111111@c.us", "51922222222@c.us"]);
  assert.ok(sala().every((e) => !/\{link\}/.test(e.text)));
  const total = f.enviados.length;
  b.vistos.clear();
  await b.vuelta();
  await b.vuelta();
  const c = await bot(f, opciones); // otro contenedor, sin memoria
  await c.vuelta();
  assert.equal(f.enviados.length, total, "nadie lo recibe dos veces; ni el grupo, ni el de ventas, ni el del equipo, ni quien nunca escribió");
  // sin «a todos», a quien no lo pide no le llega
  const g = falso({ registrados: { "51911111111": ana } });
  g.escribe("51911111111@c.us", "hola");
  const g1 = await bot(g, { ahora: () => 2000000, asistire: { link: SALA } });
  await g1.vuelta(); await g1.vuelta();
  assert.equal(g.enviados.filter((e) => e.text.includes(SALA)).length, 0);
});

test("bot (15-dic): WHATSAPP_BOT_ASISTIRE_TODOS prende «a todos» solo en el número del aviso", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-td-"));
  const base = { DATA_DIR: dir, MODO: "prueba", WAZEND_APIKEY: "llave", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", WHATSAPP_BOT: "prendido", WAZEND_SESSION: "LakomuBot", WAZEND_SESSION_2: "LAKOMUOFI",
    WHATSAPP_BOT_ASISTIRE_LINK: SALA, WHATSAPP_BOT_ASISTIRE_ID: "111 2222 3333", WHATSAPP_BOT_ASISTIRE_CODIGO: "9999" };
  let app = await crearApp(base, { log: silencio, sinWorker: true });
  assert.equal(app.bots[1].asistire.todos, false);
  app.cerrar();
  app = await crearApp({ ...base, WHATSAPP_BOT_ASISTIRE_TODOS: "1" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots[0].asistire, null);
  assert.equal(app.bots[1].asistire.todos, true);
  assert.equal(app.bots[1].asistire.porVuelta, 8);
  assert.deepEqual(app.bots[1].asistire.pausaTodos, [6000, 12000]);
  assert.ok(app.bots[1].asistire.textoTodos.startsWith("hola 👋 te paso el link para entrar al bootcamp Camino al Millón:\n" + SALA + "\n\nID de reunión: 111 2222 3333\nCódigo de acceso: 9999\n\nempezamos"), app.bots[1].asistire.textoTodos);
  app.cerrar();
});

test("bot (15-dic): un chat @lid sin teléfono conocido igual recibe el link de la sala (y nada más), y /healthz cuenta a quién no le tocó", async () => {
  const f = falso({ registrados: { "51911111111": ana } });
  f.escribe("777000111@lid", "hola");        // Wazend no le sabe el número
  f.escribe("777000222@lid", "asistiré");    // ídem, y lo pide
  f.escribe("51911111111@c.us", "hola");
  f.chats["120363000000000000@g.us"] = [{ id: "g1", fromMe: false, body: "hola grupo", timestamp: 6 }];
  f.chats["51900000002@c.us"] = [{ id: "x1", fromMe: true, body: "hola, te escribe Darío", timestamp: 5 }];
  const b = await bot(f, { asistire: { link: SALA, todos: true } });
  await b.vuelta();
  const a = (chat) => f.enviados.filter((e) => e.chatId === chat);
  assert.equal(a("777000111@lid").length, 1);
  assert.ok(a("777000111@lid")[0].text.includes(SALA));
  assert.equal(a("777000222@lid").length, 1);
  assert.equal(a("51911111111@c.us").length, 1);
  b.vistos.clear();
  await b.vuelta(); await b.vuelta();
  assert.equal(f.enviados.length, 3, "no repite, y al @lid no le manda la bienvenida del grupo");
  assert.deepEqual(b.estado().revision, { chats: 5, sinUltimo: 0, noSonPersonas: 1, sinTelefono: 2, ventas: 0, yaTienen: 3, nuncaEscribieron: 1, equipo: 0, noSonDelBootcamp: 0 });
  // sin el aviso, un @lid sin teléfono se sigue saltando como antes
  const g = falso();
  g.escribe("777000111@lid", "hola");
  const g1 = await bot(g, { gruposSinRegistro: ["emprendedor 1"] });
  await g1.vuelta();
  assert.equal(g.enviados.length, 0);
});

test("bot (15-dic): en el número personal (989) el link va solo a los del bootcamp, nunca a los contactos de Rodrigo", async () => {
  const f = falso({ registrados: { "51911111111": ana, "51922222222": beto } });
  let hora = 2000000;
  f.escribe("51922222222@c.us", "hola");                      // registrado: ya tiene la bienvenida de este bot
  const antes = await bot(f, { ahora: () => hora });
  await antes.vuelta();
  assert.equal(f.enviados.length, 1);
  f.escribe("51911111111@c.us", "oye, ¿a qué hora es lo de hoy?"); // registrada, sin mensajes del bot
  f.escribe("51933333333@c.us", "hermano, nos vemos el sábado?");   // contacto personal de Rodrigo
  f.escribe("51944444444@c.us", "no voy a poder asistir a la reunión del lunes"); // contacto personal, hace días
  f.escribe("51955555555@c.us", "asistiré");                        // no registrado, lo pide hoy
  f.escribe("777000333@lid", "qué tal");                           // sin teléfono y sin mensajes del bot: no se sabe quién es
  hora += 3 * 86400000;                                             // pasan 3 días…
  f.chats["51955555555@c.us"][0].timestamp = hora / 1000;           // …y lo de «asistiré» es de hoy
  const b = await bot(f, { ahora: () => hora, asistire: { link: SALA, todos: true, soloBootcamp: true } });
  await b.vuelta(); await b.vuelta();
  const sala = f.enviados.filter((e) => e.text.includes(SALA)).map((e) => e.chatId).sort();
  assert.deepEqual(sala, ["51911111111@c.us", "51922222222@c.us", "51955555555@c.us"]);
  assert.equal(f.enviados.filter((e) => /5193|5194|777000333/.test(e.chatId)).length, 0, "a los contactos personales, nada (tampoco la bienvenida)");
  assert.equal(b.estado().revision.noSonDelBootcamp, 3);
  b.vistos.clear();
  await b.vuelta();
  assert.equal(f.enviados.filter((e) => e.text.includes(SALA)).length, 3);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bot-sb-"));
  const app = await crearApp({ DATA_DIR: dir, MODO: "prueba", WAZEND_APIKEY: "llave", BREVO_API_KEY: "k", BREVO_LIST_ID: "45", WHATSAPP_BOT: "prendido", WAZEND_SESSION: "LakomuBot", WAZEND_SESSION_2: "LAKOMUOFI",
    WHATSAPP_BOT_ASISTIRE_LINK: SALA, WHATSAPP_BOT_ASISTIRE_TODOS: "1", WHATSAPP_BOT_ASISTIRE_EN: "LAKOMUOFI,LakomuBot", WHATSAPP_BOT_ASISTIRE_SOLO_BOOTCAMP: "LakomuBot" }, { log: silencio, sinWorker: true });
  assert.equal(app.bots[0].asistire.soloBootcamp, true);
  assert.equal(app.bots[0].asistire.todos, true);
  assert.equal(app.bots[1].asistire.soloBootcamp, false);
  app.cerrar();
});
