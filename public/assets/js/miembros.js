// Zona de miembros de La Komu, «la aldea»: la puerta (correo → link), el inicio con tu nivel, racha, misiones y la semana en vivo,
// las clases (copiadas de Skool), el reto del primer mes, el ranking y lo que incluye tu membresía.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const IMG = $("#img-rutas").dataset;
  const NIVEL = { basico: "Miembro", premium: "Premium", vip: "VIP" };
  const KASA = { ahorrador: "Kasa del Ahorrador", emprendedor: "Kasa del Emprendedor", inversionista: "Kasa del Inversionista" };
  const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const DIAS_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const menosMov = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let D = null; // { yo, juego, rangos, club, cursos }
  let rankCache = {};

  // ---------- utilidades ----------
  const primerNombre = () => (D.yo.nombre || "").trim().split(/\s+/)[0] || "";
  const lecciones = (c) => (c.secciones || []).flatMap((s) => s.lecciones);
  const visto = (id) => D.juego.vistas.includes(id);
  const portada = (c) => (D.club.portadas?.[c.id] ? `/assets/membresia/${D.club.portadas[c.id]}-600.webp` : c.portada);
  const portadaGrande = (c) => (D.club.portadas?.[c.id] ? `/assets/membresia/${D.club.portadas[c.id]}-1460.webp` : c.portada);
  const enlace = (c, l) => `#/curso/${encodeURIComponent(c.id)}${l ? "/" + encodeURIComponent(l.id) : ""}`;
  const dur = (s) => (s ? (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`) : "");
  const pts = (n) => Number(n || 0).toLocaleString("es-PE");
  const avance = (c) => { const ls = lecciones(c); const h = ls.filter((l) => visto(l.id)).length; return { h, t: ls.length, p: ls.length ? h / ls.length : 0 }; };
  const moneda = () => `<img src="${IMG.moneda}" alt="" width="20" height="20">`;
  const escudo = (k) => IMG["escudo" + k[0].toUpperCase() + k.slice(1)];

  /** Texto de las lecciones (de Skool): párrafos, listas, «## » títulos, «> » citas y links. Todo escapado. */
  function texto(md) {
    const enLinea = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    return String(md || "").split(/\n{2,}/).map((b) => {
      const ls = b.split("\n").filter((l) => l.trim());
      if (!ls.length) return "";
      if (ls.every((l) => /^>/.test(l))) return "<blockquote>" + texto(ls.map((l) => l.replace(/^>\s?/, "")).join("\n")) + "</blockquote>";
      if (ls.every((l) => /^[-*] /.test(l))) return "<ul>" + ls.map((l) => "<li>" + enLinea(l.slice(2)) + "</li>").join("") + "</ul>";
      if (ls.every((l) => /^\d+\. /.test(l))) return "<ol>" + ls.map((l) => "<li>" + enLinea(l.replace(/^\d+\. /, "")) + "</li>").join("") + "</ol>";
      if (/^#{1,3} /.test(b)) return "<h3>" + enLinea(b.replace(/^#{1,3} /, "")) + "</h3>";
      return "<p>" + ls.map(enLinea).join("<br>") + "</p>";
    }).join("");
  }

  // ---------- la puerta ----------
  function puerta() {
    $("#cargando").hidden = true;
    $("#app").hidden = true;
    $("#puerta").hidden = false;
    if (/enlace=vencido/.test(location.search)) $("#aviso-vencido").hidden = false;
    const f = $("#f-entrar"), msg = $("#m-entrar"), b = $("#b-entrar");
    f.onsubmit = async (e) => {
      e.preventDefault();
      const correo = $("#i-correo").value.trim();
      msg.className = "puerta-msg";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { msg.textContent = "Escribe tu correo completo"; msg.classList.add("mal"); return; }
      b.disabled = true; msg.textContent = "Enviando…";
      try {
        const r = await fetch("/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ correo }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) { msg.textContent = "Listo. Si ese correo es de un miembro, en un minuto te llega el link para entrar. Revisa también spam y promociones."; msg.classList.add("ok"); }
        else { msg.textContent = j.error || "Algo falló. Intenta de nuevo"; msg.classList.add("mal"); }
      } catch { msg.textContent = "Sin conexión. Intenta de nuevo"; msg.classList.add("mal"); }
      b.disabled = false;
    };
  }

  // ---------- carga ----------
  async function cargar() {
    let r;
    try { r = await fetch("/api/miembros/cursos", { credentials: "same-origin", cache: "no-store" }); } catch { $("#cargando span").textContent = "Sin conexión. Recarga la página."; return; }
    if (r.status === 401) return puerta();
    if (!r.ok) { $("#cargando span").textContent = "Algo falló. Recarga la página."; return; }
    D = await r.json();
    D.club = D.club || {};
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);
    $("#cargando").hidden = true;
    $("#puerta").hidden = true;
    $("#app").hidden = false;
    $("#t-ini").textContent = (primerNombre()[0] || D.yo.correo[0] || "?").toUpperCase();
    $("#t-yo").onclick = cuenta;
    pintarTope();
    addEventListener("hashchange", ruta);
    ruta();
    if (!D.juego.perfil) setTimeout(() => bienvenida(0), 350);
  }

  function pintarTope() {
    const j = D.juego;
    $("#t-nivel").innerHTML = `<span>${j.rango.emoji}</span><span class="txt">${esc(j.rango.titulo)}</span>`;
    const ra = $("#t-racha");
    ra.innerHTML = `🔥 ${j.racha}<span class="txt">&nbsp;${j.racha === 1 ? "día" : "días"}</span>`;
    ra.classList.toggle("viva", j.racha > 0);
    $("#t-pts").innerHTML = `${moneda()} ${pts(j.pts)}`;
  }

  // ---------- rutas ----------
  function ruta() {
    const h = location.hash || "#/";
    const m = h.match(/^#\/curso\/([^/]+)(?:\/([^/]+))?/);
    let nav = "inicio";
    if (m) {
      const c = D.cursos.find((x) => x.id === decodeURIComponent(m[1]));
      if (c) { curso(c, m[2] && decodeURIComponent(m[2])); nav = c.id === D.club.reto?.curso ? "reto" : "clases"; }
      else inicio();
    } else if (h.startsWith("#/clases")) { clases(); nav = "clases"; }
    else if (h.startsWith("#/reto")) { reto(); nav = "reto"; }
    else if (h.startsWith("#/ranking")) { ranking("mes"); nav = "ranking"; }
    else if (h.startsWith("#/niveles")) { niveles(); nav = "ranking"; }
    else if (h.startsWith("#/membresia")) { membresia(); nav = "membresia"; }
    else inicio();
    document.querySelectorAll(".menu a").forEach((a) => a.classList.toggle("activo", a.dataset.nav === nav));
    scrollTo({ top: 0 });
    $("#vista").focus({ preventScroll: true });
  }

  /** La próxima clase: la siguiente de un curso empezado; si no, la primera de Onboarding; si no, la del reto. */
  function siguienteClase() {
    const abiertos = D.cursos.filter((c) => c.abierto && lecciones(c).length);
    const empezado = abiertos.find((c) => { const a = avance(c); return a.h > 0 && a.h < a.t; });
    const orden = [empezado, abiertos.find((c) => c.id === D.club.primeraClase?.curso), abiertos.find((c) => c.id === D.club.reto?.curso), ...abiertos].filter(Boolean);
    for (const c of orden) { const l = lecciones(c).find((x) => !visto(x.id)); if (l) return { c, l }; }
    return null;
  }

  // ---------- inicio ----------
  function inicio() {
    document.title = "Inicio · La Komu";
    const j = D.juego;
    const h = new Date().getHours();
    const saludo = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
    const kasa = j.perfil?.kasa;
    const sig = siguienteClase();
    const hechas = j.misiones.filter((m) => m.hecha).length;
    $("#vista").innerHTML = `
      <section class="hero">
        <img src="${innerWidth < 700 ? IMG.heroM : IMG.hero}" alt="" fetchpriority="high">
        <div class="hero-in">
          ${kasa ? `<img class="escudo" src="${escudo(kasa)}" alt="Escudo de la ${esc(KASA[kasa])}">` : `<button class="escudo vacio" type="button" data-acc="perfil" title="Elige tu kasa">?</button>`}
          <div>
            <h1>${saludo}${primerNombre() ? ", " + esc(primerNombre()) : ""}</h1>
            <p class="kasa">${kasa ? `<b>${esc(KASA[kasa])}</b>` : `<button class="lnk" type="button" data-acc="perfil">Elige tu kasa</button>`} · Miembro ${esc(NIVEL[D.yo.nivel] || "")}</p>
            <div class="nivel-linea"><span>Nivel ${j.rango.n} · <b>${esc(j.rango.titulo)} ${j.rango.emoji}</b></span><span>${pts(j.pts)} pts</span></div>
            <div class="bloques" style="--p:${Math.min(1, j.progreso).toFixed(3)}"><i></i></div>
            <p class="hero-sig">${j.siguiente ? `Te faltan <b>${pts(j.siguiente.desde - j.pts)} pts</b> para ${esc(j.siguiente.titulo)} ${j.siguiente.emoji}` : "Llegaste al nivel más alto."} · <a href="#/niveles">ver niveles</a></p>
          </div>
        </div>
      </section>
      <div class="rejilla">
        ${sig ? `<a class="caja seguir s8" href="${enlace(sig.c, sig.l)}">
          <div class="seguir-img"><img src="${esc(portada(sig.c))}" alt=""><span class="play"><svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg></span></div>
          <div class="seguir-txt"><p class="ceja">${avance(sig.c).h ? "Sigue donde te quedaste" : "Tu próxima clase"}</p><h3>${esc(sig.l.titulo)}</h3><p>${esc(sig.c.titulo)}${sig.l.seg ? " · " + dur(sig.l.seg) : ""} · <b class="pts-chip">+10 pts</b></p><span class="btn oro sm">Ver clase</span></div>
        </a>` : `<div class="caja s8"><h2>¡Viste todo!</h2><p class="sub">No te queda ninguna clase pendiente. Las nuevas aparecen aquí apenas las subamos.</p></div>`}
        <div class="caja s4 racha-caja">
          <div class="racha-num ${j.racha ? "viva" : ""}"><span class="fuego">🔥</span><div><b>${j.racha} ${j.racha === 1 ? "día" : "días"}</b><span>${j.racha > 1 ? "seguidos entrando. ¡No la cortes!" : j.racha ? "Vuelve mañana para seguir tu racha" : "Entra mañana y empieza tu racha"}</span></div></div>
          <div class="semana-dots">${j.semana.map((d, i) => `<div class="${d.entro ? "si" : ""} ${i === 6 ? "hoy" : ""}"><i>${d.entro ? "✓" : ""}</i>${DIAS[new Date(d.dia + "T12:00:00Z").getUTCDay()]}</div>`).join("")}</div>
          <p class="muted" style="margin:0;font-size:13px">Cada día que entras suma 5 pts; cada 7 días seguidos, 25 más.</p>
        </div>
        <section class="caja s7">
          <div class="caja-tit"><h2>Tus misiones</h2><span class="pts-chip">${hechas} de ${j.misiones.length}</span></div>
          <div class="misiones-prog"><div class="bloques fina" style="--p:${(hechas / j.misiones.length).toFixed(3)}"><i></i></div></div>
          <ul class="misiones">${j.misiones.map(mision).join("")}</ul>
        </section>
        <section class="caja s5">
          <div class="caja-tit"><h2>Esta semana en vivo</h2></div>
          ${agendaHtml()}
        </section>
        <section class="caja s6">
          <div class="caja-tit"><h2>Ranking del mes</h2><a href="#/ranking">Ver todo →</a></div>
          <div id="rank-mini"><p class="rank-vacio">Cargando…</p></div>
        </section>
        <section class="caja s6">
          <div class="caja-tit"><h2>Tu membresía</h2><a href="#/membresia">Ver todo →</a></div>
          <ul class="lista-incluye">${(D.club.beneficios || []).map((b) => `<li><span>${icono(b.icono)}</span><span><b>${esc(b.titulo)}</b><br><small class="muted">${esc(b.texto)}</small></span></li>`).join("")}</ul>
        </section>
      </div>`;
    enlazarMisiones();
    rankMini();
  }

  function icono(i) {
    if (i === "pablo") return `<img src="${IMG.logoPablo}" alt="" width="24" height="24" style="display:inline-block;vertical-align:-5px">`;
    return { vivo: "🎥", reto: "🏁", llamada: "📞", chocolatada: "☕", marketplace: "🛍️" }[i] || "⭐";
  }

  function mision(m) {
    const links = D.club.links || {};
    const link = m.id === "whatsapp" ? links.whatsapp : m.id === "llamada" ? links.llamada : m.id === "pablo" ? links.pablo : "";
    let acc = "";
    if (!m.hecha) {
      if (m.id === "perfil") acc = `<button class="btn linea sm" data-acc="perfil" type="button">Elegir</button>`;
      else if (m.id === "primera-clase") { const c = D.cursos.find((x) => x.id === D.club.primeraClase?.curso); if (c) acc = `<a class="btn linea sm" href="${enlace(c)}">Ver</a>`; }
      else if (m.id === "primer-curso") acc = `<a class="btn linea sm" href="#/reto">Ir</a>`;
      else if (!m.auto) acc = `${link ? `<a class="btn linea sm" href="${esc(link)}" target="_blank" rel="noopener">Ir</a>` : ""}<button class="btn linea sm" data-hecho="${m.id}" type="button">Ya lo hice</button>`;
    }
    return `<li class="mision ${m.hecha ? "hecha" : ""}"><span class="ck">${m.hecha ? "✓" : ""}</span><div><div class="m-tit">${esc(m.titulo)}</div><div class="m-txt">${esc(m.texto)}</div></div><div class="mision-acc"><span class="pts-chip">+${m.pts}</span>${acc}</div></li>`;
  }
  function enlazarMisiones() {
    document.querySelectorAll("[data-acc=perfil]").forEach((b) => (b.onclick = () => bienvenida(1)));
    document.querySelectorAll("[data-hecho]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const r = await jugar({ accion: "mision", id: b.dataset.hecho }, b);
      if (r) setTimeout(ruta, 700); else b.disabled = false;
    }));
  }

  // ---------- agenda: las clases en vivo de la semana (hora de Lima, UTC-5) ----------
  const L = (ms) => new Date(ms - 5 * 3600000); // reloj de Lima leído con getUTC*
  function proximas() {
    const ahora = Date.now(), lima = L(ahora);
    return (D.club.agenda || []).map((a) => {
      const [hh, mm] = String(a.hora || "20:00").split(":").map(Number);
      const dif = (a.dia - lima.getUTCDay() + 7) % 7;
      let ini = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate() + dif, hh + 5, mm || 0);
      if (ini + 90 * 60000 < ahora) ini += 7 * 86400000; // ya pasó (con hora y media de clase): la de la otra semana
      return { ...a, ini };
    }).sort((x, y) => x.ini - y.ini);
  }
  function cuando(ini) {
    const min = Math.round((ini - Date.now()) / 60000);
    const dl = L(ini), hoy = L(Date.now()).toISOString().slice(0, 10), manana = L(Date.now() + 86400000).toISOString().slice(0, 10);
    const hora = `${((dl.getUTCHours() + 11) % 12) + 1}${dl.getUTCMinutes() ? ":" + String(dl.getUTCMinutes()).padStart(2, "0") : ""} ${dl.getUTCHours() < 12 ? "a. m." : "p. m."}`;
    if (min <= 0) return "En vivo ahora";
    if (min < 60) return `Empieza en ${min} min`;
    if (dl.toISOString().slice(0, 10) === hoy) return `Hoy, ${hora} · en ${Math.floor(min / 60)} h ${min % 60} min`;
    if (dl.toISOString().slice(0, 10) === manana) return `Mañana, ${hora}`;
    return `El ${DIAS_LARGO[dl.getUTCDay()]}, ${hora}`;
  }
  function agendaHtml() {
    const ps = proximas();
    if (!ps.length) return `<p class="rank-vacio">Pronto publicamos el calendario.</p>`;
    return `<div class="agenda">${ps.map((a, i) => { const dl = L(a.ini); return `<div class="clase ${i === 0 ? "prox" : ""}"><div class="dia">${DIAS[dl.getUTCDay()]}<b>${dl.getUTCDate()}</b></div><div>${i === 0 ? `<div class="vivo-tag">${esc(cuando(a.ini))}</div>` : ""}<h3>${esc(a.titulo)}</h3><p>${i === 0 ? esc(a.texto) : esc(cuando(a.ini))}</p></div></div>`; }).join("")}</div>${D.club.agendaNota ? `<p class="agenda-nota">${esc(D.club.agendaNota)}</p>` : ""}`;
  }

  // ---------- ranking ----------
  async function traerRanking(cual) {
    if (rankCache[cual] && Date.now() - rankCache[cual].t < 60000) return rankCache[cual].d;
    const r = await fetch("/api/miembros/ranking?cual=" + cual, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return null;
    const d = await r.json();
    rankCache[cual] = { t: Date.now(), d };
    return d;
  }
  const filaRank = (f) => `<li class="${f.yo ? "yo" : ""}"><span class="pos">${f.pos}</span><span class="quien"><span>${esc(f.nombre)}${f.yo ? " (tú)" : ""}</span><small>${f.rango.emoji} ${esc(f.rango.titulo)}</small></span><span class="p">${pts(f.pts)}</span></li>`;
  async function rankMini() {
    const d = await traerRanking("mes");
    const caja = $("#rank-mini");
    if (!caja) return;
    if (!d || !d.top.length) { caja.innerHTML = `<p class="rank-vacio">Todavía nadie suma puntos este mes. ¡Sé el primero!</p>`; return; }
    caja.innerHTML = `<ol class="rank">${d.top.slice(0, 5).map(filaRank).join("")}${d.yo && d.yo.pos > 5 ? filaRank(d.yo) : ""}</ol>`;
  }
  async function ranking(cual) {
    document.title = "Ranking · La Komu";
    const v = $("#vista");
    v.innerHTML = `<div class="cabeza"><div><p class="ceja">La aldea</p><h1>Ranking</h1><p>Los komunitarios que más se mueven. Suma viendo clases, entrando cada día y cumpliendo misiones.</p></div><a class="btn linea sm" href="#/niveles">Ver los niveles</a></div>
      <div class="tabs"><button type="button" data-cual="mes" class="${cual === "mes" ? "si" : ""}">Este mes</button><button type="button" data-cual="siempre" class="${cual === "siempre" ? "si" : ""}">De siempre</button></div>
      <div id="rank-full"><p class="rank-vacio">Cargando…</p></div>`;
    v.querySelectorAll("[data-cual]").forEach((b) => (b.onclick = () => ranking(b.dataset.cual)));
    const d = await traerRanking(cual);
    const caja = $("#rank-full");
    if (!caja) return;
    if (!d || !d.top.length) { caja.innerHTML = `<div class="vacio">Todavía nadie suma puntos${cual === "mes" ? " este mes" : ""}. ¡Sé el primero!</div>`; return; }
    const [a, b, c] = d.top;
    const pod = (f, cls, med) => (f ? `<div class="${cls}"><span class="medalla">${med}</span><b>${esc(f.nombre)}</b><small>${f.rango.emoji} ${esc(f.rango.titulo)}</small><span class="p">${pts(f.pts)}</span></div>` : "<div></div>");
    caja.innerHTML = `<div class="podio">${pod(b, "p2", "🥈")}${pod(a, "p1", "🥇")}${pod(c, "p3", "🥉")}</div>
      <div class="caja"><ol class="rank">${d.top.map(filaRank).join("")}${d.yo && d.yo.pos > d.top.length ? filaRank(d.yo) : ""}</ol>
      ${!d.yo ? `<p class="rank-vacio" style="margin-top:12px">Todavía no sumas puntos${cual === "mes" ? " este mes" : ""}: mira una clase y entras al ranking.</p>` : ""}</div>`;
  }

  // ---------- niveles ----------
  function niveles() {
    document.title = "Niveles · La Komu";
    const j = D.juego;
    $("#vista").innerHTML = `<div class="cabeza"><div><p class="ceja">Tu camino</p><h1>Niveles de La Komu</h1><p>${j.deSkool ? "Tu nivel de Skool vino contigo. " : ""}Tienes <b>${pts(j.pts)} pts</b>: eres ${esc(j.rango.titulo)} ${j.rango.emoji}.</p></div></div>
      <div class="rejilla">
        <section class="caja s7"><ol class="escalera">${D.rangos.slice().reverse().map((r) => `<li class="escalon ${r.n === j.rango.n ? "ahora" : r.n < j.rango.n ? "ya" : ""}"><span class="emo">${r.emoji}</span><div><h3>${esc(r.titulo)}</h3><small>Nivel ${r.n}${r.n === j.rango.n ? " · estás aquí" : ""}</small></div><span class="req">${r.desde ? pts(r.desde) + " pts" : "Al entrar"}</span></li>`).join("")}</ol></section>
        <section class="caja s5"><h2>Cómo se suman puntos</h2><p class="sub">Mientras más usas La Komu, más subes.</p>
          <div class="como">
            <div><b>+10</b><span>por cada clase que ves</span></div>
            <div><b>+50</b><span>por terminar un curso entero</span></div>
            <div><b>+5</b><span>por cada día que entras</span></div>
            <div><b>+25</b><span>por cada 7 días seguidos</span></div>
            <div><b>+10 a +30</b><span>por cada misión cumplida</span></div>
            <div><b>Pronto</b><span>por ir a las clases en vivo y por usar a Pablo</span></div>
          </div>
          ${j.historial.length ? `<h2 style="margin-top:22px">Lo último que sumaste</h2><ul class="lista-incluye" style="margin-top:10px">${j.historial.map((x) => `<li><span class="pts-chip">+${x.pts}</span><span>${esc(x.motivo)}</span></li>`).join("")}</ul>` : ""}
        </section>
      </div>`;
  }

  // ---------- membresía ----------
  function membresia() {
    document.title = "Tu membresía · La Komu";
    const j = D.juego, links = D.club.links || {};
    const desde = D.yo.desde ? new Date(D.yo.desde).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }) : "";
    $("#vista").innerHTML = `<div class="cabeza"><div><p class="ceja">Miembro ${esc(NIVEL[D.yo.nivel] || "")}${desde ? " desde el " + esc(desde) : ""}</p><h1>Tu membresía</h1><p>Todo lo que incluye tu año en La Komu, y cómo usarlo.</p></div></div>
      <div class="beneficios">${(D.club.beneficios || []).map((b) => {
        const hecho = b.mision && j.misiones.find((m) => m.id === b.mision)?.hecha;
        const link = b.link ? links[b.link] : "";
        let boton = "";
        if (b.curso) { const c = D.cursos.find((x) => x.id === b.curso); if (c) boton = `<a class="btn linea sm" href="${c.id === D.club.reto?.curso ? "#/reto" : enlace(c)}">${esc(b.boton)}</a>`; }
        else if (b.ir === "agenda") boton = `<a class="btn linea sm" href="#membresia-agenda">${esc(b.boton)}</a>`;
        else if (b.mision && !hecho) boton = link ? `<a class="btn oro sm" href="${esc(link)}" target="_blank" rel="noopener">${esc(b.boton)}</a>` : `<span class="muted" style="font-size:13px">Te escribimos para coordinarlo</span>`;
        return `<div class="beneficio ${hecho ? "hecho" : ""}"><span class="ico">${icono(b.icono)}</span><h3>${esc(b.titulo)}</h3><p>${esc(b.texto)}</p>${boton}</div>`;
      }).join("")}</div>
      <div class="caja" style="margin-top:22px" id="membresia-agenda"><h2>Esta semana en vivo</h2><p class="sub">Todas las clases son a las 8 p. m., hora de Lima.</p>${agendaHtml()}</div>`;
    const ag = $("[href='#membresia-agenda']");
    if (ag) ag.onclick = (e) => { e.preventDefault(); $("#membresia-agenda").scrollIntoView({ behavior: "smooth" }); };
  }

  // ---------- clases ----------
  let filtro = "todas";
  function clases() {
    document.title = "Clases · La Komu";
    const v = $("#vista");
    if (!D.cursos.length) { v.innerHTML = `<div class="cabeza"><h1>Clases</h1></div><div class="vacio">Estamos subiendo las clases. Vuelve en un rato.</div>`; return; }
    const pasa = (c) => { const a = avance(c); return filtro === "todas" || (filtro === "curso" && c.abierto && a.h > 0 && a.h < a.t) || (filtro === "hechas" && c.abierto && a.t && a.h === a.t) || (filtro === "nuevas" && c.abierto && a.h === 0); };
    const lista = D.cursos.filter(pasa);
    v.innerHTML = `<div class="cabeza"><div><p class="ceja">${D.cursos.length} cursos · ${D.cursos.reduce((n, c) => n + c.lecciones, 0)} clases</p><h1>Clases</h1><p>Todo lo de La Komu, a tu ritmo. Cada clase que ves suma 10 pts.</p></div>
      <div class="filtros">${[["todas", "Todas"], ["curso", "En curso"], ["nuevas", "Sin empezar"], ["hechas", "Terminadas"]].map(([k, t]) => `<button type="button" data-f="${k}" class="${filtro === k ? "si" : ""}">${t}</button>`).join("")}</div></div>
      ${lista.length ? `<div class="grid">${lista.map(tarjeta).join("")}</div>` : `<div class="vacio">Nada por aquí todavía.</div>`}`;
    v.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filtro = b.dataset.f; clases(); }));
  }
  function tarjeta(c) {
    const a = c.abierto ? avance(c) : null;
    const img = portada(c);
    return `<a class="curso ${c.abierto ? "" : "cerrado"}" href="${enlace(c)}">
      <div class="curso-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ""}${c.abierto ? (a.t && a.h === a.t ? `<span class="hecho-tag">✓ Terminado</span>` : "") : `<span class="candado"><b>🔒</b>Solo ${esc(NIVEL[c.nivel] || "Premium")}</span>`}</div>
      <div class="curso-cuerpo"><h2>${esc(c.titulo)}</h2><p>${esc(c.texto)}</p>
        <div class="curso-pie"><div class="fila"><span>${c.lecciones} ${c.lecciones === 1 ? "clase" : "clases"}</span>${a ? `<span>${Math.round(a.p * 100)}%</span>` : ""}</div>${a ? `<div class="bloques fina" style="--p:${a.p.toFixed(3)}"><i></i></div>` : ""}</div></div></a>`;
  }

  function curso(c, lid) {
    const v = $("#vista");
    document.title = c.titulo + " · La Komu";
    const volver = c.id === D.club.reto?.curso ? `<a class="volver" href="#/reto">← El reto</a>` : `<a class="volver" href="#/clases">← Clases</a>`;
    if (!c.abierto) {
      v.innerHTML = `${volver}<div class="pronto" style="aspect-ratio:auto;padding:60px 20px"><div><span style="font-size:42px">🔒</span><b>${esc(c.titulo)}</b>Este curso es para miembros ${esc(NIVEL[c.nivel] || "Premium")}. Escríbenos por WhatsApp si quieres subir de plan.</div></div>`;
      return;
    }
    const ls = lecciones(c);
    if (!ls.length) { v.innerHTML = `${volver}<div class="vacio">Pronto.</div>`; return; }
    const l = ls.find((x) => x.id === lid) || ls.find((x) => !visto(x.id)) || ls[0];
    const i = ls.indexOf(l), sig = ls[i + 1], ant = ls[i - 1];
    const a = avance(c);
    const indice = c.secciones.map((s) => `${s.titulo ? `<h3>${esc(s.titulo)}</h3>` : ""}${s.lecciones.map((x) => `<a href="${enlace(c, x)}" class="${x === l ? "activa" : ""}" ${x === l ? 'aria-current="page"' : ""} data-l="${esc(x.id)}"><span class="ck ${visto(x.id) ? "si" : ""}">${visto(x.id) ? "✓" : ""}</span><span>${esc(x.titulo)}</span><small>${x.seg ? dur(x.seg) : ""}</small></a>`).join("")}`).join("");
    const medio = l.video
      ? `<div class="reproductor"><video id="video" controls playsinline preload="metadata" controlslist="nodownload" poster="${esc(portadaGrande(c) || "")}" src="${esc(l.video)}"></video></div>`
      : l.videoExterno
        ? `<div class="pronto"><div><img src="${IMG.pablo}" alt=""><b>Esta clase está en otra plataforma</b><a class="btn oro" href="${esc(l.videoExterno)}" target="_blank" rel="noopener">Ver el video</a></div></div>`
        : l.pendiente ? `<div class="pronto"><div><img src="${IMG.pablo}" alt=""><b>Pronto</b>Estamos subiendo este video. Vuelve en un rato.</div></div>` : "";
    v.innerHTML = `${volver}
      <div class="curso-vista">
        <nav class="indice" aria-label="Lecciones"><div class="indice-cab"><h2>${esc(c.titulo)}</h2><div class="fila"><span>${a.h} de ${a.t} vistas</span><span>${Math.round(a.p * 100)}%</span></div><div class="bloques fina" style="--p:${a.p.toFixed(3)}"><i></i></div></div>${indice}</nav>
        <article class="leccion">
          ${medio}
          <h1>${esc(l.titulo)}</h1>
          <p class="meta">${l.seg ? dur(l.seg) + " · " : ""}Clase ${i + 1} de ${ls.length}</p>
          <div class="texto">${texto(l.texto)}</div>
          ${l.recursos?.length ? `<div class="recursos"><h2>Recursos</h2>${l.recursos.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">📎 ${esc(r.titulo)}</a>`).join("")}</div>` : ""}
          <div class="acciones">
            ${visto(l.id) ? `<span class="vista-ok">✓ Clase vista</span>` : `<button class="btn crema" id="b-vista" type="button">Marcar como vista · +10 pts</button>`}
            <div class="der">${ant ? `<a class="btn linea" href="${enlace(c, ant)}">← Anterior</a>` : ""}${sig ? `<a class="btn oro" href="${enlace(c, sig)}">Siguiente →</a>` : ""}</div>
          </div>
        </article>
      </div>`;
    let enviando = false;
    const marcar = async (origen) => {
      if (visto(l.id) || enviando) return;
      enviando = true;
      const r = await jugar({ accion: "vista", curso: c.id, leccion: l.id }, origen);
      enviando = false;
      if (!r || !document.contains(origen)) return; // ya se fue a otra clase
      const bv = $("#b-vista");
      if (bv) bv.outerHTML = `<span class="vista-ok">✓ Clase vista</span>`;
      const ck = document.querySelector(`.indice a[data-l="${CSS.escape(l.id)}"] .ck`);
      if (ck) { ck.classList.add("si"); ck.textContent = "✓"; }
      const a2 = avance(c), cab = $(".indice-cab");
      if (cab) { cab.querySelector(".fila").innerHTML = `<span>${a2.h} de ${a2.t} vistas</span><span>${Math.round(a2.p * 100)}%</span>`; cab.querySelector(".bloques").style.setProperty("--p", a2.p.toFixed(3)); }
    };
    const bv = $("#b-vista");
    if (bv) bv.onclick = () => marcar(bv);
    const vid = $("#video");
    if (vid) {
      // al pasar el 90 % del video se marca sola
      vid.addEventListener("timeupdate", () => { if (vid.duration && vid.currentTime / vid.duration > 0.9) marcar(vid); });
      vid.addEventListener("ended", () => marcar(vid));
    }
  }

  // ---------- reto ----------
  function reto() {
    document.title = "Reto · La Komu";
    const r = D.club.reto || {};
    const c = D.cursos.find((x) => x.id === r.curso);
    const v = $("#vista");
    if (!c) { v.innerHTML = `<div class="vacio">El reto se abre pronto.</div>`; return; }
    const dias = r.dias || 30;
    const desde = Date.parse(D.yo.desde) || Date.now();
    const dia = Math.min(dias, Math.max(1, Math.floor((Date.now() - desde) / 86400000) + 1));
    if (!c.abierto) { v.innerHTML = `<section class="reto-cab"><div><p class="ceja">Tu primer mes</p><h1>${esc(r.titulo || c.titulo)}</h1><p>Este reto es para miembros Premium.</p></div></section>`; return; }
    const ls = lecciones(c);
    const a = avance(c);
    const actual = ls.find((x) => !visto(x.id));
    v.innerHTML = `<section class="reto-cab"><div><p class="ceja">Tu primer mes en La Komu</p><h1>${esc(r.titulo || c.titulo)}</h1><p>${esc(r.texto || "")}</p>
        <div class="nivel-linea"><span>${a.h} de ${a.t} pasos</span><span>${Math.round(a.p * 100)}%</span></div><div class="bloques" style="--p:${a.p.toFixed(3)}"><i></i></div></div>
        <div class="reto-dia"><b>${dia}</b><span>día de ${dias}</span></div></section>
      <ol class="camino">${ls.map((x, i) => `<li class="paso ${visto(x.id) ? "hecho" : x === actual ? "actual" : ""}"><span class="nodo">${visto(x.id) ? "✓" : i + 1}</span><a class="tit" href="${enlace(c, x)}">${esc(x.titulo)}<small>${x.seg ? dur(x.seg) + " · " : ""}+10 pts</small></a>${x === actual ? `<a class="btn oro sm" href="${enlace(c, x)}">Empezar</a>` : "<span></span>"}</li>`).join("")}
        <li class="paso ${a.h === a.t ? "hecho" : ""}"><span class="nodo">🏁</span><span class="tit"><b>Terminaste el reto</b><small>+50 pts y la misión «Termina tu primer curso»</small></span><span></span></li></ol>`;
  }

  // ---------- puntos: la acción va al servidor; aquí, monedas y avisos ----------
  async function jugar(cuerpo, origen) {
    let r;
    try { r = await fetch("/api/miembros/juego", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }); } catch { avisar("Sin conexión. Intenta de nuevo"); return null; }
    if (r.status === 401) { location.reload(); return null; }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) { avisar(esc(j?.error || "Algo falló. Intenta de nuevo")); return null; }
    D.juego = j.juego;
    rankCache = {};
    pintarTope();
    if (j.ganados > 0) { monedas(origen); avisar(`<b>+${j.ganados} pts</b> ${cuerpo.accion === "vista" ? "· Clase vista" : cuerpo.accion === "perfil" ? "· Ya tienes kasa" : "· Misión cumplida"}`, true); }
    if (j.subio) setTimeout(() => subiste(j.subio), 1100);
    return j;
  }
  function avisar(html, conMoneda) {
    const d = document.createElement("div");
    d.className = "aviso";
    d.innerHTML = (conMoneda ? moneda() : "") + `<span>${html}</span>`;
    $("#avisos").appendChild(d);
    setTimeout(() => d.remove(), 3300);
  }
  function monedas(origen) {
    if (menosMov || !origen?.getBoundingClientRect) return;
    const o = origen.getBoundingClientRect(), dst = $("#t-pts").getBoundingClientRect();
    for (let n = 0; n < 8; n++) {
      const m = document.createElement("img");
      m.src = IMG.moneda; m.className = "moneda"; m.alt = "";
      const x0 = o.left + o.width / 2 - 14, y0 = o.top + Math.min(o.height / 2, 60) - 14;
      m.style.left = x0 + "px"; m.style.top = y0 + "px";
      document.body.appendChild(m);
      const dx = (Math.random() - 0.5) * 160, dy = -60 - Math.random() * 90;
      m.animate([
        { transform: "translate(0,0) scale(.6)", opacity: 0 },
        { transform: `translate(${dx}px,${dy}px) scale(1.1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dst.left - x0}px,${dst.top - y0}px) scale(.5)`, opacity: 0.9 },
      ], { duration: 900 + n * 70, easing: "cubic-bezier(.3,.7,.4,1)" }).onfinish = () => m.remove();
    }
    $("#t-pts").animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 400, delay: 950 });
  }

  // ---------- capas ----------
  function abrirCapa(html, alCerrar) {
    const c = $("#capa");
    c.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    c.hidden = false;
    const tecla = (e) => { if (e.key === "Escape") cerrar(); };
    const cerrar = () => { c.hidden = true; c.innerHTML = ""; document.removeEventListener("keydown", tecla); alCerrar?.(); };
    document.addEventListener("keydown", tecla);
    c.onclick = (e) => { if (e.target === c) cerrar(); };
    return cerrar;
  }
  function subiste(r) {
    const cerrar = abrirCapa(`<div class="premio"><p class="ceja">¡Subiste de nivel!</p><div class="enorme">${r.emoji}</div><h2>Ahora eres ${esc(r.titulo)}</h2><p>Nivel ${r.n} de 9. Sigue así: cada clase te acerca a F.M Certificado 💎.</p><button class="btn oro grande" type="button" id="b-ok">¡Vamos!</button></div>`);
    $("#b-ok").onclick = cerrar;
    $("#b-ok").focus();
  }
  /** Bienvenida la primera vez: qué hay adentro, qué quiere lograr (su kasa) y su primera misión. */
  function bienvenida(paso) {
    let kasa = D.juego.perfil?.kasa || null;
    const metas = D.club.metas || [];
    const pasos = (n) => `<div class="pasos">${[0, 1, 2].map((i) => `<i class="${i <= n ? "si" : ""}"></i>`).join("")}</div>`;
    const cerrar = abrirCapa("", () => ruta());
    const modal = $("#capa .modal");
    const p0 = () => {
      modal.innerHTML = `${pasos(0)}<img class="pablo" src="${IMG.pablo}" alt=""><h2>¡Bienvenido a La Komu${primerNombre() ? ", " + esc(primerNombre()) : ""}!</h2>
        <p>Esta es tu aldea: aquí están tus clases, el reto de tu primer mes y todo lo que incluye tu membresía.</p>
        <ul class="lista-incluye"><li><span>🎥</span><span>Todas las clases de La Komu, a tu ritmo, y las nuevas cada semana</span></li><li><span>🔥</span><span>Cada día que entras y cada clase que ves suman puntos</span></li><li><span>🏆</span><span>Con los puntos subes de nivel, de Mantequilla 🐣 a F.M Certificado 💎${D.juego.deSkool ? ". Tu nivel de Skool vino contigo" : ""}</span></li></ul>
        <div class="abajo"><button class="lnk" type="button" id="b-luego">Después</button><button class="btn oro" type="button" id="b-sig">Empezar</button></div>`;
      $("#b-sig").onclick = p1; $("#b-luego").onclick = cerrar; $("#b-sig").focus();
    };
    const p1 = () => {
      modal.innerHTML = `${pasos(1)}<p class="ceja">Elige tu kasa</p><h2>¿Qué quieres lograr este año?</h2><p>Así sabemos por dónde empezar contigo. Puedes cambiarla después.</p>
        <div class="metas">${metas.map((m) => `<button type="button" class="meta-op ${kasa === m.kasa ? "si" : ""}" data-k="${m.kasa}"><img src="${escudo(m.kasa)}" alt=""><span><b>${esc(m.titulo)}</b><span>${esc(KASA[m.kasa])} · ${esc(m.texto)}</span></span></button>`).join("")}</div>
        <div class="abajo"><button class="lnk" type="button" id="b-atras">Atrás</button><button class="btn oro" type="button" id="b-sig" ${kasa ? "" : "disabled"}>Esta es mi kasa</button></div>`;
      modal.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { kasa = b.dataset.k; modal.querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("si", x === b)); $("#b-sig").disabled = false; }));
      $("#b-atras").onclick = p0;
      $("#b-sig").onclick = async () => {
        const b = $("#b-sig"); b.disabled = true;
        const meta = metas.find((m) => m.kasa === kasa)?.titulo || "";
        const antes = D.juego.pts;
        const r = await jugar({ accion: "perfil", kasa, meta }, b);
        if (!r) { b.disabled = false; return; }
        p2(D.juego.pts - antes);
      };
    };
    const p2 = (ganados) => {
      const c = D.cursos.find((x) => x.id === D.club.primeraClase?.curso);
      const l = c && lecciones(c).find((x) => !visto(x.id));
      modal.innerHTML = `${pasos(2)}<div class="premio"><img class="escudo" style="margin:0 auto 10px" src="${escudo(kasa)}" alt=""><h2>Eres de la ${esc(KASA[kasa])}</h2>
        ${ganados > 0 ? `<div class="modal-pts">${moneda()} +${ganados} pts</div>` : ""}
        <p>${l ? `Tu primera misión: mira «${esc(l.titulo)}»${l.seg ? `. Te toma ${dur(l.seg)}` : ""}.` : "Ya puedes explorar todas las clases."}</p>
        ${l ? `<a class="btn oro grande" href="${enlace(c, l)}" id="b-fin">Ver mi primera clase</a>` : `<a class="btn oro grande" href="#/clases" id="b-fin">Ver las clases</a>`}</div>`;
      $("#b-fin").onclick = () => { $("#capa").hidden = true; $("#capa").innerHTML = ""; };
      $("#b-fin").focus();
    };
    (paso === 1 ? p1 : p0)();
  }
  function cuenta() {
    const ya = document.querySelector(".cuenta-menu");
    if (ya) { ya.remove(); return; }
    const d = document.createElement("div");
    d.className = "cuenta-menu";
    d.innerHTML = `<b>${esc(D.yo.nombre || "Komunitario")}</b><small>${esc(D.yo.correo)}</small><span class="muted">Miembro ${esc(NIVEL[D.yo.nivel] || "")}${D.juego.perfil?.kasa ? " · " + esc(KASA[D.juego.perfil.kasa]) : ""}</span>
      <a class="btn linea sm" href="#/niveles">Mis niveles y puntos</a><button class="btn linea sm" type="button" id="b-kasa">Cambiar mi kasa</button><button class="btn linea sm" type="button" id="b-salir2">Cerrar sesión</button>`;
    document.body.appendChild(d);
    const fuera = (e) => { if (!d.contains(e.target) && !$("#t-yo").contains(e.target)) { d.remove(); document.removeEventListener("click", fuera); } };
    setTimeout(() => document.addEventListener("click", fuera), 0);
    d.querySelector("a").onclick = () => d.remove();
    $("#b-kasa").onclick = () => { d.remove(); bienvenida(1); };
    $("#b-salir2").onclick = salir;
  }
  async function salir() { await fetch("/api/miembros/salir", { method: "POST" }).catch(() => {}); location.replace("/miembros/"); }
  $("#b-salir").onclick = salir;

  cargar();
})();
