// Arma la landing de La Komu (sin el bootcamp), su login y la zona de adentro como una carpeta estática: node construir.mjs
// Toma las piezas de la comunidad que viven en ../lakomu-recursos (apagadas ahí desde el 9-dic) y las prende solo acá.
// No toca nada de lakomu-recursos. Sale: index.html, login/, adentro/ y assets/ (se ve con node servir.mjs).
// Los textos cambiados desde la página (botón Editar) viven en ediciones.json y las fotos subidas en subidas/.
// node construir.mjs --publicar → solo la landing, sin fotos de personas sin permiso, sin avisos de revisión y sin el login de muestra.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
// dentro del repo lakomu-recursos (carpeta landing-lakomu/) el origen es la carpeta de arriba; suelta al lado del repo, es ../lakomu-recursos
const ORIGEN = fs.existsSync(path.join(AQUI, "../server/render.mjs")) ? path.resolve(AQUI, "..") : path.resolve(AQUI, "../lakomu-recursos");
const { render, minCss, contexto } = await import(path.join(ORIGEN, "server/render.mjs"));
const leer = (p) => fs.readFileSync(p, "utf8");
const src = (n) => leer(path.join(AQUI, "src", n));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const cfg = JSON.parse(leer(path.join(ORIGEN, "config/evento.json")));
const k = JSON.parse(leer(path.join(AQUI, "komu.json")));
const publicar = process.argv.includes("--publicar");

// ---- lo que se cambió desde la página (botón Editar): ediciones.json = { "k:ruta.en.komu.json" | "c:ruta.en.evento.json": texto } ----
const leerRuta = (obj, ruta) => ruta.split(".").reduce((o, p) => (o == null ? o : o[p]), obj);
const ponerRuta = (obj, ruta, valor) => {
  const ps = ruta.split("."); if (ps.some((x) => ["__proto__", "constructor", "prototype"].includes(x))) return false;
  const ult = ps.pop(), o = leerRuta(obj, ps.join(".")) ?? (ps.length ? null : obj);
  const dest = ps.length ? o : obj;
  if (!dest || typeof dest[ult] !== "string") return false;
  dest[ult] = valor; return true;
};
const archivoEd = path.join(AQUI, "ediciones.json");
const ediciones = fs.existsSync(archivoEd) ? JSON.parse(leer(archivoEd)) : {};
// los videos de los Diarios subidos desde la página se suman a los de komu.json
k.diarios = { ...k.diarios, videos: { ...(k.diarios?.videos || {}), ...(ediciones._videos || {}) } };
const sinSitio = Object.entries(ediciones).filter(([clave]) => !clave.startsWith("_")).filter(([clave, valor]) => !ponerRuta(clave.startsWith("c:") ? cfg : k, clave.slice(2), String(valor))).map(([clave]) => clave);

// cada texto editable sale marcado con su ruta; al final se vuelve <span data-ed="ruta"> (o texto limpio al publicar)
const A = "", M = "", Z = "", RE = /([^]*)([^]*)/g;
const marca = (clave, texto, vacio) => (publicar || typeof texto !== "string" || (!texto && !vacio) ? texto ?? "" : A + clave + M + texto + Z);
const ed = (ruta) => marca("k:" + ruta, leerRuta(k, ruta));
const edc = (ruta) => marca("c:" + ruta, leerRuta(cfg, ruta));
const colocarMarcas = (html) => {
  const quitar = (t) => t.replace(RE, "$2");
  const i = html.indexOf("<body");
  const cuerpo = html.slice(i).replace(/<script\b[\s\S]*?<\/script>/g, quitar).replace(/<[^>]+>/g, quitar).replace(RE, '<span data-ed="$1">$2</span>');
  return quitar(html.slice(0, i)) + cuerpo;
};

// prender lo de la comunidad (solo en esta copia en memoria)
cfg.komu.galeria.mostrar = true;
cfg.membresia.mostrar = true;
// la captura de Skool del 12-dic ya va por el volumen 34 (la frase guardada decía 28)
const volumenes = k.grabadas.find((g) => g.id === "chancho")?.total;
if (volumenes && !("c:membresia.destacadas.0.linea" in ediciones)) for (const d of cfg.membresia.destacadas) d.linea = d.linea.replace(/Ya van \d+ volúmenes/, `Ya van ${volumenes} volúmenes`);

// la copia que se le pasa al armador de lakomu-recursos lleva marcados los textos que se ven
const cfgM = structuredClone(cfg);
const mc = (ruta) => { const v = leerRuta(cfgM, ruta); if (typeof v === "string" && v) ponerRuta(cfgM, ruta, marca("c:" + ruta, v)); };
mc("membresia.apoyo");
cfgM.membresia.destacadas.forEach((_, i) => ["cuando", "nombre", "titulo", "linea"].forEach((c) => mc(`membresia.destacadas.${i}.${c}`)));
cfgM.membresia.portadas.forEach((_, i) => mc(`membresia.portadas.${i}.2`));
Object.keys(cfgM.membresia.grupos).forEach((g) => mc(`membresia.grupos.${g}`));
mc("komu.galeria.apoyo");
cfgM.komu.galeria.fotos.forEach((_, i) => mc(`komu.galeria.fotos.${i}.pie`));
cfgM.komu.galeria.titulo = ed("eventos.titulo");

const css = minCss(leer(path.join(ORIGEN, "src/styles/tokens.css")) + leer(path.join(ORIGEN, "src/styles/landing.css")) + src("komu.css"));
const ctx = contexto(cfgM, { MODO: publicar ? "produccion" : "prueba" }, css);
const kasas = cfg.formulario.kasa.opciones.map(([id, nombre]) => ({ id, nombre }));

// ---- La Komu: todo lo que tiene, las clases (la membresía de lakomu-recursos, sin sus botones del bootcamp) ----
// cada pieza que se puede mover o quitar desde la página lleva data-b="nombre"
const pon = (html, buscar, id) => { if (!html) return html; if (!html.includes(buscar)) throw new Error(`no encontré dónde marcar «${id}» (cambió lakomu-recursos): ${buscar}`); return html.replace(buscar, buscar.replace(/^<[a-z0-9]+/i, (t) => `${t} data-b="${id}"`)); };
const numerar = (html, re, pref) => { let n = 0; return html.replace(re, (m) => m.replace(/^<[a-z0-9]+/i, (t) => `${t} data-b="${pref}.${n++}"`)); };
let membresiaHtml = ctx.membresiaHtml
  .replace(/<p class="ben-acc">[\s\S]*?<\/p>/, "")
  .replace(/<a class="btn chico" href="#registro"[^>]*>[\s\S]*?<\/a>/, "")
  .replace('<span class="ceja">La membresía</span>', `<span class="ceja" data-b="clases.ceja">${esc(ed("lakomu.clasesCeja"))}</span>`)
  .replace(/(<h2 id="h-ben">)[^<]*/, `$1${esc(ed("lakomu.clasesTitulo"))}`);
for (const [buscar, id] of [['<section class="ben osc" id="adentro"', "sec.adentro"], ['<h2 id="h-ben">', "clases.titulo"], ['<ul class="destacadas">', "clases.destacadas"], ['<div class="resto">', "clases.resto"]]) membresiaHtml = pon(membresiaHtml, buscar, id);
membresiaHtml = numerar(numerar(membresiaHtml, /<li class="revela"><button class="dest"/g, "clases.dest"), /<li><button class="tarjeta"/g, "clases.tarjeta").replace(/(<\/h2><\/div>)<p>/, '$1<p data-b="clases.texto">');

// ---- Eventos: lo que hicimos juntos (las fotos). Sin fotos con permiso, al publicar la sección no sale ----
let galeriaHtml = ctx.galeriaHtml.replace('<span class="ceja">La komu</span>', `<span class="ceja" data-b="eventos.ceja">${esc(ed("eventos.ceja"))}</span>`);
for (const [buscar, id] of [["<h2>", "eventos.titulo"], ['<p class="apoyo">', "eventos.texto"], ['<div class="galeria revela">', "eventos.fotos"]]) galeriaHtml = pon(galeriaHtml, buscar, id);
galeriaHtml = numerar(galeriaHtml, /<figure class="foto">/g, "eventos.foto");
const hayEventos = galeriaHtml.trim() !== "";
const eventosHtml = hayEventos ? `<section class="kom cla k-eventos" id="eventos" data-b="sec.eventos" aria-label="Eventos de La Komu">\n  <div class="wrap">\n    ${galeriaHtml}\n  </div>\n</section>` : "";
const navEventos = hayEventos ? `<li data-b="nav.eventos"><a href="#eventos">${esc(ed("menu.eventos"))}</a></li>` : "";
const pieEventos = hayEventos ? `<li data-b="pie.eventos"><a href="#eventos">${esc(ed("menu.eventos"))}</a></li>` : "";

// ---- portada: la foto de la gente (sin permiso, al publicar va la ilustración) y las cifras ----
const f = k.portada;
const subida = f.archivo.startsWith("subidas/");
// los dos botones van montados sobre la foto (en celular, pegados debajo de ella)
const accHtml = `<div class="acc" data-b="inicio.botones"><a class="btn" href="#lakomu" data-cta="hero" data-b="inicio.boton1">${esc(ed("portada.boton"))}</a><a class="btn linea" href="#video" data-b="inicio.boton2"><svg class="play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>${esc(ed("portada.boton2"))}</a></div>`;
const fotoHtml = `<div class="k-escena revela" data-b="inicio.foto">` + (f.permiso || !publicar
  ? `<figure class="k-foto"${publicar ? "" : ' data-ed-img="k:portada.archivo"'}><img src="${subida ? esc(f.archivo) : "/assets/img/" + esc(f.archivo)}" alt="${esc(f.alt)}"${subida ? "" : ` width="${f.ancho}" height="${f.alto}"`} fetchpriority="high" decoding="async"><figcaption data-b="inicio.pie">${esc(ed("portada.pie"))}</figcaption>${accHtml}</figure>`
  : `<figure class="k-foto dibujo"><img src="/assets/img/hero-1024.webp" srcset="/assets/img/hero-640.webp 640w, /assets/img/hero-1024.webp 1024w, /assets/img/hero-1536.webp 1536w" sizes="(max-width: 899px) 100vw, 1080px" alt="Ilustración en pixel art de La Komu de noche: casas con luces cálidas y dos personajes que se pasan una moneda" width="1536" height="1024" fetchpriority="high" decoding="async">${accHtml}</figure>`) + `</div>`;
const totalGrabadas = k.grabadas.reduce((n, g) => n + (g.total || g.lista.length), 0);
let nCifra = 0;
const cifra = (n, texto, pre = "") => `<li data-b="inicio.cifra.${nCifra++}"><b data-n="${n}"${pre ? ` data-pre="${pre}"` : ""}>${pre}${n}</b><span>${esc(texto)}</span></li>`;
const extraN = k.cifras.extra[0];
const cifrasHtml = `<ul class="k-cifras revela" data-b="inicio.cifras">${cifra(k.horario.length, ed("cifras.vivo"))}${cifra(totalGrabadas, ed("cifras.grabadas"))}${cifra(kasas.length, ed("cifras.kasas"))}${cifra(extraN.replace(/\D/g, ""), ed("cifras.extra.1"), extraN.replace(/\d/g, ""))}</ul>`;

// ---- La Komu: cómo funciona (pilares) y las kasas ----
const ICONOS = {
  vivo: '<circle cx="12" cy="12" r="3"/><path d="M6.3 6.3a8 8 0 0 0 0 11.4M17.7 6.3a8 8 0 0 1 0 11.4M3.5 3.5a12 12 0 0 0 0 17M20.5 3.5a12 12 0 0 1 0 17"/>',
  persona: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20c.5-3.6 3-5.6 6.2-5.6s5.7 2 6.2 5.6"/><circle cx="17.2" cy="9" r="2.5"/><path d="M17 14.4c2.5 0 4.1 1.5 4.5 4.1"/>',
  juntos: '<path d="M4 5h16v11H9.5L5 19.5V16H4z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
};
// cada pilar lleva su foto (si alguna no tiene permiso, al publicar van todos con su ícono)
const pFotos = k.lakomu.pilaresFotos || [];
const conFotos = k.lakomu.pilares.every((_, i) => pFotos[i]?.archivo && (pFotos[i].permiso || !publicar));
const pilaresHtml = `<ul class="k-pilares${conFotos ? " fotos" : ""}" data-b="lakomu.pilares">${k.lakomu.pilares.map(([ic], i) => `<li class="revela" data-b="lakomu.pilar.${i}">${conFotos
  ? `<div class="k-pilar-img"><img src="${esc(pFotos[i].archivo)}" alt="${esc(pFotos[i].alt)}" style="object-position:${esc(pFotos[i].pos || "50% 50%")}${pFotos[i].zoom ? `;scale:${Number(pFotos[i].zoom)};transform-origin:0 50%` : ""}" loading="lazy" decoding="async"><span class="num">${String(i + 1).padStart(2, "0")}</span></div>`
  : `<span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[ic] || ""}</svg></span>`}<div class="k-pilar-t"><h3>${esc(ed(`lakomu.pilares.${i}.1`))}</h3><p>${esc(ed(`lakomu.pilares.${i}.2`))}</p></div></li>`).join("")}</ul>`;
// las kasas: una sección completa, las tres en fila como un camino
const kasasHtml = `<section class="osc k-kasas" id="kasas" data-b="sec.kasas" aria-labelledby="h-kasas">
  <canvas class="fondo-vivo" data-fondo="0.8" aria-hidden="true"></canvas>
  <div class="wrap">
    <div class="centro revela"><span class="ceja" data-b="kasas.ceja">${esc(ed("lakomu.kasasCeja"))}</span><h2 id="h-kasas" data-b="kasas.titulo">${esc(ed("lakomu.kasasTitulo"))}</h2><p class="apoyo" data-b="kasas.texto">${esc(ed("lakomu.kasasTexto"))}</p></div>
    <ol class="k-kasas-l revela" data-b="kasas.lista">${kasas.map((x, i) => `<li data-b="lakomu.kasa.${x.id}"><img src="/assets/img/escudo-${x.id}.webp" alt="Escudo de la ${esc(x.nombre)}" width="216" height="216" loading="lazy" decoding="async"><b>${esc(edc(`formulario.kasa.opciones.${i}.1`))}</b><small>${esc(ed(`lakomu.kasas.${x.id}`))}</small></li>`).join("")}</ol>
  </div>
</section>`;

// ---- video diario ----
const v = cfg.vsl;
const videoHtml = `<figure class="k-player revela" data-b="video.player"><div class="marco"><video playsinline preload="none" poster="${esc(v.poster)}" width="1280" height="720"><source src="${esc(v.videoMovil)}" media="(max-width: 899px)" type="video/mp4"><source src="${esc(v.video)}" type="video/mp4"></video><button class="k-play" type="button" aria-label="Reproducir: ${esc(v.ceja)}"><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg></span></button></div><figcaption><b>${esc(edc("vsl.ceja"))}</b> · ${esc(edc("vsl.titulo"))}</figcaption></figure>`;

// ---- Diarios de Futuros Millonarios: videos de komunitarios, como testimonios (se suben desde la página) ----
const PLAY = '<span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg></span>';
const diarios = Object.entries(k.diarios.videos).filter(([id, x]) => /^[A-Za-z0-9_]+$/.test(id) && x?.archivo && fs.existsSync(path.join(AQUI, x.archivo)));
const edv = (ruta) => marca("k:" + ruta, leerRuta(k, ruta) ?? "", true);
const diarioHtml = ([id, x]) => {
  const forma = !x.w || !x.h || x.h > x.w * 1.15 ? "vertical" : x.w > x.h * 1.15 ? "ancho" : "cuadrado";
  const poster = x.poster && fs.existsSync(path.join(AQUI, x.poster)) ? x.poster : "";
  const texto = (etq, campo) => (x[campo] || !publicar ? `<${etq} class="${campo}">${esc(edv(`diarios.videos.${id}.${campo}`))}</${etq}>` : "");
  return `<li class="k-diario ${forma} revela" data-b="diario.${id}"><div class="marco"><video playsinline preload="${poster ? "none" : "metadata"}"${poster ? ` poster="${esc(poster)}"` : ""} src="${esc(x.archivo)}${poster ? "" : "#t=0.1"}"></video><button class="k-play" type="button" aria-label="Reproducir${x.nombre ? ": " + esc(x.nombre) : " el video"}">${PLAY}</button></div><p class="k-diario-t">${texto("b", "nombre")}${texto("span", "frase")}</p></li>`;
};
const diariosHtml = diarios.length || !publicar ? `<div class="k-diarios${diarios.length ? "" : " vacio"}" data-ed-videos><ul class="k-diarios-l">${diarios.map(diarioHtml).join("")}</ul></div>` : "";

// ---- cierre: para quien ya es komunitario (sin login publicado, no sale) ----
const cierreHtml = publicar ? "" : `<section class="cla k-cierre" data-b="sec.cierre" aria-labelledby="h-cierre">
  <div class="wrap">
    <div class="k-cierre-caja revela">
      <canvas class="fondo-vivo" data-fondo="0.7" aria-hidden="true"></canvas>
      <div class="k-cierre-in">
        <span class="k-chip ${k.cupos.chip ? "" : "oculto "}cerrado" data-b="cierre.chip"><i></i>${esc(ed("cupos.chip"))}</span>
        <h2 id="h-cierre" data-b="cierre.titulo">${esc(ed("cierre.titulo"))}</h2>
        <p class="apoyo" data-b="cierre.texto">${esc(ed("cierre.texto"))}</p>
        <a class="btn" href="login/" data-b="cierre.boton">${esc(ed("cierre.boton"))}</a>
        <small data-b="cierre.pie">${esc(ed("cierre.pie"))} <a href="mailto:${esc(cfg.legal.contacto)}">${esc(cfg.legal.contacto)}</a></small>
      </div>
    </div>
  </div>
</section>`;

// ---- lo que se movió o se quitó desde la página: _orden = [[piezas hermanas en su orden nuevo]], _quitados = { pieza: etiqueta } ----
const rango = (html, id) => {
  const i = html.indexOf(` data-b="${id}"`); if (i < 0) return null;
  const ini = html.lastIndexOf("<", i), tag = /^<([a-z0-9]+)/i.exec(html.slice(ini))?.[1]; if (!tag) return null;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi"); re.lastIndex = ini;
  for (let n = 0, m; (m = re.exec(html)); ) { n += m[1] ? -1 : 1; if (n === 0) return [ini, re.lastIndex]; }
  return null;
};
const estructura = (html) => {
  for (const lista of ediciones._orden || []) {
    const hay = lista.map((id) => rango(html, id)).filter(Boolean);
    if (hay.length < 2) continue;
    const huecos = [...hay].sort((a, b) => a[0] - b[0]);
    if (huecos.some((r, i) => i && r[0] < huecos[i - 1][1])) continue; // no son hermanas: no se toca
    const piezas = hay.map((r) => html.slice(r[0], r[1]));
    let sale = "", p = 0; huecos.forEach((r, i) => { sale += html.slice(p, r[0]) + piezas[i]; p = r[1]; }); html = sale + html.slice(p);
  }
  for (const id of Object.keys(ediciones._quitados || {})) { const r = rango(html, id); if (r) html = html.slice(0, r[0]) + html.slice(r[1]); }
  // lo que queda colgando: enlaces a secciones que ya no están, cajas de fotos vacías y la numeración
  html = html.replace(/<li[^>]*><a href="#([a-z0-9-]+)"[^>]*>(?:(?!<\/li>)[\s\S])*<\/li>/g, (m, id) => (html.includes(` id="${id}"`) ? m : ""));
  html = html.replace(/<div class="g-(?:ancha|par)">\s*<\/div>/g, "");
  const fotos = (html.match(/<span>\d\d \/ \d\d<\/span>/g) || []).length; let nf = 0;
  html = html.replace(/<span>\d\d \/ \d\d<\/span>/g, () => `<span>${String(++nf).padStart(2, "0")} / ${String(fotos).padStart(2, "0")}</span>`);
  let nc = 0; html = html.replace(/(<span class="n">)\d\d/g, (m, a) => a + String(++nc).padStart(2, "0"));
  html = html.replace(/(Ver todo lo demás \()\d+/, (m, a) => a + (html.match(/<button class="tarjeta"/g) || []).length);
  return publicar ? html.replace(/ data-b="[^"]*"/g, "") : html;
};
const edEstado = publicar ? "" : `<script type="application/json" id="k-ed-estado">${JSON.stringify({ quitados: ediciones._quitados || {} }).replace(/</g, "\\u003c")}</script>`;

const datosJson = JSON.stringify({ horario: k.horario, grabadas: k.grabadas, directorio: { equipo: k.directorio.equipo }, kasas: kasas.map((x) => ({ ...x, frase: k.lakomu.kasas[x.id] || "" })) }).replace(/</g, "\\u003c");
const comun = {
  css, lema: k.lema, queEs: cfg.komu.queEs, datosJson,
  avisoUrl: k.avisoUrl, organiza: cfg.legal.organiza, ruc: cfg.legal.ruc, contacto: cfg.legal.contacto,
};
const cabeza = (tituloPag) => render(src("cabeza.html"), { ...comun, tituloPag });

const paginas = [
  { sale: "index.html", pre: "", html: estructura(colocarMarcas(render(src("komu.html"), {
    ...comun, cabeza: cabeza("La Komu · " + k.lema), js: src("fondo.js") + src("komu.js") + (publicar ? "" : src("editor.js")),
    lemaHtml: esc(ed("lema")).replace("futuros millonarios", '<span class="oro">futuros millonarios</span>'), lemaPie: ed("lema"),
    bajada: ed("portada.bajada"), lakomuCeja: ed("lakomu.ceja"), lakomuTitulo: ed("lakomu.titulo"), lakomuTexto: ed("lakomu.texto"),
    cuposChip: ed("cupos.chip"), cuposClase: (k.cupos.chip ? "" : "oculto ") + (k.cupos.estado === "cerrados" ? "cerrado" : ""),
    loginBoton: publicar ? "" : `<a class="btn chico linea" href="login/" data-b="nav.login">${esc(ed("menu.login"))}</a>`,
    loginPie: publicar ? "" : `<li data-b="pie.login"><a href="login/">${esc(ed("menu.login"))}</a></li>`,
    navEventos, eventosHtml, membresiaHtml, fotoHtml,
    videoCeja: ed("video.ceja"), videoTitulo: ed("video.titulo"), videoApoyo: ed("video.apoyo"), videoHtml, diariosHtml,
    cifrasHtml, pilaresHtml, kasasHtml, cierreHtml, edEstado, pieEventos,
    menuInicio: ed("menu.inicio"), menuLakomu: ed("menu.lakomu"), menuVideo: ed("menu.video"),
  }))) },
  ...(publicar ? [] : [
    { sale: "login/index.html", pre: "../", html: render(src("login.html"), { ...comun, cabeza: cabeza("Iniciar sesión · La Komu"), js: src("login.js") }) },
    { sale: "adentro/index.html", pre: "../", html: render(src("adentro.html"), { ...comun, cabeza: cabeza("Adentro · La Komu"), js: src("cal.js") + src("adentro.js") }) },
  ]),
];

// rutas relativas (la carpeta se puede subir a cualquier hosting) y revisión de que no quedó nada del bootcamp
const usados = new Set();
for (const d of ["login", "adentro", "assets"]) fs.rmSync(path.join(AQUI, d), { recursive: true, force: true });
for (const p of paginas) {
  const sinCss = p.html.replace(/<style>[\s\S]*?<\/style>/, "");
  for (const palabra of ["bootcamp", "webinar", "#registro", "Regístrame"]) { const i = sinCss.indexOf(palabra); if (i >= 0) throw new Error(`quedó algo del bootcamp en ${p.sale}: …${sinCss.slice(Math.max(0, i - 120), i + 80)}…`); }
  for (const x of p.html.matchAll(/\/assets\/[A-Za-z0-9_./-]+\.(?:webp|png|jpg|svg|woff2|mp4|webm)/g)) usados.add(x[0].slice(1));
  const html = p.html.replaceAll('"/assets/', `"${p.pre}assets/`).replaceAll("url(/assets/", `url(${p.pre}assets/`).replaceAll(", /assets/", `, ${p.pre}assets/`).replaceAll('\\"/assets/', `\\"${p.pre}assets/`);
  fs.mkdirSync(path.dirname(path.join(AQUI, p.sale)), { recursive: true });
  fs.writeFileSync(path.join(AQUI, p.sale), html);
}
// lo que los scripts cargan por nombre: portadas del horario y de las grabadas, escudos y logos
for (const x of [...k.horario, ...k.grabadas]) { usados.add(`assets/membresia/${x.img}-600.webp`); usados.add(`assets/membresia/${x.img}-1460.webp`); }
for (const x of kasas) usados.add(`assets/img/escudo-${x.id}.webp`);
for (const x of k.directorio.equipo) if (x.img) usados.add("assets/img/" + x.img);
const faltan = [];
for (const rel of usados) {
  const desde = [path.join(ORIGEN, "public", rel), path.join(ORIGEN, "pendientes/fotos", path.basename(rel))].find((p) => fs.existsSync(p));
  if (!desde) { faltan.push(rel); continue; }
  fs.mkdirSync(path.dirname(path.join(AQUI, rel)), { recursive: true });
  fs.copyFileSync(desde, path.join(AQUI, rel));
}
if (sinSitio.length) console.log("ediciones que ya no tienen dónde ir (se ignoran):", sinSitio.join(", "));
console.log(`listo: ${paginas.map((p) => p.sale).join(", ")} y ${usados.size - faltan.length} archivos en assets/${publicar ? " · versión para publicar" : " · vista de revisión"}`);
if (faltan.length) console.log("no encontré:", faltan.join(", "));
