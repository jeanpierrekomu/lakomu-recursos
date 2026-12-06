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
    titulo: `${cfg.nombre} · webinar en vivo con ${cfg.anfitrion}`,
    desc: `3 noches en vivo (${cfg.fechasCorto}). el link de cada noche llega al grupo de WhatsApp del webinar y a tu correo · trae papel y lápiz · dudas a ${cfg.legal.contacto}`,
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
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${e("en 30 minutos empieza el webinar")}`, "TRIGGER:-PT30M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].map(plegar).join("\r\n") + "\r\n";
}

export function contexto(cfg, env, css) {
  const siteUrl = (env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const produccion = env.MODO === "produccion";
  const noches = cfg.noches.map((n) => ({ ...n, inicio: inicioNoche(n.fecha, cfg.hora, cfg.desfaseUTC) }));
  const s = cfg.sala;
  const cupo = s.mostrarCupo ? ` con ${s.cupo} lugares` : "";
  const compartirTxt = `del ${cfg.noches[0].dia} al ${cfg.noches.at(-1).dia} de diciembre a las ${cfg.horaTexto} (hora Lima) hay 3 clases gratis y en vivo de ${cfg.anfitrion} para empezar a ordenar la plata e invertir desde cero, yo ya me registré: ${siteUrl}/?utm_source=referido&utm_medium=whatsapp&utm_campaign=${cfg.utm.campaign}&utm_content=gracias-compartir`;
  const borrado = new Date(cfg.borradoDatos + "T12:00:00-05:00");

  return {
    nombre: cfg.nombre,
    anfitrion: cfg.anfitrion,
    titular: cfg.titular,
    bajada: cfg.bajada,
    fechasTexto: cfg.fechasTexto,
    fechasCorto: cfg.fechasCorto,
    horaTexto: cfg.horaTexto,
    primeraNoche: cfg.noches[0].dia,
    plataforma: s.plataforma,
    siteUrl,
    noindex: !produccion,
    css,
    nochesHtml: cfg.noches.map((n, i) => `<li><span class="n"><small>noche ${i + 1}</small>${esc(n.dia)}</span><span>${esc(n.tema)}</span></li>`).join(""),
    salaTexto: `el link de cada noche te llega al grupo de WhatsApp y a tu correo<br>la sala es ${esc(s.plataforma)}${esc(cupo)}; si se llena, lo ves en vivo por ${esc(s.respaldo)}`,
    faqComoEntro: `te registras acá y entras al grupo de WhatsApp del webinar. por ahí, y por correo, te llega el link de ${esc(s.plataforma)} de cada noche. si la sala se llena${s.mostrarCupo ? ` (son ${esc(s.cupo)} lugares)` : ""}, lo ves en vivo por ${esc(s.respaldo)}`,
    komuRodrigo: cfg.komu.rodrigo,
    komuQueEs: cfg.komu.queEs,
    galeriaHtml: galeriaHtml(cfg, produccion),
    membresiaHtml: membresiaHtml(cfg),
    semanaHtml: semanaHtml(cfg),
    navTercero: cfg.membresia?.mostrar ? "adentro" : "preguntas",
    navTerceroTexto: cfg.membresia?.mostrar ? "la membresía" : "preguntas",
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
    grupoUrl: env.WHATSAPP_GRUPO_URL || "",
    googleCalUrl: googleCalUrl(cfg),
    compartirUrl: "https://wa.me/?text=" + encodeURIComponent(compartirTxt),
    borradoTexto: new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" }).format(borrado),
    datosJson: JSON.stringify({ noches: noches.map((n) => ({ inicio: n.inicio, dia: n.dia })), duracionMin: cfg.duracionMin, waObligatorio: cfg.formulario.whatsappObligatorio }).replace(/</g, "\\u003c"),
    jsonld: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "EventSeries",
      name: `${cfg.nombre} · webinar gratis con ${cfg.anfitrion}`,
      description: cfg.bajada,
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      isAccessibleForFree: true,
      location: { "@type": "VirtualLocation", url: siteUrl + "/" },
      organizer: { "@type": "Organization", name: "La Komu", url: siteUrl + "/" },
      subEvent: noches.map((n, i) => ({ "@type": "Event", name: `${cfg.nombre} · noche ${i + 1}`, startDate: n.inicio, endDate: new Date(Date.parse(n.inicio) + cfg.duracionMin * 60000).toISOString(), eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode", location: { "@type": "VirtualLocation", url: siteUrl + "/" } })),
    }).replace(/</g, "\\u003c"),
  };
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
  const fig = (f, i) => `<figure><img src="/assets/fotos/${esc(f.archivo)}" alt="${esc(f.alt)}" width="${f.ancho}" height="${f.alto}" loading="lazy" decoding="async"><figcaption><span>${esc(f.pie)}</span><span>${String(i + 1).padStart(2, "0")} / ${String(fotos.length).padStart(2, "0")}</span></figcaption></figure>`;
  const [grande, ...resto] = fotos;
  const sinPermiso = fotos.some((f) => !f.permiso);
  return `<div class="centro"><span class="ceja">la komu</span><h2>${esc(g.titulo)}</h2><p class="apoyo">${esc(g.apoyo)}</p></div>
    <div class="galeria"><div class="g-ancha">${fig(grande, 0)}</div>${resto.length ? `<div class="g-par">${resto.map((f, i) => fig(f, i + 1)).join("")}</div>` : ""}</div>
    ${sinPermiso ? `<p class="nota-revision">vista de revisión: estas fotos no salen en la web pública hasta tener el permiso escrito de las personas</p>` : ""}`;
}

function membresiaHtml(cfg) {
  const m = cfg.membresia;
  if (!m?.mostrar) return "";
  const filtros = `<div class="filtros" role="group" aria-label="filtrar por tipo"><button type="button" aria-pressed="true" data-g="todo">todo</button>${Object.entries(m.grupos).map(([k, v]) => `<button type="button" aria-pressed="false" data-g="${k}">${esc(v)}</button>`).join("")}</div>`;
  const tarjetas = m.portadas.map(([img, g, titulo, linea], i) => `<li data-g="${g}"><button class="tarjeta" type="button" data-i="${i}" data-img="/assets/membresia/${img}-1460.webp" data-titulo="${esc(titulo)}" data-linea="${esc(linea)}" data-grupo="${esc(m.grupos[g])}" aria-haspopup="dialog"><span class="img"><img src="/assets/membresia/${img}-600.webp" alt="" width="600" height="296" loading="lazy" decoding="async"></span><span class="n">${String(i + 1).padStart(2, "0")}</span><span class="t"><span>${esc(titulo)}</span></span><span class="v">${esc(m.grupos[g])}</span></button></li>`).join("");
  return `<!-- 4 · la membresía -->
<section class="ben osc" id="adentro" aria-labelledby="h-ben">
  <div class="wrap">
    <div class="cab ben-cab"><div><span class="ceja">la membresía</span><h2 id="h-ben">${esc(m.titulo)}</h2></div><p>${esc(m.apoyo)}</p></div>
    ${filtros}
    <ul class="rejilla">${tarjetas}</ul>
    <p class="ben-acc"><a class="btn" href="#registro" data-cta="membresia">regístrame gratis al webinar</a></p>
  </div>
  <dialog class="detalle" id="detalle" aria-labelledby="d-titulo">
    <button class="cerrar" type="button" data-cerrar aria-label="cerrar">×</button>
    <img id="d-img" alt="" width="1460" height="720">
    <div class="cuerpo"><span class="ceja" id="d-grupo"></span><h3 id="d-titulo"></h3><p id="d-linea"></p><a class="btn chico" href="#registro" data-cerrar>regístrame gratis al webinar</a></div>
  </dialog>
</section>`;
}

function semanaHtml(cfg) {
  const w = cfg.semana;
  if (!w?.mostrar) return "";
  return `<!-- 5 · así se ve una semana -->
<section class="semana cla" id="semana" aria-labelledby="h-sem">
  <div class="wrap cab">
    <div><span class="ceja">la komu por dentro</span><h2 id="h-sem">así se ve una semana</h2></div>
    <div><div class="filas">${w.filas.map(([dia, t, d]) => `<div class="fila"><span class="dia">${esc(dia)}</span><p><b>${esc(t)}</b>${esc(d)}</p></div>`).join("")}</div>
    <p class="semana-nota">${esc(w.nota)}</p></div>
  </div>
</section>`;
}
