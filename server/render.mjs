import { existsSync } from "node:fs";
import { gruposWhatsapp, gruposPorCasa, pixelMeta } from "./casas.mjs";
import { cobrosVip } from "./vip.mjs";
import { ofertaPublica } from "./oferta.mjs";
export { gruposWhatsapp } from "./casas.mjs";
// Arma las páginas a partir de config/evento.json + variables de entorno. Se hace una vez al arrancar.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Plantilla mínima: {{x}} escapado, {{{x}}} crudo, {{#if x}}…{{/if}}, {{#unless x}}…{{/unless}}, {{@/ruta}} asset con versión. */
export function render(tpl, ctx, asset = (p) => p) {
  let out = tpl.replace(/\{\{#(if|unless) (\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, tipo, k, cuerpo) => ((tipo === "if") === Boolean(ctx[k]) ? cuerpo : ""));
  out = out.replace(/\{\{\{(\w+)\}\}\}/g, (_, k) => (ctx[k] ?? ""));
  out = out.replace(/\{\{@([^}]+)\}\}/g, (_, p) => asset(p.trim()));
  out = out.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in ctx)) throw new Error(`plantilla: falta la variable «${k}»`);
    return esc(ctx[k]);
  });
  return out;
}

export function minCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{}:;,>])\s*/g, "$1").replace(/;}/g, "}").trim();
}

/** Inicio de cada noche en UTC (Lima no tiene horario de verano). */
export function inicioNoche(fecha, hora, desfaseUTC) {
  const sign = desfaseUTC <= 0 ? "-" : "+";
  const hh = String(Math.abs(desfaseUTC)).padStart(2, "0");
  return new Date(`${fecha}T${hora}:00${sign}${hh}:00`).toISOString();
}

const compacto = (iso) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function calendario(cfg) {
  const n0 = inicioNoche(cfg.noches[0].fecha, cfg.hora, cfg.desfaseUTC);
  const fin0 = new Date(Date.parse(n0) + cfg.duracionMin * 60000).toISOString();
  return {
    titulo: `${cfg.nombre} · bootcamp en vivo con ${cfg.anfitrion}`,
    desc: `3 noches en vivo (${cfg.fechasCorto}). el link de cada noche llega al grupo de WhatsApp del bootcamp y a tu correo · trae papel y lápiz · dudas a ${cfg.legal.contacto}`,
    ini: compacto(n0),
    fin: compacto(fin0),
    rrule: `RRULE:FREQ=DAILY;COUNT=${cfg.noches.length}`,
  };
}

export function googleCalUrl(cfg) {
  const c = calendario(cfg);
  const q = new URLSearchParams({ action: "TEMPLATE", text: c.titulo, dates: `${c.ini}/${c.fin}`, details: c.desc, recur: c.rrule, ctz: cfg.zonaHoraria });
  return "https://calendar.google.com/calendar/render?" + q.toString();
}

export function ics(cfg, ahora = new Date()) {
  const c = calendario(cfg);
  const e = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const plegar = (l) => { const o = []; let b = 0; while (l.length - b > 73) { o.push((b ? " " : "") + l.slice(b, b + 73)); b += 73; } o.push((b ? " " : "") + l.slice(b)); return o.join("\r\n"); };
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//La Komu//Webinar Camino al Millon//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:webinar-camino-al-millon-dic-2026@lakomu`, `DTSTAMP:${compacto(ahora.toISOString())}`,
    `DTSTART:${c.ini}`, `DTEND:${c.fin}`, c.rrule,
    `SUMMARY:${e(c.titulo)}`, `DESCRIPTION:${e(c.desc)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${e("en 30 minutos empieza el bootcamp")}`, "TRIGGER:-PT30M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].map(plegar).join("\r\n") + "\r\n";
}

/** Botón del bot de WhatsApp en gracias (12-dic): solo con el bot prendido y un número, y si config no lo apaga (whatsappBot.botonEnGracias: false). Sin nombre, el mensaje dice «hola 👋 me acabo…». */
export function botWhatsapp(cfg, env) {
  const b = cfg.whatsappBot || {};
  const numero = String(b.numero || "").replace(/\D/g, "");
  if (b.botonEnGracias === false || String(env.WHATSAPP_BOT || "").trim().toLowerCase() !== "prendido" || !/^\d{8,15}$/.test(numero) || !b.mensaje) return { botWaHref: "", botWaNumero: "", botWaMensaje: "", botWaBoton: "", botWaAyuda: "" };
  return {
    botWaHref: `https://wa.me/${numero}?text=` + encodeURIComponent(mensajeBot(b.mensaje, "")),
    botWaNumero: numero, botWaMensaje: b.mensaje, botWaBoton: b.boton || "Recibe el link de tu grupo por WhatsApp", botWaAyuda: b.ayuda || "",
  };
}
export function mensajeBot(plantilla, nombre) {
  const n = String(nombre || "").trim();
  return n ? plantilla.replace("{nombre}", n) : plantilla.replace(/,? ?soy \{nombre\} ?/, " ");
}

export function contexto(cfg, env, css) {
  const siteUrl = (env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const produccion = env.MODO === "produccion";
  const noches = cfg.noches.map((n) => ({ ...n, inicio: inicioNoche(n.fecha, cfg.hora, cfg.desfaseUTC) }));
  const s = cfg.sala;
  const cupo = s.mostrarCupo ? ` con ${s.cupo} lugares` : "";
  const compartirTxt = `del ${cfg.noches[0].dia} al ${cfg.noches.at(-1).dia} de diciembre a las ${cfg.horaTexto} (hora Lima) hay 3 clases gratis y en vivo de ${cfg.anfitrion} para empezar a ordenar la plata e invertir desde cero, yo ya me registré: ${siteUrl}/?utm_source=referido&utm_medium=whatsapp&utm_campaign=${cfg.utm.campaign}&utm_content=gracias-compartir`;
  const borrado = new Date(cfg.borradoDatos + "T12:00:00-05:00");

  const ctx = {
    nombre: cfg.nombre,
    anfitrion: cfg.anfitrion,
    titular: cfg.titular,
    titularHtml: esc(cfg.titular).replace("camino al millón", '<span class="oro">camino al millón</span>'),
    logoQueEsHtml: logoHtml(cfg.komu.logoQueEs, "La Komu", produccion, "logo-qe"),
    komuWeb: cfg.komu.web || "https://lakomu.org",
    komuWebTexto: (cfg.komu.web || "https://lakomu.org").replace(/^https?:\/\//, ""),
    bajada: cfg.bajada,
    subtitular: cfg.subtitular || "",
    cejaHero: cfg.ceja || `Bootcamp gratis y en vivo · 3 noches con ${cfg.anfitrion}`,
    avisoTexto: cfg.aviso?.texto || "",
    avisoCuposHtml: cfg.aviso?.cupos ? `<em data-aviso-cupos>${esc(cfg.aviso.cupos)}</em>` : "",
    aprenderasHtml: aprenderasHtml(cfg),
    rodrigoFichaHtml: cfg.komu.perfil?.ficha?.nombre ? rodrigoHtml(cfg, produccion) : "",
    boton: cfg.boton || "Regístrame gratis",
    botonCorto: cfg.botonCorto || cfg.boton || "Regístrame gratis",
    aprenderasTitulo: cfg.aprenderas?.titulo || "Qué te llevas",
    aprenderasBajada: cfg.aprenderas?.bajada || cfg.bajada,
    fechasTexto: cfg.fechasTexto,
    fechasTextoM: cfg.fechasTexto.charAt(0).toUpperCase() + cfg.fechasTexto.slice(1),
    fechasCorto: cfg.fechasCorto,
    horaTexto: cfg.horaTexto,
    primeraNoche: cfg.noches[0].dia,
    plataforma: s.plataforma,
    siteUrl,
    noindex: !produccion,
    css,
    nochesHtml: cfg.noches.map((n, i) => `<li><span class="n"><small>Noche ${i + 1}</small>${esc(n.dia)}</span><span>${esc(n.tema)}</span></li>`).join(""),
    calendarioHtml: calendarioHtml(cfg),
    opcionesOcupacion: opciones("ocupacion", "f-ocup", OCUPACION_TEXTOS, true),
    pasosPerfilHtml: pasosPerfilHtml(cfg),
    rodrigoHtml: cfg.komu.perfil?.ficha?.nombre ? "" : rodrigoHtml(cfg, produccion),
    salaTexto: `El link de cada noche te llega al grupo de WhatsApp y a tu correo<br>La sala es ${esc(s.plataforma)}${esc(cupo)}; si se llena, lo ves en vivo por ${esc(s.respaldo)}`,
    faqComoEntro: `Te registras acá y entras al grupo de WhatsApp del bootcamp. Por ahí, y por correo, te llega el link de ${esc(s.plataforma)} de cada noche. si la sala se llena${s.mostrarCupo ? ` (son ${esc(s.cupo)} lugares)` : ""}, lo ves en vivo por ${esc(s.respaldo)}`,
    komuRodrigo: cfg.komu.rodrigo,
    komuQueEs: cfg.komu.queEs,
    galeriaHtml: galeriaHtml(cfg, produccion),
    membresiaHtml: membresiaHtml(cfg),
    semanaHtml: semanaHtml(cfg),
    navTercero: cfg.membresia?.mostrar ? "adentro" : "preguntas",
    navTerceroTexto: cfg.membresia?.mostrar ? "La membresía" : "Preguntas",
    fechaPromesaHtml: cfg.textosFigma?.fechaPromesa ? `<p class="fecha-promesa">${esc(cfg.textosFigma.fechaPromesa)}</p>` : "",
    registroMiniHtml: esc(cfg.textosFigma?.registroMini || "trae papel y lápiz"),
    testimoniosHtml: "", // oculto hasta que haya permisos escritos (brief §3.5)
    waObligatorio: cfg.formulario.whatsappObligatorio,
    pregunta: cfg.formulario.preguntaAbierta,
    preguntaAyuda: cfg.formulario.preguntaAyuda,
    casillaMarketing: cfg.formulario.casillaMarketing,
    avisoCorto: cfg.formulario.avisoCorto,
    avisoVersion: cfg.formulario.avisoVersion,
    privacidadBorrador: env.PRIVACIDAD_APROBADA !== "1",
    organiza: cfg.legal.organiza,
    ruc: cfg.legal.ruc,
    contacto: cfg.legal.contacto,
    avisoUrl: cfg.legal.avisoUrl,
    // Respaldo del botón de gracias (si no se sabe su kasa): un link general o, si no hay, el primer grupo de la kasa por defecto (no el de la primera de la lista).
    grupoUrl: gruposWhatsapp(env)[0] || (gruposPorCasa(cfg.formulario.casas, env)[cfg.formulario.casas?.porDefecto]?.grupos[0]) || Object.values(gruposPorCasa(cfg.formulario.casas, env)).flatMap((c) => c.grupos)[0] || "",
    gruposJson: JSON.stringify(gruposWhatsapp(env)).replace(/</g, "\\u003c"),
    pixelId: pixelMeta(env),
    cuposTexto: s.cuposTexto || "",
    dolorHtml: dolorHtml(cfg),
    vslHtml: vslHtml(cfg),
    mostrarQueEs: cfg.komu.mostrarQueEs !== false,
    instagramHtml: instagramHtml(cfg, produccion),
    registroTitularHtml: cfg.registroFinal?.titular ? esc(cfg.registroFinal.titular).replace("camino al millón", '<span class="oro">camino al millón</span>') : esc(cfg.titular).replace("camino al millón", '<span class="oro">camino al millón</span>'),
    pasoKasaHtml: pasoKasaHtml(cfg, produccion),
    kasaElegidaHtml: kasaElegidaHtml(cfg, produccion),
    kasasJson: JSON.stringify((cfg.formulario.kasa?.mostrar ? cfg.formulario.kasa.opciones : []).map(([id, nombre, noche]) => ({ id, nombre, svg: icono(cfg.formulario.kasa.detalle?.[id]?.icono), escudo: escudoKasa(id), grupo: cfg.formulario.kasa.detalle?.[id]?.grupo || "", grupos: gruposPorCasa(cfg.formulario.casas, env)[id]?.grupos || [], noche: cfg.noches[noche] ? { dia: cfg.noches[noche].dia, titulo: cfg.noches[noche].titulo, n: noche + 1 } : null }))).replace(/</g, "\\u003c"),
    vipJson: JSON.stringify(vipGracias(cfg, env)).replace(/</g, "\\u003c"),
    vipListoTitulo: cfg.vip?.listo?.titulo || "¡listo!",
    vipListoTexto: cfg.vip?.listo?.texto || "",
    vipListoFallo: cfg.vip?.listo?.fallo || "el pago no se completó",
    vipNombre: cfg.vip?.nombre || "Pase VIP",
    vipListoPasos: (cfg.vip?.listo?.pasos || []).map((t) => `<li>${esc(t)}</li>`).join(""),
    vipValor: cfg.vip?.valor || 0,
    vipMoneda: cfg.vip?.moneda || "USD",
    felicitaciones: cfg.formulario.felicitaciones || "¡felicitaciones, ya estás registrado! un paso más",
    botonFinal: cfg.formulario.botonFinal || "empieza mi camino",
    festejoHtml: festejoSvg("f"),
    festejoGraciasHtml: festejoSvg("g"),
    nochesGraciasHtml: cfg.noches.map((n, i) => `<li><span class="gn-n">Noche ${i + 1} · ${esc(n.dia)}</span><b>${esc(n.titulo || n.tema)}</b></li>`).join(""),
    googleCalUrl: googleCalUrl(cfg),
    compartirUrl: "https://wa.me/?text=" + encodeURIComponent(compartirTxt),
    ...botWhatsapp(cfg, env),
    ...ofertaCtx(cfg, env),
    ...llamadaCtx(cfg, env),
    borradoTexto: new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" }).format(borrado),
    datosJson: JSON.stringify({ noches: noches.map((n) => ({ inicio: n.inicio, dia: n.dia, fecha: n.fecha })), duracionMin: cfg.duracionMin, desfaseMs: cfg.desfaseUTC * 3600000, horaTexto: cfg.horaTexto, cierre: cfg.sala.cierreRegistro || "", cerradoTexto: cfg.sala.cerradoTexto || "cupos cerrados", cerradoDetalle: cfg.sala.cerradoDetalle || "", etapas: (cfg.etapas || []).map((e) => ({ desde: e.desde, titular: e.titular || "", bajada: e.bajada || "", cta: e.cta || "", registroTitular: e.registroTitular || "" })), waObligatorio: cfg.formulario.whatsappObligatorio, oferta: portadaOferta(cfg, env), llamada: llamadaPortada(cfg, env) }).replace(/</g, "\\u003c"),
    // la cabecera de la portada (título, descripción y vista previa). En modo llamada la reemplaza llamadaCabeceraCtx
    tituloPagina: `${cfg.nombre} · bootcamp gratis con ${cfg.anfitrion} · La Komu`,
    metaDescripcion: `Bootcamp gratis y en vivo con ${cfg.anfitrion}: ${cfg.fechasTexto}, ${cfg.horaTexto} (hora Lima). ${cfg.bajada}.`,
    ogTitulo: `${cfg.nombre} · bootcamp gratis con ${cfg.anfitrion}`,
    ogDescripcion: `3 noches en vivo: ${cfg.fechasCorto}, ${cfg.horaTexto} hora Lima. Regístrate gratis.`,
    ogImagen: siteUrl + "/assets/img/og-1200x630.jpg",
    ogAlt: `${cfg.nombre}: bootcamp gratis y en vivo, ${cfg.fechasCorto}`,
    jsonld: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "EventSeries",
      name: `${cfg.nombre} · bootcamp gratis con ${cfg.anfitrion}`,
      description: cfg.bajada,
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      isAccessibleForFree: true,
      location: { "@type": "VirtualLocation", url: siteUrl + "/" },
      organizer: { "@type": "Organization", name: "La Komu", url: siteUrl + "/" },
      image: [siteUrl + "/assets/img/og-1200x630.jpg"],
      subEvent: noches.map((n, i) => ({ "@type": "Event", name: `${cfg.nombre} · noche ${i + 1}`, description: cfg.bajada, image: [siteUrl + "/assets/img/og-1200x630.jpg"], startDate: n.inicio, endDate: new Date(Date.parse(n.inicio) + cfg.duracionMin * 60000).toISOString(), eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode", isAccessibleForFree: true, location: { "@type": "VirtualLocation", url: siteUrl + "/" }, organizer: { "@type": "Organization", name: "La Komu", url: siteUrl + "/" }, offers: { "@type": "Offer", price: 0, priceCurrency: "USD", availability: "https://schema.org/InStock", url: siteUrl + "/", validFrom: new Date().toISOString().slice(0, 10) } })),
    }).replace(/</g, "\\u003c"),
  };
  // 15-dic: con la ficha de Rodrigo en su propia sección, la de La Komu puede quedar sin nada (sin galería, «qué es»,
  // Instagram ni testimonios): ahí no se muestra (era una franja crema vacía) y «Con Rodrigo» lleva a la ficha
  const komVacia = !(ctx.galeriaHtml || ctx.rodrigoHtml || ctx.mostrarQueEs || ctx.instagramHtml || ctx.testimoniosHtml);
  return { ...ctx, komOculta: komVacia ? " hidden" : "", rodrigoAncla: ctx.rodrigoFichaHtml ? "rodrigo" : "komunidad" };
}

/** Fotos reales: en producción solo las que tienen permiso escrito; en la vista de revisión, todas con su aviso. */
export function fotosVisibles(cfg, produccion) {
  const g = cfg.komu.galeria;
  if (!g?.mostrar) return [];
  return g.fotos.filter((f) => f.permiso || !produccion);
}

function galeriaHtml(cfg, produccion) {
  const g = cfg.komu.galeria;
  const fotos = fotosVisibles(cfg, produccion);
  if (!fotos.length) return "";
  const total = String(fotos.length).padStart(2, "0");
  const fig = (f, i) => {
    const h = f.historia || {};
    const n = 1 + (h.mas?.length || 0);
    return `<figure class="foto"><button class="foto-abrir" type="button" data-h="${i}" aria-haspopup="dialog" aria-label="Ver qué pasó: ${esc(h.titulo || f.pie)}"><img src="/assets/fotos/${esc(f.archivo)}" alt="${esc(f.alt)}" width="${f.ancho}" height="${f.alto}" loading="lazy" decoding="async"><span class="ver-mas" aria-hidden="true">Ver qué pasó${n > 1 ? ` · ${n} fotos` : ""}</span></button><figcaption><span>${esc(f.pie)}</span><span>${String(i + 1).padStart(2, "0")} / ${total}</span></figcaption></figure>`;
  };
  const [grande, ...resto] = fotos;
  const sinPermiso = fotos.some((f) => !f.permiso);
  const faltan = !produccion && fotos.some((f) => f.historia?.falta);
  const datos = fotos.map((f) => ({
    titulo: f.historia?.titulo || f.pie,
    texto: f.historia?.texto || "",
    falta: produccion ? "" : f.historia?.falta || "",
    fotos: [{ src: "/assets/fotos/" + f.archivo, alt: f.alt, w: f.ancho, h: f.alto }, ...(f.historia?.mas || []).map((m) => ({ src: "/assets/fotos/" + m.archivo, alt: m.alt, w: m.ancho, h: m.alto }))],
  }));
  return `<div class="centro revela"><span class="ceja">La komu</span><h2>${esc(g.titulo)}</h2><p class="apoyo">${esc(g.apoyo)}</p></div>
    <div class="galeria revela"><div class="g-ancha">${fig(grande, 0)}</div>${resto.length ? `<div class="g-par">${resto.map((f, i) => fig(f, i + 1)).join("")}</div>` : ""}</div>
    ${sinPermiso ? `<p class="nota-revision">Vista de revisión: estas fotos no salen en la web pública hasta tener el permiso escrito de las personas${faltan ? ". falta contar qué pasó en cada una (se ve al abrirlas)" : ""}</p>` : ""}
    <dialog class="historia" id="historia" aria-labelledby="hi-titulo">
      <button class="cerrar" type="button" data-cerrar aria-label="Cerrar">×</button>
      <div class="hi-visor"><img id="hi-img" alt="" width="1200" height="800"><button class="hi-flecha ant" type="button" data-paso="-1" aria-label="Foto anterior">‹</button><button class="hi-flecha sig" type="button" data-paso="1" aria-label="Foto siguiente">›</button><span class="hi-cuenta" id="hi-cuenta" aria-live="polite"></span></div>
      <div class="cuerpo"><span class="ceja">Esto ya pasó</span><h3 id="hi-titulo"></h3><p id="hi-texto"></p><p class="nota-revision" id="hi-falta" hidden></p></div>
    </dialog>
    <script type="application/json" id="historias-datos">${JSON.stringify(datos).replace(/</g, "\\u003c")}</script>`;
}

/** Quién te lo cuenta: foto de Rodrigo (si hay) y su trayectoria como línea de tiempo. */
/** Logo de /assets/img/<nombre>.svg|png|webp si existe; en revisión, un recuadro que dice qué falta. */
const IMG_DIR = new URL("../public/assets/img/", import.meta.url);
/** Escudo de la kasa: /assets/img/escudo-<id>.webp|png|svg si existe; si no, gracias usa el dibujo de siempre. */
const escudoKasa = (id) => { const ext = ["webp", "png", "svg"].find((e) => existsSync(new URL(`escudo-${id}.${e}`, IMG_DIR))); return ext ? `/assets/img/escudo-${id}.${ext}` : ""; };
function logoHtml(nombre, alt, produccion, clase = "logo") {
  if (!nombre) return "";
  const ext = ["svg", "png", "webp"].find((e) => existsSync(new URL(`${nombre}.${e}`, IMG_DIR)));
  if (ext) return `<img class="${clase}" src="/assets/img/${nombre}.${ext}" alt="${esc(alt)}" height="44" loading="lazy" decoding="async">`;
  return produccion ? "" : `<span class="${clase} logo-falta" role="img" aria-label="Falta el logo de ${esc(alt)}">logo ${esc(alt)}</span>`;
}

function rodrigoHtml(cfg, produccion) {
  const p = cfg.komu.perfil || {};
  const foto = p.foto
    ? `<picture>${p.fotoWeb ? `<source media="(min-width: 900px)" srcset="/assets/img/${esc(p.fotoWeb)}" width="640" height="800">` : ""}<img src="/assets/img/${esc(p.foto)}" alt="${esc(p.fotoAlt)}" width="${p.fotoAncho || 640}" height="${p.fotoAlto || 800}" loading="lazy" decoding="async"></picture>`
    : produccion ? "" : `<div class="r-vacia" role="img" aria-label="Acá va la foto de ${esc(cfg.anfitrion)}"><span>R</span><small>acá va la foto de ${esc(cfg.anfitrion)} en el escenario del retiro</small></div>`;
  // 15-dic: con komu.perfil.ficha la sección es una ficha de presentación (saludo, nombre, cargo, su historia y 3 cifras)
  const f = p.ficha;
  if (f?.nombre) {
    const cifras = (f.cifras || []).map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("");
    return `<div class="rodrigo ficha${foto ? "" : " sin-foto"}">
      ${foto ? `<figure class="r-foto revela">${foto}</figure>` : ""}
      <div class="r-txt revela">
        <span class="ceja">${esc(f.ceja || "Hola, soy")}</span>
        <h2 id="h-kom">${esc(f.nombre)}</h2>
        ${f.cargo ? `<p class="r-cargo">${esc(f.cargo)}</p>` : ""}
        ${(f.parrafos || []).map((t) => `<p class="r-p">${esc(t)}</p>`).join("")}
        ${(f.hitos || []).length ? `<ol class="r-hitos">${f.hitos.map(([cuando, que, logo]) => `<li>${logoHtml(logo, "", produccion, "logo-rh")}<div><small>${esc(cuando)}</small><b>${esc(que)}</b></div></li>`).join("")}</ol>` : ""}
        ${cifras ? `<ul class="r-cifras">${cifras}</ul>` : ""}
      </div>
    </div>`;
  }
  const hitos = (p.hitos || []).map(([t, d, logo], i) => `<li><span class="h-n">${String(i + 1).padStart(2, "0")}</span><div>${logoHtml(logo, t, produccion, "logo-h")}<b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join("");
  return `<div class="rodrigo${foto ? "" : " sin-foto"}">
      ${foto ? `<figure class="r-foto revela">${foto}</figure>` : ""}
      <div class="r-txt revela">
        <span class="ceja">Quién te lo cuenta</span>
        <h2 id="h-kom">${esc(cfg.anfitrion)}</h2>
        <p class="r-intro">${esc(cfg.komu.rodrigo)}</p>
        ${hitos ? `<ol class="hitos">${hitos}</ol>` : ""}
        ${!produccion && p.falta ? `<p class="nota-revision izq">Vista de revisión · falta: ${esc(p.falta)}</p>` : ""}
      </div>
    </div>`;
}

export const OCUPACION_TEXTOS = [["dependiente", "Trabajo en una empresa"], ["independiente", "Trabajo por mi cuenta"], ["negocio", "Tengo mi negocio"], ["estudiante", "Estudio"], ["estudia_trabaja", "Estudio y trabajo"], ["sin_trabajo", "Ahora mismo no estoy trabajando"]];

/** Opciones grandes para tocar (radios). La primera lleva el id que usa la validación. */
function opciones(nombre, id, lista, requerido) {
  return lista.map(([v, t], i) => `<label class="opcion"><input type="radio" name="${nombre}" value="${esc(v)}"${i === 0 && id ? ` id="${id}"` : ""}${requerido ? " required" : ""}><span>${esc(t)}</span></label>`).join("");
}

/** Preguntas del onboarding con ramas: cada una dice en «si» cuándo aparece. Todas obligatorias (ronda 3). */
function pasosPerfilHtml(cfg) {
  const o = cfg.formulario.onboarding;
  if (!o?.mostrarPerfil) return "";
  return (o.preguntas || []).map((q) => `<fieldset class="paso-f" data-paso="${esc(q.id)}" data-perfil${q.si ? ` data-si='${esc(JSON.stringify(q.si))}'` : ""} aria-describedby="e-p-${esc(q.id)}">
          <legend class="p-preg">${esc(q.pregunta)}</legend>
          ${q.ayuda ? `<p class="p-ayuda">${esc(q.ayuda)}</p>` : ""}
          <div class="opciones">${opciones("p_" + q.id, "", q.opciones, false)}</div>
          <span class="err" id="e-p-${esc(q.id)}"></span>
        </fieldset>`).join("\n        ");
}

/** Reunión 9-dic: abrir el dolor antes de las 3 noches (dolor → lo que ya intentó → si sigues igual → las 3 noches). */

/** 9-dic: dibujitos propios (sin librerías) para el dolor, las noches y las kasas. */
const ICONOS = {
  billetera: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="18" width="46" height="34" rx="6" fill="#FBA920"/><path d="M14 18l26-8 4 8" fill="none" stroke="#F5E6C8" stroke-width="3" stroke-linejoin="round"/><rect x="38" y="29" width="18" height="12" rx="4" fill="#101130"/><circle cx="45" cy="35" r="2.6" fill="#FBA920"/><path d="M20 58c2-3 5-3 7 0M30 58c2-3 5-3 7 0" stroke="#F5E6C8" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
  tienda: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 24l5-12h34l5 12z" fill="#FBA920"/><path d="M10 24c0 4 3 6 6.5 6S23 28 23 24c0 4 3 6 6.5 6S36 28 36 24c0 4 3 6 6.5 6S49 28 49 24c0 4 2 6 5 6" fill="none" stroke="#F5E6C8" stroke-width="3"/><rect x="14" y="30" width="36" height="22" rx="2" fill="#F5E6C8" opacity=".18"/><rect x="26" y="36" width="12" height="16" rx="2" fill="#FBA920"/><path d="M48 8l4 4m0-4l-4 4" stroke="#FBA920" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  grafico: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 54h46" stroke="#F5E6C8" stroke-width="3" stroke-linecap="round"/><rect x="14" y="38" width="8" height="14" rx="2" fill="#F5E6C8" opacity=".35"/><rect x="28" y="30" width="8" height="22" rx="2" fill="#F5E6C8" opacity=".55"/><rect x="42" y="20" width="8" height="32" rx="2" fill="#FBA920"/><path d="M12 32l14-10 10 6 16-16" fill="none" stroke="#FBA920" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M44 12h8v8" fill="none" stroke="#FBA920" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chancho: `<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="36" rx="20" ry="15" fill="#FBA920"/><circle cx="17" cy="26" r="5" fill="#FBA920"/><rect x="20" y="47" width="6" height="8" rx="2" fill="#FBA920"/><rect x="38" y="47" width="6" height="8" rx="2" fill="#FBA920"/><ellipse cx="52" cy="37" rx="5" ry="4" fill="#F5E6C8"/><circle cx="51" cy="37" r="1" fill="#101130"/><circle cx="54" cy="37" r="1" fill="#101130"/><circle cx="42" cy="31" r="2" fill="#101130"/><rect x="27" y="20" width="12" height="3" rx="1.5" fill="#101130"/><circle cx="33" cy="10" r="6" fill="#F5E6C8"/><path d="M33 7v6" stroke="#FBA920" stroke-width="2" stroke-linecap="round"/></svg>`
};
const icono = (id) => ICONOS[id] || "";

function dolorHtml(cfg) {
  const d = cfg.dolor;
  if (!d?.mostrar) return "";
  const lista = (xs, cls) => `<ul class="${cls}">${xs.map((x) => typeof x === "string" ? `<li>${esc(x)}</li>` : `<li>${x.icono ? `<span class="d-ico">${icono(x.icono)}</span>` : ""}<span>${esc(x.texto)}</span></li>`).join("")}</ul>`;
  return `<!-- 1b · el dolor -->
<section class="dolor osc" id="dolor" aria-labelledby="h-dolor">
  <div class="wrap">
    <span class="ceja revela">${esc(d.ceja)}</span>
    <h2 class="revela" id="h-dolor">${esc(d.titulo)}</h2>
    ${lista(d.puntos || [], "d-puntos revela")}
    <div class="d-intentos revela"><h3>${esc(d.intentosTitulo)}</h3>${lista(d.intentos || [], "d-tachado")}</div>
    <p class="d-sigues revela">${esc(d.siSigues)}</p>
    <p class="d-puente revela">${esc(d.puente)} <span aria-hidden="true">↓</span></p>
  </div>
</section>`;
}

/** 11-dic: video largo de Rodrigo en la 2ª sección de la landing: la «función» de la plaza de La Komu (marco con focos de marquesina, monedas pixel, barra por bloques). Referencia del marco: komusoftware.com. */
function vslHtml(cfg) {
  const v = cfg.vsl;
  if (!v?.mostrar || !v.video) return "";
  const titulo = esc(v.titulo || "").replace("primer millón", '<span class="oro">primer millón</span>').replace("La Komu", '<span class="oro">La Komu</span>');
  // dónde ha salido Rodrigo (15-dic): una franja debajo del video; sin medios no sale
  const medios = (v.salioEn?.medios || []).filter((m) => m?.nombre);
  const medio = (m) => {
    const logo = m.logo && /^[A-Za-z0-9_.-]+$/.test(m.logo) ? `<img src="/assets/img/${esc(m.logo)}" alt="" width="64" height="64" loading="lazy" decoding="async">` : "";
    const dentro = `${logo}<span>${m.tipo ? `<small>${esc(m.tipo)}</small>` : ""}<b>${esc(m.nombre)}</b></span>`;
    return `<li>${/^https:\/\//.test(m.url || "") ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${dentro}</a>` : dentro}</li>`;
  };
  const salio = medios.length ? `<div class="vsl-salio revela"><span class="ceja">${esc(v.salioEn.titulo || "Ha salido en")}</span><ul>${medios.map(medio).join("")}</ul></div>` : "";
  const PALOMA = `<i aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M5.5 10.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></i>`;
  const lista = (v.lista || []).filter(Boolean).map((t) => `<li>${PALOMA}<span>${esc(t)}</span></li>`).join("");
  const datos = (v.datos || []).map((d) => `<li><b>${esc(d.cifra)}</b><span>${esc(d.texto)}</span></li>`).join("");
  const moneda = (c) => `<img class="vsl-moneda ${c}" src="/assets/img/analiza-moneda.webp" alt="" width="39" height="39" loading="lazy" decoding="async">`;
  return `<!-- 2 · el video de Rodrigo -->
<section class="vsl osc" id="video" aria-labelledby="h-vsl">
  <div class="wrap">
    <div class="vsl-cab revela">${v.ceja ? `<span class="ceja">${esc(v.ceja)}</span>` : ""}<h2 id="h-vsl">${titulo}</h2>${v.firma ? `<p class="vsl-firma">${esc(v.firma)}</p>` : ""}</div>
    <div class="vsl-escena">
      ${moneda("m1")}${moneda("m2")}${moneda("m3")}
      <div class="vsl-marco" data-vsl>
        <div class="vsl-luz" aria-hidden="true"></div>
        <div class="vsl-pantalla">
          <video src="${esc(v.video)}"${v.poster ? ` poster="${esc(v.poster)}"` : ""} ${v.videoMovil ? ` data-movil="${esc(v.videoMovil)}"` : ""} playsinline muted preload="none" width="1280" height="720" aria-label="Video de Rodrigo, con subtítulos"></video>
          <button class="vsl-play" type="button" data-vsl-play><span class="vsl-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span><span><span class="vsl-largo">Escúchalo </span>${esc(v.escuchar || "con sonido")}</span></button>
        </div>
        <div class="vsl-luz abajo" aria-hidden="true"></div>
      </div>
      <div class="vsl-avance" aria-hidden="true"><div class="vsl-bloques"><i data-vsl-barra></i></div><span class="vsl-tiempo" data-vsl-tiempo>${esc(v.chip || "")}</span></div>
    </div>
    ${salio}
    ${lista ? `<div class="vsl-nec revela">${v.listaTitulo ? `<span class="ceja">${esc(v.listaTitulo)}</span>` : ""}<ul class="vsl-lista">${lista}</ul></div>` : ""}
    ${datos ? `<ul class="vsl-datos revela">${datos}</ul>` : ""}
    <div class="vsl-pie"><a class="btn" href="#registro" data-cta="video">${esc(v.boton || "Regístrame gratis")}</a></div>
  </div>
</section>`;
}

/** 9-dic: último paso. La kasa no se dice: «ya fue elegida» + video horizontal de Rodrigo. */
function kasaElegidaHtml(cfg, produccion) {
  const k = cfg.formulario.kasa;
  if (!k?.mostrar || k.modo !== "asignada" || !k.elegida) return "";
  const e = k.elegida;
  const video = e.video
    ? `<div class="kv"><video src="${esc(e.video)}"${e.poster ? ` poster="${esc(e.poster)}"` : ""} controls playsinline preload="none" width="640" height="360"></video></div>`
    : !produccion ? `<div class="kv kv-vacio"><span>Aquí va el video horizontal de Rodrigo (~1 min)</span></div><p class="nota-revision izq">Vista de revisión · falta: ${esc(e.falta || "el video")}</p>` : "";
  return `<div class="kasa-elegida solo-pasos"><p class="ke-texto"><span class="ke-candado" aria-hidden="true">${icono("chancho")}</span>${esc(e.texto)}</p>${video}</div>`;
}

/** Ronda 2: elegir kasa. Es obligatoria y decide a cuál de sus 2 grupos de WhatsApp entra la persona. */
function pasoKasaHtml(cfg, produccion) {
  const k = cfg.formulario.kasa;
  if (!k?.mostrar) return "";
  if (k.modo === "asignada") {
    const a = k.analisis || {};
    return `<div class="analiza" id="analiza" role="status" aria-live="polite" hidden data-ms="${Number(a.ms) || 3600}">
          <div class="a-pablo pensando" aria-hidden="true"><img alt="" width="180" height="180" data-src="/assets/img/pablo-pensando.webp"><span class="a-puntos"><i></i><i></i><i></i></span></div>
          <p class="a-titulo">${esc(a.titulo || "Pablo está analizando tus respuestas")}<span class="a-cursor" aria-hidden="true"></span></p>
          <div class="a-carga" aria-hidden="true"><span class="a-bloques">${"<i></i>".repeat(12)}</span><span class="a-pct">0%</span></div>
          <ol class="a-pasos">${(a.pasos || []).map((t) => `<li><span class="a-check" aria-hidden="true"></span>${esc(t)}</li>`).join("")}</ol>
          ${!produccion && k.falta ? `<p class="nota-revision izq">Vista de revisión · falta: ${esc(k.falta)}</p>` : ""}
        </div>`;
  }
  return `<fieldset class="paso-f" data-paso="kasa" data-perfil aria-describedby="e-p-kasa">
          <legend class="p-preg">${esc(k.pregunta)}</legend>
          ${k.ayuda ? `<p class="p-ayuda">${esc(k.ayuda)}</p>` : ""}
          <div class="opciones">${opciones("kasa", "", k.opciones, true)}</div>
          ${!produccion && k.falta ? `<p class="nota-revision izq">Vista de revisión · falta: ${esc(k.falta)}</p>` : ""}
          <span class="err" id="e-p-kasa"></span>
        </fieldset>`;
}

/** Ronda 2: links a las cuentas de Instagram, debajo de Rodrigo. Sin cuentas no sale (en revisión, un aviso). */
function instagramHtml(cfg, produccion) {
  const ig = cfg.komu.instagram;
  if (!ig || ig.mostrar === false) return "";
  const cuentas = (ig.cuentas || []).filter(([u]) => u);
  if (!cuentas.length) return produccion ? "" : `<div class="ig revela"><h3>${esc(ig.titulo)}</h3><p class="nota-revision izq">Vista de revisión · faltan las cuentas de Instagram (komu.instagram.cuentas)</p></div>`;
  const icono = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/></svg>`;
  return `<div class="ig revela"><h3>${esc(ig.titulo)}</h3><ul>${cuentas.map(([u, d]) => `<li><a href="https://www.instagram.com/${encodeURIComponent(u.replace(/^@/, ""))}/" target="_blank" rel="noopener">${icono}<span><b>@${esc(u.replace(/^@/, ""))}</b>${d ? `<small>${esc(d)}</small>` : ""}</span></a></li>`).join("")}</ul></div>`;
}


/** Imagen del último paso y de la página de gracias: el mismo cielo de la portada, con monedas que caen como confeti. */
function festejoSvg(id) {
  const conf = [[60, 40, 0], [120, 92, 1], [180, 30, 2], [250, 70, 0], [318, 28, 1], [380, 86, 2], [440, 44, 0], [96, 150, 2], [410, 150, 1], [30, 110, 1], [470, 112, 2]]
    .map(([x, y, k]) => k === 0 ? `<ellipse cx="${x}" cy="${y}" rx="9" ry="9" fill="#FBA920" stroke="#101130" stroke-width="1.6"/>` : k === 1 ? `<rect x="${x - 4}" y="${y - 9}" width="8" height="18" rx="2" fill="#FFF7E6" opacity=".8" transform="rotate(${(x * 7) % 60 - 30} ${x} ${y})"/>` : `<path d="M${x} ${y - 8}l2.4 5.6 5.6 2.4-5.6 2.4-2.4 5.6-2.4-5.6-5.6-2.4 5.6-2.4z" fill="#FBA920"/>`).join("");
  return `<svg viewBox="0 0 500 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Festejo: monedas y estrellas sobre el cielo de noche" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="fc${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101130"/><stop offset="1" stop-color="#262A6B"/></linearGradient></defs>
    <rect width="500" height="200" fill="url(#fc${id})"/>${conf}
    <path d="M0 176 Q90 150 180 166 T340 160 T500 156 V200 H0z" fill="#0B0C24"/>
    <g transform="translate(250 104)"><circle r="44" fill="#FBA920"/><circle r="44" fill="none" stroke="#FFF7E6" stroke-opacity=".35" stroke-width="10"/><path d="M-19 1l13 13 26-28" stroke="#101130" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
  </svg>`;
}

/** Calendario de diciembre con las 3 noches: se toca un día y se ve qué pasa esa noche. */
/** Portada de cada noche, hecha en SVG con el mismo cielo, luna y colores de la portada de la página. */
function portadaNoche(i) {
  const estrellas = [[40, 34], [96, 70], [150, 26], [232, 52], [300, 22], [372, 64], [430, 30], [470, 88], [60, 120], [404, 116]]
    .map(([x, y], k) => `<circle cx="${x}" cy="${y}" r="${k % 3 ? 1.2 : 1.9}" fill="#FFF7E6" opacity="${k % 2 ? .55 : .9}"/>`).join("");
  const motivo = [
    // 1 · controla tus gastos: un frasco que guarda monedas
    `<g transform="translate(250 92)"><rect x="-58" y="-10" width="116" height="20" rx="4" fill="#FBA920"/><path d="M-50 10h100v94a16 16 0 0 1-16 16h-68a16 16 0 0 1-16-16z" fill="#FFF7E6" fill-opacity=".1" stroke="#FFF7E6" stroke-width="3"/>${[[-22, 98], [6, 98], [32, 98], [-8, 84], [20, 84], [6, 70]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="15" ry="6" fill="#FBA920" stroke="#101130" stroke-width="2"/>`).join("")}<circle cx="58" cy="-34" r="12" fill="#FBA920"/><path d="M58 -40v12M54 -36h8" stroke="#101130" stroke-width="2.4" stroke-linecap="round"/><path d="M44 -24q-14 8-24 14" stroke="#FBA920" stroke-width="2.4" stroke-dasharray="4 5" fill="none"/></g>`,
    // 2 · aumenta tus ingresos: tres torres que suben
    `<g transform="translate(250 196)">${[[-78, 44], [-18, 80], [42, 124]].map(([x, h], k) => `<rect x="${x}" y="${-h}" width="40" height="${h}" fill="${k === 2 ? "#FBA920" : "#FFF7E6"}" fill-opacity="${k === 2 ? 1 : .16 + k * .14}"/>`).join("")}<path d="M-96 -58 L-30 -92 L22 -112 L84 -150" stroke="#FBA920" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M70 -152 L86 -151 L82 -136" stroke="#FBA920" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`,
    // 3 · multiplica tu capital: un árbol que da monedas
    `<g transform="translate(250 196)"><path d="M0 0v-62M0 -40l-26 -22M0 -50l22 -20" stroke="#FFF7E6" stroke-width="6" stroke-linecap="round" fill="none"/>${[[0, -104, 20], [-40, -82, 16], [40, -86, 17], [-24, -128, 14], [26, -130, 15], [-62, -112, 12], [62, -118, 12], [0, -150, 12]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FBA920" stroke="#101130" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r * .55}" fill="none" stroke="#101130" stroke-opacity=".35" stroke-width="1.5"/>`).join("")}</g>`,
  ][i] || "";
  return `<svg viewBox="0 0 500 230" role="img" aria-label="Portada de la noche ${i + 1}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="cielo${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101130"/><stop offset="1" stop-color="#262A6B"/></linearGradient></defs>
    <rect width="500" height="230" fill="url(#cielo${i})"/>${estrellas}
    <circle cx="440" cy="54" r="22" fill="#F5E6C8"/><circle cx="450" cy="48" r="20" fill="url(#cielo${i})"/>
    <path d="M0 200 Q80 176 160 192 T330 188 T500 182 V230 H0z" fill="#0B0C24"/>
    ${motivo}
    <text x="26" y="206" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="44" fill="#FBA920" opacity=".95">0${i + 1}</text>
  </svg>`;
}

// «Qué aprenderás»: un punto por noche y una línea de cierre (config › aprenderas)
function aprenderasHtml(cfg) {
  const a = cfg.aprenderas || {};
  const puntos = (a.puntos || []).filter((p) => p?.[1]);
  if (!puntos.length) return "";
  return `<div class="wrap apr revela">
    <ol class="apr-lista">${puntos.map(([n, t]) => `<li><span class="ceja">${esc(n)}</span><p>${esc(t)}</p></li>`).join("")}</ol>
    ${a.cierre ? `<p class="apr-cierre">${esc(a.cierre)}</p>` : ""}
  </div>`;
}

function calendarioHtml(cfg) {
  const [anio, mes] = cfg.noches[0].fecha.split("-").map(Number);
  // 15-dic: solo la semana del bootcamp (de lunes a domingo), no el mes entero
  const DIA = 86400000;
  const t0 = Date.parse(cfg.noches[0].fecha + "T00:00:00Z"), t1 = Date.parse(cfg.noches.at(-1).fecha + "T00:00:00Z");
  const lunes = t0 - ((new Date(t0).getUTCDay() + 6) % 7) * DIA;
  const domingo = t1 + ((7 - new Date(t1).getUTCDay()) % 7) * DIA;
  const noche = new Map(cfg.noches.map((n, i) => [n.fecha, i]));
  const celdas = [];
  for (let t = lunes; t <= domingo; t += DIA) {
    const f = new Date(t).toISOString().slice(0, 10), d = Number(f.slice(8));
    const i = noche.get(f);
    celdas.push(i === undefined
      ? `<span class="c-d" data-f="${f}">${d}</span>`
      : `<button class="c-d c-n" type="button" data-f="${f}" data-noche="${i}" aria-pressed="${i === 0}" aria-controls="cal-panel" aria-label="Noche ${i + 1}, ${esc(cfg.noches[i].dia)}">${d}<small>Noche ${i + 1}</small></button>`);
  }
  const mesNombre = new Intl.DateTimeFormat("es", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mes - 1, 1)));
  const paneles = cfg.noches.map((n, i) => `<div class="cal-noche" data-panel="${i}"${i ? " hidden" : ""}>
        <div class="c-portada">${portadaNoche(i)}</div>
        <span class="ceja">Noche ${i + 1} · ${esc(n.dia)} · ${esc(cfg.horaTexto)}</span>
        ${n.dolor ? `<p class="c-dolor">${n.icono ? `<i class="c-ico">${icono(n.icono)}</i>` : ""}<span>El problema</span>${esc(n.dolor)}</p>` : ""}
        <h3>${esc(n.titulo || "noche " + (i + 1))}</h3>
        <p class="c-tema">${esc(n.tema)}</p>
        <p class="c-falta" data-falta="${i}"></p>
      </div>`).join("");
  return `<div class="cal revela">
    <div class="cal-mes cal-semana">
      <div class="cal-cab"><b>Esta semana</b> ${esc(mesNombre)} ${anio}</div>
      <div class="cal-sem" aria-hidden="true"><span>Lu</span><span>Ma</span><span>Mi</span><span>Ju</span><span>Vi</span><span>Sá</span><span>Do</span></div>
      <div class="cal-dias">${celdas.join("")}</div>
      <p class="cal-ley"><span class="l-n"></span>Noche del bootcamp <span class="l-h"></span>Hoy</p>
    </div>
    <div class="cal-det" id="cal-panel" aria-live="polite">
      ${paneles}
      <p class="c-trae">Las 3 noches · ${esc(cfg.horaTexto)} hora Lima · trae papel y lápiz</p>
    </div>
  </div>`;
}

function membresiaHtml(cfg) {
  const m = cfg.membresia;
  if (!m?.mostrar) return "";
  const destacadas = (m.destacadas || []).map((d, i) => `<li class="revela"><button class="dest" type="button" data-img="/assets/membresia/${d.img}-1460.webp" data-titulo="${esc(d.titulo)}" data-linea="${esc(d.linea)}" data-grupo="${esc(d.nombre + " · " + d.cuando)}" aria-haspopup="dialog"><span class="img"><img src="/assets/membresia/${d.img}-600.webp" alt="" width="600" height="296" loading="lazy" decoding="async"><span class="cuando">${esc(d.cuando)}</span></span><span class="d-cuerpo"><span class="n">${String(i + 1).padStart(2, "0")} · ${esc(d.nombre)}</span><span class="t">${esc(d.titulo)}</span><span class="v">${esc(d.linea)}</span></span></button></li>`).join("");
  const base = (m.destacadas || []).length;
  const tarjetas = m.portadas.map(([img, g, titulo, linea], i) => `<li><button class="tarjeta" type="button" data-img="/assets/membresia/${img}-1460.webp" data-titulo="${esc(titulo)}" data-linea="${esc(linea)}" data-grupo="${esc(m.grupos[g])}" aria-haspopup="dialog"><span class="img"><img src="/assets/membresia/${img}-600.webp" alt="" width="600" height="296" loading="lazy" decoding="async"></span><span class="n">${String(base + i + 1).padStart(2, "0")}</span><span class="t"><span>${esc(titulo)}</span></span><span class="v">${esc(m.grupos[g])}</span></button></li>`).join("");
  return `<!-- 4 · la membresía -->
<section class="ben osc" id="adentro" aria-labelledby="h-ben">
  <div class="wrap">
    <div class="cab ben-cab revela"><div><span class="ceja">La membresía</span><h2 id="h-ben">${esc(m.titulo)}</h2></div><p>${esc(m.apoyo)}</p></div>
    <ul class="destacadas">${destacadas}</ul>
    <div class="resto">
      <button class="btn linea ver-todo" type="button" aria-expanded="false" aria-controls="resto-lista"><span class="cerrado">Ver todo lo demás (${m.portadas.length})</span><span class="abierto">ocultar</span></button>
      <ul class="rejilla" id="resto-lista" hidden>${tarjetas}</ul>
    </div>
    <p class="ben-acc"><a class="btn" href="#registro" data-cta="membresia">Regístrame gratis al bootcamp</a></p>
  </div>
  <dialog class="detalle" id="detalle" aria-labelledby="d-titulo">
    <button class="cerrar" type="button" data-cerrar aria-label="Cerrar">×</button>
    <img id="d-img" alt="" width="1460" height="720">
    <div class="cuerpo"><span class="ceja" id="d-grupo"></span><h3 id="d-titulo"></h3><p id="d-linea"></p><a class="btn chico" href="#registro" data-cerrar>Regístrame gratis al bootcamp</a></div>
  </dialog>
</section>`;
}

function semanaHtml(cfg) {
  const w = cfg.semana;
  if (!w?.mostrar) return "";
  return `<!-- 5 · así se ve una semana -->
<section class="semana cla" id="semana" aria-labelledby="h-sem">
  <div class="wrap cab">
    <div><span class="ceja">La komu por dentro</span><h2 id="h-sem">Así se ve una semana</h2></div>
    <div><div class="filas">${w.filas.map(([dia, t, d]) => `<div class="fila"><span class="dia">${esc(dia)}</span><p><b>${esc(t)}</b>${esc(d)}</p></div>`).join("")}</div>
    <p class="semana-nota">${esc(w.nota)}</p></div>
  </div>
</section>`;
}

/** Lo que cambia en la página de un plan en cuotas (/unete/?plan=2): el precio que se lee es el de la cuota, también en el título
 *  y en la vista previa del link. El resto (sello, detalle con el total, preguntas) lo acomoda oferta.js. */
export function ofertaPlanCtx(plan) {
  const cuotas = `${String(plan.titulo || "").toLowerCase()} de ${plan.precio}`; // «2 cuotas de US$ 150»
  return { ofPrecio: plan.precio, ofPrecioTitulo: cuotas, ofFrase: "en " + cuotas, ofAhorro: plan.titulo, ...(plan.detalle ? { ofPrecioNota: plan.detalle } : {}) };
}

/** La página de venta de la oferta (/unete/) y su página de vuelta: textos de config/evento.json › oferta, ya armados en HTML. */
const ICONO_OFERTA = { komu: "🏘️", vivo: "🎥", reto: "🏁", llamada: "📞", chocolatada: "☕", marketplace: "🛍️" };
/** La frase de cupos de la vista previa de /unete/: con tope (OFERTA_QUEDAN_MAXIMO u oferta.quedanMaximo) por debajo del total, «Solo quedan N cupos». */
function fraseCupos(o, env) {
  const cupos = Math.max(1, Math.floor(Number(o.cupos) || 50));
  const crudo = String(env?.OFERTA_QUEDAN_MAXIMO ?? "").trim() !== "" ? String(env.OFERTA_QUEDAN_MAXIMO).trim() : String(o.quedanMaximo ?? "").trim();
  const tope = /^\d+$/.test(crudo) ? Number(crudo) : Infinity;
  return tope < cupos ? `Solo quedan ${tope} ${tope === 1 ? "cupo" : "cupos"}` : `Solo ${cupos} cupos`;
}

/** «Agenda tu llamada 1 a 1» (18-dic, Rodrigo): cuando ya cerró el registro al bootcamp, el mismo formulario vuelve a abrirse para que
 *  la gente deje sus datos y pida su llamada. Se apaga con LLAMADA=no; en producción necesita su lista de Brevo (BREVO_LIST_ID_LLAMADAS). */
export function llamadaActiva(cfg, env = {}) {
  if (!cfg.llamada?.mostrar || !cfg.sala?.cierreRegistro) return false;
  if (/^(no|0|false|apagado)$/i.test(String(env.LLAMADA || "").trim())) return false;
  return env.MODO !== "produccion" || Number(env.BREVO_LIST_ID_LLAMADAS) > 0;
}
/** La cabecera de la portada en modo llamada (20-dic): lo que leen Google y la vista previa de WhatsApp sale del servidor, y seguía
 *  anunciando el bootcamp gratis con sus fechas. Usa textos que ya están en la página (llamada.titulo, bajada, mini); sin datos de evento. */
export function llamadaCabeceraCtx(cfg, env = {}) {
  if (!llamadaActiva(cfg, env)) return null;
  const l = cfg.llamada, pp = l.portada || {}, siteUrl = (env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const frase = [l.bajada, l.mini].map((x) => String(x || "").trim().replace(/\.$/, "")).filter(Boolean).join(". ");
  return {
    tituloPagina: pp.tituloPagina || `${l.titulo} · La Komu`,
    metaDescripcion: pp.descripcion || frase + ".",
    ogTitulo: l.titulo || pp.tituloPagina || "La Komu",
    ogDescripcion: pp.descripcion || frase + ".",
    ogImagen: siteUrl + "/assets/img/og-llamada-1200x630.jpg",
    ogAlt: `La Komu: ${String(l.titulo || "").replace(/^./, (c) => c.toLowerCase())}`,
    jsonld: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "La Komu", url: siteUrl + "/", logo: siteUrl + "/apple-touch-icon.png" }).replace(/</g, "\\u003c"),
  };
}
/** Lo que landing.js cambia en la portada y en el formulario cuando está en modo llamada. Textos: config › llamada. */
export function llamadaPortada(cfg, env) {
  if (!llamadaActiva(cfg, env)) return null;
  const t = cfg.llamada;
  const borrado = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" }).format(new Date(cfg.borradoDatos + "T12:00:00-05:00"));
  const out = { url: "/llamada/", avisoCorto: String(t.avisoCorto || "").replace("{borrado}", borrado) };
  for (const k of ["boton", "botonCorto", "ceja", "titulo", "bajada", "mini", "abrir", "tituloForm", "preguntaCorreo", "ayudaCorreo", "ayudaWhatsapp", "enviando", "felicitaciones", "pregunta", "botonFinal", "oferta", "barra"]) out[k] = String(t[k] || "");
  // la portada en modo llamada (18-dic, audio de Rodrigo de la 1:29 p. m.): título de la pestaña, el enlace del menú y el cierre del bloque de dolor
  const pp = t.portada || {};
  for (const k of ["tituloPagina", "nav", "dolorPuente", "preguntasTitulo"]) out[k] = String(pp[k] || "");
  return out;
}
/** La página a la que llega quien pidió su llamada (/llamada/). El botón: LLAMADA_LINK (un https para elegir día y hora) o, si no hay,
 *  el WhatsApp del equipo (LLAMADA_WHATSAPP, o el de la oferta) con un mensaje ya escrito; {nombre} lo completa el navegador. */
export function llamadaCtx(cfg, env = {}) {
  const l = cfg.llamada?.listo || {};
  const link = /^https:\/\/\S+$/.test(String(env.LLAMADA_LINK || "").trim()) ? String(env.LLAMADA_LINK).trim() : "";
  const wa = String(env.LLAMADA_WHATSAPP || env.OFERTA_WHATSAPP || "").replace(/\D/g, "");
  const boton = link
    ? `<a class="btn grande" id="ll-boton" href="${esc(link)}" target="_blank" rel="noopener" data-cta="llamada-agenda">${esc(l.botonAgenda || "Elegir día y hora")}</a>`
    : wa.length >= 9 ? `<a class="btn grande" id="ll-boton" href="https://wa.me/${wa}" target="_blank" rel="noopener" data-cta="llamada-whatsapp" data-wa="${wa}" data-msg="${esc(l.mensaje || "")}">${esc(l.botonWhatsapp || "Escribir por WhatsApp")}</a>` : "";
  return {
    llCeja: l.ceja || "", llTitulo: l.titulo || "Recibimos tus datos", llTexto: link ? l.textoAgenda || l.texto || "" : l.texto || "",
    llPasos: (link ? l.pasosAgenda || l.pasos || [] : l.pasos || []).map((p) => `<li><b>${esc(p.titulo || "")}</b><span>${esc(p.texto || "")}</span></li>`).join(""),
    llBotonHtml: boton,
    // la sección de la llamada en el aviso de privacidad: solo si el formulario de llamada está prendido
    llPrivacidadHtml: llamadaActiva(cfg, env) && cfg.llamada.privacidad?.titulo
      ? `<h2>${esc(cfg.llamada.privacidad.titulo)}</h2>` + (cfg.llamada.privacidad.parrafos || []).map((x) => `<p>${esc(x)}</p>`).join("") + `<p>Versión de esta sección: ${esc(cfg.llamada.avisoVersion || "")}</p>`
      : "",
    llOfertaHtml: ofertaPublica(cfg, env) && l.oferta ? `<a class="enl" href="/unete/" data-cta="llamada-oferta">${esc(l.oferta)}</a>` : "",
    ...llamadaPortadaHtml(cfg, env, !!link),
  };
}

/** Lo que la portada muestra solo en modo llamada (18-dic, audio de Rodrigo de la 1:29 p. m.): «Así es tu llamada» en el lugar de la fecha
 *  del bootcamp y las preguntas de la llamada. Sale oculto en el HTML y landing.js lo destapa cuando ya cerró el registro. Textos: llamada.portada. */
function llamadaPortadaHtml(cfg, env, conAgenda) {
  const p = cfg.llamada?.portada;
  if (!llamadaActiva(cfg, env) || !p?.pasos?.length) return { llComoHtml: "", llFaqHtml: "" };
  const pasos = p.pasos.map((x, i) => (i === 1 && conAgenda && p.pasoAgenda?.titulo ? p.pasoAgenda : x));
  return {
    llComoHtml: `<section class="como osc" id="como" aria-labelledby="h-como" hidden>
  <div class="wrap">
    <span class="ceja revela">${esc(p.comoCeja || "")}</span>
    <h2 class="revela" id="h-como">${esc(p.comoTitulo || "")}</h2>
    <ol class="como-pasos revela">${pasos.map((x) => `<li><b>${esc(x.titulo || "")}</b><span>${esc(x.texto || "")}</span></li>`).join("")}</ol>
    <div class="como-pie revela"><a class="btn" href="#registro" data-cta="como">${esc(cfg.llamada.boton || "")}</a><div class="medidor" data-medidor hidden></div></div>
  </div>
</section>`,
    llFaqHtml: (p.preguntas || []).filter((x) => x?.p && x?.r).map((x) => `<details data-llamada hidden><summary>${esc(x.p)}<span class="signo" aria-hidden="true"></span></summary>
        <div class="r"><p>${esc(x.r)}</p></div></details>`).join("\n      "),
  };
}

/** Los cupos de La Komu en la portada (18-dic, Rodrigo): cuando ya cerró el registro al bootcamp y la oferta sigue abierta, landing.js
 *  pregunta a /api/oferta cuántos quedan y los pone arriba, con los botones hacia /unete/. Textos: oferta.portada. Sin oferta o sin textos, null. */
export function portadaOferta(cfg, env) {
  const pub = ofertaPublica(cfg, env), t = cfg.oferta?.portada;
  if (!pub || !t) return null;
  const txt = (k, d = "") => String(t[k] || d);
  return { url: "/unete/", ceja: txt("ceja"), cupos: txt("cupos", "cupos disponibles"), cupo: txt("cupo", "cupo disponible"), boton: txt("boton", pub.boton), nota: txt("nota"),
    aviso: txt("aviso"), aviso1: txt("aviso1"), avisoLlenos: txt("avisoLlenos"), avisoCuando: txt("avisoCuando"), barra: txt("barra"), llenos: pub.llenos,
    // «6 de 30 cupos disponibles», junto al botón (18-dic, audio de Rodrigo de la 1:29 p. m.). {n} = los que quedan, {t} = el total
    medidor: txt("medidor", "{n} de {t} cupos disponibles"), medidor1: txt("medidor1"), medidorDetalle: txt("medidorDetalle"), barraCupos: txt("barraCupos") };
}

export function ofertaCtx(cfg, env) {
  // MIEMBROS_ACCESO_PRONTO: la zona de miembros abre después de la venta; los textos que hablan de entrar al toque usan su versión de oferta.pronto
  const pronto = /^(1|si|sí|true)$/i.test(String(env?.MIEMBROS_ACCESO_PRONTO || "").trim()) ? cfg.oferta?.pronto || {} : null;
  const o = { ...(cfg.oferta || {}), ...(pronto ? { ...(pronto.pasos ? { pasos: pronto.pasos } : {}), ...(pronto.listo ? { listo: { ...(cfg.oferta?.listo || {}), ...pronto.listo } } : {}) } : {}) };
  const pub = ofertaPublica(cfg, env);
  const ico = (i) => (i === "pablo" ? `<img src="/assets/img/logo-pablo.webp" alt="" width="34" height="34" loading="lazy" decoding="async">` : `<span aria-hidden="true">${ICONO_OFERTA[i] || "⭐"}</span>`);
  const preguntas = (o.preguntas || []).filter((q) => !q.si || (q.si === "cuotas" && pub?.cuotas) || (q.si === "planes" && (pub?.planes || []).length > 1));
  return {
    ofertaJson: JSON.stringify(pub).replace(/</g, "\\u003c"),
    ofNombre: o.nombre || "La Komu",
    ofCeja: o.ceja || "",
    ofTitulo: o.titulo || "Entra a La Komu",
    ofBajada: o.bajada || "",
    ofPrecio: o.precioTexto || "",
    // el título de la pestaña y la vista previa del link (lo que muestra WhatsApp al pegarlo); los links de cuotas ponen los suyos
    ofPrecioTitulo: o.precioTexto || "",
    ofFrase: "por " + (o.precioTexto || ""),
    ofAntes: o.antesTexto || "",
    ofAhorro: o.ahorro || "",
    ofPrecioNota: o.precioNota || "",
    ofCupos: Math.max(1, Math.floor(Number(o.cupos) || 50)),
    // la vista previa del link (WhatsApp, Instagram) dice los cupos que quedan según el tope (16-dic, Rodrigo): «Solo quedan 39 cupos»
    ofCuposFrase: fraseCupos(o, env),
    ofCierraTexto: o.cierraTexto || "",
    ofBoton: o.boton || "Quiero entrar",
    ofPago: o.pago || "",
    ofValor: Number(o.valor) || 0,
    ofMoneda: o.moneda || "USD",
    ofIncluyeTitulo: o.incluyeTitulo || "Lo que incluye",
    ofIncluyeHtml: (o.incluye || []).map((b) => `<li><i class="of-ico">${ico(b.icono)}</i><div><b>${esc(b.titulo)}</b><p>${esc(b.texto)}</p></div></li>`).join(""),
    ofIncluyeN: (o.incluye || []).length,
    ofDentroTitulo: o.dentroTitulo || "",
    ofDentroTexto: o.dentroTexto || "",
    ofPortadasHtml: (o.dentroPortadas || []).filter((x) => /^[A-Za-z0-9_-]+$/.test(x)).map((x) => `<li><img src="/assets/membresia/${x}-600.webp" alt="" width="600" height="296" loading="lazy" decoding="async"></li>`).join(""),
    ofPasosTitulo: o.pasosTitulo || "",
    ofPasosHtml: (o.pasos || []).map((p, i) => `<li><span class="of-n">${i + 1}</span><div><b>${esc(p.titulo)}</b><p>${esc(p.texto)}</p></div></li>`).join(""),
    // «ver»: la pregunta es solo para el link de 1 pago ("pago") o solo para los de cuotas ("cuotas"); estas nacen ocultas y las muestra la página
    ofPreguntasHtml: preguntas.map((q) => `<details${q.ver === "pago" || q.ver === "cuotas" ? ` data-ver="${q.ver}"${q.ver === "cuotas" ? " hidden" : ""}` : ""}><summary>${esc(q.p)}</summary><p>${esc(pronto && q.rPronto ? q.rPronto : q.r)}</p></details>`).join(""),
    ofAntesTitulo: o.antes?.titulo || "", ofAntesTexto: o.antes?.texto || "",
    ofCerradoTitulo: o.cerrado?.titulo || "", ofCerradoTexto: o.cerrado?.texto || "",
    // con la oferta cerrada, lo que sigue abierto es la llamada 1 a 1: el botón principal lleva al formulario de la portada (20-dic)
    ofCerradoLlamadaHtml: llamadaActiva(cfg, env) && cfg.llamada.boton ? `<a class="btn g-bot" href="/#registro" data-cta="oferta-cerrada-llamada">${esc(cfg.llamada.boton)}</a>` : "",
    ofListoTitulo: o.listo?.titulo || "¡Listo!", ofListoTexto: o.listo?.texto || "",
    ofListoPasos: (o.listo?.pasos || []).map((t) => `<li>${esc(t)}</li>`).join(""),
    // sin botón cuando la zona de miembros todavía no abre (listo.boton vacío)
    ofListoBotonHtml: o.listo?.boton === "" ? "" : `<div class="botones vip-botones"><a class="btn grande" href="/miembros/">${esc(o.listo?.boton || "Entrar")}</a></div>`,
    ofListoFallo: o.listo?.fallo || "El pago no se completó",
  };
}

/** Lo que gracias necesita del Pase VIP: solo las kasas con cobro (VIP_WHOP_<KASA>) y con «incluye». null = no se muestra. */
export function vipGracias(cfg, env) {
  const v = cfg.vip;
  if (!v?.mostrar) return null;
  const cobros = cobrosVip(Object.keys(v.kasas || {}), env);
  const kasas = {};
  for (const [id, k] of Object.entries(v.kasas || {})) {
    const incluye = [].concat(k?.incluye || []).filter(Boolean);
    if (incluye.length && cobros[id]) kasas[id] = { bajada: k.bajada || "", incluye, link: cobros[id].link };
  }
  if (!Object.keys(kasas).length) return null;
  const hasta = Date.parse(v.hasta || cfg.sala?.cierreRegistro || "");
  return { ceja: v.ceja, titulo: v.titulo, texto: v.texto, notas: v.notas || [], boton: v.boton, pago: v.pago, valor: v.valor, moneda: v.moneda, hasta: Number.isFinite(hasta) ? hasta : null, kasas };
}
