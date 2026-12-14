// Zona de miembros de La Komu, «la aldea»: la puerta (correo → link), el inicio con tu nivel, racha, misiones y la semana en vivo,
// las clases (copiadas de Skool), el reto del primer mes, el ranking y lo que incluye tu membresía.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const IMG = $("#img-rutas").dataset;
  const NIVEL = { basico: "Básico", premium: "Premium", vip: "VIP" };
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
  const escudoMini = (k) => (k && KASA[k] ? `<img class="mini-escudo" src="${escudo(k)}" alt="" title="${esc(KASA[k])}">` : "");
  const sinTilde = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const reloj = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const guarda = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
  /** Escudo sin kasa todavía: la silueta punteada, nunca un recuadro vacío. */
  const escudoVacio = () => `<button class="escudo vacio" type="button" data-acc="perfil" aria-label="Elige tu kasa"><svg viewBox="0 0 92 104" aria-hidden="true"><path d="M46 4 84 16v36c0 24-18 40-38 48C26 92 8 76 8 52V16z"/></svg><span>?</span></button>`;
  let navAntes = "";
  let alSalir = null; // lo que hay que apagar al cambiar de vista (la cuenta regresiva de la siguiente clase)
  let seguirSola = false; // la siguiente clase arranca sola cuando se llegó por la cuenta regresiva

  /** Texto de las lecciones (de Skool): párrafos, listas, «## » títulos, «> » citas y links. Todo escapado. */
  function texto(md) {
    const enLinea = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    const tipo = (l) => (/^>/.test(l) ? "cita" : /^[-*•] /.test(l) ? "ul" : /^\d+[.)] /.test(l) ? "ol" : /^#{1,3} /.test(l) ? "h" : "p");
    const out = [];
    for (const b of String(md || "").split(/\n{2,}/)) {
      const ls = b.split("\n").map((l) => l.trim()).filter(Boolean);
      for (let i = 0; i < ls.length; ) {
        const t = tipo(ls[i]);
        let j = i;
        while (j < ls.length && tipo(ls[j]) === t && (t !== "h" || j === i)) j++;
        const g = ls.slice(i, j);
        if (t === "cita") out.push("<blockquote>" + g.map((l) => enLinea(l.replace(/^>\s?/, ""))).join("<br>") + "</blockquote>");
        else if (t === "ul") out.push("<ul>" + g.map((l) => "<li>" + enLinea(l.slice(2)) + "</li>").join("") + "</ul>");
        else if (t === "ol") out.push("<ol>" + g.map((l) => "<li>" + enLinea(l.replace(/^\d+[.)] /, "")) + "</li>").join("") + "</ol>");
        else if (t === "h") out.push("<h3>" + enLinea(g[0].replace(/^#{1,3} /, "")) + "</h3>");
        else out.push("<p>" + g.map(enLinea).join("<br>") + "</p>");
        i = j;
      }
    }
    return out.join("");
  }
  /** Un video de YouTube o Loom se ve aquí mismo; cualquier otro link se abre aparte. */
  function incrustado(url) {
    let m = String(url).match(/^https:\/\/(?:youtu\.be\/|(?:www\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/))([\w-]{6,20})/);
    if (m) return { src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1`, donde: "YouTube" };
    m = String(url).match(/^https:\/\/(?:www\.)?loom\.com\/(?:share|embed)\/([a-f0-9]{16,40})/);
    if (m) return { src: `https://www.loom.com/embed/${m[1]}`, donde: "Loom" };
    return null;
  }

  // ---------- la puerta ----------
  function puerta() {
    $("#cargando").hidden = true;
    $("#app").hidden = true;
    $("#puerta").hidden = false;
    const cielo = $(".puerta-cielo img"); if (cielo && !cielo.getAttribute("src")) cielo.src = innerWidth < 700 ? IMG.heroM : IMG.hero;
    if (/enlace=vencido/.test(location.search)) $("#aviso-vencido").hidden = false;
    const f = $("#f-entrar"), msg = $("#m-entrar"), b = $("#b-entrar"), listo = $("#puerta-listo");
    const pedir = async (correo) => {
      const r = await fetch("/api/miembros/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ correo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Algo falló. Intenta de nuevo");
    };
    let reloj60 = null;
    const enviado = (correo) => {
      f.hidden = true; listo.hidden = false;
      $("#aviso-vencido").hidden = true;
      $("#pl-correo").textContent = correo;
      const br = $("#pl-reenviar"), nota = $("#pl-nota");
      let n = 60;
      br.disabled = true; nota.textContent = "";
      clearInterval(reloj60);
      const pinta = () => { br.textContent = n > 0 ? `Reenviar en ${n} s` : "Reenviar el link"; br.disabled = n > 0; };
      pinta();
      reloj60 = setInterval(() => { n--; pinta(); if (n <= 0) clearInterval(reloj60); }, 1000);
      br.onclick = async () => { br.disabled = true; try { await pedir(correo); nota.textContent = "Te lo mandamos de nuevo."; enviado(correo); } catch (e) { nota.textContent = e.message; br.disabled = false; } };
      $("#pl-otro").onclick = () => { clearInterval(reloj60); listo.hidden = true; f.hidden = false; msg.textContent = ""; $("#i-correo").focus(); };
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const correo = $("#i-correo").value.trim();
      msg.className = "puerta-msg";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { msg.textContent = "Escribe tu correo completo"; msg.classList.add("mal"); return; }
      b.disabled = true; msg.textContent = "Enviando…";
      try { await pedir(correo); msg.textContent = ""; enviado(correo); }
      catch (err) { msg.textContent = err instanceof TypeError ? "Sin conexión. Intenta de nuevo" : err.message; msg.classList.add("mal"); }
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
    if (!D.juego.perfil?.kasa) setTimeout(() => encolar(() => bienvenida(0)), 350);
  }

  function pintarTope() {
    const j = D.juego;
    $("#t-nivel").innerHTML = `<span>${j.rango.emoji}</span><span class="txt">${esc(j.rango.titulo)}</span><span class="nv">Nv ${j.rango.n}</span>`;
    $("#t-nivel").setAttribute("aria-label", `Nivel ${j.rango.n}: ${j.rango.titulo}`);
    const ra = $("#t-racha");
    ra.innerHTML = `🔥 ${j.racha}<span class="txt">&nbsp;${j.racha === 1 ? "día" : "días"}</span>`;
    ra.classList.toggle("viva", j.racha > 0);
    $("#t-pts").innerHTML = `${moneda()} ${pts(j.pts)}`;
  }

  // ---------- rutas ----------
  function ruta() {
    if (alSalir) { alSalir(); alSalir = null; }
    document.querySelector(".cuenta-menu")?.remove();
    const h = location.hash || "#/";
    const m = h.match(/^#\/curso\/([^/]+)(?:\/([^/]+))?/);
    let nav = "inicio";
    const aInicio = () => { if (h !== "#/" && h !== "#") history.replaceState(null, "", location.pathname + "#/"); inicio(); };
    if (m) {
      const c = D.cursos.find((x) => x.id === decodeURIComponent(m[1]));
      if (c) { curso(c, m[2] && decodeURIComponent(m[2])); nav = c.id === D.club.reto?.curso ? "reto" : "clases"; }
      else aInicio();
    } else if (h.startsWith("#/clases")) { if (navAntes !== "clases") { filtro = "todas"; busca = ""; } clases(); nav = "clases"; }
    else if (h.startsWith("#/reto")) { reto(); nav = "reto"; }
    else if (h.startsWith("#/ranking")) { ranking("mes"); nav = "ranking"; }
    else if (h.startsWith("#/niveles")) { niveles(); nav = "ranking"; }
    else if (h.startsWith("#/membresia")) { membresia(); nav = "membresia"; }
    else aInicio();
    navAntes = nav;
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
    const misiones = misionesVisibles();
    const hechas = misiones.filter((m) => m.hecha).length;
    $("#vista").innerHTML = `
      <section class="hero">
        <img src="${innerWidth < 700 ? IMG.heroM : IMG.hero}" alt="" fetchpriority="high">
        <div class="hero-in">
          ${kasa ? `<img class="escudo" src="${escudo(kasa)}" alt="Escudo de la ${esc(KASA[kasa])}">` : escudoVacio()}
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
          <div class="seguir-txt"><p class="ceja">${avance(sig.c).h ? "Sigue donde te quedaste" : "Tu próxima clase"}</p><h3>${esc(sig.l.titulo)}</h3><p>${esc(sig.c.titulo)}${sig.l.seg ? " · " + dur(sig.l.seg) : ""} · <b class="pts-chip">+10 pts</b></p>${avance(sig.c).h ? `<div class="seguir-av"><div class="bloques fina" style="--p:${avance(sig.c).p.toFixed(3)}"><i></i></div><small>${avance(sig.c).h} de ${avance(sig.c).t}</small></div>` : ""}<span class="btn oro sm">Ver clase</span></div>
        </a>` : `<div class="caja s8"><h2>¡Viste todo!</h2><p class="sub">No te queda ninguna clase pendiente. Las nuevas aparecen aquí apenas las subamos.</p></div>`}
        <div class="caja s4 racha-caja">
          <div class="racha-num ${j.racha ? "viva" : ""}"><span class="fuego">🔥</span><div><b>${j.racha} ${j.racha === 1 ? "día" : "días"}</b><span>${j.racha > 1 ? "seguidos entrando. ¡No la cortes!" : j.racha ? "Vuelve mañana para seguir tu racha" : "Entra mañana y empieza tu racha"}</span></div></div>
          <div class="semana-dots">${j.semana.map((d, i) => `<div class="${d.entro ? "si" : ""} ${i === 6 ? "hoy" : ""}"><i>${d.entro ? "✓" : ""}</i>${DIAS[new Date(d.dia + "T12:00:00Z").getUTCDay()]}</div>`).join("")}</div>
          <p class="muted" style="margin:0;font-size:13px">Cada día que entras suma 5 pts; cada 7 días seguidos, 25 más.</p>
        </div>
        <div class="pila s7">
        <section class="caja">
          <div class="caja-tit"><h2>Tus misiones</h2><span class="pts-chip">${hechas} de ${misiones.length}</span></div>
          <div class="misiones-prog"><div class="bloques fina" style="--p:${(hechas / Math.max(1, misiones.length)).toFixed(3)}"><i></i></div></div>
          <ul class="misiones">${misiones.map(mision).join("")}</ul>
        </section>
        <section class="caja">
          <div class="caja-tit"><h2>Tu membresía</h2><a href="#/membresia">Ver todo →</a></div>
          <ul class="lista-incluye en3">${(D.club.beneficios || []).map((b) => `<li><span>${icono(b.icono)}</span><span><b>${esc(b.titulo)}</b><br><small class="muted">${esc(b.texto)}</small></span></li>`).join("")}</ul>
        </section>
        </div>
        <div class="pila s5">
          <section class="caja">
            <div class="caja-tit"><h2>Esta semana en vivo</h2></div>
            ${agendaHtml()}
          </section>
          <section class="caja">
            <div class="caja-tit"><h2>Ranking del mes</h2><a href="#/ranking">Ver todo →</a></div>
            <div id="rank-mini"><p class="rank-vacio">Cargando…</p></div>
          </section>
        </div>

      </div>`;
    enlazarMisiones();
    rankMini();
  }

  function icono(i) {
    if (i === "pablo") return `<img src="${IMG.logoPablo}" alt="" width="24" height="24" style="display:inline-block;vertical-align:-5px">`;
    return { vivo: "🎥", reto: "🏁", llamada: "📞", chocolatada: "☕", marketplace: "🛍️" }[i] || "⭐";
  }

  const linkMision = (id) => { const k = D.club.links || {}; return id === "whatsapp" ? k.whatsapp : id === "llamada" ? k.llamada : id === "pablo" ? k.pablo : ""; };
  /** Las misiones que se marcan a mano solo salen si tienen a dónde ir (el link del grupo, de la agenda, de Pablo). */
  const misionesVisibles = () => D.juego.misiones.filter((m) => m.hecha || m.auto || linkMision(m.id));
  function mision(m) {
    const link = linkMision(m.id);
    let acc = "";
    if (!m.hecha) {
      const retoAbierto = D.cursos.find((x) => x.id === D.club.reto?.curso)?.abierto;
      if (m.id === "perfil") acc = `<button class="btn linea sm" data-acc="perfil" type="button">Elegir</button>`;
      else if (m.id === "primera-clase") { const c = D.cursos.find((x) => x.id === D.club.primeraClase?.curso); if (c) acc = `<a class="btn linea sm" href="${enlace(c)}">Ver</a>`; }
      else if (m.id === "primer-curso") acc = `<a class="btn linea sm" href="${retoAbierto ? "#/reto" : "#/clases"}">Ir</a>`;
      else if (!m.auto && link) acc = guarda.get("lk_fui_" + m.id) ? `<a class="btn linea sm" href="${esc(link)}" target="_blank" rel="noopener">Ir</a><button class="btn oro sm" data-hecho="${m.id}" type="button">Ya lo hice</button>` : `<a class="btn oro sm" href="${esc(link)}" target="_blank" rel="noopener" data-fui="${m.id}">Ir</a>`;
    }
    return `<li class="mision ${m.hecha ? "hecha" : ""}"><span class="ck">${m.hecha ? "✓" : ""}</span><div><div class="m-tit">${esc(m.titulo)}</div><div class="m-txt">${esc(m.texto)}</div></div><div class="mision-acc"><span class="pts-chip">+${m.pts}</span>${acc}</div></li>`;
  }
  function enlazarMisiones() {
    document.querySelectorAll("[data-acc=perfil]").forEach((b) => (b.onclick = () => bienvenida(1)));
    // primero va (el link se abre en otra pestaña); al volver ya puede marcarla
    document.querySelectorAll("[data-fui]").forEach((a) => (a.onclick = () => { guarda.set("lk_fui_" + a.dataset.fui, "1"); setTimeout(() => { if (!/^#\/curso\//.test(location.hash)) ruta(); }, 600); }));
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
  const filaRank = (f) => `<li class="${f.yo ? "yo" : ""}"><span class="pos">${f.pos}</span><span class="quien">${escudoMini(f.kasa)}<span>${esc(f.nombre)}${f.yo ? " (tú)" : ""}</span><small>${f.rango.emoji} ${esc(f.rango.titulo)}</small></span><span class="p">${pts(f.pts)}</span></li>`;
  async function rankMini() {
    const d = await traerRanking("mes");
    const caja = $("#rank-mini");
    if (!caja) return;
    if (!d || !d.top.length) { caja.innerHTML = `<p class="rank-vacio">Todavía nadie suma puntos este mes. ¡Sé el primero!</p>`; return; }
    caja.innerHTML = `<ol class="rank">${d.top.slice(0, 5).map(filaRank).join("")}${d.yo && d.yo.pos > 5 ? filaRank(d.yo) : ""}</ol>${copaHtml(d, true)}`;
  }
  /** La copa de las kasas: los puntos de todos los de cada kasa, sumados. */
  function copaHtml(d, mini) {
    const ks = d.kasas || [];
    if (!ks.some((k) => k.pts > 0)) return "";
    const max = Math.max(...ks.map((k) => k.pts), 1), mia = D.juego.perfil?.kasa;
    const orden = ks.slice().sort((a, b) => b.pts - a.pts);
    if (mini) { const pos = orden.findIndex((k) => k.kasa === mia); return `<a class="copa-mini" href="#/ranking">${orden.map((k) => `<span class="${k.kasa === mia ? "mia" : ""}">${escudoMini(k.kasa)}${pts(k.pts)}</span>`).join("")}<small>${pos === 0 ? "Tu kasa va primera 🏆" : pos > 0 ? `Tu kasa va ${pos + 1}.ª en la copa` : "La copa de las kasas"}</small></a>`; }
    return `<section class="caja copa"><div class="caja-tit"><h2>La copa de las kasas</h2><span class="pts-chip">${d.cual === "mes" ? "Este mes" : "De siempre"}</span></div><p class="sub">Cada punto que sumas también suma para tu kasa.</p>
      <div class="copa-filas">${orden.map((k, i) => `<div class="copa-fila ${k.kasa === mia ? "mia" : ""}"><img src="${escudo(k.kasa)}" alt=""><div><div class="fila"><b>${i === 0 ? "🏆 " : ""}${esc(KASA[k.kasa])}${k.kasa === mia ? " · la tuya" : ""}</b><span>${pts(k.pts)} pts</span></div><div class="bloques fina" style="--p:${(k.pts / max).toFixed(3)}"><i></i></div><small>${k.miembros} ${k.miembros === 1 ? "komunitario" : "komunitarios"}</small></div></div>`).join("")}</div></section>`;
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
    const pod = (f, cls, med) => (f ? `<div class="${cls}"><span class="medalla">${med}</span>${f.kasa ? `<img class="podio-escudo" src="${escudo(f.kasa)}" alt="">` : ""}<b>${esc(f.nombre)}${f.yo ? " (tú)" : ""}</b><small>${f.rango.emoji} ${esc(f.rango.titulo)}</small><span class="p">${pts(f.pts)}</span></div>` : `<div class="${cls} libre"><span class="medalla">${med}</span><b>¿Tú?</b><small>Este lugar está libre</small></div>`);
    caja.innerHTML = `<div class="podio">${pod(b, "p2", "🥈")}${pod(a, "p1", "🥇")}${pod(c, "p3", "🥉")}</div>
      ${copaHtml(d)}
      ${d.top.length > 3 || !d.yo || d.yo.pos > d.top.length ? `<div class="caja">${d.top.length > 3 || (d.yo && d.yo.pos > d.top.length) ? `<ol class="rank">${d.top.slice(3).map(filaRank).join("")}${d.yo && d.yo.pos > d.top.length ? filaRank(d.yo) : ""}</ol>` : ""}
      ${!d.yo ? `<p class="rank-vacio" style="margin-top:12px">Todavía no sumas puntos${cual === "mes" ? " este mes" : ""}: mira una clase y entras al ranking.</p>` : ""}</div>` : ""}`;
  }

  // ---------- niveles ----------
  function niveles() {
    document.title = "Niveles · La Komu";
    const j = D.juego;
    $("#vista").innerHTML = `<div class="cabeza"><div><p class="ceja">Tu camino</p><h1>Niveles de La Komu</h1><p>${j.deSkool ? "Tu nivel de Skool vino contigo. " : ""}Tienes <b>${pts(j.pts)} pts</b>: eres <b>${esc(j.rango.titulo)}</b> ${j.rango.emoji}</p></div></div>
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
          ${j.historial.length ? `<h2 style="margin-top:22px">Lo último que sumaste</h2><ul class="lista-incluye" style="margin-top:10px">${j.historial.map((x) => `<li><span class="pts-chip">${x.pts > 0 ? "+" : ""}${pts(x.pts)}</span><span>${esc(x.motivo)}</span></li>`).join("")}${j.skoolPts ? `<li><span class="pts-chip">+${pts(j.skoolPts)}</span><span>Tu nivel de Skool, que vino contigo</span></li>` : ""}</ul>` : ""}
        </section>
      </div>`;
  }

  // ---------- membresía ----------
  function membresia() {
    document.title = "Tu membresía · La Komu";
    const j = D.juego, links = D.club.links || {};
    const desde = D.yo.desde ? new Date(D.yo.desde).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }) : "";
    $("#vista").innerHTML = `<div class="cabeza"><div><p class="ceja">Miembro ${esc(NIVEL[D.yo.nivel] || "")}${j.deSkool ? " · komunitario desde Skool" : desde ? " desde el " + esc(desde) : ""}</p><h1>Tu membresía</h1><p>Todo lo que incluye tu año en La Komu, y cómo usarlo.</p></div></div>
      <div class="beneficios">${(D.club.beneficios || []).map((b) => {
        const hecho = b.mision && j.misiones.find((m) => m.id === b.mision)?.hecha;
        const link = b.link ? links[b.link] : "";
        let boton = "";
        if (b.curso) { const c = D.cursos.find((x) => x.id === b.curso); if (c && !c.lecciones) boton = `<span class="muted peque">Pronto</span>`; else if (c && !c.abierto) boton = `<span class="muted peque">🔒 Solo ${esc(NIVEL[c.nivel] || "Premium")}</span>`; else if (c) boton = `<a class="btn linea sm" href="${c.id === D.club.reto?.curso ? "#/reto" : enlace(c)}">${esc(b.boton)}</a>`; }
        else if (b.ir === "agenda") boton = `<a class="btn linea sm" href="#membresia-agenda">${esc(b.boton)}</a>`;
        else if (b.mision && !hecho) boton = link ? `<a class="btn oro sm" href="${esc(link)}" target="_blank" rel="noopener">${esc(b.boton)}</a>` : `<span class="muted" style="font-size:13px">Te escribimos para coordinarlo</span>`;
        return `<div class="beneficio ${hecho ? "hecho" : ""}"><span class="ico">${icono(b.icono)}</span><h3>${esc(b.titulo)}</h3><p>${esc(b.texto)}</p>${boton}</div>`;
      }).join("")}</div>
      <div class="caja" style="margin-top:22px" id="membresia-agenda"><h2>Esta semana en vivo</h2><p class="sub">Hora de Lima.</p>${agendaHtml()}</div>`;
    const ag = $("[href='#membresia-agenda']");
    if (ag) ag.onclick = (e) => { e.preventDefault(); $("#membresia-agenda").scrollIntoView({ behavior: "smooth" }); };
  }

  // ---------- clases ----------
  let filtro = "todas", busca = "";
  function clases() {
    document.title = "Clases · La Komu";
    const v = $("#vista");
    if (!D.cursos.length) { v.innerHTML = `<div class="cabeza"><h1>Clases</h1></div><div class="vacio">Estamos subiendo las clases. Vuelve en un rato.</div>`; return; }
    v.innerHTML = `<div class="cabeza"><div><p class="ceja">${D.cursos.filter((c) => c.lecciones).length} cursos · ${D.cursos.reduce((n, c) => n + c.lecciones, 0)} clases</p><h1>Clases</h1><p>Todo lo de La Komu, a tu ritmo. Cada clase que ves suma 10 pts.</p></div></div>
      <div class="clases-barra"><label class="buscar"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="i-busca" type="search" placeholder="Busca una clase: presupuesto, bolsa, deudas…" autocomplete="off" aria-label="Buscar una clase" value="${esc(busca)}"></label>
        <div class="filtros">${[["todas", "Todas"], ["curso", "En curso"], ["nuevas", "Sin empezar"], ["hechas", "Terminadas"]].map(([k, t]) => `<button type="button" data-f="${k}" class="${filtro === k ? "si" : ""}" aria-pressed="${filtro === k}">${t}</button>`).join("")}</div></div>
      <div id="clases-lista"></div>`;
    const pintar = () => {
      const caja = $("#clases-lista");
      const q = sinTilde(busca.trim());
      if (q.length >= 2) {
        // con texto se busca entre todas las clases, no solo entre los cursos
        const res = [];
        for (const c of D.cursos) if (c.abierto) for (const l of lecciones(c)) if (sinTilde(l.titulo).includes(q) || sinTilde(c.titulo).includes(q)) res.push({ c, l });
        const cerrados = D.cursos.filter((c) => !c.abierto && sinTilde(c.titulo).includes(q));
        caja.innerHTML = res.length || cerrados.length
          ? `<p class="busca-n">${res.length} ${res.length === 1 ? "clase" : "clases"} con «${esc(busca.trim())}»</p><div class="busca-res">${res.slice(0, 60).map(({ c, l }) => `<a href="${enlace(c, l)}"><span class="ck ${visto(l.id) ? "si" : ""}">${visto(l.id) ? "✓" : ""}</span><span><b>${esc(l.titulo)}</b><small>${esc(c.titulo)}${l.seg ? " · " + dur(l.seg) : ""}</small></span><span class="ir">→</span></a>`).join("")}${cerrados.map((c) => `<a href="${enlace(c)}"><span class="ck">🔒</span><span><b>${esc(c.titulo)}</b><small>Solo ${esc(NIVEL[c.nivel] || "Premium")}</small></span><span class="ir">→</span></a>`).join("")}</div>`
          : `<div class="vacio">No encontramos clases con «${esc(busca.trim())}». Prueba con otra palabra.</div>`;
        return;
      }
      const pasa = (c) => { const a = avance(c); return filtro === "todas" || (filtro === "curso" && c.abierto && a.h > 0 && a.h < a.t) || (filtro === "hechas" && c.abierto && a.t && a.h === a.t) || (filtro === "nuevas" && c.abierto && a.h === 0); };
      const lista = D.cursos.filter(pasa);
      const vacio = { curso: "Todavía no empiezas ningún curso. Elige uno y dale play.", hechas: "Aún no terminas un curso. El primero da 50 pts y una misión.", nuevas: "¡Ya empezaste todos los cursos!" }[filtro] || "Nada por aquí todavía.";
      caja.innerHTML = lista.length ? `<div class="grid">${lista.map(tarjeta).join("")}</div>` : `<div class="vacio">${vacio}${filtro !== "todas" ? ` <button class="lnk" type="button" id="b-todas">Ver todas</button>` : ""}</div>`;
      const bt = $("#b-todas"); if (bt) bt.onclick = () => { filtro = "todas"; clases(); };
    };
    pintar();
    v.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filtro = b.dataset.f; busca = ""; clases(); }));
    const ib = $("#i-busca");
    ib.oninput = () => { busca = ib.value; pintar(); };
  }
  function tarjeta(c) {
    const a = c.abierto ? avance(c) : null;
    const img = portada(c);
    if (!c.lecciones) return `<div class="curso pronto-c"><div class="curso-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ""}<span class="candado"><b>⏳</b>Pronto</span></div><div class="curso-cuerpo"><h2>${esc(c.titulo)}</h2><p>${esc(c.texto)}</p><div class="curso-pie"><div class="fila"><span>Lo estamos preparando</span></div></div></div></div>`;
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
      v.innerHTML = `${volver}<div class="pronto" style="aspect-ratio:auto;padding:60px 20px"><div><span style="font-size:42px">🔒</span><b>${esc(c.titulo)}</b>Este curso es para miembros ${esc(NIVEL[c.nivel] || "Premium")}. Si quieres subir de plan, escríbele al equipo de La Komu.<a class="btn linea" href="#/clases">Ver las clases que sí tienes</a></div></div>`;
      return;
    }
    const ls = lecciones(c);
    if (!ls.length) { v.innerHTML = `${volver}<div class="vacio">Pronto.</div>`; return; }
    const l = ls.find((x) => x.id === lid) || ls.find((x) => !visto(x.id)) || ls[0];
    if (lid && l.id !== lid) history.replaceState(null, "", location.pathname + enlace(c, l));
    const i = ls.indexOf(l), sig = ls[i + 1], ant = ls[i - 1];
    const a = avance(c);
    const ext = l.videoExterno ? incrustado(l.videoExterno) : null;
    const indice = c.secciones.map((s) => `${s.titulo ? `<h3>${esc(s.titulo)}</h3>` : ""}${s.lecciones.map((x) => `<a href="${enlace(c, x)}" class="${x === l ? "activa" : ""}" ${x === l ? 'aria-current="page"' : ""} data-l="${esc(x.id)}"><span class="ck ${visto(x.id) ? "si" : ""}">${visto(x.id) ? "✓" : ""}</span><span>${esc(x.titulo)}</span><small>${x.seg ? dur(x.seg) : ""}</small></a>`).join("")}`).join("");
    const vel = Number(guarda.get("lk_vel")) || 1;
    const medio = l.video
      ? `<div class="reproductor"><video id="video" controls playsinline preload="metadata" controlslist="nodownload" src="${esc(l.video)}"></video>
          <button class="rep-tapa" id="rep-tapa" type="button" aria-label="Reproducir la clase">${portadaGrande(c) ? `<img src="${esc(portadaGrande(c))}" alt="">` : ""}<span class="play"><svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg></span>${l.seg ? `<span class="rep-dur">${dur(l.seg)}</span>` : ""}</button>
          <div class="rep-sig" id="rep-sig" hidden></div></div>
        <div class="rep-barra"><div class="rep-vel" role="group" aria-label="Velocidad">${[1, 1.25, 1.5, 2].map((x) => `<button type="button" data-vel="${x}" class="${x === vel ? "si" : ""}">${String(x).replace(".", ",")}x</button>`).join("")}</div><span class="rep-nota" id="rep-nota">${visto(l.id) ? "" : "Se marca sola cuando la terminas · +10 pts"}</span></div>`
      : ext
        ? `<div class="reproductor"><iframe src="${esc(ext.src)}" title="${esc(l.titulo)}" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><div class="rep-barra"><span class="rep-nota">Esta clase está en ${ext.donde}. Cuando la termines, márcala como vista.</span><a class="lnk" href="${esc(l.videoExterno)}" target="_blank" rel="noopener">Abrir en ${ext.donde} ↗</a></div>`
        : l.videoExterno
        ? `<div class="pronto"><div><img src="${IMG.pablo}" alt=""><b>Esta clase se ve en otra página</b>Se abre en otra pestaña. Cuando la termines, vuelve y márcala como vista.<a class="btn oro" href="${esc(l.videoExterno)}" target="_blank" rel="noopener">Ver el video ↗</a></div></div>`
        : l.pendiente ? `<div class="pronto"><div><img src="${IMG.pablo}" alt=""><b>Estamos subiendo este video</b>Vuelve en un rato: aparece aquí solo.${sig ? ` Mientras tanto, sigue con la siguiente.` : ""}</div></div>` : "";
    v.innerHTML = `${volver}
      <div class="curso-vista">
        <nav class="indice" aria-label="Lecciones"><div class="indice-cab"><h2>${esc(c.titulo)}</h2><div class="fila"><span>${a.h} de ${a.t} vistas</span><span>${Math.round(a.p * 100)}%</span></div><div class="bloques fina" style="--p:${a.p.toFixed(3)}"><i></i></div></div>${indice}</nav>
        <article class="leccion">
          ${medio}
          <h1>${esc(l.titulo)}</h1>
          <p class="meta">${esc(c.titulo)} · ${l.seg ? dur(l.seg) + " · " : ""}Clase ${i + 1} de ${ls.length}</p>
          ${l.texto ? `<div class="texto">${texto(l.texto)}</div>` : ""}
          ${l.recursos?.length ? `<div class="recursos"><h2>Recursos</h2>${l.recursos.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener"><span>📎</span><span>${esc(r.titulo)}</span></a>`).join("")}</div>` : ""}
          <div class="acciones">
            ${visto(l.id) ? `<span class="vista-ok">✓ Clase vista</span>` : l.pendiente && !l.video ? `<span class="muted peque">Se podrá marcar cuando esté el video</span>` : `<button class="btn crema" id="b-vista" type="button">Marcar como vista · +10 pts</button>`}
            <div class="der">${ant ? `<a class="btn linea" href="${enlace(c, ant)}">← Anterior</a>` : ""}${sig ? `<a class="btn oro" href="${enlace(c, sig)}">Siguiente →</a>` : `<a class="btn linea" href="${c.id === D.club.reto?.curso ? "#/reto" : "#/clases"}">Volver ${c.id === D.club.reto?.curso ? "al reto" : "a las clases"}</a>`}</div>
          </div>
        </article>
      </div>`;
    document.querySelector(".indice a.activa")?.scrollIntoView({ block: "nearest" });
    let enviando = false;
    const marcar = async (origen) => {
      if (visto(l.id) || enviando) return;
      enviando = true;
      const yaTerminado = D.juego.cursos.includes(c.id);
      const r = await jugar({ accion: "vista", curso: c.id, leccion: l.id }, origen);
      enviando = false;
      if (!r) return;
      if (!yaTerminado && D.juego.cursos.includes(c.id)) setTimeout(() => encolar(() => terminaste(c)), 900);
      if (!document.contains(origen)) return; // ya se fue a otra clase
      const bv = $("#b-vista");
      if (bv) bv.outerHTML = `<span class="vista-ok">✓ Clase vista</span>`;
      const nota = $("#rep-nota"); if (nota) nota.textContent = "";
      const ck = document.querySelector(`.indice a[data-l="${CSS.escape(l.id)}"] .ck`);
      if (ck) { ck.classList.add("si"); ck.textContent = "✓"; }
      const a2 = avance(c), cab = $(".indice-cab");
      if (cab) { cab.querySelector(".fila").innerHTML = `<span>${a2.h} de ${a2.t} vistas</span><span>${Math.round(a2.p * 100)}%</span>`; cab.querySelector(".bloques").style.setProperty("--p", a2.p.toFixed(3)); }
    };
    const bv = $("#b-vista");
    if (bv) bv.onclick = () => marcar(bv);
    const vid = $("#video");
    if (!vid) return;
    const tapa = $("#rep-tapa"), cajaSig = $("#rep-sig"), clave = "lk_pos_" + l.id;
    const arrancar = () => { tapa.hidden = true; const p = vid.play(); if (p?.catch) p.catch(() => {}); };
    tapa.onclick = arrancar;
    vid.addEventListener("play", () => { tapa.hidden = true; cajaSig.hidden = true; });
    vid.addEventListener("error", () => { tapa.hidden = true; const n = $("#rep-nota"); if (n) n.textContent = "El video no cargó. Revisa tu conexión y recarga la página."; });
    // velocidad: se recuerda entre clases
    vid.playbackRate = vel;
    vid.addEventListener("loadedmetadata", () => {
      vid.playbackRate = Number(guarda.get("lk_vel")) || 1;
      // sigue donde la dejó
      const pos = Number(guarda.get(clave)) || 0;
      if (pos > 10 && vid.duration && pos < vid.duration - 15) { vid.currentTime = pos; const d = tapa.querySelector(".rep-dur"); if (d) d.textContent = "Sigue desde " + reloj(pos); else tapa.insertAdjacentHTML("beforeend", `<span class="rep-dur">Sigue desde ${reloj(pos)}</span>`); }
    });
    document.querySelectorAll("[data-vel]").forEach((b) => (b.onclick = () => {
      vid.playbackRate = Number(b.dataset.vel);
      guarda.set("lk_vel", b.dataset.vel);
      document.querySelectorAll("[data-vel]").forEach((x) => x.classList.toggle("si", x === b));
    }));
    let ultimo = 0;
    vid.addEventListener("timeupdate", () => {
      // al pasar el 90 % del video se marca sola
      if (vid.duration && vid.currentTime / vid.duration > 0.9) marcar(vid);
      if (Math.abs(vid.currentTime - ultimo) > 5) { ultimo = vid.currentTime; guarda.set(clave, String(Math.floor(vid.currentTime))); }
    });
    let reloj5 = null;
    const parar = () => { clearInterval(reloj5); reloj5 = null; cajaSig.hidden = true; };
    vid.addEventListener("ended", () => {
      guarda.del(clave);
      marcar(vid);
      if (!sig) return;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      let n = 8;
      const pinta = () => { cajaSig.innerHTML = `<div><p class="ceja">Siguiente clase en ${n}</p><b>${esc(sig.titulo)}</b><div class="rep-sig-acc"><button class="btn oro sm" type="button" id="b-ya">Ver ahora</button><button class="btn linea sm" type="button" id="b-no">Cancelar</button></div></div>`; $("#b-ya").onclick = ir; $("#b-no").onclick = parar; };
      const ir = () => { parar(); seguirSola = true; location.hash = enlace(c, sig); };
      cajaSig.hidden = false; pinta();
      reloj5 = setInterval(() => { if (capaAbierta()) return; n--; if (n <= 0) return ir(); pinta(); }, 1000); // con un festejo encima, la cuenta espera
    });
    alSalir = () => { parar(); try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch {} };
    if (seguirSola) { seguirSola = false; const p = vid.play(); if (p?.then) p.then(() => { tapa.hidden = true; }).catch(() => {}); }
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
    if (!c.abierto) { v.innerHTML = `<section class="reto-cab"><div><p class="ceja">Tu primer mes</p><h1>${esc(r.titulo || c.titulo)}</h1><p>Este reto es para miembros Premium.</p><a class="btn linea" href="#/clases">Ver las clases que sí tienes</a></div></section>`; return; }
    const ls = lecciones(c);
    const a = avance(c);
    const actual = ls.find((x) => !visto(x.id));
    const hecho = a.t > 0 && a.h === a.t;
    let n = 0;
    v.innerHTML = `<section class="reto-cab"><div><p class="ceja">${D.juego.deSkool ? "El camino de La Komu" : "Tu primer mes en La Komu"}</p><h1>${esc(r.titulo || c.titulo)}</h1><p>${esc(r.texto || "")}</p>
        <div class="nivel-linea"><span>${a.h} de ${a.t} pasos</span><span>${Math.round(a.p * 100)}%</span></div><div class="bloques" style="--p:${a.p.toFixed(3)}"><i></i></div></div>
        ${hecho ? `<div class="reto-dia"><b>🏁</b><span>Reto cumplido</span></div>` : D.juego.deSkool ? "" : `<div class="reto-dia"><b>${dia}</b><span>día de ${dias}</span></div>`}</section>
      <ol class="camino">${c.secciones.map((s) => `${s.titulo ? `<li class="paso-sec">${esc(s.titulo)}</li>` : ""}${s.lecciones.map((x) => { n++; return `<li class="paso ${visto(x.id) ? "hecho" : x === actual ? "actual" : ""}"><span class="nodo">${visto(x.id) ? "✓" : n}</span><a class="tit" href="${enlace(c, x)}">${esc(x.titulo)}<small>${x.seg ? dur(x.seg) + " · " : ""}${visto(x.id) ? "Vista" : "+10 pts"}</small></a>${x === actual ? `<a class="btn oro sm" href="${enlace(c, x)}">${a.h ? "Seguir" : "Empezar"}</a>` : "<span></span>"}</li>`; }).join("")}`).join("")}
        <li class="paso ${hecho ? "hecho" : ""}"><span class="nodo">🏁</span><span class="tit"><b>${hecho ? "¡Terminaste el reto!" : "La meta"}</b><small>+50 pts y la misión «Termina tu primer curso»</small></span><span></span></li></ol>`;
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
    if (j.ganados > 0) { monedas(origen); avisar(`<b>+${j.ganados} pts</b> ${cuerpo.accion === "vista" ? (j.ganados >= 60 ? "· Clase vista y curso terminado" : "· Clase vista") : cuerpo.accion === "perfil" ? "· Ya tienes kasa" : "· Misión cumplida"}`, true); }
    if (j.subio) setTimeout(() => encolar(() => subiste(j.subio)), 1100);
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
  // Una capa a la vez: las que llegan mientras hay otra abierta (subir de nivel en plena bienvenida) esperan su turno.
  const colaCapas = [];
  const capaAbierta = () => !$("#capa").hidden;
  function encolar(fn) { colaCapas.push(fn); if (!capaAbierta()) setTimeout(siguienteCapa, 0); }
  function siguienteCapa() {
    if (capaAbierta() || !colaCapas.length) return;
    // con una clase sonando, los festejos esperan a que termine o la pausen: no se corta el video
    const v = $("#video");
    if (v && !v.paused && !v.ended) { if (!v.dataset.espera) { v.dataset.espera = "1"; const ya = () => { delete v.dataset.espera; setTimeout(siguienteCapa, 400); }; v.addEventListener("pause", ya, { once: true }); } return; }
    colaCapas.shift()();
  }
  /** `fijo`: no se cierra con Escape ni tocando afuera (la bienvenida de la primera vez). */
  function abrirCapa(html, { alCerrar, fijo } = {}) {
    const c = $("#capa");
    const antes = document.activeElement;
    c.innerHTML = `<div class="modal" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
    c.hidden = false;
    document.body.classList.add("con-capa");
    const tecla = (e) => {
      if (e.key === "Escape" && !fijo) return cerrar();
      if (e.key !== "Tab") return;
      // el foco no se sale de la capa
      const f = [...c.querySelectorAll("button:not([disabled]),a[href],input")];
      if (!f.length) return;
      const pri = f[0], ult = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === pri || !c.contains(document.activeElement))) { e.preventDefault(); ult.focus(); }
      else if (!e.shiftKey && (document.activeElement === ult || !c.contains(document.activeElement))) { e.preventDefault(); pri.focus(); }
    };
    let cerrada = false;
    const cerrar = (silencio) => {
      if (cerrada) return;
      cerrada = true;
      c.hidden = true; c.innerHTML = ""; c.onclick = null;
      document.body.classList.remove("con-capa");
      document.removeEventListener("keydown", tecla);
      if (silencio !== true) alCerrar?.();
      if (antes && document.contains(antes)) antes.focus?.({ preventScroll: true });
      setTimeout(siguienteCapa, 250);
    };
    document.addEventListener("keydown", tecla);
    c.onclick = (e) => { if (e.target === c && !fijo) cerrar(); };
    return cerrar;
  }
  function confeti() {
    if (menosMov) return;
    const colores = ["#FBA920", "#FFD45C", "#FFF7E6", "#9FA3E8", "#e7a26b"];
    const caja = document.createElement("div");
    caja.className = "confeti";
    for (let i = 0; i < 70; i++) {
      const p = document.createElement("i");
      const x = Math.random() * 100, g = 6 + Math.round(Math.random() * 6);
      p.style.cssText = `left:${x}%;width:${g}px;height:${g}px;background:${colores[i % colores.length]}`;
      caja.appendChild(p);
      p.animate([
        { transform: `translate(0,-20px) rotate(0)`, opacity: 1 },
        { transform: `translate(${(Math.random() - 0.5) * 240}px,${innerHeight + 40}px) rotate(${(Math.random() - 0.5) * 1080}deg)`, opacity: 0.9 },
      ], { duration: 1700 + Math.random() * 1600, delay: Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "both" });
    }
    document.body.appendChild(caja);
    setTimeout(() => caja.remove(), 4200);
  }
  function subiste(r) {
    const cerrar = abrirCapa(`<div class="premio"><p class="ceja">¡Subiste de nivel!</p><div class="enorme">${r.emoji}</div><h2>Ahora eres ${esc(r.titulo)}</h2><p>Nivel ${r.n} de ${D.rangos.length}. ${r.n < D.rangos.length ? `Sigue así: cada clase te acerca a ${esc(D.rangos[r.n].titulo)} ${D.rangos[r.n].emoji}` : "Llegaste a lo más alto de La Komu."}</p><button class="btn oro grande" type="button" id="b-ok">¡Vamos!</button></div>`);
    confeti();
    $("#b-ok").onclick = () => cerrar();
    $("#b-ok").focus();
  }
  /** Terminó un curso entero: +50 y, si era el reto, la bandera. */
  function terminaste(c) {
    const esReto = c.id === D.club.reto?.curso;
    const otro = D.cursos.find((x) => x.abierto && x.id !== c.id && lecciones(x).some((l) => !visto(l.id)));
    const cerrar = abrirCapa(`<div class="premio"><p class="ceja">${esReto ? "¡Reto cumplido!" : "¡Curso terminado!"}</p><div class="enorme">${esReto ? "🏁" : "🏆"}</div><h2>Terminaste «${esc(c.titulo)}»</h2><div class="modal-pts">${moneda()} +50 pts</div><p>${esReto ? "Tu primer mes en La Komu, completo. Ahora a ponerlo en práctica." : "Todas las clases, de principio a fin. Eso es constancia."}</p>
      <div class="premio-acc">${otro ? `<a class="btn oro grande" href="${enlace(otro)}" id="b-ok">Seguir con «${esc(otro.titulo)}»</a>` : `<a class="btn oro grande" href="#/clases" id="b-ok">Ver las clases</a>`}<button class="lnk" type="button" id="b-queda">Quedarme aquí</button></div></div>`);
    confeti();
    $("#b-ok").onclick = () => cerrar();
    $("#b-queda").onclick = () => cerrar();
    $("#b-ok").focus();
  }
  /** Bienvenida. La primera vez no se puede saltar: sin kasa la aldea queda a medias. Después, sirve para cambiar de kasa. */
  function bienvenida(paso) {
    const primera = !D.juego.perfil?.kasa;
    let kasa = D.juego.perfil?.kasa || null;
    let sugerida = null;
    const metas = D.club.metas || [];
    const pasos = (n) => (primera ? `<div class="pasos" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i <= n ? "si" : ""}"></i>`).join("")}</div>` : "");
    const cerrar = abrirCapa("", { alCerrar: () => { if (!/^#\/curso\//.test(location.hash)) ruta(); }, fijo: primera });
    const modal = $("#capa .modal");
    // quien viene del bootcamp ya tiene kasa: Pablo se la puso al registrarse
    if (primera) fetch("/api/miembros/kasa", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.kasa && KASA[j.kasa]) { sugerida = j.kasa; if (!kasa && modal.querySelector("[data-k]")) p1(); } }).catch(() => {});
    const p0 = () => {
      modal.innerHTML = `${pasos(0)}<img class="pablo" src="${IMG.pablo}" alt=""><h2>¡Bienvenido a La Komu${primerNombre() ? ", " + esc(primerNombre()) : ""}!</h2>
        <p>Esta es tu aldea: aquí están tus clases, el reto de tu primer mes y todo lo que incluye tu membresía.</p>
        <ul class="lista-incluye"><li><span>🎥</span><span>Todas las clases de La Komu, a tu ritmo, y las nuevas cada semana</span></li><li><span>🔥</span><span>Cada día que entras y cada clase que ves suman puntos</span></li><li><span>🏆</span><span>Con los puntos subes de nivel, de Mantequilla 🐣 a F.M Certificado 💎${D.juego.deSkool ? ". Tu nivel de Skool vino contigo" : ""}</span></li></ul>
        <div class="abajo"><span class="muted peque">Te toma 20 segundos</span><button class="btn oro" type="button" id="b-sig">Empezar</button></div>`;
      $("#b-sig").onclick = p1; $("#b-sig").focus();
    };
    const p1 = () => {
      if (!kasa && sugerida) kasa = sugerida;
      modal.innerHTML = `${pasos(1)}<p class="ceja">${primera ? "Elige tu kasa" : "Cambia tu kasa"}</p><h2>¿Qué quieres lograr este año?</h2><p>${sugerida && primera ? `En el bootcamp Pablo te puso en la <b>${esc(KASA[sugerida])}</b>. Quédate ahí o elige otra.` : "Así sabemos por dónde empezar contigo. Puedes cambiarla después."}</p>
        <div class="metas" role="radiogroup" aria-label="Tu kasa">${metas.map((m) => `<button type="button" role="radio" aria-checked="${kasa === m.kasa}" class="meta-op ${kasa === m.kasa ? "si" : ""}" data-k="${m.kasa}"><img src="${escudo(m.kasa)}" alt=""><span><b>${esc(m.titulo)}</b><span>${esc(KASA[m.kasa])} · ${esc(m.texto)}</span>${sugerida === m.kasa && primera ? `<em>Tu kasa del bootcamp</em>` : ""}</span></button>`).join("")}</div>
        <div class="abajo"><button class="lnk" type="button" id="b-atras">${primera ? "Atrás" : "Cancelar"}</button><button class="btn oro" type="button" id="b-sig" ${kasa ? "" : "disabled"}>${primera ? "Esta es mi kasa" : "Guardar"}</button></div>`;
      modal.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { kasa = b.dataset.k; modal.querySelectorAll("[data-k]").forEach((x) => { x.classList.toggle("si", x === b); x.setAttribute("aria-checked", x === b); }); $("#b-sig").disabled = false; }));
      $("#b-atras").onclick = primera ? p0 : () => cerrar();
      $("#b-sig").onclick = async () => {
        const b = $("#b-sig"); b.disabled = true;
        const meta = metas.find((m) => m.kasa === kasa)?.titulo || "";
        const antes = D.juego.pts;
        const r = await jugar({ accion: "perfil", kasa, meta }, b);
        if (!r) { b.disabled = false; return; }
        if (!primera) { cerrar(); avisar(`Ahora eres de la <b>${esc(KASA[kasa])}</b>`); return; }
        p2(D.juego.pts - antes);
      };
      (modal.querySelector(".meta-op.si") || modal.querySelector(".meta-op"))?.focus();
    };
    const p2 = (ganados) => {
      const c = D.cursos.find((x) => x.id === D.club.primeraClase?.curso);
      const l = c && lecciones(c).find((x) => !visto(x.id));
      modal.innerHTML = `${pasos(2)}<div class="premio"><img class="escudo entra" style="margin:0 auto 10px" src="${escudo(kasa)}" alt=""><h2>Eres de la ${esc(KASA[kasa])}</h2>
        ${ganados > 0 ? `<div class="modal-pts">${moneda()} +${ganados} pts</div>` : ""}
        <p>${l ? `Tu primera misión: mira «${esc(l.titulo)}»${l.seg ? `. Te toma ${dur(l.seg)}` : ""}.` : "Ya puedes explorar todas las clases."}</p>
        <div class="premio-acc">${l ? `<a class="btn oro grande" href="${enlace(c, l)}" id="b-fin">Ver mi primera clase</a>` : `<a class="btn oro grande" href="#/clases" id="b-fin">Ver las clases</a>`}<button class="lnk" type="button" id="b-aldea">Conocer la aldea primero</button></div></div>`;
      confeti();
      // el link cambia de vista por su cuenta (hashchange); «conocer la aldea» se queda en el inicio, ya con su escudo
      $("#b-fin").onclick = () => cerrar(true);
      $("#b-aldea").onclick = () => cerrar();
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
      <a class="btn linea sm" href="#/niveles">Mis niveles y puntos</a><button class="btn linea sm" type="button" id="b-nombre">Cambiar mi nombre</button><button class="btn linea sm" type="button" id="b-kasa">Cambiar mi kasa</button><button class="btn linea sm" type="button" id="b-salir2">Cerrar sesión</button>`;
    document.body.appendChild(d);
    const quitar = () => { d.remove(); document.removeEventListener("click", fuera); document.removeEventListener("keydown", tecla); };
    const fuera = (e) => { if (!d.contains(e.target) && !$("#t-yo").contains(e.target)) quitar(); };
    const tecla = (e) => { if (e.key === "Escape") { quitar(); $("#t-yo").focus(); } };
    setTimeout(() => document.addEventListener("click", fuera), 0);
    document.addEventListener("keydown", tecla);
    d.querySelector("a").onclick = quitar;
    $("#b-kasa").onclick = () => { quitar(); bienvenida(1); };
    $("#b-nombre").onclick = () => { quitar(); cambiarNombre(); };
    $("#b-salir2").onclick = salir;
  }
  function cambiarNombre() {
    const cerrar = abrirCapa(`<p class="ceja">Tu cuenta</p><h2>¿Cómo te llamas?</h2><p>Así apareces en el ranking (solo tu nombre y la inicial de tu apellido).</p>
      <form id="f-nombre"><label class="campo"><span>Nombre y apellido</span><input id="i-nombre" type="text" maxlength="60" autocomplete="name" value="${esc(D.yo.nombre || "")}"></label><p class="puerta-msg mal" id="m-nombre" role="status"></p>
      <div class="abajo"><button class="lnk" type="button" id="b-atras">Cancelar</button><button class="btn oro" type="submit">Guardar</button></div></form>`);
    const i = $("#i-nombre"); i.focus(); i.select();
    $("#b-atras").onclick = () => cerrar();
    $("#f-nombre").onsubmit = async (e) => {
      e.preventDefault();
      const nombre = i.value.replace(/\s+/g, " ").trim();
      if (nombre.length < 2) { $("#m-nombre").textContent = "Escribe tu nombre"; return; }
      const r = await jugar({ accion: "nombre", nombre });
      if (!r) return;
      D.yo.nombre = r.nombre || nombre;
      $("#t-ini").textContent = (primerNombre()[0] || "?").toUpperCase();
      cerrar(true);
      avisar("Listo, nombre guardado");
      if (!/^#\/curso\//.test(location.hash)) ruta();
    };
  }
  async function salir() { await fetch("/api/miembros/salir", { method: "POST" }).catch(() => {}); location.replace("/miembros/"); }
  $("#b-salir").onclick = salir;

  cargar();
})();
