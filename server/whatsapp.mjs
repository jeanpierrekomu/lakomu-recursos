// Bot de WhatsApp del bootcamp (2026-12-12). Lo armó Darío en Python (repo dariocoloniaalici/lakomu-bot-whatsapp,
// respuestas.py + bienvenida.py) y aquí corre dentro del servidor, para que no dependa de su Mac.
//
// SOLO RESPONDE: nunca escribe primero (WhatsApp restringió el 906 el 12-dic por escribirle primero a desconocidos).
// La persona toca en gracias «recibe el link de tu grupo por WhatsApp» (wa.me con el mensaje ya escrito) y:
//   1) escribe y todavía no tiene la bienvenida  -> bienvenida con el link de su grupo (lakomu.org/grupo/<GRUPO>)
//   2) responde «sí» (ok, listo, 👍…) a la bienvenida -> mensaje 2 (la tarea de la meta), una sola vez
//   3) es un «recuperado» (el 12-dic Rodrigo le escribió primero con recuperar.py, sin link) y escribe
//      -> solo el link de su grupo («listo 🙌» + la bienvenida sin saludo), y nunca la tarea (versión de Darío del 13-dic, 35e5b23)
//   4) (15-dic) escribe «asistiré» (o «asistire», «voy a asistir»…) en un número con el aviso prendido -> el link de la sala
//      de esa noche, una sola vez por persona, esté o no registrada. El link va por variable (WHATSAPP_BOT_ASISTIRE_LINK), nunca en el repo.
// Cualquier otra cosa la contesta una persona del equipo. A quien escribe desde un número que no está en la lista 45
// tampoco se le responde (lo atiende una persona).
//
// WhatsApp vive en Wazend (WAHA en la nube): aquí solo está el bucle que revisa los chats cada minuto. Desde el 14-dic atiende
// 2 números a la vez, cada uno con su bot: WAZEND_SESSION (LakomuBot, el 989 de Rodrigo) y WAZEND_SESSION_2 (LAKOMUOFI, el 906).
// Contra el baneo (medidas de Darío): solo responde, «escribiendo…», pausa de 20 a 40 s, tope por hora y horario de Lima.
// La verdad es el chat: antes de mandar se mira si ya tiene ese mensaje, así no se repite aunque se reinicie el servidor
// o convivan dos contenedores en un Deploy (además, un candado en /data hace que responda uno solo).
// Los textos los aprobó Darío (10, 11 y 12 de diciembre): NO cambiarlos sin su ok.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, 24);

/* ---------------- textos (copiados de Darío, letra por letra) ---------------- */

// Copy aprobado por Darío (10 dic 2026). NO cambiar.
const COPY = `hola {nombre}👋 soy Darío, tu asistente de la komu,
ya estás dentro del bootcamp "*camino al millón*" 🐷

📅 martes 15, miércoles 16 y jueves 17 de diciembre
🕗 8:00 p. m. (hora Lima), por zoom

2 cositas:
1️⃣ guárdame como *La Komu* para que te lleguen los avisos
2️⃣ entra al grupo, ahí mandaremos el link de zoom: {link}

respóndeme con un "SÍ" para saber que te llegó`;

// Copy aprobado por Darío (10 dic 2026). NO cambiar.
const COPY2 = `genial, {nombre}🙌 {confirmado}

antes del martes te dejo una tarea de 2 minutos:
📝 mándame un mensaje con cuánta plata quieres tener de aquí a un año, y para qué.

en el bootcamp la vamos a usar para armar tu plan, el que llega con su meta escrita sale con su camino claro 💪

nos vemos el martes 15 a las 8:00 p. m. (hora Lima) 🐷`;

// Cómo se sabe qué tiene cada chat (como respuestas.py del 13-dic). La bienvenida ya no se reconoce por «tu asistente
// de la komu», porque con la firma de Rodrigo esa frase no sale: se busca la línea del link, que va en todas las versiones.
export const MARCA_LINK = "ahí mandaremos el link de zoom";
const sinTildes = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const MARCA_RECUP = "te paso el link de tu grupo"; // primer mensaje de recuperar.py (sin link)
export const MARCA2 = "antes del martes te dejo una tarea";
/** @deprecated: la bienvenida se reconoce por MARCA_LINK desde el 13-dic. */
export const MARCA_BIENVENIDA = MARCA_LINK;
/** Firma con el número 989 (pedido de Darío, 13-dic). Vacía = «soy Darío, tu asistente de la komu». */
export const FIRMA_989 = "Rodrigo de la komu";

// «confirmado/confirmada» según el nombre; si hay duda, frase neutra (aprobado por Darío, 11 dic)
const FRASE = { m: "ya estás confirmado", f: "ya estás confirmada", null: "tu lugar ya está confirmado" };

const palabras = (s) => s.trim().split(/\s+/);
const sinAcentos = (s) => s.toLowerCase().replace(/[áéíóú]/g, (c) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u" })[c]);
const TILDES = new Map(palabras(`
Andrés José María Darío Martín Ramón Sebastián Joaquín Julián Germán Rubén Iván Óscar
Héctor Víctor César Raúl Jesús Nicolás Tomás Matías Agustín Fermín Adrián Álvaro Ángel
Ángela Sofía Lucía Mónica Verónica Rocío Inés Belén Noemí Raquel Débora Fátima Jazmín
Simón Benjamín Elías Efraín Abraham Moisés Ismael Gonzalo Valentín Cristián Damián Fabián
Hernán Joel Saúl Noé Zoé Leticia Natalia Estéfano Estéfani Andrea Nayeli`).map((n) => [sinAcentos(n), n]));
const COMPUESTOS = new Set(["jose", "maria", "juan", "ana", "luis", "jose luis"]); // primeros nombres que suelen ir en pareja
const SEGUNDOS = new Set(palabras("jose maria carlos luis pablo manuel antonio fernanda lucia isabel jesus alberto diego elena teresa angel"));
const BASURA = new Set(palabras("xd asdf test prueba blabla bla asd qwerty nn na ok hola x"));

const MUJERES = new Set(palabras(`luz edith ruth raquel isabel carmen pilar beatriz ines mercedes dolores soledad ivonne
lisbeth liseth lizbeth yanet janet yaneth ingrid nicole yasmin jazmin esther miriam noemi zoe abigail
belen maribel marisol flor sol elizabeth gladys doris mabel karen evelyn jennifer allison ashley milagros
lourdes rocio consuelo amparo socorro estefany stefany estefani yuliet judith nayeli araceli itzel
madeleine michelle rachel yesenia arely sharon kelly sheyla shirley lesly leslie nathaly nataly mery
merly mayte nohely rosy rossy mily naty jacqueline katherine catherine giuliana yuliana`));
const HOMBRES = new Set(palabras(`luis jose jesus joel daniel manuel miguel angel rafael gabriel samuel israel oscar victor
hector cesar edgar raul saul andres tomas nicolas moises josue carlos marcos jonas elias matias ivan
julian martin adrian sebastian cristian christian brian kevin william wilmer edwin jhon john juan ruben
david abel isaac jair omar ronald franklin frank jorge felipe enrique jaime jean jhonatan jonathan
anthony alexander alvaro joaquin agustin hugo diego piero renzo dario jefferson junior roger walter
edson nelson wilson percy henry harry jhonny johnny luca bautista josh joshua`));
const DUDOSOS = new Set(palabras("andrea ross pau alex alexis guadalupe rosario dani cris sam noa jordan"));

/** Quita tildes y diéresis (como sin_tilde de Darío: NFD sin marcas). */
export function sinTilde(s) {
  return String(s ?? "").normalize("NFD").replace(/\p{Mn}/gu, "");
}

function bonito(palabra) {
  const base = sinTilde(palabra).toLowerCase();
  return TILDES.get(base) ?? palabra.slice(0, 1).toUpperCase() + palabra.slice(1).toLowerCase();
}

/** 'JUAN PEREZ' -> 'Juan'; 'jose luis' -> 'José Luis'; basura -> '' (sale «hola 👋»). */
export function nombreCorregido(crudo) {
  let partes = String(crudo ?? "").trim().split(/\s+/).filter(Boolean);
  partes = partes.filter((p) => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'-]+$/.test(p));
  if (!partes.length) return "";
  const primero = sinTilde(partes[0]).toLowerCase();
  if (primero.length < 2 || BASURA.has(primero) || /^(.{3,})\1+$/.test(primero)) return "";
  if (partes.length > 1 && COMPUESTOS.has(primero) && SEGUNDOS.has(sinTilde(partes[1]).toLowerCase())) return `${bonito(partes[0])} ${bonito(partes[1])}`;
  return bonito(partes[0]);
}

/** 'f', 'm' o null (duda) a partir del nombre ya corregido. */
export function genero(nombre) {
  if (!nombre) return null;
  const n = sinTilde(nombre.split(" ")[0]).toLowerCase();
  if (DUDOSOS.has(n)) return null;
  if (MUJERES.has(n)) return "f";
  if (HOMBRES.has(n)) return "m";
  if (n.endsWith("a")) return "f";
  if (n.endsWith("o")) return "m";
  return null;
}

/** Link de su grupo: el GRUPO que le dio la web («emprendedor 1»); si no hay, su kasa; si no, ahorrador. */
export function linkGrupo(attrs, sitio = "https://lakomu.org") {
  const grupo = String(attrs?.GRUPO ?? "").trim() || String(attrs?.CASA ?? "").trim() || "ahorrador";
  return String(sitio).replace(/\/+$/, "") + "/grupo/" + encodeURIComponent(grupo.toLowerCase());
}

/** La bienvenida aprobada, tal cual (texto() de bienvenida.py). */
function bienvenidaBase(attrs, sitio) {
  const n = nombreCorregido(attrs?.FIRSTNAME);
  return COPY.replace("{nombre}", n ? n + " " : "").replace("{link}", linkGrupo(attrs, sitio));
}

/** Bienvenida cuando la persona escribió primero (texto_entrante de respuestas.py, 12 y 13 dic). Con firma: «soy Rodrigo de la komu,». */
export function textoBienvenida(attrs, sitio, firma = "") {
  let t = bienvenidaBase(attrs, sitio);
  const f = String(firma || "").trim();
  if (f) t = t.replace("soy Darío, tu asistente de la komu,", `soy ${f},`);
  return t.replace("👋 soy ", "👋 qué bueno que me escribiste, soy ");
}

/** Al recuperado que escribe: la bienvenida sin el saludo (ya se presentó) ni el pedido de «SÍ» (texto_recup, 13 dic). */
export function textoRecuperado(attrs, sitio, firma = "") {
  let cuerpo = bienvenidaBase(attrs, sitio).split("\n").slice(2, -2).join("\n").replace(/^\n+|\n+$/g, ""); // desde 📅 hasta el link
  if (String(firma || "").trim()) cuerpo = cuerpo.replace("guárdame como *La Komu* para que te lleguen los avisos", "guárdame en tus contactos para que te lleguen los avisos");
  return "listo 🙌\n\n" + cuerpo;
}

/** Mensaje 2 (la tarea), con «confirmado/confirmada» según el nombre. */
export function mensaje2(nombre) {
  const c = FRASE[genero(nombre)];
  if (nombre) return COPY2.replace("{nombre}", nombre + " ").replace("{confirmado}", c);
  return COPY2.replace("genial, {nombre}🙌", "genial 🙌").replace("{confirmado}", c);
}

const PALABRAS_SI = new Set(palabras("si sii siii sip sep ok okey oki okay listo lista dale claro yes confirmo confirmado llego recibido"));
const EMOJIS_SI = new Set([..."👍🙋✅👌🙌💪🔥"]);
const SALUDOS = new Set(palabras("hola holi holaa buenas buenos buen dia dias tardes noches gracias dario rodrigo que tal y"));
const repetidaAlFinal = (w) => w.replace(/(.)\1+$/, "$1"); // «siiii» -> «si», «holaa» -> «hola»

/** ¿Es un «sí»? (sí, ok, listo, 👍, «hola si», «buenas tardes, sí»…). Hasta 40 caracteres. */
export function esSi(texto) {
  const t = String(texto ?? "").trim();
  const cps = [...t];
  if (!t || cps.length > 40) return false;
  const soloEmoji = cps.every((ch) => {
    const o = ch.codePointAt(0);
    return EMOJIS_SI.has(ch) || /\s/.test(ch) || o === 0xfe0f || o === 0x200d || o === 0x2640 || o === 0x2642 || (o >= 0x1f3fb && o <= 0x1f3ff);
  });
  if (soloEmoji) return true;
  let limpio = sinTilde(t).toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);
  if (!limpio.length) return false;
  while (limpio.length && SALUDOS.has(repetidaAlFinal(limpio[0]))) limpio = limpio.slice(1);
  if (!limpio.length) return false;
  return PALABRAS_SI.has(limpio[0]) || PALABRAS_SI.has(repetidaAlFinal(limpio[0]));
}

/** ¿Pide el link de la sala? («asistiré», «ASISTIRE», «sí asistiré 🙌», «voy a asistir»). El aviso de Darío del 15-dic pedía escribir «ASISTIRÉ». */
// 16-dic (noche 2): el aviso de los grupos pide escribir «CONFIRMO» para recibir la clave del Zoom, así que también cuenta
// «confirmo», «confirmado», «confirmamos». No cuenta «te confirmo…», «le confirmo…» ni «no confirmo»: eso es otra conversación
// (el 989 es el WhatsApp personal de Rodrigo).
export const pideAsistir = (texto) => {
  const t = sinTildes(texto);
  return /(^|[^a-z])asistir/.test(t) || (/(^|[^a-z])confirm(o|ado|ada|amos)([^a-z]|$)/.test(t) && !/(^|[^a-z])(te|le|les|se|lo|la|no) confirm/.test(t));
};

/* ---------------- el bot ---------------- */

export class BotWhatsapp {
  /**
   * wazend: { baseUrl, apiKey, sesion }; brevo: { apiUrl, apiKey, listId, timeoutMs }.
   * prendido: interruptor (WHATSAPP_BOT=prendido). excluir: correos del equipo que no reciben mensajes.
   */
  constructor({ dir, wazend = {}, brevo = {}, prendido = false, excluir = [], sitio, corte, firma = FIRMA_989, log = console, fetchImpl = fetch,
    ahora = () => Date.now(), dormir = (ms) => new Promise((r) => setTimeout(r, ms)), pausa = [5000, 12000], timeoutMs = 30000,
    porHora = Infinity, horario = null, sufijo = "", gruposSinRegistro = [], noResponder = [], asistire = null }) {
    // 15-dic (Hugo): a quien escribe «asistiré» se le manda el link de la sala. { link, texto con {link}, porHora, pausa: [ms, ms] }.
    // Lleva su propio ritmo y su propio tope, más altos que los de la bienvenida: son respuestas a quien acaba de escribir, y tienen que
    // salir antes de que empiece la clase. Sin link (o sin https) queda apagado.
    const linkSala = String(asistire?.link || "").trim();
    this.asistire = /^https:\/\/\S+$/.test(linkSala) ? {
      link: linkSala, id: hash(linkSala).slice(0, 8), // si otra noche cambia el link, se le manda el nuevo a quien vuelva a escribir
      texto: String(asistire.texto || "¡listo! 🙌 este es tu link para entrar:\n{link}").replace("{link}", linkSala),
      porHora: asistire.porHora > 0 ? asistire.porHora : 300,
      pausa: Array.isArray(asistire.pausa) && asistire.pausa.length === 2 ? asistire.pausa : [4000, 9000],
      // 15-dic, 6:20 p. m. (Hugo): mandárselo también a todos los que le han escrito a este número, aunque no hayan puesto «asistiré».
      // Va con otro texto (no lo pidieron), más despacio y de a pocos por vuelta, para atender primero a quien lo pide.
      todos: Boolean(asistire.todos),
      // 15-dic, 7:20 p. m. (Hugo): lo mismo en el 989, que es el WhatsApp personal de Rodrigo. Ahí «todos» son solo los del bootcamp:
      // quien ya tiene en el chat un mensaje de este bot (bienvenida, recuperado o tarea) o está registrado con ese número. A sus
      // contactos personales no se les manda nada, y «asistiré» solo cuenta si lo escribieron en las últimas 24 horas.
      soloBootcamp: Boolean(asistire.soloBootcamp),
      textoTodos: String(asistire.textoTodos || "hola 👋 te paso el link para entrar al bootcamp:\n{link}").replace("{link}", linkSala),
      porVuelta: asistire.porVuelta > 0 ? asistire.porVuelta : 8,
      pausaTodos: Array.isArray(asistire.pausaTodos) && asistire.pausaTodos.length === 2 ? asistire.pausaTodos : [6000, 12000],
    } : null;
    for (const k of ["texto", "textoTodos"]) if (this.asistire && !this.asistire[k].includes(linkSala)) this.asistire[k] += "\n" + linkSala; // el texto siempre lleva el link
    this.quedan = false;           // quedó gente de «a todos» para la vuelta siguiente
    // Para saber a quién no le llegó y por qué (solo cuentas, en /healthz): chats de la última lectura y, acumulado, los que se saltaron.
    this.rev = { chats: 0, sinUltimo: new Set(), noSonPersonas: new Set(), sinTelefono: new Set(), ventas: new Set(), yaTienen: new Set(), nuncaEscribieron: new Set(), equipo: new Set(), noSonDelBootcamp: new Set() };
    this.enviosSala = [];          // fechas de los links de la sala de la última hora
    // Frases que apagan el bot en ese chat (sin tildes ni mayúsculas): el mensaje que trae quien escribe desde la página de venta.
    // A esa persona no le toca la bienvenida del bootcamp: la atiende alguien del equipo.
    this.noResponder = noResponder.map(sinTildes).filter((x) => x.length >= 6);
    this.deVentas = new Set();
    // Cada número (sesión de Wazend) tiene su propio archivo y su propio candado: el primero usa los nombres de siempre.
    const suf = sufijo ? "-" + String(sufijo).replace(/[^\w-]/g, "_") : "";
    this.archivo = path.join(dir, `whatsapp-bot${suf}.json`);
    this.candado = path.join(dir, `whatsapp-bot${suf}.lock`);
    this.wz = { baseUrl: String(wazend.baseUrl || "").replace(/\/+$/, ""), apiKey: wazend.apiKey || "", sesion: wazend.sesion || "" };
    this.brevo = brevo;
    this.prendido = prendido;
    this.excluir = new Set(excluir.map((c) => String(c).trim().toLowerCase()).filter(Boolean));
    this.sitio = sitio || "https://lakomu.org";
    this.firma = String(firma ?? "").trim();
    this.corte = corte ?? Date.parse("2026-12-17T20:00:00-05:00"); // jue 17, 8 p. m. Lima: deja de responder
    this.log = log;
    this.fetchImpl = fetchImpl;
    this.ahora = ahora;
    this.dormir = dormir;
    this.pausa = pausa;
    this.timeoutMs = timeoutMs;
    // Para que WhatsApp no banee el número (medidas de Darío, 13-dic): tope de mensajes por hora y horario en Lima ([9, 24] = 9 a. m. a 11:59 p. m.).
    this.porHora = porHora > 0 ? porHora : Infinity;
    this.horario = Array.isArray(horario) && horario.length === 2 ? horario : null;
    this.envios = [];              // fechas de los mensajes de la última hora
    // 14-dic (Hugo): en el 906, a quien escribe sin estar registrado se le manda igual la bienvenida, con el link a uno de
    // estos grupos (siempre el mismo para el mismo número). Vacío = no se le responde (el 989, que es el número de Rodrigo).
    this.gruposSinRegistro = (gruposSinRegistro || []).map((g) => String(g).trim()).filter(Boolean);
    this.id = crypto.randomBytes(6).toString("hex"); // este contenedor, para el candado
    this.datos = { bienvenidas: 0, segundos: 0, recuperados: 0, sinRegistro: 0, salas: 0, hechos: {} }; // hechos: hash(número) -> { b, s, r } (fechas) y z (link de la sala que ya tiene), sin datos personales
    this.cacheLid = new Map();     // chat @lid -> número
    this.cacheBrevo = new Map();   // número -> { hasta, contacto | null }
    this.vistos = new Map();       // chat -> { msg, hasta }: último mensaje ya revisado sin nada que hacer
    this.fallos = new Map();       // número -> intentos fallidos al mandar
    this.avisados = new Set();     // números «no está en Brevo» ya anotados en el log
    this.corriendo = false;
    this.ultima = null;            // { fecha, ok, detalle }
    this.sesionOk = null;
  }

  /** Hora de Lima (0-23) ahora. */
  horaLima() {
    return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", hourCycle: "h23" }).format(new Date(this.ahora())));
  }

  enHorario() {
    if (!this.horario) return true;
    const h = this.horaLima();
    return h >= this.horario[0] && h < this.horario[1];
  }

  /** ¿Queda cupo en esta hora? */
  conCupo() {
    const desde = this.ahora() - 3600000;
    this.envios = this.envios.filter((t) => t > desde);
    return this.envios.length < this.porHora;
  }

  /** ¿Ese mensaje es de las últimas 24 horas? (Wazend da la fecha en segundos.) */
  reciente(ts) {
    const ms = Number(ts) > 1e11 ? Number(ts) : Number(ts) * 1000;
    return ms > this.ahora() - 24 * 3600000;
  }

  /** ¿Queda cupo en esta hora para mandar el link de la sala? */
  conCupoSala() {
    const desde = this.ahora() - 3600000;
    this.enviosSala = this.enviosSala.filter((t) => t > desde);
    return Boolean(this.asistire) && this.enviosSala.length < this.asistire.porHora;
  }

  /** Números del equipo que no deben recibir nada aunque no estén en Brevo (WHATSAPP_BOT_EXCLUIR acepta también números). */
  excluidoNum(num) {
    return [...this.excluir].some((x) => /^\d{9,}$/.test(x) && x.slice(-9) === num.slice(-9));
  }

  configurado() {
    return Boolean(this.wz.baseUrl && this.wz.apiKey && this.wz.sesion && this.brevo.apiKey && this.brevo.listId);
  }

  activo() {
    return this.prendido && this.configurado();
  }

  async iniciar() {
    try {
      const d = JSON.parse(await fs.readFile(this.archivo, "utf8"));
      if (d && typeof d === "object" && !Array.isArray(d)) this.datos = { bienvenidas: Number(d.bienvenidas) || 0, segundos: Number(d.segundos) || 0, recuperados: Number(d.recuperados) || 0, sinRegistro: Number(d.sinRegistro) || 0, salas: Number(d.salas) || 0, hechos: d.hechos && typeof d.hechos === "object" ? d.hechos : {} };
    } catch (e) { if (e.code !== "ENOENT") this.log.error("whatsapp: whatsapp-bot.json no se pudo leer, se empieza vacío:", e.message); }
  }

  async guardar() {
    const tmp = `${this.archivo}.${process.pid}-${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.datos));
    await fs.rename(tmp, this.archivo);
  }

  /** En un Deploy conviven dos contenedores con el mismo /data: responde el que tiene el candado (vence a los 3 min). */
  async tomarCandado() {
    try {
      const c = JSON.parse(await fs.readFile(this.candado, "utf8"));
      if (c.id !== this.id && c.hasta > this.ahora()) return false;
    } catch {}
    const tmp = `${this.candado}.${this.id}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ id: this.id, hasta: this.ahora() + 180000 }));
    await fs.rename(tmp, this.candado);
    return true;
  }

  async soltarCandado() {
    try { const c = JSON.parse(await fs.readFile(this.candado, "utf8")); if (c.id === this.id) await fs.rm(this.candado, { force: true }); } catch {}
  }

  async waha(metodo, ruta, cuerpo) {
    const r = await this.fetchImpl(this.wz.baseUrl + ruta, {
      method: metodo,
      headers: { "X-Api-Key": this.wz.apiKey, accept: "application/json", ...(cuerpo ? { "content-type": "application/json" } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const txt = await r.text();
    if (r.status >= 300) throw new Error(`wazend ${r.status} ${ruta.split("?")[0]}`);
    return txt ? JSON.parse(txt) : {};
  }

  /** Registrado en la lista 45 con ese WhatsApp (Brevo lo busca directo por número). null si no está; lanza si Brevo falla. */
  async registrado(num) {
    const c = this.cacheBrevo.get(num);
    if (c && c.hasta > this.ahora()) return c.contacto;
    const r = await this.fetchImpl(String(this.brevo.apiUrl || "https://api.brevo.com/v3").replace(/\/$/, "") + "/contacts/" + encodeURIComponent(num) + "?identifierType=whatsapp_id", {
      headers: { "api-key": this.brevo.apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(this.brevo.timeoutMs || 10000),
    });
    let contacto = null;
    if (r.status === 200) {
      const j = await r.json();
      const correo = String(j.email || "").toLowerCase();
      const enLista = (j.listIds || []).includes(this.brevo.listId);
      if (enLista && !this.excluir.has(correo) && !correo.startsWith("hugo+prueba")) contacto = { correo, attrs: j.attributes || {} };
    } else if (r.status === 400) {
      // número que Brevo no acepta como WhatsApp (mal escrito, de otro formato): se trata como no registrado y se sigue con los demás
      if (!this.avisados.has("400:" + num)) { this.avisados.add("400:" + num); this.log.warn(`whatsapp: Brevo no acepta el número …${num.slice(-4)} (400); se salta`); }
    } else if (r.status !== 404) {
      throw new Error("brevo " + r.status);
    }
    // quien no está puede registrarse en un rato: se vuelve a preguntar a los 2 min; al que está, a los 10
    this.cacheBrevo.set(num, { hasta: this.ahora() + (contacto ? 600000 : 120000), contacto });
    return contacto;
  }

  async numeroDeChat(chatId) {
    if (chatId.endsWith("@c.us")) return chatId.split("@")[0];
    if (chatId.endsWith("@lid")) {
      if (!this.cacheLid.has(chatId)) {
        try {
          const r = await this.waha("GET", `/api/${encodeURIComponent(this.wz.sesion)}/lids/${encodeURIComponent(chatId.split("@")[0])}`);
          this.cacheLid.set(chatId, String(r.pn || "").split("@")[0] || null);
        } catch { return null; } // se reintenta en la próxima vuelta
      }
      return this.cacheLid.get(chatId);
    }
    return null; // grupos, estados, etc.
  }

  mensajes(chatId) {
    return this.waha("GET", `/api/${encodeURIComponent(this.wz.sesion)}/chats/${encodeURIComponent(chatId)}/messages?limit=15&downloadMedia=false`);
  }

  async yaTiene(chatId, marca) {
    try { return (await this.mensajes(chatId)).some((m) => m.fromMe && String(m.body || "").includes(marca)); }
    catch { return false; }
  }

  /** Manda (con «escribiendo…»). Si el chat ya tiene ese mensaje (p. ej. un envío anterior que dio timeout), no repite. */
  async mandar(num, texto, marca) {
    const s = this.wz.sesion;
    let chat = num;
    if (!String(num).includes("@")) { // con «@» ya es el chat (un @lid sin teléfono conocido)
      const existe = await this.waha("GET", `/api/contacts/check-exists?phone=${encodeURIComponent(num)}&session=${encodeURIComponent(s)}`);
      if (existe.numberExists === false) throw new Error("el número no tiene WhatsApp");
      chat = existe.chatId || `${num}@c.us`;
    }
    if (await this.yaTiene(chat, marca)) return "ya_estaba";
    try {
      await this.waha("POST", "/api/startTyping", { session: s, chatId: chat });
      await this.dormir(Math.min(8000, 2000 + (texto.length / 80) * 1000));
      await this.waha("POST", "/api/stopTyping", { session: s, chatId: chat });
    } catch {} // si falla el «escribiendo…», igual se manda
    try {
      await this.waha("POST", "/api/sendText", { session: s, chatId: chat, text: texto });
      return "enviado";
    } catch (e) {
      await this.dormir(10000); // a veces WhatsApp lo entrega aunque la respuesta tarde: verificar antes de dar error
      if (await this.yaTiene(chat, marca)) return "verificado";
      throw e;
    }
  }

  vuelta() {
    if (this.corriendo || !this.activo() || this.ahora() >= this.corte) return Promise.resolve();
    this.corriendo = true;
    return this._vuelta()
      .then(() => { this.ultima = { fecha: new Date(this.ahora()).toISOString(), ok: true }; })
      .catch((e) => { this.ultima = { fecha: new Date(this.ahora()).toISOString(), ok: false, detalle: String(e.message || e).slice(0, 120) }; this.log.warn("whatsapp: fallo revisando chats (" + e.message + "); reintento en 1 min"); })
      .finally(() => {
        this.corriendo = false;
        // «a todos»: si quedó gente por el tope de la vuelta, se sigue enseguida (antes se vuelve a mirar quién escribió «asistiré»)
        if (this.quedan && this.timer) setTimeout(() => this.vuelta(), 2000).unref?.();
        this.quedan = false;
      });
  }

  async _vuelta() {
    if (!this.enHorario() || (!this.conCupo() && !this.conCupoSala())) return; // de madrugada o con el tope de la hora: se responde después
    if (!(await this.tomarCandado())) return; // el otro contenedor está respondiendo
    const s = encodeURIComponent(this.wz.sesion);
    const sesion = await this.waha("GET", `/api/sessions/${s}`).catch(() => null);
    const ok = sesion?.status === "WORKING";
    if (ok !== this.sesionOk) { this.sesionOk = ok; if (!ok) this.log.warn(`whatsapp: la sesión ${this.wz.sesion} no está conectada en Wazend (${sesion?.status || "sin respuesta"}); no se responde hasta que vuelva`); }
    if (!ok) return;
    // Con el aviso de «asistiré» pueden escribir más de 300 personas, y los chats ya respondidos quedan arriba: se leen hasta 5 páginas.
    const chats = [];
    for (let pag = 0; pag < (this.asistire ? 5 : 1); pag++) {
      const parte = await this.waha("GET", `/api/${s}/chats/overview?limit=300${pag ? "&offset=" + pag * 300 : ""}`);
      if (!Array.isArray(parte)) break;
      chats.push(...parte);
      if (parte.length < 300) break;
    }
    const yaVisto = new Set(); // por si una página repite chats
    const todos = Boolean(this.asistire?.todos);
    let sinPedir = 0;          // links mandados en esta vuelta a quien no lo pidió
    for (const c of chats) {
      if (yaVisto.has(c.id)) continue;
      yaVisto.add(c.id);
      this.rev.chats = yaVisto.size;
      if (this.ahora() >= this.corte || !this.enHorario() || (!this.conCupo() && !this.conCupoSala())) return;
      const lm = c.lastMessage || {};
      // Lo último lo mandamos nosotros: no hay nada nuevo que responder. Salvo (15-dic) que sea la bienvenida de las últimas 24 h:
      // quien escribió «asistiré» antes de que el link de la sala estuviera puesto recibió la bienvenida, y también le toca el link.
      // Con «a todos» se revisan todos los chats, también los que quedaron con un mensaje nuestro.
      const pendienteSala = lm.fromMe === true && Boolean(this.asistire) && (todos || (String(lm.body || "").includes(MARCA_LINK) && this.reciente(lm.timestamp)));
      const chatId = String(c.id || "");
      if (todos && lm.fromMe !== true && lm.fromMe !== false) this.rev.sinUltimo.add(chatId);
      if (lm.fromMe !== false && !pendienteSala) continue;
      const v = this.vistos.get(chatId), idMsg = lm.id || lm.timestamp || lm.body;
      if (v && v.msg === idMsg && v.hasta > this.ahora()) continue; // ya revisado y sin nada que hacer
      const numReal = await this.numeroDeChat(chatId);
      // Un chat @lid al que Wazend no le sabe el teléfono: no se puede buscar en Brevo, pero el link de la sala sí se le manda al chat.
      const soloLid = !numReal && Boolean(this.asistire) && chatId.endsWith("@lid");
      if (!numReal && !soloLid) { if (todos) this.rev.noSonPersonas.add(chatId); continue; }
      if (soloLid) this.rev.sinTelefono.add(chatId);
      const num = numReal || chatId;
      if (pendienteSala && todos) { // sin pedir el chat: quien ya la tiene, o el tope de esta vuelta
        if (this.datos.hechos[hash(num)]?.z === this.asistire.id) { this.rev.yaTienen.add(chatId); continue; }
        if (sinPedir >= this.asistire.porVuelta) { this.quedan = true; continue; }
      }
      const nada = () => this.vistos.set(chatId, { msg: idMsg, hasta: this.ahora() + 10 * 60000 });
      const msgs = (await this.mensajes(chatId)).slice().sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      if (this.noResponder.length && msgs.some((m) => !m.fromMe && this.noResponder.some((f) => sinTildes(m.body).includes(f)))) {
        if (!this.deVentas.has(num)) { this.deVentas.add(num); this.log.info(`whatsapp: ${this.wz.sesion}: …${num.slice(-4)} escribe por la membresía (página de venta): lo atiende una persona`); }
        this.vistos.set(chatId, { msg: idMsg, hasta: this.ahora() + 6 * 3600000 });
        this.rev.ventas.add(chatId);
        continue;
      }
      const nuestro = (marca) => msgs.filter((m) => m.fromMe && String(m.body || "").includes(marca));
      // «asistiré»: el link de la sala, una vez por persona (esté registrada o no: no se consulta Brevo, así sale más rápido)
      const hz = hash(num);
      const tieneSala = Boolean(this.asistire) && (this.datos.hechos[hz]?.z === this.asistire.id || nuestro(this.asistire.link).length > 0);
      const solo = Boolean(this.asistire?.soloBootcamp);
      const pide = Boolean(this.asistire) && msgs.some((m) => !m.fromMe && pideAsistir(m.body) && (!solo || this.reciente(m.timestamp)));
      let aTodos = todos && !pide && msgs.some((m) => !m.fromMe) && !this.excluidoNum(num); // le escribió alguna vez a este número
      if (aTodos && solo && !tieneSala) { // en el número personal: solo a quien es del bootcamp
        let es = [MARCA_LINK, MARCA_RECUP, MARCA2].some((x) => nuestro(x).length > 0);
        if (!es && !soloLid) {
          try { es = Boolean(await this.registrado(num)); }
          catch { continue; } // Brevo no respondió: se mira en la vuelta siguiente
        }
        if (!es) { this.rev.noSonDelBootcamp.add(chatId); aTodos = false; }
      }
      if (todos) {
        if (tieneSala) this.rev.yaTienen.add(chatId);
        else if (!msgs.some((m) => !m.fromMe)) this.rev.nuncaEscribieron.add(chatId);
        else if (this.excluidoNum(num)) this.rev.equipo.add(chatId);
      }
      if (todos && solo && !tieneSala && !pide && !aTodos) { this.vistos.set(chatId, { msg: idMsg, hasta: this.ahora() + 6 * 3600000 }); if (pendienteSala) continue; } // no es del bootcamp: no se vuelve a mirar en un buen rato
      if (this.asistire && !tieneSala && (pide || aTodos)) {
        if (!this.conCupoSala()) continue; // tope de la hora: le toca en una vuelta siguiente
        if (aTodos && sinPedir >= this.asistire.porVuelta) { this.quedan = true; continue; }
        if ((this.fallos.get(num) || 0) >= 5) { nada(); continue; }
        try {
          const r = await this.mandar(num, aTodos ? this.asistire.textoTodos : this.asistire.texto, this.asistire.link);
          if (aTodos) sinPedir++;
          if (r !== "ya_estaba") this.enviosSala.push(this.ahora());
          this.fallos.delete(num);
          const hecho = this.datos.hechos[hz] || (this.datos.hechos[hz] = {});
          if (hecho.z !== this.asistire.id) this.datos.salas = (this.datos.salas || 0) + 1;
          hecho.z = this.asistire.id;
          this.rev.yaTienen.add(chatId);
          await this.guardar();
          this.log.info(`whatsapp: ${this.wz.sesion}: link de la sala${aTodos ? " (a todos)" : ""} → …${num.slice(-4)} (${r})`);
        } catch (e) {
          this.fallos.set(num, (this.fallos.get(num) || 0) + 1);
          this.log.warn(`whatsapp: no salió el link de la sala a …${num.slice(-4)} (intento ${this.fallos.get(num)}/5): ${e.message}`);
        }
        const pz = aTodos ? this.asistire.pausaTodos : this.asistire.pausa;
        await this.dormir(pz[0] + Math.random() * (pz[1] - pz[0]));
        continue;
      }
      if (pendienteSala || soloLid) { this.vistos.set(chatId, { msg: idMsg, hasta: this.ahora() + (pendienteSala ? 6 * 3600000 : 10 * 60000) }); continue; } // no pidió la sala (o no hay teléfono para lo demás): nada más que hacer
      if (!this.conCupo()) continue; // lo que sigue (bienvenida, tarea) va con su propio tope
      const bienv = nuestro(MARCA_LINK);              // ya tiene el link de su grupo (bienvenida o respuesta de recuperado)
      const recuperado = nuestro(MARCA_RECUP).length > 0; // Rodrigo le escribió primero el 12-dic
      let reg = await this.registrado(num);
      let sinRegistro = false;
      if (!reg && this.gruposSinRegistro.length && num.length >= 9 && !this.excluidoNum(num)) {
        const n = parseInt(hash(num).slice(0, 8), 16) % this.gruposSinRegistro.length;
        reg = { correo: null, attrs: { GRUPO: this.gruposSinRegistro[n] } }; // sin nombre: «hola 👋 qué bueno que me escribiste…»
        sinRegistro = true;
      }
      if (!reg) {
        if (!this.avisados.has(num)) { this.avisados.add(num); this.log.info(`whatsapp: ${this.wz.sesion}: escribió un número que no está registrado con ese WhatsApp (…${num.slice(-4)}): lo atiende una persona`); }
        this.vistos.set(chatId, { msg: idMsg, hasta: this.ahora() + 120000 });
        continue;
      }
      const h = hash(num);
      let texto, marca, que;
      if (!bienv.length && tieneSala) { nada(); continue; } // llegó por el aviso de «asistiré» y ya tiene el link de la sala: no hace falta la bienvenida con el grupo
      if (!bienv.length) {
        if (recuperado) { texto = textoRecuperado(reg.attrs, this.sitio, this.firma); que = "link (recuperado)"; }
        else { texto = textoBienvenida(reg.attrs, this.sitio, this.firma); que = "bienvenida"; }
        marca = MARCA_LINK;
      } else {
        if (recuperado) { nada(); continue; } // a los recuperados solo el link, nunca la tarea (pedido de Darío, 12-dic)
        if (this.datos.hechos[h]?.s || msgs.some((m) => m.fromMe && String(m.body || "").includes(MARCA2))) { nada(); continue; } // ya tiene el mensaje 2
        const t0 = bienv[bienv.length - 1].timestamp || 0;
        const si = msgs.some((m) => !m.fromMe && (m.timestamp || 0) >= t0 && esSi(m.body) && !(this.asistire && pideAsistir(m.body))); // «sí asistiré» pide la sala, no la tarea
        if (!si) { nada(); continue; } // dijo otra cosa: la contesta una persona
        texto = mensaje2(nombreCorregido(reg.attrs.FIRSTNAME)); marca = MARCA2; que = "mensaje 2";
      }
      if ((this.fallos.get(num) || 0) >= 5) { nada(); continue; }
      try {
        const r = await this.mandar(num, texto, marca);
        if (r !== "ya_estaba") this.envios.push(this.ahora());
        this.fallos.delete(num);
        const hecho = this.datos.hechos[h] || (this.datos.hechos[h] = {});
        if (que === "bienvenida") { if (!hecho.b) { this.datos.bienvenidas++; if (sinRegistro) this.datos.sinRegistro++; } hecho.b = this.ahora(); }
        else if (que === "link (recuperado)") { if (!hecho.r) this.datos.recuperados++; hecho.r = this.ahora(); }
        else { if (!hecho.s) this.datos.segundos++; hecho.s = this.ahora(); }
        await this.guardar();
        this.log.info(`whatsapp: ${this.wz.sesion}: ${que}${sinRegistro ? " (sin registro, " + reg.attrs.GRUPO + ")" : ""} → …${num.slice(-4)} (${r})`);
      } catch (e) {
        this.fallos.set(num, (this.fallos.get(num) || 0) + 1);
        this.log.warn(`whatsapp: no salió la ${que} a …${num.slice(-4)} (intento ${this.fallos.get(num)}/5): ${e.message}`);
      }
      await this.dormir(this.pausa[0] + Math.random() * (this.pausa[1] - this.pausa[0]));
    }
  }

  arrancar(cadaMs = 60000) {
    if (this.timer) return;
    this.timer = setInterval(() => { this.vuelta(); }, cadaMs);
    this.timer.unref?.();
    setTimeout(() => this.vuelta(), 5000).unref?.();
  }

  async parar() {
    clearInterval(this.timer); this.timer = null;
    await this.soltarCandado();
  }

  /** Después del evento no queda nada. */
  async purgar(fechaBorrado) {
    if (Date.now() < Date.parse(fechaBorrado + "T00:00:00-05:00")) return;
    await fs.rm(this.archivo, { force: true });
  }

  estado() {
    if (!this.configurado()) return "sin configurar";
    if (!this.prendido) return "apagado";
    return { numero: this.wz.sesion, bienvenidas: this.datos.bienvenidas, sinRegistro: this.datos.sinRegistro, recuperados: this.datos.recuperados, mensajes2: this.datos.segundos, ...(this.asistire?.todos ? { revision: Object.fromEntries(Object.entries(this.rev).map(([k, v]) => [k, typeof v === "number" ? v : v.size])) } : {}), ...(this.asistire ? { salas: this.datos.salas || 0, salasUltimaHora: this.enviosSala.filter((t) => t > this.ahora() - 3600000).length } : {}), sesion: this.sesionOk === null ? "sin revisar" : this.sesionOk ? "conectada" : "desconectada", ultimaHora: this.envios.filter((t) => t > this.ahora() - 3600000).length, enHorario: this.enHorario(), ultimaVuelta: this.ultima, corte: this.ahora() >= this.corte };
  }
}
