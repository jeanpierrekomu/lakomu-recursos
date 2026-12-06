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
    calendarioHtml: calendarioHtml(cfg),
    dolorHtml: dolorHtml(cfg),
    ofertaHtml: ofertaHtml(cfg, produccion, env),
    pabloUrl: cfg.pablo?.url || "https://usapablo.com",
    pabloPie: cfg.pablo?.pie || "",
    opcionesOcupacion: opciones("ocupacion", "f-ocup", OCUPACION_TEXTOS, true),
    pasosPerfilHtml: pasosPerfilHtml(cfg),
    rodrigoHtml: rodrigoHtml(cfg, produccion),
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
    datosJson: JSON.stringify({ noches: noches.map((n) => ({ inicio: n.inicio, dia: n.dia, fecha: n.fecha })), duracionMin: cfg.duracionMin, desfaseMs: cfg.desfaseUTC * 3600000, horaTexto: cfg.horaTexto, waObligatorio: cfg.formulario.whatsappObligatorio }).replace(/</g, "\\u003c"),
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
  const total = String(fotos.length).padStart(2, "0");
  const fig = (f, i) => {
    const h = f.historia || {};
    const n = 1 + (h.mas?.length || 0);
    return `<figure class="foto"><button class="foto-abrir" type="button" data-h="${i}" aria-haspopup="dialog" aria-label="ver qué pasó: ${esc(h.titulo || f.pie)}"><img src="/assets/fotos/${esc(f.archivo)}" alt="${esc(f.alt)}" width="${f.ancho}" height="${f.alto}" loading="lazy" decoding="async"><span class="ver-mas" aria-hidden="true">ver qué pasó${n > 1 ? ` · ${n} fotos` : ""}</span></button><figcaption><span>${esc(f.pie)}</span><span>${String(i + 1).padStart(2, "0")} / ${total}</span></figcaption></figure>`;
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
  return `<div class="centro revela"><span class="ceja">la komu</span><h2>${esc(g.titulo)}</h2><p class="apoyo">${esc(g.apoyo)}</p></div>
    <div class="galeria revela"><div class="g-ancha">${fig(grande, 0)}</div>${resto.length ? `<div class="g-par">${resto.map((f, i) => fig(f, i + 1)).join("")}</div>` : ""}</div>
    ${sinPermiso ? `<p class="nota-revision">vista de revisión: estas fotos no salen en la web pública hasta tener el permiso escrito de las personas${faltan ? ". falta contar qué pasó en cada una (se ve al abrirlas)" : ""}</p>` : ""}
    <dialog class="historia" id="historia" aria-labelledby="hi-titulo">
      <button class="cerrar" type="button" data-cerrar aria-label="cerrar">×</button>
      <div class="hi-visor"><img id="hi-img" alt="" width="1200" height="800"><button class="hi-flecha ant" type="button" data-paso="-1" aria-label="foto anterior">‹</button><button class="hi-flecha sig" type="button" data-paso="1" aria-label="foto siguiente">›</button><span class="hi-cuenta" id="hi-cuenta" aria-live="polite"></span></div>
      <div class="cuerpo"><span class="ceja">esto ya pasó</span><h3 id="hi-titulo"></h3><p id="hi-texto"></p><p class="nota-revision" id="hi-falta" hidden></p></div>
    </dialog>
    <script type="application/json" id="historias-datos">${JSON.stringify(datos).replace(/</g, "\\u003c")}</script>`;
}

/** Quién te lo cuenta: foto de Rodrigo (si hay) y su trayectoria como línea de tiempo. */
function rodrigoHtml(cfg, produccion) {
  const p = cfg.komu.perfil || {};
  const foto = p.foto
    ? `<img src="/assets/img/${esc(p.foto)}" alt="${esc(p.fotoAlt)}" width="640" height="800" loading="lazy" decoding="async">`
    : produccion ? "" : `<div class="r-vacia" role="img" aria-label="acá va la foto de ${esc(cfg.anfitrion)}"><span>R</span><small>acá va la foto de ${esc(cfg.anfitrion)}</small></div>`;
  const hitos = (p.hitos || []).map(([t, d], i) => `<li><span class="h-n">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join("");
  return `<div class="rodrigo${foto ? "" : " sin-foto"}">
      ${foto ? `<figure class="r-foto revela">${foto}</figure>` : ""}
      <div class="r-txt revela">
        <span class="ceja">quién te lo cuenta</span>
        <h2 id="h-kom">${esc(cfg.anfitrion)}</h2>
        <p class="r-intro">${esc(cfg.komu.rodrigo)}</p>
        ${hitos ? `<ol class="hitos">${hitos}</ol>` : ""}
        ${!produccion && p.falta ? `<p class="nota-revision izq">vista de revisión · falta: ${esc(p.falta)}</p>` : ""}
      </div>
    </div>`;
}

const OCUPACION_TEXTOS = [["dependiente", "trabajo en una empresa"], ["independiente", "trabajo por mi cuenta"], ["negocio", "tengo mi negocio"], ["estudiante", "estudio"], ["estudia_trabaja", "estudio y trabajo"], ["sin_trabajo", "ahora mismo no estoy trabajando"], ["otro", "otra cosa"]];

/** Opciones grandes para tocar (radios). La primera lleva el id que usa la validación. */
function opciones(nombre, id, lista, requerido) {
  return lista.map(([v, t], i) => `<label class="opcion"><input type="radio" name="${nombre}" value="${esc(v)}"${i === 0 && id ? ` id="${id}"` : ""}${requerido ? " required" : ""}><span>${esc(t)}</span></label>`).join("");
}

/** Preguntas del onboarding con ramas: cada una dice en «si» cuándo aparece. Todas opcionales. */
function pasosPerfilHtml(cfg) {
  const o = cfg.formulario.onboarding;
  if (!o?.mostrarPerfil) return "";
  return (o.preguntas || []).map((q) => `<fieldset class="paso-f" data-paso="${esc(q.id)}" data-opcional${q.si ? ` data-si='${esc(JSON.stringify(q.si))}'` : ""}>
          <legend class="p-preg">${esc(q.pregunta)}</legend>
          ${q.ayuda ? `<p class="p-ayuda">${esc(q.ayuda)}</p>` : ""}
          <div class="opciones">${opciones("p_" + q.id, "", q.opciones, false)}</div>
        </fieldset>`).join("\n        ");
}

/** El dolor: 3 situaciones; cada una abre el registro. */
function dolorHtml(cfg) {
  const d = cfg.dolor;
  if (!d?.mostrar) return "";
  return `<!-- 2 · el dolor -->
<section class="dolor osc" id="dolor" aria-labelledby="h-dolor">
  <div class="wrap">
    ${d.gancho ? `<p class="gancho revela">${esc(d.gancho)}</p>` : ""}
    <h2 class="revela" id="h-dolor">${esc(d.titulo)}</h2>
    <ul class="casos">${d.casos.map(([t, x], i) => `<li class="revela"><a class="caso" href="#registro" data-cta="dolor-${i + 1}"><span class="caso-n">${String(i + 1).padStart(2, "0")}</span><b>${esc(t)}</b><span class="c-x">${esc(x)}</span><span class="c-acc">esto es para mí →</span></a></li>`).join("")}</ul>
    <p class="dolor-cierre revela">${esc(d.cierre)}</p>
  </div>
</section>`;
}

/** La oferta de la cohort, como tabla. Sin precio: se presenta en vivo. */
function ofertaHtml(cfg, produccion, env = {}) {
  const o = cfg.oferta;
  if (!o?.mostrar) return "";
  const wa = String(env.VENTAS_WHATSAPP || "").replace(/\D/g, "");
  const cuotas = wa && o.cuotas ? `<a class="btn linea o-cuotas" href="https://wa.me/${wa}?text=${encodeURIComponent(o.cuotas.mensaje)}" target="_blank" rel="noopener" data-cta="cuotas">${esc(o.cuotas.texto)}</a>` : "";
  const marcaPablo = `<span class="marca-pablo" aria-hidden="true">Pablo</span>`;
  return `<!-- 4 · la oferta -->
<section class="oferta osc" id="oferta" aria-labelledby="h-oferta">
  <div class="wrap">
    <div class="cab revela"><div><span class="ceja">${esc(o.ceja)}</span><h2 id="h-oferta">${esc(o.titulo)}</h2></div><p class="apoyo-o">${esc(o.apoyo)}</p></div>
    ${o.principal ? `<div class="o-principal revela"><span class="o-tag">la oferta</span><h3>${esc(o.principal.titulo)}</h3><p>${esc(o.principal.texto)}</p></div>` : ""}
    ${o.bonosTitulo ? `<p class="o-bonos-t revela">${esc(o.bonosTitulo)}</p>` : ""}
    <table class="tabla-o revela">
      <caption class="sr">bonos que vienen con la comunidad</caption>
      <tbody>${o.items.map(([t, x, marca], i) => `<tr><th scope="row"><span class="o-n">bono ${i + 1}</span>${marca === "pablo" ? marcaPablo : ""}${esc(t)}</th><td>${esc(x)}</td></tr>`).join("")}</tbody>
    </table>
    <div class="o-pie revela">
      ${o.cupos && o.cuposTexto ? `<p class="o-cupos"><b>${esc(o.cupos)}</b> ${esc(o.cuposTexto.replace(/^\d+\s*/, ""))}</p>` : ""}
      ${o.condiciones ? `<p class="o-cond">${esc(o.condiciones)}</p>` : ""}
      <p>${esc(o.pie)}</p>
      <div class="o-acc"><a class="btn" href="#registro" data-cta="oferta">regístrame gratis al webinar</a>${cuotas}</div>
    </div>
    ${!produccion && o.falta ? `<p class="nota-revision">vista de revisión · falta: ${esc(o.falta)}</p>` : ""}
  </div>
</section>`;
}

/** Calendario de diciembre con las 3 noches: se toca un día y se ve qué pasa esa noche. */
function calendarioHtml(cfg) {
  const [anio, mes] = cfg.noches[0].fecha.split("-").map(Number);
  const dias = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(anio, mes - 1, 1)).getUTCDay() + 6) % 7; // lunes primero
  const noche = new Map(cfg.noches.map((n, i) => [Number(n.fecha.slice(8)), i]));
  const celdas = [...Array(offset)].map(() => `<span class="c-v" aria-hidden="true"></span>`);
  for (let d = 1; d <= dias; d++) {
    const i = noche.get(d);
    const f = `${anio}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    celdas.push(i === undefined
      ? `<span class="c-d" data-f="${f}">${d}</span>`
      : `<button class="c-d c-n" type="button" data-f="${f}" data-noche="${i}" aria-pressed="${i === 0}" aria-controls="cal-panel" aria-label="noche ${i + 1}, ${esc(cfg.noches[i].dia)}">${d}<small>noche ${i + 1}</small></button>`);
  }
  const mesNombre = new Intl.DateTimeFormat("es", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mes - 1, 1)));
  const pasos = cfg.noches.map((n, i) => `<button class="paso" type="button" data-noche="${i}" aria-pressed="${i === 0}" aria-controls="cal-panel"><span class="p-num">${i + 1}</span><span class="p-txt">${esc(n.paso || "noche " + (i + 1))}</span></button>`).join(`<span class="p-linea" aria-hidden="true"></span>`);
  const paneles = cfg.noches.map((n, i) => `<div class="cal-noche" data-panel="${i}"${i ? " hidden" : ""}>
        <span class="ceja">noche ${i + 1} · ${esc(n.dia)} · ${esc(cfg.horaTexto)}</span>
        <h3>${esc(n.paso || "noche " + (i + 1))}</h3>
        <p class="c-tema">${esc(n.tema)}</p>
        ${n.resultado ? `<p class="c-res"><b>te llevas:</b> ${esc(n.resultado)}</p>` : ""}
        <p class="c-falta" data-falta="${i}"></p>
      </div>`).join("");
  const banners = cfg.noches.map((n, i) => `<button class="banner revela" type="button" data-noche="${i}" aria-pressed="${i === 0}" aria-controls="cal-panel">${n.img ? `<span class="b-img"><img src="/assets/membresia/${n.img}-600.webp" alt="" width="600" height="296" loading="lazy" decoding="async"></span>` : ""}<span class="b-txt"><span class="b-ceja">noche ${i + 1} · ${esc(n.diaCorto || n.dia)}</span><b>${esc(n.area || n.paso)}</b><span>${esc(n.paso || "")}</span></span></button>`).join("");
  return `<div class="banners">${banners}</div>
  <div class="cal revela">
    <div class="cal-mes">
      <div class="cal-cab"><b>${esc(mesNombre)}</b> ${anio}</div>
      <div class="cal-sem" aria-hidden="true"><span>lu</span><span>ma</span><span>mi</span><span>ju</span><span>vi</span><span>sá</span><span>do</span></div>
      <div class="cal-dias">${celdas.join("")}</div>
      <p class="cal-ley"><span class="l-n"></span>noche del webinar <span class="l-h"></span>hoy</p>
    </div>
    <div class="cal-det" id="cal-panel" aria-live="polite">
      <div class="pasos">${pasos}</div>
      ${paneles}
      <p class="c-trae">las 3 noches · ${esc(cfg.horaTexto)} hora Lima · trae papel y lápiz</p>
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
    <div class="cab ben-cab revela"><div><span class="ceja">la membresía</span><h2 id="h-ben">${esc(m.titulo)}</h2></div><p>${esc(m.apoyo)}</p></div>
    <ul class="destacadas">${destacadas}</ul>
    <div class="resto">
      <button class="btn linea ver-todo" type="button" aria-expanded="false" aria-controls="resto-lista"><span class="cerrado">ver todo lo demás (${m.portadas.length})</span><span class="abierto">ocultar</span></button>
      <ul class="rejilla" id="resto-lista" hidden>${tarjetas}</ul>
    </div>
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
