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
    fotosHtml: cfg.komu.fotosPublicas && cfg.komu.fotos.length
      ? `<div class="fotos">${cfg.komu.fotos.map((f) => `<figure><img src="${esc(f.src)}" alt="${esc(f.alt)}" width="${f.ancho}" height="${f.alto}" loading="lazy" decoding="async"><figcaption>${esc(f.pie)}</figcaption></figure>`).join("")}</div>`
      : "",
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
