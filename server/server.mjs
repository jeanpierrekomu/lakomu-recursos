// Servidor de la landing: páginas armadas en memoria (con gzip y brotli), archivos estáticos y API de registro.
// Sin dependencias: node >= 20.
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { render, minCss, contexto, ics, fotosVisibles, gruposWhatsapp } from "./render.mjs";
import { validarRegistro, OCUPACIONES } from "./validar.mjs";
import { Cola } from "./cola.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TIPOS = { ".jpeg": "image/jpeg", ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".ics": "text/calendar; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
const COMPRIMIBLE = /\.(html|css|js|json|svg|ics|txt)$/;

function empaquetar(cuerpo, tipo, cache) {
  const buf = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(cuerpo);
  const e = { buf, tipo, cache, etag: '"' + crypto.createHash("sha1").update(buf).digest("base64url").slice(0, 16) + '"' };
  if (COMPRIMIBLE.test("." + tipo.split(/[/;]/)[1]) || /text|json|svg|calendar/.test(tipo)) {
    e.br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
    e.gz = zlib.gzipSync(buf, { level: 9 });
  }
  return e;
}

export async function crearApp(env = process.env, opciones = {}) {
  const log = opciones.log || console;
  const cfg = JSON.parse(await fsp.readFile(path.join(RAIZ, "config/evento.json"), "utf8"));
  const produccion = env.MODO === "produccion";

  // ---- comprobaciones de arranque ----
  const faltan = [];
  if (!env.BREVO_API_KEY) faltan.push("BREVO_API_KEY");
  if (!env.BREVO_LIST_ID) faltan.push("BREVO_LIST_ID");
  const grupos = gruposWhatsapp(env);
  if (!grupos.length) faltan.push("WHATSAPP_GRUPOS (o WHATSAPP_GRUPO_URL)");
  else if (!grupos.every((g) => /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//.test(g))) faltan.push("WHATSAPP_GRUPOS (cada uno tiene que ser un link https de WhatsApp)");
  if (!env.SITE_URL || !env.SITE_URL.startsWith("https://")) faltan.push("SITE_URL (https)");
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 24) faltan.push("ADMIN_TOKEN (24+ caracteres)");
  if (env.PRIVACIDAD_APROBADA !== "1") faltan.push("PRIVACIDAD_APROBADA=1 (ok de Legal al aviso)");
  if (cfg.membresia?.mostrar && !cfg.membresia.aprobado) faltan.push("membresia.aprobado (ok de Rodrigo a las portadas, o membresia.mostrar=false)");
  if (cfg.semana?.mostrar && !cfg.semana.aprobado) faltan.push("semana.aprobado (ok de Rodrigo, o semana.mostrar=false)");
  if (cfg.textosNuevos && !cfg.textosNuevos.aprobado) faltan.push("textosNuevos.aprobado (ok de Rodrigo al calendario, las historias de las fotos, su perfil y los destacados)");
  if (cfg.dolor?.mostrar && !cfg.dolor.aprobado) faltan.push("dolor.aprobado (ok de Rodrigo a la sección del dolor y a la frase de cada noche)");
  if (cfg.registroFinal && !cfg.registroFinal.aprobado) faltan.push("registroFinal.aprobado (ok de Rodrigo al titular del último llamado)");
  if (cfg.formulario.kasa?.mostrar && !cfg.formulario.kasa.aprobado) faltan.push("formulario.kasa.aprobado (nombres reales de las kasas)");
  if (cfg.komu.perfil && !cfg.komu.perfil.aprobado) faltan.push("komu.perfil.aprobado (foto y trayectoria de Rodrigo)");
  if (cfg.formulario.onboarding?.mostrarPerfil && !cfg.formulario.onboarding.aprobadoLegal) faltan.push("formulario.onboarding.aprobadoLegal (Legal tiene que sumar al aviso las preguntas de ahorro e inversión)");
  if (cfg.textosFigma && !cfg.textosFigma.aprobado) faltan.push("textosFigma.aprobado (ok de Rodrigo a las frases nuevas)");
  if (faltan.length) {
    if (produccion) throw new Error("MODO=produccion y falta: " + faltan.join(", "));
    log.warn("[modo prueba] falta para producción: " + faltan.join(", "));
  }

  // ---- páginas y estáticos en memoria ----
  const archivos = new Map();
  const versiones = new Map();
  const pub = path.join(RAIZ, "public");
  for (const f of (await fsp.readdir(pub, { recursive: true }))) {
    const abs = path.join(pub, f);
    if (!(await fsp.stat(abs)).isFile()) continue;
    const ruta = "/" + f.split(path.sep).join("/");
    const buf = await fsp.readFile(abs);
    versiones.set(ruta, crypto.createHash("sha1").update(buf).digest("hex").slice(0, 10));
    archivos.set(ruta, empaquetar(buf, TIPOS[path.extname(f)] || "application/octet-stream", "public, max-age=86400"));
  }
  // Fotos de personas: viven fuera de public/ hasta tener permiso. En revisión se sirven todas;
  // en producción solo las marcadas con permiso (y el Dockerfile no copia pendientes/).
  // pendientes/ no va en git: en un clon sin esas fotos, la vista de revisión simplemente no las muestra.
  const fotosServidas = new Set();
  for (const f of fotosVisibles(cfg, produccion)) {
    const abs = [path.join(pub, "assets/fotos", f.archivo), path.join(RAIZ, "pendientes/fotos", f.archivo)].find((x) => fs.existsSync(x));
    if (!abs) { if (produccion) throw new Error("falta la foto " + f.archivo + " en public/assets/fotos/"); continue; }
    fotosServidas.add(f.archivo);
    if (produccion && !abs.startsWith(pub)) throw new Error("la foto " + f.archivo + " tiene permiso: muévela a public/assets/fotos/");
    archivos.set("/assets/fotos/" + f.archivo, empaquetar(await fsp.readFile(abs), TIPOS[path.extname(f.archivo)] || "image/jpeg", "public, max-age=86400"));
  }
  if (cfg.komu.galeria) cfg.komu.galeria.fotos = cfg.komu.galeria.fotos.filter((f) => fotosServidas.has(f.archivo));
  const asset = (p) => (versiones.has(p) ? `${p}?v=${versiones.get(p)}` : p);
  const css = minCss((await fsp.readFile(path.join(RAIZ, "src/styles/tokens.css"), "utf8")) + (await fsp.readFile(path.join(RAIZ, "src/styles/landing.css"), "utf8")));
  const ctx = contexto(cfg, env, css);
  const paginas = { "/": "index.html", "/gracias/": "gracias.html", "/privacidad/": "privacidad.html" };
  for (const [ruta, archivo] of Object.entries(paginas)) {
    const html = render(await fsp.readFile(path.join(RAIZ, "src/pages", archivo), "utf8"), ctx, asset);
    const sinCodigo = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
    const marca = sinCodigo.match(/\[(PENDIENTE|CONFIRMAR|LINK|URL)[^\]]*\]/);
    if (marca && produccion) throw new Error(`${archivo} tiene una marca sin resolver: ${marca[0]}`);
    archivos.set(ruta, empaquetar(html, TIPOS[".html"], produccion ? "public, max-age=60, stale-while-revalidate=600" : "no-cache"));
  }
  archivos.set("/calendario.ics", empaquetar(ics(cfg), TIPOS[".ics"], "public, max-age=3600"));
  archivos.set("/robots.txt", empaquetar(produccion ? `User-agent: *\nAllow: /\nDisallow: /gracias/\nDisallow: /api/\n` : "User-agent: *\nDisallow: /\n", TIPOS[".txt"], "public, max-age=3600"));

  // ---- cola de registros ----
  const cola = new Cola({
    dir: env.DATA_DIR || path.join(RAIZ, "data"),
    log,
    fetchImpl: opciones.fetchImpl,
    brevo: {
      apiKey: env.BREVO_API_KEY || "",
      listId: Number(env.BREVO_LIST_ID) || 0,
      listIdIncompletos: Number(env.BREVO_LIST_ID_INCOMPLETOS) || 0,
      apiUrl: env.BREVO_API_URL || "https://api.brevo.com/v3",
      attrNombre: env.BREVO_ATTR_NOMBRE || "NOMBRE",
      attrWhatsapp: env.BREVO_ATTR_WHATSAPP || "WHATSAPP",
      attrFechaRegistro: env.BREVO_ATTR_FECHA || "WEBINAR_DIC_FECHA_REGISTRO",
    },
  });
  await cola.iniciar();
  if (!opciones.sinWorker) cola.arrancar();
  await cola.purgar(cfg.borradoDatos);
  const purga = setInterval(() => cola.purgar(cfg.borradoDatos).catch(() => {}), 6 * 3600 * 1000);
  purga.unref?.();

  // ---- límite por IP (generoso: en Perú muchas personas salen por la misma IP del operador) ----
  const limite = new Map();
  const MAX = Number(env.LIMITE_POR_MINUTO) || 30;
  function pasaLimite(ip) {
    const ahora = Date.now();
    const v = limite.get(ip);
    if (!v || v.reset < ahora) { limite.set(ip, { n: 1, reset: ahora + 60000 }); return true; }
    v.n++;
    return v.n <= MAX;
  }
  const limpieza = setInterval(() => { const a = Date.now(); for (const [k, v] of limite) if (v.reset < a) limite.delete(k); }, 60000);
  limpieza.unref?.();

  const origenPermitido = env.SITE_URL ? new URL(env.SITE_URL).origin : null;
  const cabeceras = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(produccion ? { "strict-transport-security": "max-age=31536000" } : {}),
  };

  function servir(req, res, e, extra = {}) {
    const ae = String(req.headers["accept-encoding"] || "");
    const h = { ...cabeceras, "content-type": e.tipo, "cache-control": extra.cache || e.cache, etag: e.etag, vary: "Accept-Encoding" };
    if (req.headers["if-none-match"] === e.etag) { res.writeHead(304, h); return res.end(); }
    let cuerpo = e.buf;
    if (e.br && /\bbr\b/.test(ae)) { cuerpo = e.br; h["content-encoding"] = "br"; }
    else if (e.gz && /\bgzip\b/.test(ae)) { cuerpo = e.gz; h["content-encoding"] = "gzip"; }
    h["content-length"] = cuerpo.length;
    res.writeHead(200, h);
    res.end(req.method === "HEAD" ? undefined : cuerpo);
  }

  function json(res, status, obj) {
    const b = JSON.stringify(obj);
    res.writeHead(status, { ...cabeceras, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": Buffer.byteLength(b) });
    res.end(b);
  }

  function leerCuerpo(req, max = 8192) {
    return new Promise((ok, mal) => {
      let n = 0; const partes = [];
      req.on("data", (c) => { n += c.length; if (n > max) { mal(Object.assign(new Error("muy grande"), { status: 413 })); req.destroy(); } else partes.push(c); });
      req.on("end", () => ok(Buffer.concat(partes).toString("utf8")));
      req.on("error", mal);
    });
  }

  function ipDe(req) {
    const xf = env.CONFIAR_PROXY !== "0" ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : "";
    return xf || req.socket.remoteAddress || "?";
  }

  const preguntasPerfil = cfg.formulario.onboarding?.mostrarPerfil ? cfg.formulario.onboarding.preguntas || [] : [];
  const kasaCfg = cfg.formulario.kasa?.mostrar ? cfg.formulario.kasa : null;
  const kasas = kasaCfg ? kasaCfg.opciones || [] : [];

  async function registro(req, res) {
    const origen = req.headers.origin;
    if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false, error: "origen no permitido" });
    if (!pasaLimite(ipDe(req))) return json(res, 429, { ok: false, error: "muchos intentos seguidos. espera un minuto e intenta de nuevo" });
    const esForm = String(req.headers["content-type"] || "").includes("application/x-www-form-urlencoded");
    let body;
    try {
      const raw = await leerCuerpo(req);
      body = esForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw || "{}");
    } catch (e) {
      return json(res, e.status || 400, { ok: false, error: "no pudimos leer tus datos. intenta de nuevo" });
    }
    const v = validarRegistro(body, { waObligatorio: cfg.formulario.whatsappObligatorio, preguntas: preguntasPerfil, kasaCfg });
    if (v.bot) { // al bot se le dice que sí, pero no se guarda nada
      if (esForm) { res.writeHead(303, { location: "/gracias/" }); return res.end(); }
      return json(res, 200, { ok: true });
    }
    if (!v.ok) {
      if (esForm) { res.writeHead(303, { location: "/#registro" }); return res.end(); }
      return json(res, 422, { ok: false, error: "revisa " + Object.keys(v.errores).length + " dato(s) antes de seguir", errores: v.errores });
    }
    const d = v.datos;
    try {
      await cola.encolar({
        nombre: d.nombre, correo: d.correo, whatsapp: d.whatsapp, ocupacion: d.ocupacion, kasa: d.kasa, kasaAtributo: cfg.formulario.kasa?.atributo, perfilAtributos: Object.fromEntries(preguntasPerfil.filter((q) => d.perfil[q.id]).map((q) => [q.atributo, d.perfil[q.id]])),
        marketing: d.marketing, casillaVersion: cfg.formulario.casillaMarketingVersion,
        utm: d.utm, fuente: d.fuente, fecha: new Date().toISOString(), avisoVersion: cfg.formulario.avisoVersion,
      });
      if (d.espera) await cola.guardarRespuesta({ respuesta: d.espera, ocupacion: d.ocupacion, fuente: d.fuente });
    } catch (e) {
      log.error("no se pudo guardar el registro:", e);
      return json(res, 503, { ok: false, error: "no pudimos registrarte. intenta de nuevo en un momento" });
    }
    if (esForm) { res.writeHead(303, { location: "/gracias/" }); return res.end(); }
    // Reparto parejo entre los grupos: el que vuelve con el mismo correo (el último paso) no mueve la cuenta.
    return json(res, 200, { ok: true, grupo: grupoDe(d.correo, d.kasa), kasa: d.kasa });
  }

  // Reunión 9-dic: nombre, correo y WhatsApp apenas los deja (antes de las preguntas). Si abandona, queda como incompleto.
  async function lead(req, res) {
    if (!pasaLimite(ipDe(req))) return json(res, 429, { ok: false });
    let body;
    try { body = JSON.parse((await leerCuerpo(req)) || "{}"); } catch { return json(res, 400, { ok: false }); }
    const v = validarRegistro({ ...body, ocupacion: OCUPACIONES[0] }, { waObligatorio: cfg.formulario.whatsappObligatorio });
    if (v.bot || !v.ok) return json(res, v.bot ? 200 : 422, { ok: v.bot });
    const d = v.datos;
    try {
      await cola.encolar({ incompleto: true, nombre: d.nombre, correo: d.correo, whatsapp: d.whatsapp, utm: d.utm, fuente: d.fuente, fecha: new Date().toISOString(), avisoVersion: cfg.formulario.avisoVersion });
    } catch (e) {
      log.error("no se pudo guardar el lead:", e);
    }
    return json(res, 200, { ok: true });
  }

  // Reparto: si eligió kasa, entra a uno de los grupos de su kasa (en orden: 2 por kasa); si no, por turno entre todos.
  const asignados = new Map();
  const turno = new Map();
  function grupoDe(correo, kasa) {
    if (grupos.length < 2) return 0;
    const k = kasas.findIndex(([v]) => v === kasa);
    const porKasa = kasas.length ? Math.floor(grupos.length / kasas.length) : 0;
    const clave = correo + "|" + (k >= 0 ? k : "");
    if (!asignados.has(clave)) {
      const [desde, cuantos] = k >= 0 && porKasa ? [k * porKasa, porKasa] : [0, grupos.length];
      const t = turno.get(k) || 0;
      turno.set(k, t + 1);
      asignados.set(clave, desde + (t % cuantos));
      if (asignados.size > 50000) asignados.clear();
    }
    return asignados.get(clave);
  }

  function autorizado(req) {
    const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    return env.ADMIN_TOKEN && t.length === env.ADMIN_TOKEN.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(env.ADMIN_TOKEN));
  }

  async function manejar(req, res) {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    if (p === "/api/lead" && req.method === "POST") return lead(req, res);
    if (p === "/api/registro") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return registro(req, res);
    }
    if (p === "/healthz") return json(res, 200, { ok: true, ...(await cola.estado()) });
    if (p === "/api/admin/respuestas.csv") {
      if (!autorizado(req)) return json(res, 401, { ok: false });
      const txt = await fsp.readFile(cola.respuestas, "utf8").catch(() => "");
      const csv = "fecha,ocupacion,fuente,respuesta\n" + txt.trim().split("\n").filter(Boolean).map((l) => { const o = JSON.parse(l); return [o.fecha, o.ocupacion, o.fuente, o.respuesta].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(","); }).join("\n");
      res.writeHead(200, { ...cabeceras, "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "content-disposition": "attachment; filename=respuestas.csv" });
      return res.end(csv);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
    if (p === "/gracias" || p === "/privacidad") { res.writeHead(301, { location: p + "/" + url.search }); return res.end(); }
    const e = archivos.get(p === "/index.html" ? "/" : p);
    if (e) return servir(req, res, e, url.searchParams.has("v") ? { cache: "public, max-age=31536000, immutable" } : {});
    res.writeHead(302, { location: "/" });
    res.end();
  }

  const server = http.createServer((req, res) => {
    manejar(req, res).catch((e) => { log.error(e); if (!res.headersSent) json(res, 500, { ok: false, error: "algo falló. intenta de nuevo" }); else res.end(); });
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  return { server, cola, ctx, cerrar: () => { cola.parar(); clearInterval(purga); clearInterval(limpieza); server.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, cola } = await crearApp();
  const puerto = Number(process.env.PORT) || 3000;
  server.listen(puerto, () => console.log(`landing en http://localhost:${puerto} · modo ${process.env.MODO || "prueba"}`));
  const salir = () => { cola.parar(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on("SIGTERM", salir);
  process.on("SIGINT", salir);
}
