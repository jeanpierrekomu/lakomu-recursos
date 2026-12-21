// Servidor de la landing: páginas armadas en memoria (con gzip y brotli), archivos estáticos y API de registro.
// Sin dependencias: node >= 20.
import http from "node:http";
import { destinoCorto } from "./fuente.mjs";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { render, minCss, contexto, ics, fotosVisibles, OCUPACION_TEXTOS, ofertaPlanCtx, llamadaActiva, llamadaCabeceraCtx } from "./render.mjs";
import { casaDe, gruposWhatsapp, gruposPorCasa, todosLosGrupos, pixelMeta } from "./casas.mjs";
import { validarRegistro, OCUPACIONES } from "./validar.mjs";
import { Cola } from "./cola.mjs";
import { Reparto } from "./grupos.mjs";
import { Recordatorios } from "./recordatorio.mjs";
import { BotWhatsapp } from "./whatsapp.mjs";
import { Visitas, contactosDeLista, totalDeLista, resumen, diaLima, PERIODOS, fichas } from "./metricas.mjs";
import { Vip, cobrosVip, verificarWhop, leerPago, marcarBrevo, crearCheckout } from "./vip.mjs";
import { planesOferta, horasOferta, estadoOferta, cuposTomados, cobroOferta } from "./oferta.mjs";
import { Miembros, NIVELES, nivelValido, normCorreo, archivoValido, mandarAcceso, mandarConfirmacion, cookieSesion, claveMala } from "./miembros.mjs";
import { Juego, RANGOS, nombreCorto, KASAS } from "./juego.mjs";
import { Crm, ESTADOS as ESTADOS_CRM } from "./crm.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TIPOS = { ".jpeg": "image/jpeg", ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".ics": "text/calendar; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon",
  // video y audio: sin el tipo correcto (y sin Range) Safari de iPhone no los reproduce
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".vtt": "text/vtt; charset=utf-8", ".gif": "image/gif", ".avif": "image/avif" };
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

/**
 * Todos los archivos de una carpeta (con subcarpetas): [{ rel, buf }]. Un archivo o carpeta que desaparece mientras se
 * recorre (alguien lo borró justo en ese momento) se salta en vez de tumbar el arranque; cualquier otro error sí se lanza.
 */
async function leerArbol(raiz, rel = "") {
  const sinEnoent = (e) => { if (e.code === "ENOENT") return null; throw e; };
  const leer = (d) => fsp.readdir(d, { withFileTypes: true });
  const entradas = rel ? await leer(path.join(raiz, rel)).catch(sinEnoent) : await leer(raiz); // sin la carpeta raíz no se arranca
  const out = [];
  for (const d of (entradas || []).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const r = path.join(rel, d.name), abs = path.join(raiz, r);
    // como antes (readdir recursivo): se entra solo a carpetas de verdad, no a links a carpetas (un link a «..» sería un bucle)
    if (d.isDirectory()) { out.push(...(await leerArbol(raiz, r))); continue; }
    const st = await fsp.stat(abs).catch(sinEnoent);
    if (!st?.isFile()) continue;
    const buf = await fsp.readFile(abs).catch(sinEnoent);
    if (buf) out.push({ rel: r, buf });
  }
  return out;
}

export async function crearApp(env = process.env, opciones = {}) {
  const log = opciones.log || console;
  const cfg = JSON.parse(await fsp.readFile(path.join(RAIZ, "config/evento.json"), "utf8"));
  opciones.ajustarCfg?.(cfg); // solo en las pruebas
  const produccion = env.MODO === "produccion";

  // ---- comprobaciones de arranque ----
  const faltan = [];
  if (!env.BREVO_API_KEY) faltan.push("BREVO_API_KEY");
  if (!env.BREVO_LIST_ID) faltan.push("BREVO_LIST_ID");
  const cfgCasas = cfg.formulario.casas;
  const grupos = todosLosGrupos(cfgCasas, env);
  const porCasa = gruposPorCasa(cfgCasas, env);
  const casaSinGrupo = Object.keys(porCasa).filter((c) => !porCasa[c].grupos.length);
  if (!grupos.length) faltan.push("WHATSAPP_GRUPOS_AHORRADOR, _EMPRENDEDOR y _INVERSIONISTA (o WHATSAPP_GRUPOS para todos)");
  else if (casaSinGrupo.length) faltan.push("grupos de WhatsApp para: " + casaSinGrupo.map((c) => "WHATSAPP_GRUPOS_" + c.toUpperCase()).join(", "));
  else if (!grupos.every((g) => /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//.test(g))) faltan.push("WHATSAPP_GRUPOS (cada uno tiene que ser un link https de WhatsApp)");
  if (!env.SITE_URL || !env.SITE_URL.startsWith("https://")) faltan.push("SITE_URL (https)");
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 8) faltan.push("ADMIN_TOKEN (8+ caracteres)");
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
  // public/ y, solo en las pruebas, una carpeta aparte con archivos extra (así ninguna prueba escribe dentro del repo).
  for (const raiz of [pub, ...(opciones.publicoExtra ? [opciones.publicoExtra] : [])]) {
    for (const { rel, buf } of await leerArbol(raiz)) {
      const ruta = "/" + rel.split(path.sep).join("/");
      versiones.set(ruta, crypto.createHash("sha1").update(buf).digest("hex").slice(0, 10));
      archivos.set(ruta, empaquetar(buf, TIPOS[path.extname(rel).toLowerCase()] || "application/octet-stream", "public, max-age=86400"));
    }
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
  // /bootcamp/ es la misma landing: ahí apuntan los ads y las UTM desde el 2026-12-09, porque la raíz va a ser el inicio de La Komu.
  const paginas = { "/": "index.html", "/bootcamp/": "index.html", "/gracias/": "gracias.html", "/privacidad/": "privacidad.html", "/vip/listo/": "vip.html", "/vip/": "vip-venta.html", "/unete/": "oferta.html", "/unete/listo/": "oferta-listo.html", "/llamada/": "llamada.html" };
  for (const [ruta, archivo] of Object.entries(paginas)) {
    const html = render(await fsp.readFile(path.join(RAIZ, "src/pages", archivo), "utf8"), ctx, asset);
    const sinCodigo = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
    const marca = sinCodigo.match(/\[(PENDIENTE|CONFIRMAR|LINK|URL)[^\]]*\]/);
    if (marca && produccion) throw new Error(`${archivo} tiene una marca sin resolver: ${marca[0]}`);
    archivos.set(ruta, empaquetar(html, TIPOS[".html"], produccion ? "public, max-age=60, stale-while-revalidate=600" : "no-cache"));
  }
  // En modo llamada (20-dic) la portada tiene otra cabecera: el título, la descripción y la vista previa que arman WhatsApp y Google
  // salen del servidor (el navegador no los puede cambiar) y seguían anunciando el bootcamp gratis. Se elige al servir, según la hora.
  const cabLlamada = llamadaCabeceraCtx(cfg, env);
  if (cabLlamada) archivos.set("/?llamada", empaquetar(render(await fsp.readFile(path.join(RAIZ, "src/pages/index.html"), "utf8"), { ...ctx, ...cabLlamada }, asset), TIPOS[".html"], produccion ? "public, max-age=60, stale-while-revalidate=600" : "no-cache"));
  // Cada plan en cuotas tiene su link (15-dic, pedido de Rodrigo): /unete/?plan=2 y /unete/?plan=3 son la misma página con el precio
  // de la cuota, también en el título y en la vista previa que arma WhatsApp al pegar el link (eso no lo puede cambiar el navegador).
  for (const pl of planesOferta(cfg, env).filter((x) => x.cuotas > 1)) {
    const html = render(await fsp.readFile(path.join(RAIZ, "src/pages/oferta.html"), "utf8"), { ...ctx, ...ofertaPlanCtx(pl) }, asset);
    archivos.set("/unete/?plan=" + pl.id, empaquetar(html, TIPOS[".html"], produccion ? "public, max-age=60, stale-while-revalidate=600" : "no-cache"));
  }
  // Panel /admin: solo la cáscara (sin datos). Los números llegan por /api/admin/metricas con el ADMIN_TOKEN.
  const cssAdmin = minCss((await fsp.readFile(path.join(RAIZ, "src/styles/tokens.css"), "utf8")) + (await fsp.readFile(path.join(RAIZ, "src/styles/admin.css"), "utf8")));
  archivos.set("/admin/", empaquetar(render(await fsp.readFile(path.join(RAIZ, "src/pages/admin.html"), "utf8"), { ...ctx, css: cssAdmin }, asset), TIPOS[".html"], "no-cache"));
  // Zona de miembros: solo la cáscara; cursos y videos llegan por /api/miembros/* con la sesión.
  const cssMiembros = minCss((await fsp.readFile(path.join(RAIZ, "src/styles/tokens.css"), "utf8")) + (await fsp.readFile(path.join(RAIZ, "src/styles/miembros.css"), "utf8")));
  archivos.set("/miembros/", empaquetar(render(await fsp.readFile(path.join(RAIZ, "src/pages/miembros.html"), "utf8"), { ...ctx, css: cssMiembros }, asset), TIPOS[".html"], "no-cache"));
  // Páginas sueltas (17-dic, pedido de Rodrigo): recursos que llegan ya armados en un solo archivo (las «bóvedas» de su repo de recursos)
  // y se sirven tal cual, como links ocultos: sin plantilla, sin enlaces desde el sitio y con noindex. Traen sus scripts dentro del HTML,
  // así que cada una lleva en su política de seguridad la huella (sha256) de SUS scripts y de ninguno más; el resto del sitio no cambia.
  // Para actualizar una: reemplazar su archivo en src/sueltas/ (las huellas se calculan solas al arrancar).
  const SUELTAS = { "/boveda-tarjetas-de-credito/": "boveda-tarjetas-de-credito.html", "/boveda-fuentes-de-ingresos/": "boveda-fuentes-de-ingresos.html" };
  const huellasSueltas = new Map();
  for (const [ruta, archivo] of Object.entries(SUELTAS)) {
    const html = await fsp.readFile(path.join(RAIZ, "src/sueltas", archivo), "utf8");
    const huellas = [];
    for (const m of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      const attrs = m[1] || "";
      if (/\bsrc\s*=/i.test(attrs)) continue; // un script con src ya pasa por 'self'
      const tipo = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
      if (tipo && !/^(module|(text|application)\/javascript)$/i.test(tipo)) continue; // bloques de datos (application/json): no se ejecutan
      huellas.push("'sha256-" + crypto.createHash("sha256").update(m[2], "utf8").digest("base64") + "'");
    }
    huellasSueltas.set(ruta, huellas);
    archivos.set(ruta, empaquetar(html, TIPOS[".html"], produccion ? "public, max-age=60, stale-while-revalidate=600" : "no-cache"));
  }
  archivos.set("/calendario.ics", empaquetar(ics(cfg), TIPOS[".ics"], "public, max-age=3600"));
  const base = String(env.SITE_URL || "").replace(/\/+$/, "");
  archivos.set("/robots.txt", empaquetar(produccion ? `User-agent: *\nAllow: /\nDisallow: /gracias/\nDisallow: /api/\nDisallow: /admin/\nDisallow: /miembros/\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}` : "User-agent: *\nDisallow: /\n", TIPOS[".txt"], "public, max-age=3600"));
  // sitemap para que Google vuelva a leer el sitio (antes en lakomu.org estaba la calculadora de Lovable).
  // Solo la URL canónica: /bootcamp/ es la misma página (canonical a «/») y /privacidad/ lleva noindex, y un sitemap no debe listar ni duplicados ni noindex.
  if (produccion && base) archivos.set("/sitemap.xml", empaquetar(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["/"].map((u) => `  <url><loc>${base}${u}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join("\n")}\n</urlset>\n`, "application/xml; charset=utf-8", "public, max-age=3600"));

  // ---- cola de registros ----
  const cola = new Cola({
    dir: env.DATA_DIR || path.join(RAIZ, "data"),
    log,
    concurrencia: Math.min(16, Math.max(1, Number(env.COLA_CONCURRENCIA) || 4)), // envíos a Brevo en paralelo (~12 registros/s con 4 y 300 ms de latencia)
    fetchImpl: opciones.fetchImpl,
    brevo: {
      apiKey: env.BREVO_API_KEY || "",
      listId: Number(env.BREVO_LIST_ID) || 0,
      listIdIncompletos: Number(env.BREVO_LIST_ID_INCOMPLETOS) || 0,
      listIdLlamadas: Number(env.BREVO_LIST_ID_LLAMADAS) || 0,
      apiUrl: env.BREVO_API_URL || "https://api.brevo.com/v3",
      attrNombre: env.BREVO_ATTR_NOMBRE || "NOMBRE",
      attrWhatsapp: env.BREVO_ATTR_WHATSAPP || "WHATSAPP",
      attrFechaRegistro: env.BREVO_ATTR_FECHA || "WEBINAR_DIC_FECHA_REGISTRO",
      // BREVO_DESVINCULAR_INCOMPLETOS=1: al terminar el registro, sacar a la persona de la lista de incompletos (apagado por defecto)
      desvincularIncompletos: env.BREVO_DESVINCULAR_INCOMPLETOS === "1",
    },
  });
  await cola.iniciar();
  const reparto = new Reparto({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log, cupo: Number(env.GRUPO_CUPO) > 0 ? Number(env.GRUPO_CUPO) : 1000 });
  await reparto.iniciar();
  const visitas = new Visitas({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log });
  await visitas.iniciar();
  // Pase VIP: pagos que avisa Whop (webhook) y el cobro de cada kasa (VIP_WHOP_<KASA>).
  const vip = new Vip({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log });
  await vip.iniciar();
  // Zona de miembros (13-dic): lista de miembros, cursos y videos en /data/miembros. No entra en la purga del bootcamp.
  const miembros = new Miembros({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log, ahora: () => (opciones.ahora ? opciones.ahora() : Date.now()), secreto: env.MIEMBROS_SECRETO, contenidoDe: env.MIEMBROS_CONTENIDO_DE });
  await miembros.iniciar();
  miembros.ponerOcultas(cfg.miembros?.ocultar);
  const juego = new Juego({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log, ahora: () => (opciones.ahora ? opciones.ahora() : Date.now()) });
  await juego.iniciar();
  // CRM del panel: el seguimiento de cada registrado (estado, próximo contacto y nota).
  const crm = new Crm({ dir: env.DATA_DIR || path.join(RAIZ, "data"), log, ahora: () => (opciones.ahora ? opciones.ahora() : Date.now()) });
  await crm.iniciar();
  if (!opciones.sinWorker) cola.arrancar();
  // Correo «te falta un paso» para el registro a medias. Se apaga sin RECORDATORIO_REMITENTE.
  const remitente = String(env.RECORDATORIO_REMITENTE || "").trim();
  const recordatorios = new Recordatorios({
    dir: env.DATA_DIR || path.join(RAIZ, "data"), cfg, sitio: env.SITE_URL, log, fetchImpl: opciones.fetchImpl,
    horas: Number(env.RECORDATORIO_HORAS) || 3, ahora: opciones.ahora,
    brevo: { ...cola.brevo, remitente: /^[^@\s]+@[^@\s]+$/.test(remitente) ? { email: remitente, name: env.RECORDATORIO_NOMBRE || "Rodrigo de La Komu" } : null },
  });
  await recordatorios.iniciar();
  if (!opciones.sinWorker) recordatorios.arrancar();
  // Bot de WhatsApp (el de Darío, 12-dic): solo responde a quien le escribe. Desde el 14-dic, 2 números a la vez:
  // WAZEND_SESSION (LakomuBot, el 989) y WAZEND_SESSION_2 (LAKOMUOFI, el 906), cada uno con su firma, su ritmo y su tope.
  // Solo responde con WHATSAPP_BOT=prendido. Contra el baneo (Darío): pausa WHATSAPP_BOT_PAUSA (s, «20-40»),
  // WHATSAPP_BOT_POR_HORA (40 por número) y WHATSAPP_BOT_HORARIO (horas de Lima, «9-24»).
  const rango = (v, def) => { const m = String(v ?? "").match(/^\s*(\d+)\s*-\s*(\d+)\s*$/); return m && Number(m[1]) <= Number(m[2]) ? [Number(m[1]), Number(m[2])] : def; };
  // Debajo del link de la sala, opcionales (tampoco van en el repo): WHATSAPP_BOT_ASISTIRE_ID y WHATSAPP_BOT_ASISTIRE_CODIGO, para quien entra a mano
  const conDatosSala = (texto) => String(texto).replace("{link}", ["{link}\n",
    String(env.WHATSAPP_BOT_ASISTIRE_ID || "").trim() && "ID de reunión: " + String(env.WHATSAPP_BOT_ASISTIRE_ID).trim(),
    String(env.WHATSAPP_BOT_ASISTIRE_CODIGO || "").trim() && "Código de acceso: " + String(env.WHATSAPP_BOT_ASISTIRE_CODIGO).trim()].filter(Boolean).join("\n").trimEnd());
  const numerosBot = [
    { sesion: env.WAZEND_SESSION || "", firma: env.WHATSAPP_BOT_FIRMA ?? undefined, sufijo: "" }, // sin firma = «Rodrigo de la komu»; vacía = Darío
    ...(String(env.WAZEND_SESSION_2 || "").trim() ? [{ sesion: env.WAZEND_SESSION_2.trim(), firma: env.WHATSAPP_BOT_FIRMA_2 ?? "La Komu", sufijo: env.WAZEND_SESSION_2.trim() }] : []),
  ];
  const bots = numerosBot.map((n) => new BotWhatsapp({
    dir: env.DATA_DIR || path.join(RAIZ, "data"), log, fetchImpl: opciones.fetchImpl, ahora: opciones.ahora, dormir: opciones.dormir,
    wazend: { baseUrl: env.WAZEND_BASE_URL || "https://usapablo.wazend.net", apiKey: env.WAZEND_APIKEY || "", sesion: n.sesion },
    brevo: { apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, listId: cola.brevo.listId, timeoutMs: cola.brevo.timeoutMs },
    prendido: String(env.WHATSAPP_BOT || "").trim().toLowerCase() === "prendido",
    excluir: String(env.WHATSAPP_BOT_EXCLUIR || "").split(","),
    sitio: env.SITE_URL || "https://lakomu.org",
    corte: env.WHATSAPP_BOT_CORTE ? Date.parse(env.WHATSAPP_BOT_CORTE) : undefined,
    firma: n.firma, sufijo: n.sufijo,
    noResponder: cfg.whatsappBot?.noResponder || [],
    // 15-dic (Hugo): a quien escribe «asistiré» (aviso de Darío en los grupos) se le manda el link de la sala. El link va en
    // WHATSAPP_BOT_ASISTIRE_LINK (nunca en el repo: es público) y solo en los números de WHATSAPP_BOT_ASISTIRE_EN (por defecto el 2.º, el 906).
    // Sin link, apagado. Ritmo propio: WHATSAPP_BOT_ASISTIRE_POR_HORA (300) y WHATSAPP_BOT_ASISTIRE_PAUSA (s, «4-9»).
    asistire: String(env.WHATSAPP_BOT_ASISTIRE_EN || env.WAZEND_SESSION_2 || env.WAZEND_SESSION || "").split(",").map((x) => x.trim()).includes(n.sesion)
      ? { link: env.WHATSAPP_BOT_ASISTIRE_LINK || "",
          texto: conDatosSala(cfg.whatsappBot?.asistire?.texto || "¡listo! 🙌 este es tu link para entrar:\n{link}"),
          porHora: Number(env.WHATSAPP_BOT_ASISTIRE_POR_HORA) || 300, pausa: rango(env.WHATSAPP_BOT_ASISTIRE_PAUSA, [4, 9]).map((x) => x * 1000),
          // WHATSAPP_BOT_ASISTIRE_TODOS=1: también a todos los que le han escrito a ese número, aunque no hayan puesto «asistiré» (15-dic, Hugo).
          // De a WHATSAPP_BOT_ASISTIRE_TODOS_POR_VUELTA (8) y con pausa WHATSAPP_BOT_ASISTIRE_TODOS_PAUSA (s, «6-12»).
          todos: /^(1|si|sí|true)$/i.test(String(env.WHATSAPP_BOT_ASISTIRE_TODOS || "").trim()),
          // WHATSAPP_BOT_ASISTIRE_SOLO_BOOTCAMP: números personales (el 989 de Rodrigo), donde solo se le manda a quien es del bootcamp
          soloBootcamp: String(env.WHATSAPP_BOT_ASISTIRE_SOLO_BOOTCAMP || "").split(",").map((x) => x.trim()).includes(n.sesion),
          textoTodos: conDatosSala(cfg.whatsappBot?.asistire?.textoTodos || "hola 👋 te paso el link para entrar al bootcamp:\n{link}"),
          porVuelta: Number(env.WHATSAPP_BOT_ASISTIRE_TODOS_POR_VUELTA) || 8,
          pausaTodos: rango(env.WHATSAPP_BOT_ASISTIRE_TODOS_PAUSA, [6, 12]).map((x) => x * 1000) } : null,
    pausa: rango(env.WHATSAPP_BOT_PAUSA, [20, 40]).map((x) => x * 1000),
    porHora: Number(env.WHATSAPP_BOT_POR_HORA) || 40,
    horario: String(env.WHATSAPP_BOT_HORARIO || "").trim().toLowerCase() === "siempre" ? null : rango(env.WHATSAPP_BOT_HORARIO, [9, 24]),
    // 14-dic (Hugo): en los números de WHATSAPP_BOT_SIN_REGISTRO (el 906, LAKOMUOFI) a quien escribe sin estar registrado se le manda
    // la bienvenida con el grupo 1 de Emprendedor o de Inversionista (nunca Ahorrador). En el 989 (LakomuBot, de Rodrigo) nunca.
    gruposSinRegistro: String(env.WHATSAPP_BOT_SIN_REGISTRO || "").split(",").map((x) => x.trim()).includes(n.sesion)
      ? String(env.WHATSAPP_BOT_SIN_REGISTRO_GRUPOS || "emprendedor 1,inversionista 1").split(",") : [],
  }));
  const bot = bots[0];
  for (const b of bots) { await b.iniciar(); if (!opciones.sinWorker && b.activo()) b.arrancar(); }
  const estadoBot = () => (bots.length === 1 ? bot.estado() : bots.map((b) => b.estado()));
  const purgarTodo = async () => { if (await cola.purgar(cfg.borradoDatos)) await reparto.purgar(); await recordatorios.purgar(cfg.borradoDatos); for (const b of bots) await b.purgar(cfg.borradoDatos); };
  await purgarTodo();
  const purga = setInterval(() => { purgarTodo().catch(() => {}); }, 6 * 3600 * 1000);
  purga.unref?.();

  // ---- límite por IP (generoso: en Perú muchas personas salen por la misma IP del operador) ----
  // /api/registro y /api/lead llevan cada uno su cuenta: el lead (que sale solo, a medio formulario) no puede dejar sin registrarse a quien comparte IP.
  const reloj = () => (opciones.ahora ? opciones.ahora() : Date.now());
  const limite = new Map();
  const MAX = Number(env.LIMITE_POR_MINUTO) || 60;
  function pasaLimite(ip, tipo = "registro") {
    const ahora = Date.now(), k = tipo + "|" + ip;
    const v = limite.get(k);
    if (!v || v.reset < ahora) { limite.set(k, { n: 1, reset: ahora + 60000 }); return true; }
    v.n++;
    return v.n <= MAX;
  }
  // Abuso de /api/lead: alguien podría escribir correos de terceros para que la web les mande el «te falta un paso».
  // Por IP y por hora se agendan como mucho LEADS_POR_IP_HORA correos distintos; el resto recibe ok (no se le avisa) y no se guarda.
  const LEADS_POR_IP_HORA = Number(env.LEADS_POR_IP_HORA) || 30;
  const leadsIp = new Map();
  function cupoLead(ip, correo) {
    const ahora = reloj();
    let e = leadsIp.get(ip);
    if (!e || e.reset < ahora) { e = { reset: ahora + 3600000, correos: new Set() }; leadsIp.set(ip, e); if (leadsIp.size > 100000) leadsIp.clear(); }
    if (e.correos.has(correo)) return true;
    if (e.correos.size >= LEADS_POR_IP_HORA) return false;
    e.correos.add(correo);
    return true;
  }
  const limpieza = setInterval(() => { const a = Date.now(), r = reloj(); for (const [k, v] of limite) if (v.reset < a) limite.delete(k); for (const [k, v] of leadsIp) if (v.reset < r) leadsIp.delete(k); }, 60000);
  limpieza.unref?.();

  const origenPermitido = env.SITE_URL ? new URL(env.SITE_URL).origin : null;
  const cabeceras = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    // Con META_PIXEL_ID se abre lo justo para el píxel de Meta (su script y a dónde manda los eventos).
    "content-security-policy": pixelMeta(env)
      ? "default-src 'self'; img-src 'self' data: https://www.facebook.com; style-src 'self' 'unsafe-inline'; script-src 'self' https://connect.facebook.net; connect-src 'self' https://www.facebook.com https://connect.facebook.net; font-src 'self'; frame-src https://www.youtube-nocookie.com https://www.loom.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
      : "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-src https://www.youtube-nocookie.com https://www.loom.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(produccion ? { "strict-transport-security": "max-age=31536000" } : {}),
  };
  const cspSueltas = new Map([...huellasSueltas].map(([ruta, h]) => [ruta, cabeceras["content-security-policy"].replace("script-src 'self'", ["script-src 'self'", ...h].join(" "))]));
  // El pago dentro de /unete/ (16-dic, idea de Rayyan): el cobro de Whop se monta en la misma página (Whop Elements), así que SOLO esa
  // página deja entrar su script y sus marcos (cdn.whop.com), su API (api.whop.com) y lo que Whop pide para Apple Pay, Google Pay y PayPal
  // (docs.whop.com/elements/latest/getting-started › Content security policy). OFERTA_PAGO_EMBEBIDO=no vuelve al link de Whop de siempre.
  const pagoEmbebido = !/^(no|0|false|apagado)$/i.test(String(env.OFERTA_PAGO_EMBEBIDO || "").trim());
  const CSP_WHOP = {
    "script-src": "https://cdn.whop.com https://t.whop.tw https://pay.google.com https://applepay.cdn-apple.com https://js.braintreegateway.com https://assets.braintreegateway.com https://www.paypal.com https://c.paypal.com",
    "frame-src": "https://cdn.whop.com https://checkout.paypal.com https://assets.braintreegateway.com https://www.paypal.com",
    "connect-src": "https://api.whop.com https://t.whop.tw https://pay.google.com https://google.com https://account.google.com https://www.google.com https://api.basistheory.com https://payments.braintree-api.com https://api.braintreegateway.com https://api-m.paypal.com https://www.paypal.com",
    "img-src": "https://www.paypalobjects.com",
    "font-src": "https://applepay.cdn-apple.com", // la letra del botón de Apple Pay (visto en la consola al probarlo)
  };
  const cspPago = pagoEmbebido
    ? cabeceras["content-security-policy"].split("; ").map((d) => { const k = d.split(" ")[0]; return CSP_WHOP[k] ? d + " " + CSP_WHOP[k] : d; }).join("; ") + "; worker-src 'self' blob:" // Whop abre un worker desde un blob
    : null;

  /** Un solo rango «bytes=a-b», «a-» o «-n». null = sin rango (se manda todo), "invalido" = 416. */
  function rangoPedido(req, e) {
    const r = req.headers.range;
    if (!r) return null;
    const ifRange = req.headers["if-range"];
    if (ifRange && ifRange !== e.etag) return null;
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(r).trim());
    if (!m || (m[1] === "" && m[2] === "")) return null; // varios rangos u otra unidad: se manda todo
    const largo = e.buf.length;
    let ini, fin;
    if (m[1] === "") { const n = Number(m[2]); if (n === 0) return "invalido"; ini = Math.max(0, largo - n); fin = largo - 1; }
    else { ini = Number(m[1]); fin = m[2] === "" ? largo - 1 : Math.min(Number(m[2]), largo - 1); if (m[2] !== "" && Number(m[2]) < ini) return null; if (ini >= largo) return "invalido"; }
    return { ini, fin };
  }

  function servir(req, res, e, extra = {}) {
    const ae = String(req.headers["accept-encoding"] || "");
    const h = { ...cabeceras, "content-type": e.tipo, "cache-control": extra.cache || e.cache, etag: e.etag, vary: "Accept-Encoding", "accept-ranges": "bytes" };
    if (extra.robots) h["x-robots-tag"] = extra.robots;
    if (extra.csp) h["content-security-policy"] = extra.csp;
    const inm = String(req.headers["if-none-match"] || "");
    if (inm && inm.split(",").some((t) => t.trim().replace(/^W\//, "") === e.etag)) { res.writeHead(304, h); return res.end(); }
    const rango = rangoPedido(req, e);
    if (rango === "invalido") { res.writeHead(416, { ...h, "content-range": `bytes */${e.buf.length}`, "content-length": 0 }); return res.end(); }
    if (rango) { // un rango se corta del archivo sin comprimir (los videos de iPhone lo piden)
      const parte = e.buf.subarray(rango.ini, rango.fin + 1);
      res.writeHead(206, { ...h, "content-range": `bytes ${rango.ini}-${rango.fin}/${e.buf.length}`, "content-length": parte.length });
      return res.end(req.method === "HEAD" ? undefined : parte);
    }
    let cuerpo = e.buf;
    if (e.br && /\bbr\b/.test(ae)) { cuerpo = e.br; h["content-encoding"] = "br"; }
    else if (e.gz && /\bgzip\b/.test(ae)) { cuerpo = e.gz; h["content-encoding"] = "gzip"; }
    h["content-length"] = cuerpo.length;
    res.writeHead(200, h);
    res.end(req.method === "HEAD" ? undefined : cuerpo);
  }

  function json(res, status, obj) {
    const b = JSON.stringify(obj);
    res.writeHead(status, { ...cabeceras, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-length": Buffer.byteLength(b) });
    res.end(b);
  }

  /** Igual que json(), comprimido con gzip si el navegador lo acepta (la lista de registrados pesa ~250 bytes por persona). */
  function jsonGzip(req, res, status, obj) {
    if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) return json(res, status, obj);
    const b = zlib.gzipSync(JSON.stringify(obj));
    res.writeHead(status, { ...cabeceras, "content-type": "application/json; charset=utf-8", "content-encoding": "gzip", vary: "accept-encoding", "cache-control": "no-store", "x-robots-tag": "noindex", "content-length": b.length });
    res.end(b);
  }

  /** Cuerpo demasiado grande: se contesta 413 y se cierra la conexión sin leer el resto (así el cliente recibe el aviso en vez de un corte). */
  function cortar(req, res) {
    res.setHeader("connection", "close");
    res.once("finish", () => req.destroy());
  }

  function leerCuerpo(req, max = 8192) {
    return new Promise((ok, mal) => {
      let n = 0; const partes = [];
      req.on("data", (c) => { n += c.length; if (n > max) { mal(Object.assign(new Error("muy grande"), { status: 413 })); partes.length = 0; req.removeAllListeners("data"); req.resume(); } else if (n <= max) partes.push(c); });
      req.on("end", () => ok(Buffer.concat(partes).toString("utf8")));
      req.on("error", mal);
    });
  }

  // Dirección con la que se lleva la cuenta: solo IPs válidas; las IPv6 se agrupan por su red /64 (una persona tiene miles de direcciones ahí).
  function normalizarIp(x) {
    x = String(x || "").trim();
    // algunos proxies escriben el puerto: «1.2.3.4:5678» o «[2800:200::1]:443» (Traefik no, pero no cuesta aceptarlo)
    const conPuerto = /^\[([^\]]+)\](?::\d+)?$/.exec(x) || /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(x);
    if (conPuerto) x = conPuerto[1];
    if (!net.isIP(x)) return "";
    if (net.isIPv4(x)) return x;
    const bajo = x.toLowerCase();
    if (bajo.startsWith("::ffff:") && net.isIPv4(bajo.slice(7))) return bajo.slice(7);
    const [izq, der] = bajo.split("::");
    const g = [...(izq ? izq.split(":") : []), ...Array(der === undefined ? 0 : 8 - (izq ? izq.split(":").length : 0) - (der ? der.split(":").length : 0)).fill("0"), ...(der ? der.split(":") : [])];
    return g.slice(0, 4).map((h) => h.padStart(4, "0")).join(":") + "::/64";
  }
  // Detrás de Traefik (Dokploy) la IP real es la ÚLTIMA de x-forwarded-for: es la que agrega el proxy. Lo de la izquierda lo escribe quien hace
  // la petición y se puede falsificar. Si hubiera otro proxy delante (por ejemplo Cloudflare), PROXY_SALTOS=2 (cuántos proxies agregan su IP).
  function ipDe(req) {
    const remoto = normalizarIp(req.socket.remoteAddress) || "?";
    if (env.CONFIAR_PROXY === "0") return remoto;
    const partes = String(req.headers["x-forwarded-for"] || "").split(",").map((x) => x.trim()).filter(Boolean);
    const saltos = Math.max(1, Number(env.PROXY_SALTOS) || 1);
    return normalizarIp(partes[Math.max(0, partes.length - saltos)]) || remoto;
  }

  const gruposWhatsappGenerales = gruposWhatsapp(env).length;
  const preguntasPerfil = cfg.formulario.onboarding?.mostrarPerfil ? cfg.formulario.onboarding.preguntas || [] : [];
  const leadsActivos = Boolean(Number(env.BREVO_LIST_ID_INCOMPLETOS));

  // Reunión 9-dic: al empezar la noche 1 se cierran los cupos (sala.cierreRegistro). La página sigue en pie; el servidor ya no registra.
  const cierreMs = Date.parse(cfg.sala?.cierreRegistro || "");
  const cerrado = () => Number.isFinite(cierreMs) && reloj() >= cierreMs;

  // 18-dic (Rodrigo): cerrado el registro al bootcamp, el mismo formulario sirve para pedir la llamada 1 a 1 (config › llamada).
  const conLlamada = llamadaActiva(cfg, env);
  async function registro(req, res) {
    const llamada = cerrado() && conLlamada;
    if (cerrado() && !llamada) {
      req.resume();
      if (String(req.headers["content-type"] || "").includes("application/x-www-form-urlencoded")) { res.writeHead(303, { location: "/#registro" }); return res.end(); }
      return json(res, 410, { ok: false, cerrado: true, error: cfg.sala.cerradoDetalle || "el registro ya cerró" });
    }
    const origen = req.headers.origin;
    if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false, error: "Origen no permitido" });
    if (!pasaLimite(ipDe(req), "registro")) return json(res, 429, { ok: false, error: "Muchos intentos seguidos. Espera un minuto e intenta de nuevo" });
    const esForm = String(req.headers["content-type"] || "").includes("application/x-www-form-urlencoded");
    let body;
    try {
      const raw = await leerCuerpo(req);
      body = esForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw || "{}");
    } catch (e) {
      if (e.status === 413) cortar(req, res);
      return json(res, e.status || 400, { ok: false, error: "No pudimos leer tus datos. Intenta de nuevo" });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
    const v = validarRegistro(body, { waObligatorio: cfg.formulario.whatsappObligatorio, preguntas: preguntasPerfil });
    if (v.bot) { // al bot se le dice que sí, pero no se guarda nada
      if (esForm) { res.writeHead(303, { location: llamada ? "/llamada/" : "/gracias/" }); return res.end(); }
      return json(res, 200, { ok: true });
    }
    if (!v.ok) {
      if (esForm) { res.writeHead(303, { location: "/#registro" }); return res.end(); }
      return json(res, 422, { ok: false, error: "Hay un dato por corregir: " + Object.values(v.errores)[0], errores: v.errores });
    }
    const d = v.datos;
    const casa = casaDe(cfgCasas, d.ocupacion, d.perfil);
    // Cada casa reparte parejo entre sus grupos: el que vuelve con el mismo correo (el último paso) no mueve la cuenta.
    // quien pide su llamada no entra a ningún grupo del bootcamp (ni mueve la cuenta de los grupos)
    const grupo = llamada ? null : grupoDe(d.correo, casa);
    try {
      await cola.encolar({
        nombre: d.nombre, correo: d.correo, whatsapp: d.whatsapp, ocupacion: d.ocupacion, perfilAtributos: { ...Object.fromEntries(preguntasPerfil.filter((q) => d.perfil[q.id]).map((q) => [q.atributo, d.perfil[q.id]])), ...(casa ? { CASA: casa } : {}), ...(llamada ? (d.espera ? { LLAMADA_TEMA: d.espera } : {}) : { GRUPO: nombreGrupo(casa, grupo) }) },
        ...(llamada ? { llamada: true } : {}),
        marketing: d.marketing, casillaVersion: cfg.formulario.casillaMarketingVersion,
        utm: d.utm, fuente: d.fuente, fecha: new Date(reloj()).toISOString(), avisoVersion: llamada ? cfg.llamada.avisoVersion || cfg.formulario.avisoVersion : cfg.formulario.avisoVersion,
      });
    } catch (e) {
      log.error("no se pudo guardar el registro:", e);
      return json(res, 503, { ok: false, error: "No pudimos registrarte. Intenta de nuevo en un momento" });
    }
    // El registro ya está en disco: lo que sigue es secundario y si falla no puede convertirse en un «no pudimos registrarte».
    await recordatorios.completar(d.correo).catch((e) => log.error("recordatorio:", e.message));
    // la respuesta abierta del bootcamp se guarda aparte y sin nombre (Legal). La de la llamada 1 a 1 no entra ahí: va con la persona
    // (LLAMADA_TEMA), como dice el aviso de ese formulario, para que quien la llame la lea en su ficha del CRM (18-dic, Rodrigo)
    if (d.espera && !llamada) await cola.guardarRespuesta({ respuesta: d.espera, ocupacion: d.ocupacion, fuente: d.fuente }).catch((e) => log.error("respuesta abierta:", e.message));
    if (esForm) { res.writeHead(303, { location: llamada ? "/llamada/" : "/gracias/" }); return res.end(); }
    if (llamada) return json(res, 200, { ok: true, llamada: true, casa, kasa: casa });
    return json(res, 200, { ok: true, casa, kasa: casa, grupo });
  }

  // Reunión 9-dic: nombre, correo y WhatsApp apenas los deja (antes de las preguntas), para el correo de «te falta un paso».
  // Queda apagado hasta que existan la lista de incompletos (BREVO_LIST_ID_INCOMPLETOS) y el atributo REGISTRO_COMPLETO en Brevo, y Legal lo apruebe.
  async function lead(req, res) {
    const origen = req.headers.origin;
    if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false });
    if (!leadsActivos || cerrado()) { req.resume(); return json(res, 200, { ok: true }); } // apagado: no gasta ni límite ni lectura
    const ip = ipDe(req);
    if (!pasaLimite(ip, "lead")) return json(res, 429, { ok: false });
    let body;
    try { body = JSON.parse((await leerCuerpo(req)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
    const v = validarRegistro({ ...body, ocupacion: OCUPACIONES[0] }, { waObligatorio: cfg.formulario.whatsappObligatorio });
    if (v.bot || !v.ok) return json(res, v.bot ? 200 : 422, { ok: v.bot });
    const d = v.datos;
    // Ya terminó el registro (otro celular, volvió a empezar, lead tardío): no se guarda nada ni se le escribe.
    if (cola.esCompleto(d.correo)) return json(res, 200, { ok: true });
    if (!cupoLead(ip, d.correo)) return json(res, 200, { ok: true });
    try {
      await cola.encolar({ incompleto: true, nombre: d.nombre, correo: d.correo, whatsapp: d.whatsapp, utm: d.utm, fuente: d.fuente, fecha: new Date(reloj()).toISOString(), avisoVersion: cfg.formulario.avisoVersion });
      await recordatorios.agendar(d.correo, d.nombre);
    } catch (e) {
      log.error("no se pudo guardar el lead:", e);
    }
    return json(res, 200, { ok: true });
  }

  // ---- Pase VIP (llamada con Rodrigo, 2026-12-10) ----
  const vipCfg = cfg.vip || {};
  const cobros = cobrosVip(Object.keys(porCasa), env);
  const vipActivo = Boolean(vipCfg.mostrar) && Object.keys(cobros).length > 0;
  const vipHastaMs = Date.parse(vipCfg.hasta || cfg.sala?.cierreRegistro || "");
  const vipAbierto = () => vipActivo && !(Number.isFinite(vipHastaMs) && reloj() >= vipHastaMs);
  const whop = { apiKey: String(env.WHOP_API_KEY || "").trim(), cuenta: String(env.WHOP_ACCOUNT_ID || "").trim(), apiUrl: env.WHOP_API_URL };
  const secretoWhop = String(env.WHOP_WEBHOOK_SECRET || "").trim();
  // avisos al arrancar: nada de esto frena la web, pero sin esto se cobraría sin que el panel se entere
  if (vipActivo && !secretoWhop) log.warn?.("Pase VIP: se está vendiendo pero falta WHOP_WEBHOOK_SECRET: los pagos NO se van a contar en el panel ni en Brevo");
  for (const c of Object.keys(porCasa)) {
    const v = String(env["VIP_WHOP_" + c.toUpperCase()] || "").trim();
    if (v && !cobros[c]) log.warn?.(`Pase VIP: VIP_WHOP_${c.toUpperCase()} no es un plan_… ni un link de Whop: esa kasa queda sin pase`);
    else if (cobros[c] && !cobros[c].plan) log.warn?.(`Pase VIP: VIP_WHOP_${c.toUpperCase()} es un link sin plan_…: sus pagos no se van a reconocer. Pon el plan_…`);
  }

  /** El botón del Pase VIP: devuelve a dónde ir a pagar. Con WHOP_API_KEY el pago lleva el correo y la kasa; sin ella, el link fijo de la kasa. */
  async function pagoVip(req, res) {
    const origen = req.headers.origin;
    if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false });
    if (!vipAbierto()) { req.resume(); return json(res, 410, { ok: false, error: "El Pase VIP ya no está a la venta" }); }
    if (!pasaLimite(ipDe(req), "vip")) return json(res, 429, { ok: false });
    let body;
    try { body = JSON.parse((await leerCuerpo(req, 2048)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
    const kasa = String(body?.kasa || "").toLowerCase();
    const cobro = cobros[kasa];
    if (!cobro || ![].concat(vipCfg.kasas?.[kasa]?.incluye || []).filter(Boolean).length) return json(res, 404, { ok: false });
    const correo = String(body?.correo || "").trim().toLowerCase().slice(0, 254);
    const sitio = (env.SITE_URL || `http://${req.headers.host}`).replace(/\/+$/, "");
    const url = await crearCheckout({ plan: cobro.plan, correo: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? correo : "", kasa, volver: `${sitio}/vip/listo/?k=${encodeURIComponent(kasa)}` }, whop, opciones.fetchImpl);
    return json(res, 200, { ok: true, url: url || cobro.link });
  }

  /** Aviso de Whop. Si Brevo falla responde 500 para que Whop lo vuelva a mandar (el pago no se cuenta dos veces). */
  async function avisoWhop(req, res) {
    if (!secretoWhop) { req.resume(); return json(res, 404, { ok: false }); }
    let raw;
    try { raw = await leerCuerpo(req, 256 * 1024); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
    if (!verificarWhop(req.headers, raw, secretoWhop, reloj())) return json(res, 401, { ok: false });
    let ev;
    try { ev = JSON.parse(raw); } catch { return json(res, 400, { ok: false }); }
    const aviso = String(req.headers["webhook-id"]);
    await vip.refrescar();
    if (vip.yaVisto(aviso)) return json(res, 200, { ok: true, repetido: true });
    const tipo = String(ev?.type || "");
    if (tipo === "payment.succeeded") {
      const x = leerPago(ev.data, cobros);
      // Membresía de La Komu (US$ 300): alta en la zona de miembros y correo de bienvenida con su link.
      if (membresiaWhop.has(x.producto) || membresiaWhop.has(x.plan)) {
        await miembros.refrescar();
        if (!x.correo) log.warn?.(`membresía ${x.pago}: el pago llegó sin correo; darlo de alta a mano en el panel`);
        else if (!miembros.pagos.has(x.pago)) {
          const u = ev.data?.user || {};
          // pago en cuotas: la segunda y la tercera cuota se anotan, pero la bienvenida solo sale con la primera
          const yaPagaba = Boolean(miembros.get(x.correo)?.pagos?.length);
          // se le había cortado el acceso por no pagar la cuota y ahora la pagó: vuelve a entrar (con un link nuevo, sin repetir la bienvenida)
          const vuelve = !yaPagaba && miembros.mapa.get(x.correo)?.baja === "cuota";
          await miembros.anotar({ tipo: "alta", correo: x.correo, nombre: String(u.name || u.username || "").slice(0, 120), nivel: "premium", origen: "whop", pago: x.pago, plan: x.plan, monto: x.monto, moneda: x.moneda });
          log.info?.(`membresía: ${yaPagaba ? "otra cuota" : vuelve ? "pagó la cuota vencida y vuelve a entrar" : "alta"} por Whop (${x.pago}, ${x.monto ?? "?"} ${x.moneda})`);
          if (!yaPagaba) {
            // la zona de miembros todavía no abre: al comprador le llega la confirmación, sin link; su acceso se le manda al abrir (desde el panel)
            const r = accesoPronto ? await enviarConfirmacion(miembros.get(x.correo)) : await enviarAcceso(miembros.get(x.correo), !vuelve, vuelve);
            if (r !== "ok") log.warn?.(`membresía ${x.pago}: no salió el correo ${accesoPronto ? "de confirmación" : vuelve ? "con su link" : "de bienvenida"} (${r}); ${accesoPronto ? "avisarle a mano" : "reenviarlo desde el panel"}`);
          }
        }
        await vip.anotar({ tipo: "aviso", aviso });
        return json(res, 200, { ok: true, membresia: true });
      }
      // La cuenta de Whop de Komu AI también cobra Pablo y otras cosas: solo cuenta lo que es de un plan del Pase VIP (o trae su metadata).
      if (!x.pago || !x.kasa) {
        // queda en el log (sin datos personales) para poder revisar si un pago del pase no se reconoció
        log.info?.(`whop: pago que no es del Pase VIP, ignorado (${x.pago || "sin id"}, plan ${x.plan || "?"}, producto ${x.producto || "?"})`);
        return json(res, 200, { ok: true, ignorado: true });
      }
      if (!vip.pagos.has(x.pago)) {
        await vip.anotar({ tipo: "pago", pago: x.pago, correo: x.correo, ...(x.correoWhop && x.correoWhop !== x.correo ? { correoWhop: x.correoWhop } : {}), kasa: x.kasa, plan: x.plan, monto: x.monto, moneda: x.moneda, fecha: new Date(reloj()).toISOString() });
        log.info?.(`pase VIP: ${x.kasa || "sin kasa"} ${x.monto ?? "?"} ${x.moneda}`);
      }
      const p = vip.pagos.get(x.pago);
      if (!p.brevo && cola.listo()) {
        const m = await marcarBrevo(p, cola.brevo, opciones.fetchImpl);
        if (m === "reintentar") return json(res, 500, { ok: false }); // Whop lo vuelve a mandar (el pago ya quedó anotado y no se cuenta dos veces)
        if (m === "ok") await vip.anotar({ tipo: "brevo", pago: x.pago });
        else { // sin correo o Brevo lo rechaza: el pase cuenta igual en el panel; insistir solo haría que Whop pause el aviso
          await vip.anotar({ tipo: "brevo_fallido", pago: x.pago });
          log.warn?.(`pase VIP ${x.pago}: no se pudo marcar en Brevo (${p.correo ? "Brevo rechazó el correo" : "el pago llegó sin correo"})`);
        }
      }
      await vip.anotar({ tipo: "aviso", aviso });
      return json(res, 200, { ok: true });
    }
    if (tipo === "refund.created" || tipo === "refund.updated" || tipo === "payment.refunded") {
      const d = ev.data || {};
      const pago = String(d.payment_id || d.payment?.id || (tipo === "payment.refunded" ? d.id : "") || "");
      const estado = String(tipo === "payment.refunded" ? "" : d.status || "").toLowerCase();
      const p = vip.pagos.get(pago);
      const dev = Number(typeof d.amount === "object" && d.amount ? d.amount.amount : d.amount);
      // no cuenta el reembolso que falló o se canceló, ni el parcial (devolvieron menos de lo que pagó)
      const noCuenta = estado === "failed" || estado === "canceled" || estado === "cancelled" || (tipo !== "payment.refunded" && p && Number.isFinite(dev) && Number.isFinite(p.monto) && dev > 0 && dev < p.monto - 0.005);
      // membresía reembolsada: pierde el acceso (salvo que también venga de Skool o tenga otro pago)
      if (pago && !noCuenta) {
        await miembros.refrescar();
        const m = miembros.lista().find((y) => y.pagos.includes(pago));
        if (m) {
          // solo el reembolso completo y ya hecho: uno pendiente puede fallar, y uno parcial (los US$ 10 del Pase VIP que se descuentan) no saca a nadie
          const pagado = m.montos?.[pago];
          const devuelto = tipo === "payment.refunded" ? Number(d.refunded_amount ?? d.amount_refunded ?? NaN) : dev;
          const parcial = Number.isFinite(devuelto) && Number.isFinite(pagado) && devuelto > 0 && devuelto < pagado - 0.005;
          const firme = tipo === "payment.refunded" || estado === "succeeded" || estado === "";
          if (firme && !parcial) { await miembros.anotar({ tipo: "baja", correo: m.correo, pago, motivo: "reembolso" }); log.info?.(`membresía: reembolso ${pago}`); }
          else log.info?.(`membresía: reembolso ${pago} que no quita el acceso (${parcial ? "parcial" : "estado " + estado})`);
        }
      }
      // si el reembolso llega antes que su pago, queda anotado y se aplica cuando el pago llegue
      await vip.anotar(pago && !noCuenta ? { tipo: "reembolso", pago, aviso } : { tipo: "aviso", aviso });
    }
    return json(res, 200, { ok: true });
  }

  // ---- zona de miembros (13-dic) ----
  const membresiaWhop = new Set(String(env.MEMBRESIA_WHOP || "").split(",").map((x) => x.trim()).filter((x) => /^(prod|plan)_[A-Za-z0-9]+$/.test(x)));
  const remitenteMiembros = String(env.MIEMBROS_REMITENTE || env.RECORDATORIO_REMITENTE || "").trim();
  const brevoMiembros = {
    apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, responder: cfg.legal?.contacto || "",
    remitente: /^[^@\s]+@[^@\s]+$/.test(remitenteMiembros) ? { email: remitenteMiembros, name: env.MIEMBROS_REMITENTE_NOMBRE || "La Komu" } : null,
  };
  // Pago en cuotas (una por mes): si la siguiente no llega, se corta el acceso. Los días se cuentan desde el último pago:
  // MEMBRESIA_CUOTA_DIAS (31) + MEMBRESIA_GRACIA_DIAS (5, por si Whop reintenta el cobro o el aviso se demora).
  const planCuotas = new Map();
  for (const pl of cfg.oferta?.planes || []) { const c = cobroOferta(env, pl.id), n = Math.floor(Number(pl.cuotas) || 1); if (c?.plan && n > 1) planCuotas.set(c.plan, n); }
  const cuotasDe = (plan) => planCuotas.get(plan) || 1;
  const numDias = (v, def) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && String(v ?? "").trim() !== "" ? n : def; };
  const cuotaMs = (numDias(env.MEMBRESIA_CUOTA_DIAS, 31) + numDias(env.MEMBRESIA_GRACIA_DIAS, 5)) * 86400000;
  async function revisarCuotas() {
    if (!planCuotas.size) return 0;
    await miembros.refrescar();
    const vencidas = miembros.cuotasVencidas(cuotasDe, cuotaMs);
    for (const v of vencidas) {
      await miembros.anotar({ tipo: "baja", correo: v.correo, motivo: "cuota" });
      log.warn?.(`membresía: se cortó el acceso de un miembro por cuota vencida (pagó ${v.pagadas} de ${v.total}); vuelve solo cuando pague la siguiente`);
    }
    return vencidas.length;
  }
  await revisarCuotas().catch((e) => log.warn?.("membresía: no se pudieron revisar las cuotas: " + e.message));
  const relojCuotas = setInterval(() => { revisarCuotas().catch((e) => log.warn?.("membresía: no se pudieron revisar las cuotas: " + e.message)); }, 3600 * 1000);
  relojCuotas.unref?.();
  if (membresiaWhop.size && !brevoMiembros.remitente) log.warn?.("Miembros: falta MIEMBROS_REMITENTE (o RECORDATORIO_REMITENTE): nadie recibe el link para entrar");
  const sitioMiembros = () => (env.SITE_URL || "http://localhost:" + (process.env.PORT || 3000)).replace(/\/+$/, "");
  // el link que entra directo (sin contraseña): solo lo da el panel, para una demostración o para ayudar a alguien que no puede entrar
  const linkEntrada = (correo, minutos) => `${sitioMiembros()}/miembros/entrar/?t=${miembros.enlace(correo, minutos)}`;
  // el link del correo: abre la zona de miembros en «crea tu contraseña»
  const linkClave = (correo, minutos) => `${sitioMiembros()}/miembros/?crear=${miembros.enlaceClave(correo, minutos)}`;
  // ---- la oferta del bootcamp: 50 cupos a US$ 300 (reunión con Rodrigo, 2026-12-09) ----
  const ofertaCfg = cfg.oferta || {};
  const ofertaActiva = Boolean(ofertaCfg.mostrar);
  const ofertaPlanes = planesOferta(cfg, env);
  const ofertaCobro = ofertaPlanes.some((p) => p.cobro);
  const ofertaHoras = horasOferta(cfg, env);
  const ofertaCupos = Math.max(1, Math.floor(Number(ofertaCfg.cupos) || 50));
  if (ofertaActiva && !ofertaCobro) log.warn?.("Oferta: falta el cobro (MEMBRESIA_LINK, o un plan_… en MEMBRESIA_WHOP; para las cuotas, MEMBRESIA_LINK_2 y MEMBRESIA_LINK_3): el botón de /unete/ no lleva a ningún pago");
  if (ofertaActiva && ofertaCobro && !membresiaWhop.size) log.warn?.("Oferta: se vende, pero falta MEMBRESIA_WHOP: quien pague NO entra solo a la zona de miembros ni cuenta como cupo");
  // oferta.quedanMaximo (16-dic, Rodrigo): tope de cupos que se muestran disponibles, pase lo que pase con Dokploy; si las ventas bajan más, manda la cuenta real
  const ofertaTopeCrudo = String(env.OFERTA_QUEDAN_MAXIMO ?? "").trim() !== "" ? String(env.OFERTA_QUEDAN_MAXIMO).trim() : String(ofertaCfg.quedanMaximo ?? "").trim();
  const ofertaTope = /^\d+$/.test(ofertaTopeCrudo) ? Number(ofertaTopeCrudo) : Infinity; // OFERTA_QUEDAN_MAXIMO (Dokploy) manda; "no" = sin tope
  const ofertaResumen = () => { const quedan = Math.min(ofertaTope, Math.max(0, ofertaCupos - cuposTomados(miembros.lista(), env, ofertaCfg.cuposFuera, reloj()))); const tomados = ofertaCupos - quedan; return { cupos: ofertaCupos, tomados, quedan, estado: ofertaActiva ? estadoOferta(ofertaHoras, reloj()) : "antes" }; };
  /** Cuántos cupos quedan. Solo números: nunca sale quién compró. */
  function cuposOferta(req, res) {
    if (!ofertaActiva) return json(res, 404, { ok: false });
    return json(res, 200, { ok: true, ...ofertaResumen() });
  }
  /** El botón de /unete/: a dónde ir a pagar. Con WHOP_API_KEY el pago vuelve a /unete/listo/; sin ella, el link fijo (su vuelta se pone en Whop). */
  async function pagoOferta(req, res) {
    const origen = req.headers.origin;
    if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false });
    if (!ofertaActiva) { req.resume(); return json(res, 404, { ok: false }); }
    const estado = estadoOferta(ofertaHoras, reloj());
    if (estado !== "abierta") { req.resume(); return json(res, 410, { ok: false, estado, error: estado === "antes" ? "La oferta todavía no abre" : "La oferta ya cerró" }); }
    if (!pasaLimite(ipDe(req), "oferta")) { req.resume(); return json(res, 429, { ok: false }); }
    let body;
    try { body = JSON.parse((await leerCuerpo(req, 2048)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
    // el plan elegido (1 pago, 2 cuotas, 3 cuotas); sin plan, el primero
    const elegido = String(body?.plan || "");
    const plan = elegido ? ofertaPlanes.find((x) => x.id === elegido) : ofertaPlanes[0];
    if (!plan) return json(res, 404, { ok: false, error: "Ese plan de pago no existe" });
    if (!plan.cobro) return json(res, 503, { ok: false, error: "El pago todavía no está listo" });
    const sitio = (env.SITE_URL || `http://${req.headers.host}`).replace(/\/+$/, "");
    const url = plan.cobro.plan ? await crearCheckout({ plan: plan.cobro.plan, correo: "", kasa: "", volver: `${sitio}/unete/listo/` }, whop, opciones.fetchImpl) : null;
    // plan: el plan_… de Whop, para montar el cobro dentro de la página; url queda como plan B (y para OFERTA_PAGO_EMBEBIDO=no)
    return json(res, 200, { ok: true, url: url || plan.cobro.link, ...(pagoEmbebido && plan.cobro.plan ? { plan: plan.cobro.plan } : {}) });
  }
  const BIENVENIDA_MIN = 7 * 1440; // el link del correo de bienvenida vale 7 días; el que se pide en la página, 30 minutos
  const pedidosEnlace = new Map(); // correo → última vez que se pidió (un correo por minuto)
  /** El correo con el botón «Crear mi contraseña». `vuelve`: pagó la cuota que debía; si ya tiene contraseña, el botón solo lo lleva a entrar. */
  // MIEMBROS_ACCESO_PRONTO=1: se vende, pero la zona de miembros se abre después (15-dic, pedido de Hugo: el acceso se da la otra semana).
  // Quien paga recibe una confirmación sin link y la página de venta no promete entrar al toque. Los correos que manda el equipo desde el panel
  // («Reenviar correo», «Link») siguen llevando el acceso: con eso se abre a cada comprador cuando toque. Para abrir: quitar la variable y Deploy.
  const accesoPronto = /^(1|si|sí|true)$/i.test(String(env.MIEMBROS_ACCESO_PRONTO || "").trim());
  async function enviarConfirmacion(m) {
    if (!brevoMiembros.remitente || !brevoMiembros.apiKey) {
      if (!produccion) log.info?.(`[modo prueba] confirmación de compra para ${m.correo} (sin link: la zona de miembros abre después)`);
      return "no";
    }
    const r = await mandarConfirmacion({ correo: m.correo, nombre: m.nombre }, cfg.oferta?.pronto?.correo, brevoMiembros, opciones.fetchImpl);
    return r === "reintentar" ? mandarConfirmacion({ correo: m.correo, nombre: m.nombre }, cfg.oferta?.pronto?.correo, brevoMiembros, opciones.fetchImpl) : r;
  }
  async function enviarAcceso(m, bienvenida, vuelve = false) {
    const minutos = bienvenida || vuelve ? BIENVENIDA_MIN : 30;
    const tiene = miembros.tieneClave(m.correo);
    const link = vuelve && tiene ? `${sitioMiembros()}/miembros/` : linkClave(m.correo, minutos);
    if (!brevoMiembros.remitente || !brevoMiembros.apiKey) {
      if (!produccion) log.info?.(`[modo prueba] link para crear la contraseña de ${m.correo}: ${link}`);
      return "no";
    }
    return mandarAcceso({ correo: m.correo, nombre: m.nombre, link, bienvenida, minutos, tiene, vuelve }, brevoMiembros, opciones.fetchImpl);
  }
  // Contraseña equivocada: a los 8 intentos seguidos con el mismo correo se bloquea 15 minutos (se limpia al entrar bien o al crear una contraseña nueva).
  const CLAVE_INTENTOS = 8, CLAVE_BLOQUEO_MS = 15 * 60000;
  const fallosClave = new Map(); // correo → { n, hasta }
  const claveBloqueada = (correo) => { const f = fallosClave.get(correo); if (!f) return false; if (f.hasta < reloj()) { fallosClave.delete(correo); return false; } return f.n >= CLAVE_INTENTOS; };
  const falloClave = (correo) => { const f = fallosClave.get(correo) || { n: 0, hasta: 0 }; f.n++; f.hasta = reloj() + CLAVE_BLOQUEO_MS; fallosClave.set(correo, f); if (fallosClave.size > 20000) fallosClave.clear(); };
  const miembroDe = (req) => miembros.verificar(cookieSesion(req), "sesion");
  const cookie = (valor, maxAge) => `lk_m=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${produccion ? "; Secure" : ""}`;

  /** Un archivo del volumen con Range (los videos), solo para quien tiene sesión y el nivel del curso. */
  async function servirDisco(req, res, ruta, tipo) {
    let st;
    try { st = await fsp.stat(ruta); } catch { return json(res, 404, { ok: false }); }
    if (!st.isFile()) return json(res, 404, { ok: false });
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const h = { ...cabeceras, "content-type": tipo, "cache-control": "private, max-age=3600", etag, "accept-ranges": "bytes", "x-robots-tag": "noindex", "content-disposition": "inline" };
    const inm = String(req.headers["if-none-match"] || "");
    if (inm && inm.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) { res.writeHead(304, h); return res.end(); }
    const rango = rangoPedido(req, { etag, buf: { length: st.size } });
    if (rango === "invalido") { res.writeHead(416, { ...h, "content-range": `bytes */${st.size}`, "content-length": 0 }); return res.end(); }
    const ini = rango ? rango.ini : 0, fin = rango ? rango.fin : st.size - 1;
    res.writeHead(rango ? 206 : 200, { ...h, ...(rango ? { "content-range": `bytes ${ini}-${fin}/${st.size}` } : {}), "content-length": st.size ? fin - ini + 1 : 0 });
    if (req.method === "HEAD" || !st.size) return res.end();
    res.setTimeout(600000, () => res.destroy()); // 10 min sin que el navegador lea: se suelta (al reanudar pide el pedazo que le falta)
    await new Promise((ok) => {
      const s = fs.createReadStream(ruta, { start: ini, end: fin });
      s.on("error", () => { res.destroy(); ok(); });
      res.on("close", () => { s.destroy(); ok(); });
      s.pipe(res);
    });
  }

  // Tope de clases marcadas como vistas (cada una da puntos) y de acciones del juego por minuto, por persona.
  const VISTAS_HORA = Number(env.MIEMBROS_VISTAS_HORA) || 30, VISTAS_DIA = Number(env.MIEMBROS_VISTAS_DIA) || 80;
  const ritmoJuego = new Map(); // correo → { t, n }
  function pasaJuego(correo) {
    const ahora = reloj(), r = ritmoJuego.get(correo);
    if (!r || ahora - r.t > 60000) { if (ritmoJuego.size > 5000) ritmoJuego.clear(); ritmoJuego.set(correo, { t: ahora, n: 1 }); return true; }
    return ++r.n <= 60;
  }

  /** La kasa que Pablo le puso en el bootcamp (atributo CASA de Brevo), para proponérsela en la bienvenida. "" si no tiene. */
  const kasaBootcamp = new Map(); // correo → { kasa, t }
  async function kasaDelBootcamp(correo) {
    const ya = kasaBootcamp.get(correo);
    if (ya && reloj() - ya.t < 6 * 3600000) return ya.kasa;
    if (!cola.brevo.apiKey) return "";
    let kasa = "";
    try {
      const r = await (opciones.fetchImpl || fetch)(String(cola.brevo.apiUrl).replace(/\/$/, "") + "/contacts/" + encodeURIComponent(correo), { headers: { "api-key": cola.brevo.apiKey, accept: "application/json" }, signal: AbortSignal.timeout(2500) });
      if (r.status === 200) { const k = String((await r.json())?.attributes?.CASA || "").trim().toLowerCase(); if (KASAS.includes(k)) kasa = k; }
      else if (r.status !== 404) return ""; // falla pasajera: no se guarda, se pregunta de nuevo la próxima vez
    } catch { return ""; }
    if (kasaBootcamp.size > 5000) kasaBootcamp.clear();
    kasaBootcamp.set(correo, { kasa, t: reloj() });
    return kasa;
  }

  /** Lo que la página de miembros muestra además de los cursos: agenda de la semana, beneficios y links (con sesión). */
  // Pablo se activa a mano (16-dic, pedido de Rodrigo): el botón abre el WhatsApp del equipo con «quiero activar a Pablo» y el correo del miembro.
  // El número: MIEMBROS_PABLO_WHATSAPP o, si no está, el de la página de venta. Con MIEMBROS_PABLO_WHATSAPP=no vuelve el link de siempre.
  const pabloWa = String(env.MIEMBROS_PABLO_WHATSAPP || "").trim() ? String(env.MIEMBROS_PABLO_WHATSAPP).replace(/\D/g, "") : String(env.OFERTA_WHATSAPP || "").replace(/\D/g, "");
  const pabloMensaje = String((cfg.miembros?.beneficios || []).find((b) => b.id === "pablo")?.whatsapp || "");
  const linkPablo = (m) => pabloWa.length >= 8 && pabloMensaje
    ? `https://wa.me/${pabloWa}?text=${encodeURIComponent(pabloMensaje.replaceAll("{correo}", m?.correo || ""))}`
    : /^https:\/\//.test(env.MIEMBROS_LINK_PABLO || "") ? env.MIEMBROS_LINK_PABLO : "https://usapablo.com";
  const clubMiembros = (m) => ({
    ...(cfg.miembros || {}),
    links: {
      whatsapp: /^https:\/\//.test(env.MIEMBROS_LINK_WHATSAPP || "") ? env.MIEMBROS_LINK_WHATSAPP : "",
      llamada: /^https:\/\//.test(env.MIEMBROS_LINK_LLAMADA || "") ? env.MIEMBROS_LINK_LLAMADA : "",
      pablo: linkPablo(m),
    },
  });

  /** Los ids de los puntos del checklist de una kasa (config › miembros.retoKasa). */
  const idsReto = (kasa) => ((cfg.miembros?.retoKasa || {})[kasa]?.secciones || []).flatMap((s) => (s.items || []).map((i) => String(i.id)));

  async function rutaMiembros(req, res, p, url) {
    await miembros.refrescar();
    // el link corto (/m/abc…): lo mismo que el del correo, pero aguanta que lo copien, lo peguen en WhatsApp o lo dicten
    const corto = p.match(/^\/m\/([A-Za-z0-9]{1,40})\/?$/);
    if (corto) {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
      const m = miembros.porCodigo(corto[1]);
      if (!m) { res.writeHead(302, { location: "/miembros/?enlace=vencido", "cache-control": "no-store", "referrer-policy": "no-referrer" }); return res.end(); }
      res.writeHead(302, { location: "/miembros/", "set-cookie": cookie(miembros.sesion(m.correo), 60 * 86400), "cache-control": "no-store", "referrer-policy": "no-referrer" });
      res.end();
      if (req.method === "GET") miembros.anotar({ tipo: "entro", correo: m.correo }).catch(() => {});
      return;
    }
    // el link del correo: deja la cookie y manda a la zona de miembros
    if (/^\/miembros\/entrar\/?$/.test(p)) {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
      const m = miembros.verificar(url.searchParams.get("t"), "enlace");
      if (!m) { res.writeHead(302, { location: "/miembros/?enlace=vencido", "cache-control": "no-store", "referrer-policy": "no-referrer" }); return res.end(); }
      res.writeHead(302, { location: "/miembros/", "set-cookie": cookie(miembros.sesion(m.correo), 60 * 86400), "cache-control": "no-store", "referrer-policy": "no-referrer" });
      res.end();
      if (req.method === "GET") miembros.anotar({ tipo: "entro", correo: m.correo }).catch(() => {});
      return;
    }
    if (p.startsWith("/miembros/archivo/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
      let nombre = "";
      try { nombre = decodeURIComponent(p.slice("/miembros/archivo/".length)); } catch {}
      const m = miembroDe(req);
      if (!m) return json(res, 401, { ok: false });
      const nivel = miembros.nivelDe(nombre);
      if (!archivoValido(nombre) || !nivel) return json(res, 404, { ok: false });
      if (!miembros.puedeVer(m, nivel)) return json(res, 403, { ok: false });
      return servirDisco(req, res, miembros.rutaArchivo(nombre), TIPOS[path.extname(nombre).toLowerCase()] || "application/octet-stream");
    }
    if (p === "/api/miembros/entrar" || p === "/api/miembros/clave") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      const origen = req.headers.origin;
      if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false });
      if (!pasaLimite(ipDe(req), "miembros")) return json(res, 429, { ok: false, error: "Espera un minuto y vuelve a intentar" });
      let body;
      try { body = JSON.parse((await leerCuerpo(req, 2048)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
      const dentro = (m) => {
        res.writeHead(200, { ...cabeceras, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": cookie(miembros.sesion(m.correo), 60 * 86400) });
        res.end('{"ok":true,"paso":"dentro"}');
        miembros.anotar({ tipo: "entro", correo: m.correo }).catch(() => {});
      };
      // ---- crear (o cambiar) la contraseña con el link que llegó al correo ----
      if (p === "/api/miembros/clave") {
        const m = miembros.verificar(body?.t, "clave");
        if (!m) return json(res, 410, { ok: false, error: "Ese link ya venció o ya se usó. Pide uno nuevo con tu correo" });
        // sin contraseña en el pedido: la página solo pregunta si el link sirve y de quién es
        if (body.clave === undefined) return json(res, 200, { ok: true, correo: m.correo, tiene: miembros.tieneClave(m.correo) });
        const mala = claveMala(body.clave);
        if (mala) return json(res, 400, { ok: false, error: mala });
        if (!(await miembros.ponerClave(m.correo, body.clave))) return json(res, 410, { ok: false, error: "Ese link ya venció. Pide uno nuevo con tu correo" });
        fallosClave.delete(m.correo);
        return dentro(m);
      }
      const correo = normCorreo(body?.correo);
      if (!correo) return json(res, 400, { ok: false, error: "Escribe tu correo completo" });
      // ---- entrar con correo y contraseña ----
      if (body.clave !== undefined) {
        if (claveBloqueada(correo)) return json(res, 429, { ok: false, error: "Demasiados intentos. Espera 15 minutos o toca «Olvidé mi contraseña»" });
        if (typeof body.clave !== "string" || body.clave.length > 200 || !(await miembros.claveOk(correo, body.clave))) {
          falloClave(correo);
          return json(res, 401, { ok: false, error: "El correo o la contraseña no coinciden" });
        }
        fallosClave.delete(correo);
        return dentro(miembros.get(correo));
      }
      // ---- solo el correo: si ya tiene contraseña, se le pide; si no (o si la olvidó), le llega el correo para crearla ----
      const m = miembros.get(correo);
      if (m && miembros.tieneClave(correo) && !body.olvide) return json(res, 200, { ok: true, paso: "clave" });
      const ahora = reloj();
      // la misma respuesta para un miembro sin contraseña y para quien no es miembro: no se dice cuál de los dos es
      if ((pedidosEnlace.get(correo) || 0) > ahora - 60000) return json(res, 200, { ok: true, paso: "correo" });
      pedidosEnlace.set(correo, ahora);
      if (pedidosEnlace.size > 20000) pedidosEnlace.clear();
      // el correo sale después de contestar: ni el tiempo de respuesta ni un fallo de Brevo dicen quién es miembro
      if (m) enviarAcceso(m, false).then(async (r) => {
        if (r !== "reintentar") return;
        await new Promise((ok) => setTimeout(ok, opciones.sinWorker ? 0 : 4000));
        if ((await enviarAcceso(m, false)) === "reintentar") { pedidosEnlace.delete(correo); log.warn?.("miembros: no salió el correo para crear la contraseña (Brevo no responde)"); }
      }).catch((e) => log.warn?.("miembros: correo para crear la contraseña: " + e.message));
      return json(res, 200, { ok: true, paso: "correo" });
    }
    if (p === "/api/miembros/salir") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      req.resume();
      const m = miembroDe(req);
      if (m) await miembros.anotar({ tipo: "salir", correo: m.correo }); // esa cookie deja de valer en el servidor, no solo en este navegador
      res.writeHead(200, { ...cabeceras, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": cookie("", 0) });
      return res.end('{"ok":true}');
    }
    if (p === "/api/miembros/yo" || p === "/api/miembros/cursos") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      const m = miembroDe(req);
      if (!m) return json(res, 401, { ok: false });
      await juego.refrescar();
      await juego.entrarHoy(m.correo);
      const yo = { nombre: m.nombre, correo: m.correo, nivel: m.nivel, desde: m.desde };
      if (p === "/api/miembros/yo") return json(res, 200, { ok: true, yo, juego: juego.estado(m.correo) });
      return jsonGzip(req, res, 200, { ok: true, yo, juego: juego.estado(m.correo), rangos: RANGOS, club: clubMiembros(m), cursos: miembros.vistaPara(m) });
    }
    if (p === "/api/miembros/kasa") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      const m = miembroDe(req);
      if (!m) return json(res, 401, { ok: false });
      return json(res, 200, { ok: true, kasa: await kasaDelBootcamp(m.correo) });
    }
    if (p === "/api/miembros/juego") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      const origen = req.headers.origin;
      if (origen && origenPermitido && produccion && origen !== origenPermitido) return json(res, 403, { ok: false });
      const m = miembroDe(req);
      if (!m) { req.resume(); return json(res, 401, { ok: false }); }
      let b;
      try { b = JSON.parse((await leerCuerpo(req, 2048)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
      if (!pasaJuego(m.correo)) return json(res, 429, { ok: false, error: "Vas muy rápido. Espera un minuto" });
      await juego.refrescar();
      const antes = juego.estado(m.correo);
      const accion = String(b?.accion || "");
      if (accion === "vista") {
        const curso = miembros.catalogo.cursos.find((c) => c.id === b.curso);
        const lec = curso?.secciones?.flatMap((s) => s.lecciones).find((l) => l.id === b.leccion);
        if (!curso || !lec) return json(res, 404, { ok: false });
        if (!miembros.puedeVer(m, curso.nivel)) return json(res, 403, { ok: false });
        if (!antes.vistas.includes(lec.id)) {
          // una clase cuyo video todavía no está no se puede haber visto; y hay un tope, para que el ranking no se gane a puro clic
          if (lec.video && !miembros.existe(lec.video)) return json(res, 409, { ok: false, error: "Esta clase todavía no tiene su video" });
          const ahora = reloj();
          if (juego.vistasDesde(m.correo, ahora - 3600000) >= VISTAS_HORA || juego.vistasDesde(m.correo, ahora - 86400000) >= VISTAS_DIA) return json(res, 429, { ok: false, error: "Ya marcaste muchas clases por ahora. Sigue en un rato: los puntos no se van" });
        }
        // una clase con video cuenta al 70 % de verla (como mucho a 2x): adelantarla no sirve, porque se mide el tiempo desde que le dio play
        if (!antes.vistas.includes(lec.id) && lec.video) {
          const falta = juego.faltaVer(m.correo, lec.id, Number(lec.seg) || 0);
          if (falta > 0) return json(res, 425, { ok: false, falta, error: "Todavía te falta ver esta clase" });
        }
        await juego.vista(m.correo, curso, String(b.leccion));
      } else if (accion === "viendo") {
        // le dio play: desde aquí corre el tiempo de esa clase
        const curso = miembros.catalogo.cursos.find((c) => c.id === b.curso);
        const lec = curso?.secciones?.flatMap((s) => s.lecciones).find((l) => l.id === b.leccion);
        if (!curso || !lec) return json(res, 404, { ok: false });
        if (!miembros.puedeVer(m, curso.nivel)) return json(res, 403, { ok: false });
        await juego.empezo(m.correo, lec.id);
        return json(res, 200, { ok: true, juego: antes, ganados: 0, subio: null });
      } else if (accion === "paso") {
        // un punto del checklist de su kasa
        const kasa = antes.perfil?.kasa;
        const ids = idsReto(kasa);
        const id = String(b.id || "");
        if (!kasa || !ids.includes(id)) return json(res, 404, { ok: false });
        await juego.paso(m.correo, kasa, id, b.hecho !== false, ids);
      } else if (accion === "mision") {
        // solo las que marca la persona (las «auto» se cumplen solas)
        const id = String(b.id || "");
        if (!["whatsapp", "pablo", "llamada"].includes(id)) return json(res, 400, { ok: false });
        await juego.mision(m.correo, id);
      } else if (accion === "perfil") {
        if (!KASAS.includes(b.kasa)) return json(res, 400, { ok: false, error: "Elige una kasa" });
        await juego.perfil(m.correo, b.kasa, b.meta);
      } else if (accion === "nombre") {
        // el nombre con el que sale en el ranking: letras, espacios y poco más
        const nombre = String(b.nombre || "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);
        if (nombre.length < 2) return json(res, 400, { ok: false, error: "Escribe tu nombre" });
        if (nombre !== m.nombre) await miembros.anotar({ tipo: "nombre", correo: m.correo, nombre });
        return json(res, 200, { ok: true, juego: antes, ganados: 0, subio: null, nombre });
      } else return json(res, 400, { ok: false });
      const despues = juego.estado(m.correo);
      return json(res, 200, { ok: true, juego: despues, ganados: despues.pts - antes.pts, subio: despues.rango.n > antes.rango.n ? despues.rango : null });
    }
    if (p === "/api/miembros/ranking") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      const m = miembroDe(req);
      if (!m) return json(res, 401, { ok: false });
      await juego.refrescar();
      const cual = url.searchParams.get("cual") === "siempre" ? "siempre" : "mes";
      const filas = juego.ranking((c) => { const x = miembros.get(c); return x ? { nombre: nombreCorto(x.nombre, c) } : null; }, cual);
      const limpia = (f) => ({ pos: f.pos, nombre: f.nombre, pts: f.pts, rango: f.rango, kasa: f.kasa, yo: f.correo === m.correo });
      const yo = filas.find((f) => f.correo === m.correo);
      const nombreDe = (c) => { const x = miembros.get(c); return x ? { nombre: nombreCorto(x.nombre, c) } : null; };
      // por kasas: cuál va primera y el top 10 de cada una; de la suya, además, su propio puesto aunque no esté entre los 10
      const kasas = juego.porKasa(nombreDe, cual).map((k) => { const mio = k.todas.find((f) => f.correo === m.correo); return { kasa: k.kasa, puesto: k.puesto, pts: k.pts, miembros: k.miembros, top: k.top.map(limpia), yo: mio ? limpia(mio) : null }; });
      return json(res, 200, { ok: true, cual, top: filas.slice(0, 10).map(limpia), yo: yo ? limpia(yo) : null, total: filas.length, kasas });
    }
    return json(res, 404, { ok: false });
  }

  const subiendo = new Set(); // archivos con una parte llegando ahora mismo
  async function adminMiembros(req, res, p, url) {
    { const a = autorizado(req); if (a !== true) { req.resume(); return rechazoAdmin(res, a); } }
    await miembros.refrescar();
    await juego.refrescar();
    const ficha = (m) => { const j = juego.estado(m.correo); return { correo: m.correo, nombre: m.nombre, nivel: m.nivel, origen: m.origen, activo: m.activo, baja: m.activo ? "" : m.baja || "", cuotas: miembros.cuotas(m, cuotasDe, cuotaMs), desde: m.desde, ultimoAcceso: m.ultimoAcceso, clave: miembros.claves.has(m.correo), pts: j.pts, rango: j.rango.n, racha: j.racha, vistas: j.vistas.length }; };
    if (p === "/api/admin/miembros") {
      if (req.method === "GET") {
        const a = await miembros.archivos();
        return jsonGzip(req, res, 200, { ok: true, miembros: miembros.lista().map(ficha), conteo: miembros.contar(), oferta: ofertaActiva ? ofertaResumen() : null, accesoPronto, cursos: miembros.catalogo.cursos.length, archivos: a.archivos.length, faltan: a.faltan.length, correoActivo: Boolean(brevoMiembros.remitente && brevoMiembros.apiKey), whop: membresiaWhop.size > 0 });
      }
      if (req.method !== "POST") return json(res, 405, { ok: false });
      let b;
      try { b = JSON.parse((await leerCuerpo(req, 2 * 1024 * 1024)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
      const accion = String(b?.accion || "");
      if (accion === "importar") {
        // la lista de Skool (u otra): correo, nombre, nivel. No manda correos: eso va aparte, con el ok de Hugo.
        let nuevos = 0, ya = 0, malos = 0, bajas = 0;
        for (const x of Array.isArray(b.lista) ? b.lista.slice(0, 20000) : []) {
          const correo = normCorreo(x?.correo);
          if (!correo) { malos++; continue; }
          // a quien se dio de baja (a mano o por un reembolso) una lista vieja no lo vuelve a meter: eso solo con «alta» desde el panel
          if (miembros.mapa.get(correo) && !miembros.get(correo)) { bajas++; continue; }
          if (miembros.get(correo)) ya++; else nuevos++;
          await miembros.anotar({ tipo: "alta", correo, nombre: String(x.nombre || "").slice(0, 120), nivel: nivelValido(x.nivel), origen: String(x.origen || "import").replace(/[^a-z0-9-]/gi, "").slice(0, 20) || "import" });
          // el nivel que ya tenía en Skool (puntos y nivel del ranking de allá)
          if (x.skoolNivel || x.skoolPts) await juego.sembrar(correo, x.skoolPts, x.skoolNivel);
        }
        return json(res, 200, { ok: true, nuevos, ya, malos, bajas, conteo: miembros.contar() });
      }
      const correo = normCorreo(b?.correo);
      if (!correo) return json(res, 400, { ok: false, error: "Falta un correo válido" });
      if (accion === "alta") {
        // «venta»: una venta de la oferta cerrada fuera de la web (cuotas por WhatsApp): cuenta como cupo tomado en /unete/
        await miembros.anotar({ tipo: "alta", correo, nombre: String(b.nombre || "").slice(0, 120), nivel: nivelValido(b.nivel), origen: b.venta ? "venta" : "admin" });
        if (b.nivel && NIVELES[b.nivel]) await miembros.anotar({ tipo: "nivel", correo, nivel: b.nivel }); // desde el panel el nivel se puede bajar
        const enviado = b.enviar ? await enviarAcceso(miembros.get(correo), true) : null;
        return json(res, 200, { ok: true, miembro: ficha(miembros.get(correo)), enviado });
      }
      const m = miembros.get(correo);
      if (!m) return json(res, 404, { ok: false, error: "Ese correo no es miembro (o está dado de baja)" });
      if (accion === "baja") { await miembros.anotar({ tipo: "baja", correo, motivo: "admin" }); return json(res, 200, { ok: true }); }
      if (accion === "nivel") { await miembros.anotar({ tipo: "nivel", correo, nivel: nivelValido(b.nivel) }); return json(res, 200, { ok: true, miembro: ficha(miembros.get(correo)) }); }
      if (accion === "enviar") return json(res, 200, { ok: true, enviado: await enviarAcceso(m, true) });
      // puntos a mano: asistió a una clase en vivo, ganó un reto, etc.
      if (accion === "puntos") {
        const pts = Math.round(Number(b.pts));
        if (!Number.isFinite(pts) || !pts || Math.abs(pts) > 1000) return json(res, 400, { ok: false, error: "Puntos entre -1000 y 1000" });
        await juego.anotar({ tipo: "puntos", correo, pts, motivo: String(b.motivo || "Puntos del equipo").slice(0, 120) });
        return json(res, 200, { ok: true, miembro: ficha(m) });
      }
      // un link para mandárselo por WhatsApp a quien no le llega el correo
      if (accion === "enlace") {
        const minutos = Math.min(30, Math.max(1, Number(b.dias) || 7)) * 1440;
        // «corto»: además, un link de pocas letras para pasarlo por WhatsApp (el largo se corta al copiarlo)
        // «crear»: el mismo botón del correo («Crear mi contraseña»), para mandárselo por WhatsApp a quien no le llega el correo
        return json(res, 200, { ok: true, link: linkEntrada(correo, minutos), crear: linkClave(correo, minutos), ...(b.corto ? { corto: `${sitioMiembros()}/m/${await miembros.codigo(correo, minutos)}` } : {}) });
      }
      return json(res, 400, { ok: false, error: "acción desconocida" });
    }
    if (p === "/api/admin/miembros/cursos") {
      if (req.method === "GET") return jsonGzip(req, res, 200, { ok: true, ...miembros.crudo });
      if (req.method !== "PUT") return json(res, 405, { ok: false });
      let b;
      try { b = JSON.parse(await leerCuerpo(req, 8 * 1024 * 1024)); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false, error: "no es JSON" }); }
      try { const cat = await miembros.guardarCursos(b); const a = await miembros.archivos(); return json(res, 200, { ok: true, cursos: cat.cursos.length, faltan: a.faltan }); }
      catch (e) { return json(res, 400, { ok: false, error: e.message }); }
    }
    if (p === "/api/admin/miembros/archivos") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      return json(res, 200, { ok: true, ...(await miembros.archivos()) });
    }
    if (p.startsWith("/api/admin/miembros/archivo/")) {
      let nombre = "";
      try { nombre = decodeURIComponent(p.slice("/api/admin/miembros/archivo/".length)); } catch {}
      const ruta = miembros.rutaArchivo(nombre);
      if (!ruta) { req.resume(); return json(res, 400, { ok: false, error: "nombre de archivo inválido (letras, números, . _ - y una extensión de video, imagen, pdf o audio)" }); }
      if (req.method === "DELETE") { await fsp.rm(ruta, { force: true }); return json(res, 200, { ok: true }); }
      if (req.method !== "PUT") { req.resume(); return json(res, 405, { ok: false }); }
      const max = (Number(env.MIEMBROS_MAX_MB) || 4096) * 1024 * 1024;
      // Por partes (14-dic): ?desde=<byte>&total=<bytes>. Cada parte se agrega a <nombre>.subiendo y al completar «total» se renombra.
      // Así un video de 1 GB no depende de una sola petición larga (el proxy corta las que pasan de ~60 s) y se retoma donde quedó.
      if (url.searchParams.has("desde")) {
        const desde = Number(url.searchParams.get("desde")), total = Number(url.searchParams.get("total"));
        if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(total) || desde < 0 || total <= 0 || desde >= total) { req.resume(); return json(res, 400, { ok: false, error: "desde y total tienen que ser bytes" }); }
        if (total > max) { req.resume(); return json(res, 413, { ok: false, error: "archivo demasiado grande (MIEMBROS_MAX_MB)" }); }
        const parcial = ruta + ".subiendo";
        // una subida a la vez por archivo: dos partes juntas se pisaban y el video quedaba roto
        if (subiendo.has(nombre)) { req.resume(); return json(res, 409, { ok: false, ocupado: true, error: "ese archivo ya se está subiendo" }); }
        subiendo.add(nombre);
        try {
          const tiene = desde === 0 ? 0 : await fsp.stat(parcial).then((x) => x.size, () => 0);
          if (tiene !== desde) { req.resume(); return json(res, 409, { ok: false, tiene }); }
          let n = 0, sobra = false;
          await new Promise((ok, mal) => {
            const out = fs.createWriteStream(parcial, desde === 0 ? { flags: "w" } : { flags: "r+", start: desde });
            const corta = (e) => { out.destroy(); mal(e instanceof Error ? e : new Error("se cortó la subida")); }; // sin esto el archivo quedaba abierto para siempre
            req.on("data", (c) => { n += c.length; if (desde + n > total) { sobra = true; req.unpipe(out); out.destroy(); req.resume(); ok(); } });
            req.on("error", corta); req.on("aborted", corta); out.on("error", mal); out.on("finish", ok);
            req.pipe(out);
          });
          if (sobra) { await fsp.rm(parcial, { force: true }); return json(res, 400, { ok: false, error: "la parte pasa del total" }); }
          const ahora = desde + n;
          if (ahora < total) return json(res, 200, { ok: true, nombre, tiene: ahora, total });
          await fsp.rename(parcial, ruta);
          return json(res, 200, { ok: true, nombre, bytes: total, completo: true, usado: Boolean(miembros.nivelDe(nombre)) });
        } finally { subiendo.delete(nombre); }
      }
      // se escribe a un temporal y se renombra al final: un video a medio subir nunca se sirve
      const tmp = ruta + ".subiendo-" + crypto.randomBytes(4).toString("hex");
      let n = 0, demasiado = false;
      try {
        await new Promise((ok, mal) => {
          const out = fs.createWriteStream(tmp);
          const corta = (e) => { out.destroy(); mal(e instanceof Error ? e : new Error("se cortó la subida")); };
          req.on("data", (c) => { n += c.length; if (n > max) { demasiado = true; req.unpipe(out); out.destroy(); req.resume(); ok(); } });
          req.on("error", corta); req.on("aborted", corta); out.on("error", mal); out.on("finish", ok);
          req.pipe(out);
        });
        if (demasiado) { await fsp.rm(tmp, { force: true }); cortar(req, res); return json(res, 413, { ok: false, error: "archivo demasiado grande (MIEMBROS_MAX_MB)" }); }
        await fsp.rename(tmp, ruta);
      } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
      return json(res, 200, { ok: true, nombre, bytes: n, usado: Boolean(miembros.nivelDe(nombre)) });
    }
    req.resume();
    return json(res, 404, { ok: false });
  }

  // Cada casa llena primero su grupo 1 y después el 2 (12-dic, Rodrigo); el mismo correo siempre cae en el mismo (también después de un reinicio: ver grupos.mjs).
  function grupoDe(correo, casa) {
    const bolsa = casa && porCasa[casa]?.propios ? casa : "_general";
    const n = bolsa === "_general" ? gruposWhatsappGenerales : porCasa[casa].grupos.length;
    return reparto.asignar(bolsa, correo, n);
  }

  /** A qué grupo de WhatsApp manda /grupo/<kasa>[ <n>] (el valor de GRUPO o de CASA en Brevo). */
  function destinoGrupo(ruta) {
    let t = "";
    try { t = decodeURIComponent(ruta.replace(/^\/grupo\/?/i, "")); } catch { t = ""; }
    const m = t.toLowerCase().trim().match(/^([a-z_]+)?(?:[\s+_-]*(\d+))?\/?$/);
    let casa = m?.[1] || "";
    if (!porCasa[casa]) casa = cfgCasas?.porDefecto && porCasa[cfgCasas.porDefecto] ? cfgCasas.porDefecto : Object.keys(porCasa)[0];
    const lista = (casa && porCasa[casa]?.grupos?.length ? porCasa[casa].grupos : gruposWhatsapp(env));
    if (!lista.length) return "/gracias/";
    const n = Number(m?.[2]);
    // sin número (contacto sin GRUPO): el grupo que se está llenando ahora en esa casa
    const i = Number.isInteger(n) && n >= 1 && n <= lista.length ? n - 1 : (porCasa[casa]?.propios ? reparto.libre(casa, lista.length) : 0);
    return lista[i];
  }

  /** Nombre del grupo para Brevo y el panel: «ahorrador 1», o «general 1» si la casa usa los links generales. */
  function nombreGrupo(casa, i) {
    return (casa && porCasa[casa]?.propios ? casa : "general") + " " + (i + 1);
  }

  // ---- panel: registros desde Brevo (con caché) y visitas ----
  const metricasCfg = {
    meta: cfg.metricas?.metaRegistros || 10000,
    metaFecha: cfg.noches?.[0]?.fecha || null,
    maxPorGrupo: cfg.metricas?.maxPorGrupo || 1024,
    casas: cfgCasas?.lista || [],
    grupos: Object.fromEntries(Object.entries(porCasa).filter(([, v]) => v.propios).map(([c, v]) => [c, v.grupos.length])),
    preguntas: preguntasPerfil,
    ocupaciones: Object.fromEntries(OCUPACION_TEXTOS),
    attrFecha: env.BREVO_ATTR_FECHA || "WEBINAR_DIC_FECHA_REGISTRO",
  };
  const CACHE_MS = Number(env.METRICAS_CACHE_SEG || 120) * 1000;
  let cacheContactos = { t: 0, contactos: null, error: null, promesa: null };
  async function contactos(forzar) {
    const c = cacheContactos;
    if (c.promesa) return c.promesa;
    if (c.contactos && Date.now() - c.t < (forzar ? 20000 : CACHE_MS)) return c;
    c.promesa = contactosDeLista({ apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, listId: cola.brevo.listId }, opciones.fetchImpl)
      .then((lista) => { cacheContactos = { t: Date.now(), contactos: lista, error: null, promesa: null }; return cacheContactos; })
      .catch((e) => { log.error("panel:", e.message); cacheContactos = { ...c, error: e.message, promesa: null }; return cacheContactos; });
    return c.promesa;
  }

  // Registro a medias: cuántos dejaron sus datos (lista de incompletos de Brevo, con la misma caché) y cuántos correos «te falta un paso» van.
  // Esa lista no entra en ningún número de «registrados»: el panel solo cuenta la lista principal.
  let cacheIncompletos = { t: 0, total: null };
  async function incompletosPanel() {
    const id = cola.brevo.listIdIncompletos;
    if (!id) return { activo: false };
    if (Date.now() - cacheIncompletos.t >= CACHE_MS) {
      const total = await totalDeLista({ apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, listId: id }, opciones.fetchImpl);
      cacheIncompletos = { t: Date.now(), total: total ?? cacheIncompletos.total };
    }
    const e = recordatorios.estado();
    return { activo: true, dejaronDatos: cacheIncompletos.total, correoActivo: recordatorios.activo(), pendientes: e.pendientes, correosEnviados: e.enviados };
  }

  // Registrados a medias para la lista del panel: los contactos de la lista de incompletos, con la misma caché.
  // Solo se leen al abrir «Registrados» (los números del resumen siguen usando el total de la lista).
  let cacheMedias = { t: 0, contactos: null, promesa: null };
  async function contactosMedias(forzar) {
    const id = cola.brevo.listIdIncompletos;
    if (!id) return null;
    const c = cacheMedias;
    if (c.promesa) return c.promesa;
    if (c.contactos && Date.now() - c.t < (forzar ? 20000 : CACHE_MS)) return c.contactos;
    c.promesa = contactosDeLista({ apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, listId: id }, opciones.fetchImpl)
      .then((lista) => { cacheMedias = { t: Date.now(), contactos: lista, promesa: null }; return lista; })
      .catch((e) => { log.error("panel (a medias):", e.message); cacheMedias = { ...c, promesa: null }; return c.contactos; });
    return c.promesa;
  }

  // 18-dic: los que pidieron su llamada 1 a 1 (lista aparte de la del bootcamp), para Registrados y el CRM del panel.
  let cacheLlamadas = { t: 0, contactos: null, promesa: null };
  async function contactosLlamadas(forzar) {
    const id = cola.brevo.listIdLlamadas;
    if (!id) return null;
    const c = cacheLlamadas;
    if (c.promesa) return c.promesa;
    if (c.contactos && Date.now() - c.t < (forzar ? 20000 : CACHE_MS)) return c.contactos;
    c.promesa = contactosDeLista({ apiUrl: cola.brevo.apiUrl, apiKey: cola.brevo.apiKey, listId: id }, opciones.fetchImpl)
      .then((lista) => { cacheLlamadas = { t: Date.now(), contactos: lista, promesa: null }; return lista; })
      .catch((e) => { log.error("panel (llamadas):", e.message); cacheLlamadas = { ...c, promesa: null }; return c.contactos; });
    return c.promesa;
  }

  // Clave del panel: puede ser corta y fácil de recordar (pedido de Hugo, 2026-12-09), así que cada IP
  // tiene 10 intentos fallidos cada 15 minutos; después responde 429 aunque la clave sea la buena.
  const fallosAdmin = new Map();
  function autorizado(req) {
    const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const ip = ipDe(req), ahora = Date.now();
    const f = fallosAdmin.get(ip);
    if (f && ahora - f.desde > 15 * 60000) fallosAdmin.delete(ip);
    if ((fallosAdmin.get(ip)?.n || 0) >= 10) return "bloqueado";
    // Se comparan los hash (mismo largo siempre): con tildes o emojis en la clave, Buffer.from(t) tiene otro largo y timingSafeEqual lanzaba un 500 sin contar el fallo.
    const sha = (x) => crypto.createHash("sha256").update(String(x)).digest();
    const ok = Boolean(env.ADMIN_TOKEN) && crypto.timingSafeEqual(sha(t), sha(env.ADMIN_TOKEN));
    if (ok) fallosAdmin.delete(ip);
    else {
      const g = fallosAdmin.get(ip) || { n: 0, desde: ahora };
      g.n++; fallosAdmin.set(ip, g);
      if (fallosAdmin.size > 5000) fallosAdmin.clear();
    }
    return ok;
  }
  function rechazoAdmin(res, a) {
    return a === "bloqueado" ? json(res, 429, { ok: false, error: "Demasiados intentos con la clave equivocada. Espera 15 minutos." }) : json(res, 401, { ok: false });
  }

  /** Respuestas abiertas (respuestas.jsonl) para el panel y el CSV. Una línea dañada (corte a media escritura) se salta. */
  async function leerRespuestas() {
    const txt = await fsp.readFile(cola.respuestas, "utf8").catch(() => "");
    const filas = [];
    for (const l of txt.split("\n")) {
      if (!l.trim()) continue;
      try { const o = JSON.parse(l); if (o && typeof o === "object" && !Array.isArray(o)) filas.push(o); } catch {}
    }
    return filas;
  }

  const SIN_BARRA = ["/gracias", "/privacidad", "/admin", "/bootcamp", "/vip/listo", "/vip", "/miembros", "/unete/listo", "/unete", "/llamada", ...Object.keys(SUELTAS).map((r) => r.slice(0, -1))];
  const NO_INDEXAR = ["/gracias/", "/admin/", "/privacidad/", "/vip/listo/", "/vip/", "/miembros/", "/unete/", "/unete/listo/", "/llamada/"];
  let cerrando = false;

  async function manejar(req, res) {
    let url;
    try { url = new URL(req.url, "http://x"); } catch { return json(res, 400, { ok: false }); } // dirección imposible de leer: 400, no 500
    const p = url.pathname;
    if (p === "/api/lead") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return lead(req, res);
    }
    if (p === "/api/registro") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return registro(req, res);
    }
    if (p === "/api/vip") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return pagoVip(req, res);
    }
    if (p === "/api/oferta") {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
      return cuposOferta(req, res);
    }
    if (p === "/api/oferta/pago") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return pagoOferta(req, res);
    }
    if (p === "/api/whop") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      return avisoWhop(req, res);
    }
    if (p.startsWith("/api/miembros/") || /^\/miembros\/(entrar|archivo)(\/|$)/.test(p) || /^\/m\/[A-Za-z0-9]{1,40}\/?$/.test(p)) return rutaMiembros(req, res, p, url);
    if (p.startsWith("/api/admin/miembros")) return adminMiembros(req, res, p, url);
    if (p === "/healthz") return json(res, cerrando ? 503 : 200, { ok: true, ...(await cola.estado()), recordatorios: recordatorios.activo() ? recordatorios.estado() : "apagado", whatsappBot: estadoBot() });
    if (p === "/api/admin/metricas") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      if (!cola.listo()) return json(res, 503, { ok: false, error: "Brevo no está configurado (BREVO_API_KEY y BREVO_LIST_ID)" });
      const c = await contactos(url.searchParams.has("refrescar"));
      if (!c.contactos) return json(res, 502, { ok: false, error: c.error || "no se pudo leer Brevo" });
      const periodo = PERIODOS.includes(url.searchParams.get("periodo")) ? url.searchParams.get("periodo") : "todo";
      const incompletos = await incompletosPanel();
      await vip.refrescar();
      return json(res, 200, { ok: true, actualizado: new Date(c.t).toISOString(), incompletos, aviso: c.error ? "No se pudo actualizar desde Brevo: son los números de la última lectura." : null, ...resumen(c.contactos, visitas.dias, { ...metricasCfg, hoy: diaLima(), periodo }), vip: vipActivo ? vip.resumen() : null });
    }
    // La lista de personas (nombre, correo, WhatsApp, kasa…): con la misma clave del panel, pedido de Hugo y Rodrigo (2026-12-09).
    if (p === "/api/admin/registrados") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      if (!cola.listo()) return json(res, 503, { ok: false, error: "Brevo no está configurado (BREVO_API_KEY y BREVO_LIST_ID)" });
      const forzar = url.searchParams.has("refrescar");
      const [c, medias, llam] = await Promise.all([contactos(forzar), contactosMedias(forzar), contactosLlamadas(forzar)]);
      if (!c.contactos) return json(res, 502, { ok: false, error: c.error || "no se pudo leer Brevo" });
      const cfgF = { attrNombre: cola.brevo.attrNombre, attrWhatsapp: cola.brevo.attrWhatsapp, attrFecha: metricasCfg.attrFecha, preguntas: preguntasPerfil };
      const delBootcamp = fichas(c.contactos, cfgF);
      // 18-dic: quien pidió su llamada 1 a 1 sin haber estado en el bootcamp va primero, marcado como nuevo (nb); el que sí estuvo
      // ya viene en la lista del bootcamp con su marca de llamada (ll, de sus atributos)
      const nuevos = fichas(llam || [], { ...cfgF, attrFecha: "LLAMADA_FECHA", aparte: new Set(delBootcamp.map((x) => x.e)) }).map((x) => ({ ...x, ll: x.ll || x.d, nb: true }));
      const registrados = nuevos.concat(delBootcamp);
      await vip.refrescar();
      const conVip = vip.correos();
      for (const r of registrados) if (r.v || conVip.has(r.e)) r.v = true;
      const ya = new Set(registrados.map((x) => x.e));
      // pases pagados con un correo que no está entre los registrados (pagó con otro correo, o Whop no mandó el correo): para que Darío los ubique
      const vipSueltos = vip.sueltos(ya);
      return jsonGzip(req, res, 200, {
        ok: true,
        actualizado: new Date(c.t).toISOString(),
        registrados,
        vipSueltos,
        // para armar el recorrido de cada persona y explicar por qué cayó en su kasa (11-dic, Rodrigo)
        preguntas: preguntasPerfil.map((q) => ({ id: q.id, pregunta: q.pregunta, si: q.si || null, opciones: q.opciones || [] })),
        reglas: { porDefecto: cfgCasas?.porDefecto || "", lista: (cfgCasas?.lista || []).map((c) => ({ id: c.id, cuando: c.cuando || [] })) },
        // CRM: los puntos con los que el panel califica a cada lead (config › crm.calificacion)
        calificacion: cfg.crm?.calificacion ? Object.fromEntries(Object.entries(cfg.crm.calificacion).filter(([k]) => !k.startsWith("_"))) : null,
        // null: no hay lista de incompletos configurada
        aMedias: cola.brevo.listIdIncompletos ? fichas(medias || [], { ...cfgF, attrFecha: null, aparte: ya }) : null,
      });
    }
    // CRM, historial de una persona: POST {correo} (el correo va en el cuerpo para que no quede en los registros de acceso).
    if (p === "/api/admin/crm/historial") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      if (req.method !== "POST") return json(res, 405, { ok: false });
      let body;
      try { body = JSON.parse((await leerCuerpo(req, 1024)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
      const historial = await crm.historial(body && body.correo);
      if (!historial) return json(res, 400, { ok: false });
      return json(res, 200, { ok: true, historial });
    }
    // CRM: se lee con GET y se guarda con POST {correo, cambios: {estado?, sigue?, nota?, quien?}, por}: solo cambia lo que llega.
    // (También acepta la ficha entera, {correo, estado, sigue, nota, quien, por}.) Con la misma clave del panel.
    if (p === "/api/admin/crm") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      if (req.method === "POST") {
        let body;
        try { body = JSON.parse((await leerCuerpo(req, 4096)) || "{}"); } catch (e) { if (e.status === 413) cortar(req, res); return json(res, e.status || 400, { ok: false }); }
        const ficha = await (body && body.cambios !== undefined ? crm.cambiar(body) : crm.guardar(body));
        if (!ficha) return json(res, 400, { ok: false, error: "No se pudo guardar: revisa el estado y la fecha." });
        return json(res, 200, { ok: true, ficha });
      }
      if (req.method !== "GET") return json(res, 405, { ok: false });
      await crm.refrescar();
      await miembros.refrescar();
      // quién ya pagó la membresía (15-dic): sale de la lista de miembros (pagos de Whop y ventas anotadas a mano), no de lo que
      // alguien marque en el panel. {o: "whop" | "venta", c: [cuotas pagadas, total] o null, v: true si se le cortó por cuota vencida,
      // n: nombre, d: día (de Lima) en que entró}. El nombre y el día son para listar en el CRM a quien pagó con un correo que no está
      // entre los registrados del bootcamp (16-dic, pedido de Rodrigo).
      const pagos = {};
      const diaLima = (t) => { const ms = Date.parse(t || ""); return Number.isNaN(ms) ? "" : new Date(ms - 5 * 3600000).toISOString().slice(0, 10); }; // el día de Lima, no el de UTC
      for (const m of miembros.lista()) {
        const o = String(m.origen || "").split("+");
        const deWhop = o.includes("whop") && (m.pagos || []).length > 0;
        if (!deWhop && !o.includes("venta")) continue;
        const vencida = !m.activo && m.baja === "cuota";
        if (!m.activo && !vencida) continue;
        const c = miembros.cuotas(m, cuotasDe, cuotaMs);
        pagos[m.correo] = { o: deWhop ? "whop" : "venta", c: c ? [c.pagadas, c.total] : null, v: vencida, n: String(m.nombre || "").slice(0, 120), d: diaLima(m.desde) };
      }
      return jsonGzip(req, res, 200, { ok: true, estados: ESTADOS_CRM, fichas: crm.todas(), pagos });
    }
    if (p === "/api/admin/respuestas") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      const respuestas = (await leerRespuestas()).reverse();
      if (cola.listo()) {
        const c = await contactos();
        if (c.contactos) {
          const attrN = cola.brevo.attrNombre || "FIRSTNAME";
          const rDesc = c.contactos.filter((x) => x.createdAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)).reverse();
          const tope = Math.min(respuestas.length, rDesc.length);
          for (let i = 0; i < tope; i++) {
            const con = rDesc[i];
            const nombre = [String(con.attributes?.[attrN] ?? "").trim(), String(con.attributes?.LASTNAME ?? "").trim()].filter(Boolean).join(" ");
            respuestas[i].quien = nombre || null;
            respuestas[i].correo = (con.email || "").toLowerCase();
          }
        }
      }
      return json(res, 200, { ok: true, total: respuestas.length, respuestas: respuestas.slice(0, 2000) });
    }
    if (p === "/api/admin/respuestas.csv") {
      { const a = autorizado(req); if (a !== true) return rechazoAdmin(res, a); }
      const celda = (x) => { let v = String(x ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      const filas = (await leerRespuestas()).reverse();
      if (cola.listo()) {
        const c = await contactos();
        if (c.contactos) {
          const attrN = cola.brevo.attrNombre || "FIRSTNAME";
          const ordenados = c.contactos.filter((x) => x.createdAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)).reverse();
          const tope = Math.min(filas.length, ordenados.length);
          for (let i = 0; i < tope; i++) {
            const con = ordenados[i];
            filas[i].quien = [String(con.attributes?.[attrN] ?? "").trim(), String(con.attributes?.LASTNAME ?? "").trim()].filter(Boolean).join(" ") || "";
            filas[i].correo = (con.email || "").toLowerCase();
          }
        }
      }
      const csv = "\ufefffecha,nombre,correo,ocupacion,fuente,respuesta\n" + filas.map((o) => [o.fecha, o.quien || "", o.correo || "", o.ocupacion, o.fuente, o.respuesta].map(celda).join(",")).join("\n");
      res.writeHead(200, { ...cabeceras, "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-disposition": "attachment; filename=respuestas.csv" });
      return res.end(csv);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false });
    // Grupo de WhatsApp de cada persona, para el correo de bienvenida (pedido de Rodrigo, 2026-12-10). En Brevo el botón va a
    // https://lakomu.org/grupo/{{ contact.GRUPO }} («ahorrador 1» → el grupo 1 de su kasa). También sirve /grupo/{{ contact.CASA }}:
    // sin número toca un grupo de esa kasa al azar. Kasa desconocida o vacía → la kasa por defecto. Los links reales nunca salen del servidor salvo en el salto.
    if (/^\/grupo(\/|$)/i.test(p)) {
      const dest = destinoGrupo(p);
      res.writeHead(302, { location: dest, "cache-control": "no-store", "x-robots-tag": "noindex" });
      return res.end();
    }
    // Links cortos: lakomu.org/rodrigo → la landing con las UTM de la bio de Rodrigo (302: si cambia el destino, no queda guardado en el celular).
    { const d = destinoCorto(p, url.search); if (d) { res.writeHead(302, { location: d, "cache-control": "no-store" }); return res.end(); } }
    // /Bootcamp, /GRACIAS, /bootcamp… llegan a su página con las UTM intactas, en un solo salto.
    let norm = p.toLowerCase();
    if (SIN_BARRA.includes(norm)) norm += "/";
    if (norm !== p && archivos.has(norm)) { res.writeHead(301, { location: norm + url.search }); return res.end(); }
    const delPlan = p === "/unete/" ? archivos.get("/unete/?plan=" + (url.searchParams.get("plan") || "")) : null;
    const esPortada = p === "/" || p === "/index.html" || p === "/bootcamp/";
    const deLlamada = esPortada && reloj() >= cierreMs ? archivos.get("/?llamada") : null;
    const e = delPlan || deLlamada || archivos.get(p === "/index.html" ? "/" : p);
    if (e && req.method === "GET" && (p === "/" || p === "/index.html" || p === "/bootcamp/")) visitas.contar({ ip: ipDe(req), ua: String(req.headers["user-agent"] || ""), utm_source: url.searchParams.get("utm_source") || "", utm_content: url.searchParams.get("utm_content") || "" });
    if (e) {
      const esPagina = e.tipo.startsWith("text/html");
      return servir(req, res, e, {
        ...(p === "/unete/" && cspPago ? { csp: cspPago } : {}),
        // el ?v=hash solo vuelve «para siempre» a los archivos, nunca a una página (si no, un ?v=1 de un link la congelaría un año)
        ...(url.searchParams.has("v") && !esPagina ? { cache: "public, max-age=31536000, immutable" } : {}),
        ...(NO_INDEXAR.includes(p) ? { robots: "noindex" } : {}),
        ...(cspSueltas.has(p) ? { csp: cspSueltas.get(p), robots: "noindex, nofollow" } : {}),
      });
    }
    // Lo que parece un archivo, una API o un escáner de bots (/wp-login.php, /.env, /apple-touch-icon-precomposed.png) es 404 de verdad.
    // Una ruta de página mal escrita sigue yendo a la landing, ahora conservando las UTM.
    if (/\.[a-z0-9]{1,8}$/i.test(p) || /^\/(api|assets|\.well-known|wp-[^/]*|wordpress)(\/|$)/i.test(p)) {
      const b = "no encontrado";
      res.writeHead(404, { ...cabeceras, "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex", "content-length": b.length });
      return res.end(req.method === "HEAD" ? undefined : b);
    }
    res.writeHead(302, { location: "/" + url.search });
    res.end();
  }

  /**
   * Apagado ordenado (SIGTERM en un Deploy): deja de aceptar, termina lo que está en vuelo, vacía lo pendiente en disco y recién ahí sale.
   * Termina siempre: como mucho topeMs esperando a las conexiones y 2 s más a la vuelta de la cola (docker stop da 10 s).
   */
  let apagado = null;
  function apagar(topeMs = 7000) {
    return (apagado ||= (async () => {
      cerrando = true;
      const hasta = Date.now() + topeMs;
      let tope;
      const cerrado = new Promise((ok) => server.close(() => ok())); // en Node 19+ cierra también las conexiones ociosas
      server.closeIdleConnections?.();
      await Promise.race([cerrado, new Promise((ok) => { tope = setTimeout(ok, topeMs); })]);
      clearTimeout(tope);
      recordatorios.parar();
      for (const b of bots) await b.parar();
      clearInterval(purga); clearInterval(limpieza); clearInterval(relojCuotas);
      await cola.cerrar(Math.max(500, hasta + 2000 - Date.now())); // una vuelta a Brevo a medias se termina; lo demás queda en cola/
      await visitas.parar();
      server.closeAllConnections?.(); // lo que siga abierto (una conexión colgada) no frena la salida
    })());
  }

  const server = http.createServer((req, res) => {
    // en un Deploy, la respuesta de lo que venía en vuelo cierra la conexión: el cliente vuelve a conectar con el contenedor nuevo
    const escribir = res.writeHead.bind(res);
    res.writeHead = (...a) => { if (cerrando) res.setHeader("connection", "close"); return escribir(...a); };
    manejar(req, res).catch((e) => { log.error(e); if (!res.headersSent) json(res, 500, { ok: false, error: "Algo falló. Intenta de nuevo" }); else res.end(); });
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  // cerrar(): el cierre inmediato de las pruebas. Corta también las conexiones keep-alive (si no, una que estaba en uso al cerrar
  // deja vivo el proceso de la prueba ~65 s, lo que dura keepAliveTimeout).
  const cerrar = () => { cola.parar(); visitas.parar(); recordatorios.parar(); bots.forEach((b) => b.parar()); clearInterval(purga); clearInterval(limpieza); clearInterval(relojCuotas); server.close(); server.closeAllConnections?.(); };
  return { server, cola, ctx, visitas, recordatorios, reparto, bot, bots, miembros, juego, revisarCuotas, apagar, cerrar };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, apagar } = await crearApp();
  const puerto = Number(process.env.PORT) || 3000;
  // Si no se puede abrir el puerto, se sale con error (para que Docker lo reinicie) en vez de quedar vivo sin atender a nadie.
  const alAbrir = (e) => { console.error(`no se pudo abrir el puerto ${puerto}:`, e.message); process.exit(1); };
  server.once("error", alAbrir);
  server.listen(puerto, () => { server.removeListener("error", alAbrir); console.log(`landing en http://localhost:${puerto} · modo ${process.env.MODO || "prueba"}`); });
  // Un error suelto no tumba la web: queda en el log. Los registros ya están en disco (cola/) y los datos no dependen de la memoria.
  process.on("unhandledRejection", (e) => console.error("promesa sin atender:", e));
  process.on("uncaughtException", (e) => console.error("error no capturado:", e));
  // Despliegue (SIGTERM de Docker, que espera 10 s): se dejan de aceptar conexiones, se termina lo que está en vuelo y lo que
  // no alcanzó a salir a Brevo se queda en cola/ y sale al volver a arrancar (el envío es idempotente: el contacto se actualiza).
  let saliendo = false;
  const salir = () => { if (saliendo) return; saliendo = true; setTimeout(() => process.exit(0), 9500).unref(); apagar().then(() => process.exit(0), () => process.exit(1)); };
  process.on("SIGTERM", salir);
  process.on("SIGINT", salir);
}
