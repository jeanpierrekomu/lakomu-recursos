// Pruebas del lado de la persona (landing.js y gracias.js) sin navegador:
// se arma el HTML real con el servidor y se corre el código del archivo (partes puras o con un DOM falso mínimo).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { crearApp } from "../server/server.mjs";

const silencio = { log() {}, warn() {}, error() {} };
const raiz = new URL("../", import.meta.url);
const leer = (r) => fs.readFile(new URL(r, raiz), "utf8");

async function paginas(env = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lk-front-"));
  const app = await crearApp({ DATA_DIR: dir, WHATSAPP_GRUPOS_AHORRADOR: "https://chat.whatsapp.com/A1,https://chat.whatsapp.com/A2", WHATSAPP_GRUPOS_EMPRENDEDOR: "https://chat.whatsapp.com/E1", WHATSAPP_GRUPOS_INVERSIONISTA: "https://chat.whatsapp.com/I1", ...env }, { log: silencio, sinWorker: true });
  // 127.0.0.1 y no el comodín: en macOS otro programa puede tomar 127.0.0.1:<mismo puerto> mientras la prueba escucha en «::», y entonces las peticiones a 127.0.0.1 le llegan a él (404 «not found»)
  await new Promise((ok) => app.server.listen(0, "127.0.0.1", ok));
  // unref: si una prueba falla a medias y no llega a cerrar el servidor, el proceso de la prueba igual termina (falla, no se cuelga)
  app.server.unref();
  const url = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const t = async (p) => (await fetch(url + p)).text();
    return { index: await t("/bootcamp/"), gracias: await t("/gracias/"), privacidad: await t("/privacidad/"), raiz: await t("/") };
  } finally { app.cerrar(); }
}

// ---------------------------------------------------------------- formulario: todas las rutas
test("formulario: toda ocupación y respuesta de inversión llega al final, con el contador creciente y de 11", async () => {
  const { index } = await paginas();
  const js = await leer("public/assets/js/landing.js");
  const src = js.slice(js.indexOf("function respuesta(campo)"), js.indexOf("var PASOS = activos();"));
  const pasos = [...index.matchAll(/<fieldset class="paso-f" data-paso="(\w+)"([^>]*)>/g)].map((m) => {
    const si = /data-si='([^']*)'/.exec(m[2]);
    return { dataset: { paso: m[1], si: si ? si[1].replace(/&quot;/g, '"') : undefined } };
  });
  const resp = {};
  const m = new Function("TODOS", "marcado", src + "; return {numeros, TOTAL, activos};")(pasos, (n) => resp[n.replace(/^p_/, "")] || "");
  assert.equal(m.TOTAL, 11);
  const ocup = [...index.matchAll(/name="ocupacion" value="(\w+)"/g)].map((x) => x[1]);
  assert.equal(ocup.length, 6);
  for (const o of ocup) for (const inv of ["ya", "pronto", "primero_ordenarme"]) {
    for (const k of Object.keys(resp)) delete resp[k];
    resp.ocupacion = o; resp.invertir = inv;
    const a = m.activos(), n = m.numeros(a), nombres = a.map((p) => p.dataset.paso);
    assert.equal(nombres[0], "nombre"); assert.equal(nombres.at(-1), "final"); assert.equal(nombres.at(-2), "meta");
    for (let i = 1; i < n.length; i++) assert.ok(n[i] > n[i - 1], `${o}/${inv}: el número sube en ${nombres[i]}`);
    assert.ok(n.at(-1) <= m.TOTAL, `${o}/${inv}: el último paso no pasa de ${m.TOTAL}`);
    // cada rama tiene exactamente una pregunta de «seguimiento» de inversión y de ocupación
    assert.equal(nombres.filter((x) => ["experiencia", "dolor"].includes(x)).length, 1, `${o}/${inv}`);
    assert.equal(nombres.filter((x) => ["negocioEtapa", "rubro", "busca"].includes(x)).length, 1, `${o}/${inv}`);
  }
});

test("formulario: toda pregunta del perfil trae al menos 2 opciones y su mensaje de error", async () => {
  const { index } = await paginas();
  for (const f of index.split('<fieldset class="paso-f"').slice(1)) {
    const paso = /data-paso="(\w+)"/.exec(f)[1];
    if (!/data-perfil/.test(f)) continue;
    assert.ok((f.match(/<input type="radio"/g) || []).length >= 2, paso + " tiene opciones");
    assert.match(f, new RegExp(`id="e-p-${paso}"`));
  }
});

// ---------------------------------------------------------------- envío con tiempo máximo
test("envío: si el servidor nunca responde, la petición se corta y avisa (no deja la pantalla de Pablo colgada)", async () => {
  const js = await leer("public/assets/js/landing.js");
  const src = js.slice(js.indexOf("function postJson("), js.indexOf("function huella()"));
  let abortada = false;
  const fetchColgado = (u, op) => new Promise((_, mal) => { op.signal.addEventListener("abort", () => { abortada = true; mal(new Error("abort")); }); });
  const { postJson } = new Function("fetch", "AbortController", "setTimeout", "clearTimeout", src + "; return {postJson};")(fetchColgado, AbortController, setTimeout, clearTimeout);
  const t0 = Date.now();
  await assert.rejects(postJson("/api/registro", { a: 1 }, 40), /tiempo/);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(abortada, true);
  // respuesta normal y respuesta que no es JSON
  const ok = new Function("fetch", "AbortController", "setTimeout", "clearTimeout", src + "; return {postJson};")(async () => ({ status: 200, json: async () => ({ ok: true, kasa: "ahorrador" }) }), AbortController, setTimeout, clearTimeout);
  assert.deepEqual(await ok.postJson("/x", {}, 1000), { st: 200, j: { ok: true, kasa: "ahorrador" } });
  const raro = new Function("fetch", "AbortController", "setTimeout", "clearTimeout", src + "; return {postJson};")(async () => ({ status: 503, json: async () => { throw new Error("no json"); } }), AbortController, setTimeout, clearTimeout);
  assert.deepEqual(await raro.postJson("/x", {}, 1000), { st: 503, j: {} });
});

test("registro: al llegar al último paso el foco va al botón, no a la caja de texto (el teclado no se abre solo)", async () => {
  const js = await leer("public/assets/js/landing.js");
  assert.match(js, /var foco = p\.dataset\.paso === "final" \? btn :/);
});

test("envío: «atrás» no se puede usar mientras Pablo analiza y hay un solo callback por intento", async () => {
  const js = await leer("public/assets/js/landing.js");
  assert.match(js, /if \(actual > 0 && !analizando\) mostrar\(actual - 1\)/);
  assert.match(js, /function termina\(ok, err\)\{ if \(hecho\) return; hecho = true; listo\(ok, err\); \}/);
});

test("landing: abre siempre arriba (el navegador no la devuelve a donde la dejó la vez anterior), salvo que el link traiga #", async () => {
  const js = await leer("public/assets/js/landing.js");
  const trozo = js.slice(js.indexOf("siempre abre arriba"), js.indexOf("/* ---------- UTM"));
  const llamadas = [], oyentes = {};
  const correr = (hash, estado = { scrollRestoration: "auto" }) => {
    llamadas.length = 0;
    vm.runInNewContext(trozo.slice(trozo.indexOf("try {")), {
      history: estado, location: { hash },
      window: { scrollTo: (x, y) => llamadas.push([x, y]), addEventListener: (ev, f) => { oyentes[ev] = f; } },
    });
    return estado;
  };
  assert.equal(correr("").scrollRestoration, "manual");
  assert.deepEqual(llamadas, [[0, 0]]);
  oyentes.pageshow({ persisted: false }); assert.equal(llamadas.length, 2, "carga normal o recarga: arriba");
  oyentes.pageshow({ persisted: true }); assert.equal(llamadas.length, 2, "volver con atrás: se queda donde estaba");
  correr("#registro"); assert.deepEqual(llamadas, [], "con # va a su sección");
});

// ---------------------------------------------------------------- UTM y WhatsApp (lógica copiada del archivo)
test("UTM: UTM_SOURCE en mayúsculas o codificado también se lee; fbclid no ensucia", async () => {
  const js = await leer("public/assets/js/landing.js");
  const src = js.slice(js.indexOf('var UTM = ["utm_source"'), js.indexOf("/* ---------- cuenta regresiva"));
  const correr = (qs, previo) => {
    const guardado = {};
    const ss = { getItem: () => previo ? JSON.stringify(previo) : null, setItem: (k, v) => { guardado[k] = v; } };
    new Function("params", "sessionStorage", src)(new URLSearchParams(qs), ss);
    return JSON.parse(guardado.lk_utm);
  };
  const u = correr("?UTM_SOURCE=Meta&utm_medium=paid%20social&utm_campaign=bootcamp-dic-2026&fbclid=XYZ&utm_content=%7B%7Bad.name%7D%7D");
  assert.deepEqual(u, { utm_source: "Meta", utm_medium: "paid social", utm_campaign: "bootcamp-dic-2026", utm_content: "{{ad.name}}" });
  // sin UTM nuevos (solo fbclid) conserva los de antes de la misma sesión
  assert.equal(correr("?fbclid=ABC", { utm_source: "email", utm_medium: "", utm_campaign: "x", utm_content: "" }).utm_source, "email");
  assert.equal(correr("").utm_source, "");
});

test("WhatsApp de Perú escrito con el 51 pegado («51 987 654 321») se acepta", async () => {
  const js = await leer("public/assets/js/landing.js");
  const src = js.slice(js.indexOf("function telLimpio()"), js.indexOf("var reglas = {"));
  const mk = (wa, pais) => (sel) => ({ value: sel === "#f-wa" ? wa : pais });
  const f = (wa, pais) => new Function("$", src + "; return telLimpio();")(mk(wa, pais));
  assert.equal(f("51 987 654 321", "51"), "987654321");
  assert.equal(f("987654321", "51"), "987654321");
  assert.equal(f("+51 987 654 321", "51"), "+51987654321");
  assert.equal(f("519999", "51"), "519999");
  assert.equal(f("3001234567", "57"), "3001234567");
});

test("correo: el formulario acepta y rechaza lo mismo que el servidor (si no, el error aparece recién después de las preguntas)", async () => {
  const { validarRegistro } = await import("../server/validar.mjs");
  const js = await leer("public/assets/js/landing.js");
  const linea = js.split("\n").find((l) => l.trim().startsWith("correo: function()"));
  const regla = new Function("$", "return (" + linea.trim().replace(/^correo:\s*/, "").replace(/,\s*$/, "") + ")();");
  for (const c of ["Juan.Perez@Gmail.com", " ana+bootcamp@gmail.com ", "juan-perez@yahoo.com.pe", "o'connor@x.pe", "123@456.com", "josé@gmail.com", "juan@gmail.com.", "juan@hotmail..com", "juan.@gmail.com", "juan@gmail.c0m", "ana@x", "a".repeat(65) + "@x.com", "ana@" + "x".repeat(120) + ".com"]) {
    const front = regla(() => ({ value: c }));
    const servidor = !validarRegistro({ nombre: "Ana", correo: c, whatsapp: "987654321", ocupacion: "negocio", mayor18: true }).errores.correo;
    assert.equal(front, servidor, c);
  }
});

// ---------------------------------------------------------------- gracias.js con un DOM falso mínimo
function entorno({ kasas, grupos = [], grupoHref = "https://chat.whatsapp.com/DEF", sesion = {}, sesionBloqueada = false, hash = "", estado = null, reducido = false }) {
  const tareas = []; let ahora = 0, nid = 0;
  const reloj = {
    setTimeout: (f, ms) => { const id = ++nid; tareas.push({ id, f, en: ahora + (ms || 0), cada: 0 }); return id; },
    setInterval: (f, ms) => { const id = ++nid; tareas.push({ id, f, en: ahora + ms, cada: ms }); return id; },
    clearInterval: (id) => { const i = tareas.findIndex((t) => t.id === id); if (i >= 0) tareas.splice(i, 1); },
    avanzar(ms) {
      const fin = ahora + ms;
      for (;;) {
        const s = tareas.filter((t) => t.en <= fin).sort((a, b) => a.en - b.en)[0]; if (!s) break;
        ahora = s.en; if (s.cada) s.en += s.cada; else tareas.splice(tareas.indexOf(s), 1);
        s.f();
      }
      ahora = fin;
    },
  };
  const el = (extra = {}) => {
    const e = { hidden: false, textContent: "", innerHTML: "", style: {}, attrs: {}, escucha: {}, _clases: new Set(), href: "", enfocado: false, ...extra };
    e.classList = { add: (...c) => c.forEach((x) => e._clases.add(x)), remove: (c) => e._clases.delete(c), contains: (c) => e._clases.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = v; };
    e.addEventListener = (t, f) => { (e.escucha[t] = e.escucha[t] || []).push(f); };
    e.focus = () => { e.enfocado = true; };
    return e;
  };
  const ids = {};
  for (const i of ["g-nombre", "g-kasa", "gk-icono", "g-k-nombre", "g-k-noche", "g-k-grupo", "g-grupo-de", "gk-sobre", "gk-revela", "g-titulo", "g-arco", "g-seg", "g-seg-t", "g-parar"]) ids[i] = el();
  ids["g-kasas"] = el({ textContent: JSON.stringify(kasas) });
  ids["g-grupos"] = el({ textContent: JSON.stringify(grupos) });
  const small = el(); ids["g-timer"] = el({ hidden: true, querySelector: () => small });
  ids["g-parar"].hidden = true; ids["g-grupo"] = el({ href: grupoHref });
  const win = { matchMedia: () => ({ matches: reducido }), escucha: {}, addEventListener(t, f) { (win.escucha[t] = win.escucha[t] || []).push(f); } };
  const loc = { href: "", hash, pathname: "/gracias/", search: "" };
  const hist = { state: estado, replaceState(s) { hist.state = s; } };
  const store = { ...sesion };
  const sessionStorage = { getItem: (k) => { if (sesionBloqueada) throw new Error("bloqueado"); return k in store ? store[k] : null; } };
  const document = { getElementById: (i) => ids[i], querySelector: () => el() };
  const ctx = {
    document, window: win, location: loc, history: hist, sessionStorage, URLSearchParams, JSON, Math, Number, isNaN, Object,
    matchMedia: () => ({ matches: reducido }), setTimeout: reloj.setTimeout, setInterval: reloj.setInterval, clearInterval: reloj.clearInterval, clearTimeout: reloj.clearInterval,
  };
  return { ctx, ids, loc, hist, reloj, small, win };
}
const kasasDemo = [
  { id: "ahorrador", nombre: "Kasa del Ahorrador", svg: "", grupo: "g", grupos: ["https://chat.whatsapp.com/A1", "https://chat.whatsapp.com/A2"], noche: { dia: "martes 15", titulo: "t", n: 1 } },
  { id: "emprendedor", nombre: "Kasa del Emprendedor", svg: "", grupo: "g", grupos: ["https://chat.whatsapp.com/E1"], noche: { dia: "miércoles 16", titulo: "t", n: 2 } },
];
async function correrGracias(opc) {
  const js = await leer("public/assets/js/gracias.js");
  const e = entorno({ kasas: kasasDemo, ...opc });
  vm.runInNewContext(js, e.ctx);
  return e;
}

test("gracias: con su kasa en sessionStorage lo lleva a SU grupo a los 10 s, y solo una vez", async () => {
  const e = await correrGracias({ sesion: { lk_nombre: "Ana", lk_kasa: "ahorrador", lk_grupo: "1" } });
  assert.equal(e.ids["g-grupo"].href, "https://chat.whatsapp.com/A2");
  assert.equal(e.ids["g-nombre"].textContent, ", Ana");
  e.reloj.avanzar(1700 + 9500); assert.equal(e.loc.href, "", "antes de los 10 s no se mueve");
  e.reloj.avanzar(1500); assert.equal(e.loc.href, "https://chat.whatsapp.com/A2");
  assert.equal(JSON.stringify(e.hist.state), '{"lkWa":1}');
  // recarga o «atrás» desde WhatsApp: el estado de la historia sigue y NO se reinicia el contador
  const otra = await correrGracias({ sesion: { lk_kasa: "ahorrador", lk_grupo: "1" }, estado: e.hist.state });
  otra.reloj.avanzar(60000); assert.equal(otra.loc.href, "");
  assert.equal(otra.ids["g-timer"].hidden, false);
  assert.match(otra.small.textContent, /entra cuando quieras/);
});

test("gracias (11-dic): a los 10 s abre WhatsApp en OTRA pestaña si el navegador deja, y lakomu.org no se mueve", async () => {
  const js = await leer("public/assets/js/gracias.js");
  const e = entorno({ kasas: kasasDemo, sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  const abiertas = []; e.win.open = (u, t) => { abiertas.push([u, t]); return {}; };
  vm.runInNewContext(js, e.ctx);
  e.reloj.avanzar(1700 + 10500);
  assert.deepEqual(abiertas, [["https://chat.whatsapp.com/A1", "_blank"]]);
  assert.equal(e.loc.href, "", "la página no se reemplaza");
  assert.match(e.small.textContent, /otra pestaña/);
});

test("gracias (11-dic): si el navegador bloquea la pestaña nueva y la persona estaba leyendo (bajó), no le cambia la página", async () => {
  const js = await leer("public/assets/js/gracias.js");
  const e = entorno({ kasas: kasasDemo, sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  e.win.open = () => null;
  vm.runInNewContext(js, e.ctx);
  e.reloj.avanzar(1700 + 4000);
  e.win.escucha.scroll[0]();
  e.reloj.avanzar(8000);
  assert.equal(e.loc.href, "");
  assert.match(e.small.textContent, /sigas leyendo/);
  // bloqueada y sin hacer nada: lo lleva como antes
  const q = entorno({ kasas: kasasDemo, sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  q.win.open = () => null;
  vm.runInNewContext(js, q.ctx);
  q.reloj.avanzar(13000);
  assert.equal(q.loc.href, "https://chat.whatsapp.com/A1");
});

test("gracias (QA 11-dic): si bajó ANTES de que arrancara el contador y el navegador bloquea la pestaña, tampoco se le cambia la página", async () => {
  const js = await leer("public/assets/js/gracias.js");
  const e = entorno({ kasas: kasasDemo, sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  e.win.open = () => null;
  vm.runInNewContext(js, e.ctx);
  e.reloj.avanzar(400);
  e.win.escucha.scroll[0](); // baja a leer el pase VIP en el primer medio segundo
  e.reloj.avanzar(15000);
  assert.equal(e.loc.href, "");
  assert.match(e.small.textContent, /sigas leyendo/);
});

test("gracias (QA 11-dic): el botón del grupo a mitad del contador no deja «abriendo WhatsApp…» para siempre, y el pase VIP tocado antes de que arranque lo cancela", async () => {
  const e = await correrGracias({ sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  e.reloj.avanzar(1700 + 4000);
  e.ids["g-grupo"].escucha.click[0]();
  assert.match(e.small.textContent, /otra pestaña/);
  e.reloj.avanzar(60000); assert.equal(e.loc.href, "");
  // el botón VIP usa lkPara: cancela el contador aunque todavía no haya arrancado, y sin mover el foco
  const v = await correrGracias({ sesion: { lk_kasa: "ahorrador", lk_grupo: "0" } });
  v.reloj.avanzar(300);
  v.ids["g-parar"].lkPara();
  v.reloj.avanzar(60000);
  assert.equal(v.loc.href, "");
  assert.equal(v.ids["g-grupo"].enfocado, false);
  assert.equal(JSON.stringify(v.hist.state), '{"lkWa":1}', "queda anotado: al volver de Whop con atrás no se le manda solo");
});

test("gracias: el botón «espera» detiene el envío automático", async () => {
  const e = await correrGracias({ sesion: { lk_kasa: "emprendedor", lk_grupo: "0" } });
  e.reloj.avanzar(3000);
  e.ids["g-parar"].escucha.click[0]();
  e.reloj.avanzar(60000);
  assert.equal(e.loc.href, "");
  assert.match(e.small.textContent, /entra cuando quieras/);
  // si recarga después de pararlo, tampoco se le manda solo (visto en el navegador: volvía a contar y lo sacaba a WhatsApp)
  const otra = await correrGracias({ sesion: { lk_kasa: "emprendedor", lk_grupo: "0" }, estado: e.hist.state });
  otra.reloj.avanzar(60000);
  assert.equal(otra.loc.href, "");
});

test("gracias: con sessionStorage bloqueado usa la kasa del # de la dirección y la borra de la barra", async () => {
  const e = await correrGracias({ sesionBloqueada: true, hash: "#k=emprendedor&g=0" });
  assert.equal(e.ids["g-grupo"].href, "https://chat.whatsapp.com/E1");
  assert.equal(e.ids["g-kasa"].hidden, false);
  e.reloj.avanzar(13000); assert.equal(e.loc.href, "https://chat.whatsapp.com/E1");
  assert.equal(e.loc.hash, "#k=emprendedor&g=0", "el objeto location falso no se toca; lo que importa es replaceState sin hash");
});

test("gracias: sin kasa (llegó directo) o con una kasa inválida no se manda solo a un grupo al azar, y el botón nunca queda vacío", async () => {
  for (const opc of [{}, { sesion: { lk_kasa: "inventada" } }, { sesionBloqueada: true, hash: "#k=%3Cscript%3E" }]) {
    const e = await correrGracias(opc);
    e.reloj.avanzar(60000);
    assert.equal(e.loc.href, "", JSON.stringify(opc));
    assert.match(e.ids["g-grupo"].href, /^https:\/\/chat\.whatsapp\.com\//);
  }
});

test("gracias: prefers-reduced-motion no espera la animación y no rompe el contador", async () => {
  const e = await correrGracias({ sesion: { lk_kasa: "ahorrador", lk_grupo: "0" }, reducido: true });
  assert.equal(e.ids["g-kasa"].hidden, false);
  e.reloj.avanzar(10100); assert.equal(e.loc.href, "https://chat.whatsapp.com/A1");
});

test("gracias: sin grupos configurados el script no se cae (la caja dice que se abre pronto)", async () => {
  const js = await leer("public/assets/js/gracias.js");
  const e = entorno({ kasas: [] }); e.ids["g-grupo"] = undefined;
  assert.doesNotThrow(() => vm.runInNewContext(js, e.ctx));
});

// ---------------------------------------------------------------- HTML generado
test("HTML: sin variables {{…}} sin resolver, sin ids repetidos y con el link de WhatsApp de respaldo de la kasa por defecto", async () => {
  const p = await paginas();
  for (const [n, h] of Object.entries(p)) {
    assert.doesNotMatch(h.replace(/<style>[\s\S]*?<\/style>/g, ""), /\{\{[#\/@\w]/, n);
    const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], "ids repetidos en " + n);
  }
  // la kasa por defecto es «ahorrador»: si no se sabe cuál es la suya, el botón apunta a su primer grupo, no al de otra
  assert.match(p.gracias, /id="g-grupo" href="https:\/\/chat\.whatsapp\.com\/A1"/);
  for (const n of ["g-casas", "g-descubre", "lk_casa", "casasJson"]) for (const f of ["public/assets/js/landing.js", "public/assets/js/gracias.js", "src/pages/gracias.html", "src/pages/index.html"]) assert.doesNotMatch(await leer(f), new RegExp(n), f + " " + n);
});

test("HTML: los campos de texto del registro tienen el teclado correcto y no hacen zoom en iOS", async () => {
  const { index } = await paginas();
  assert.match(index, /id="f-correo"[^>]*type="email"[^>]*enterkeyhint="next"[^>]*inputmode="email"/);
  assert.match(index, /id="f-wa"[^>]*type="tel"[^>]*enterkeyhint="next"[^>]*inputmode="tel"/);
  assert.match(index, /id="f-nombre"[^>]*autocomplete="given-name"/);
  const css = await leer("src/styles/landing.css");
  assert.match(css, /\.ctrl\{[^}]*font:300 18px/);
  assert.match(css, /textarea\.ctrl\{[^}]*font-size:16px/);
  assert.match(css, /\.onb-atras\{[^}]*width:44px;height:44px/);
});
