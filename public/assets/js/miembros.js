// Zona de miembros de La Komu: la puerta (correo → link), el inicio con tu próximo paso y tu racha, las clases, el reto de tu kasa,
// el ranking por kasas, el calendario y tu perfil (con lo que incluye tu membresía).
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
  /** Una línea con **negritas** y [links](https://…), escapada. */
  const enLinea = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  /** Lo mismo sin marcas, para títulos cortos. */
  const plano = (s) => String(s || "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  function texto(md) {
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
  // correo → (ya tiene contraseña) contraseña → dentro
  //        → (primera vez, o la olvidó) «revisa tu correo» → el botón del correo abre «crea tu contraseña» → dentro
  const pideEntrar = async (cuerpo, ruta = "/api/miembros/entrar") => {
    let r;
    try { r = await fetch(ruta, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }); }
    catch { throw new Error("Sin conexión. Intenta de nuevo"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "Algo falló. Intenta de nuevo"); e.status = r.status; throw e; }
    return j;
  };
  let puertaLista = false, reloj60 = null;
  function puerta(crear) {
    $("#cargando").hidden = true;
    $("#app").hidden = true;
    $("#puerta").hidden = false;
    const cielo = $(".puerta-cielo img"); if (cielo && !cielo.getAttribute("src")) cielo.src = innerWidth < 700 ? IMG.heroM : IMG.hero;
    const cajas = { correo: $("#f-entrar"), clave: $("#f-clave"), listo: $("#puerta-listo"), crear: $("#f-crear") };
    const ver = (cual, foco) => { for (const k in cajas) cajas[k].hidden = k !== cual; if (foco) setTimeout(() => $(foco)?.focus(), 30); };
    const mal = (el, texto) => { el.className = "puerta-msg" + (texto ? " mal" : ""); el.textContent = texto || ""; };
    const entrarYa = () => { location.replace(location.pathname + location.hash); };
    if (/enlace=vencido/.test(location.search)) $("#aviso-vencido").hidden = false;

    const enviado = (correo) => {
      ver("listo");
      $("#aviso-vencido").hidden = true;
      $("#pl-correo").textContent = correo;
      const br = $("#pl-reenviar"), nota = $("#pl-nota");
      let n = 60;
      br.disabled = true; nota.textContent = "";
      clearInterval(reloj60);
      const pinta = () => { br.textContent = n > 0 ? `Reenviar en ${n} s` : "Reenviar el correo"; br.disabled = n > 0; };
      pinta();
      reloj60 = setInterval(() => { n--; pinta(); if (n <= 0) clearInterval(reloj60); }, 1000);
      br.onclick = async () => { br.disabled = true; try { await pideEntrar({ correo, olvide: true }); enviado(correo); $("#pl-nota").textContent = "Te lo mandamos de nuevo."; } catch (e) { nota.textContent = e.message; br.disabled = false; } };
    };
    const pedirClave = (correo) => {
      ver("clave", "#i-clave");
      $("#pc-correo").textContent = correo; $("#pc-usuario").value = correo;
      $("#i-clave").value = ""; mal($("#m-clave"), "");
      $("#pc-olvide").onclick = async () => {
        $("#pc-olvide").disabled = true;
        try { await pideEntrar({ correo, olvide: true }); enviado(correo); } catch (e) { mal($("#m-clave"), e.message); }
        $("#pc-olvide").disabled = false;
      };
      cajas.clave.onsubmit = async (e) => {
        e.preventDefault();
        const clave = $("#i-clave").value, b = $("#b-clave"), msg = $("#m-clave");
        if (!clave) return mal(msg, "Escribe tu contraseña");
        b.disabled = true; mal(msg, ""); msg.textContent = "Entrando…";
        try { await pideEntrar({ correo, clave }); return entrarYa(); }
        catch (err) { mal(msg, err.message); $("#i-clave").select(); }
        b.disabled = false;
      };
    };
    const volverAlCorreo = () => { clearInterval(reloj60); ver("correo", "#i-correo"); mal($("#m-entrar"), ""); };
    /** «Crea tu contraseña»: se llega con el botón del correo (lakomu.org/miembros/?crear=…). */
    const crearClave = async (t) => {
      // mientras se comprueba el link no se muestra la caja del correo: si no, parpadea antes de «Crea tu contraseña»
      const abrir = () => { $("#cargando").hidden = true; $("#puerta").hidden = false; };
      $("#puerta").hidden = true; $("#cargando").hidden = false;
      let info;
      try { info = await pideEntrar({ t }, "/api/miembros/clave"); }
      catch (e) { abrir(); ver("correo", "#i-correo"); const av = $("#aviso-vencido"); av.hidden = false; if (e.status !== 410) av.textContent = e.message; return; }
      abrir();
      ver("crear", "#i-nueva");
      $("#pn-correo").textContent = info.correo; $("#pn-usuario").value = info.correo;
      if (info.tiene) { $("#pn-titulo").textContent = "Cambia tu contraseña"; $("#pn-ceja").textContent = "Zona de miembros"; }
      cajas.crear.onsubmit = async (e) => {
        e.preventDefault();
        const a = $("#i-nueva").value, b2 = $("#i-nueva2").value, b = $("#b-crear"), msg = $("#m-crear");
        if (a.length < 8) { mal(msg, "Tu contraseña necesita al menos 8 caracteres"); return $("#i-nueva").focus(); }
        if (a !== b2) { mal(msg, "Las dos contraseñas no son iguales"); return $("#i-nueva2").focus(); }
        b.disabled = true; mal(msg, ""); msg.textContent = "Guardando…";
        try { await pideEntrar({ t, clave: a }, "/api/miembros/clave"); return entrarYa(); }
        catch (err) {
          if (err.status === 410) { ver("correo", "#i-correo"); $("#i-correo").value = info.correo; $("#aviso-vencido").hidden = false; }
          else mal(msg, err.message);
        }
        b.disabled = false;
      };
    };

    if (!puertaLista) {
      puertaLista = true;
      for (const b of document.querySelectorAll("#puerta .ver")) b.onclick = () => {
        const i = $("#" + b.dataset.ver), ve = i.type === "password";
        i.type = ve ? "text" : "password"; b.textContent = ve ? "Ocultar" : "Ver"; b.setAttribute("aria-pressed", String(ve)); b.setAttribute("aria-label", ve ? "Ocultar la contraseña" : "Mostrar la contraseña");
      };
      $("#pl-otro").onclick = volverAlCorreo;
      $("#pc-otro").onclick = volverAlCorreo;
      cajas.correo.onsubmit = async (e) => {
        e.preventDefault();
        const correo = $("#i-correo").value.trim().toLowerCase(), msg = $("#m-entrar"), b = $("#b-entrar");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) return mal(msg, "Escribe tu correo completo");
        b.disabled = true; mal(msg, ""); msg.textContent = "Un momento…";
        try {
          const j = await pideEntrar({ correo });
          msg.textContent = "";
          if (j.paso === "clave") pedirClave(correo); else enviado(correo);
        } catch (err) { mal(msg, err.message); }
        b.disabled = false;
      };
    }
    if (crear) crearClave(crear); else ver("correo");
  }

  // ---------- carga ----------
  async function cargar() {
    // el botón del correo («Crear mi contraseña»): el link se saca de la barra de direcciones antes de hacer nada más
    const crear = new URLSearchParams(location.search).get("crear");
    if (crear) { history.replaceState(null, "", location.pathname + location.hash); return puerta(crear); }
    let r;
    try { r = await fetch("/api/miembros/cursos", { credentials: "same-origin", cache: "no-store" }); } catch { $("#cargando span").textContent = "Sin conexión. Recarga la página."; return; }
    if (r.status === 401) return puerta();
    if (!r.ok) { $("#cargando span").textContent = "Algo falló. Recarga la página."; return; }
    D = await r.json();
    D.club = D.club || {};
    D.juego.pasos = D.juego.pasos || [];
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);
    $("#cargando").hidden = true;
    $("#puerta").hidden = true;
    $("#app").hidden = false;
    $("#t-racha").onclick = hojaDia;
    pintarTope();
    barraQueSeEsconde();
    addEventListener("hashchange", ruta);
    ruta();
    if (!D.juego.perfil?.kasa) setTimeout(() => encolar(() => bienvenida(0)), 350);
  }

  const inicial = () => (primerNombre()[0] || D.yo.correo[0] || "?").toUpperCase();
  const fuego = (n) => `<span class="fueguito" aria-hidden="true">🔥</span>${n}`;
  /** Arriba va la racha (al tocarla se abre «tu día») y las monedas; el nivel va en el ícono de la persona. */
  function pintarTope() {
    const j = D.juego;
    for (const ra of document.querySelectorAll("#t-racha,.racha-chip")) {
      ra.innerHTML = fuego(j.racha);
      ra.classList.toggle("viva", j.racha > 0);
      ra.setAttribute("aria-label", `Racha de ${j.racha} ${j.racha === 1 ? "día" : "días"}. Ver tu día`);
    }
    $("#t-pts").innerHTML = `${moneda()} ${pts(j.pts)}`;
    $("#t-ini").textContent = inicial();
    $("#t-nv").textContent = j.rango.n;
    $("#t-yo").setAttribute("aria-label", `Tu perfil. Nivel ${j.rango.n}`);
  }
  /** En el celular la barra de abajo se esconde al bajar y vuelve apenas se sube (quita poco espacio de la pantalla). */
  function barraQueSeEsconde() {
    const lado = $(".lado");
    let antes = scrollY;
    addEventListener("scroll", () => {
      const y = scrollY, d = y - antes;
      if (Math.abs(d) < 6) return;
      antes = y;
      lado.classList.toggle("oculta", d > 0 && y > 80 && !capaAbierta());
    }, { passive: true });
  }
  /** Claro, oscuro o como esté el celular. */
  const temaGuardado = () => guarda.get("lk_tema") || "auto";
  function ponerTema(t) {
    if (t === "auto") guarda.del("lk_tema"); else guarda.set("lk_tema", t);
    const oscuro = t === "oscuro" || (t !== "claro" && !matchMedia("(prefers-color-scheme: light)").matches);
    document.documentElement.dataset.tema = oscuro ? "oscuro" : "claro";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", oscuro ? "#101130" : "#FBF3E2");
  }
  matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => { if (temaGuardado() === "auto") ponerTema("auto"); });

  // ---------- rutas ----------
  function ruta() {
    if (alSalir) { alSalir(); alSalir = null; }
    $(".lado").classList.remove("oculta");
    const h = location.hash || "#/";
    const m = h.match(/^#\/curso\/([^/]+)(?:\/([^/]+))?/);
    let nav = "inicio";
    const aInicio = () => { if (h !== "#/" && h !== "#") history.replaceState(null, "", location.pathname + "#/"); inicio(); };
    let bajarA = null;
    if (m) {
      const c = D.cursos.find((x) => x.id === decodeURIComponent(m[1]));
      if (c) { curso(c, m[2] && decodeURIComponent(m[2])); nav = !retoDeKasa() && c.id === D.club.reto?.curso ? "reto" : "clases"; }
      else aInicio();
    } else if (h.startsWith("#/clases")) { if (navAntes !== "clases") { filtro = "todas"; busca = ""; } clases(); nav = "clases"; }
    else if (h.startsWith("#/reto")) { reto(); nav = "reto"; const s = h.match(/^#\/reto\/(\d+)/); if (s) bajarA = "#sec-" + s[1]; }
    else if (h.startsWith("#/ranking")) { ranking("mes"); nav = "ranking"; }
    else if (h.startsWith("#/niveles")) { niveles(); nav = ""; }
    else if (h.startsWith("#/calendario")) { calendario(); nav = "calendario"; }
    else if (h.startsWith("#/perfil") || h.startsWith("#/membresia")) { perfil(); nav = ""; }
    else aInicio();
    navAntes = nav;
    document.querySelectorAll(".menu a").forEach((a) => { const si = a.dataset.nav === nav; a.classList.toggle("activo", si); if (si) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    const destino = bajarA && document.querySelector(bajarA);
    if (destino) destino.scrollIntoView({ block: "start" }); else scrollTo({ top: 0 });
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
  /** El checklist de la kasa de la persona (config › miembros.retoKasa); null si su kasa todavía no tiene uno. */
  const retoDeKasa = () => { const k = D.juego.perfil?.kasa; const r = k && D.club.retoKasa?.[k]; return r?.secciones?.length ? r : null; };
  const pasoHecho = (id) => D.juego.pasos.includes(id);
  const itemsReto = (r) => r.secciones.flatMap((s) => s.items || []);
  /** Lo que toca hoy, en orden: seguir el video que dejó a medias, el próximo punto de su reto, elegir kasa, la próxima clase. */
  function pasosDeHoy() {
    const out = [];
    const sig = siguienteClase();
    const aMedias = sig && avance(sig.c).h > 0;
    const deClase = (x, ceja) => ({ tipo: "clase", c: x.c, l: x.l, ic: "▶️", ceja, titulo: x.l.titulo, sub: `${x.c.titulo}${x.l.seg ? " · " + dur(x.l.seg) : ""}`, pts: 10, href: enlace(x.c, x.l) });
    if (aMedias) out.push(deClase(sig, "Sigue donde te quedaste"));
    if (!D.juego.perfil?.kasa) out.push({ tipo: "kasa", ic: "🛡️", ceja: "Tu primer paso", titulo: "Elige tu kasa", sub: "Así sabemos por dónde empezar contigo", pts: 20, acc: "perfil" });
    const rk = retoDeKasa();
    if (rk) {
      const i = rk.secciones.findIndex((s) => (s.items || []).some((x) => !pasoHecho(x.id)));
      if (i >= 0) { const it = rk.secciones[i].items.find((x) => !pasoHecho(x.id)); out.push({ tipo: "paso", ic: "🏁", ceja: "Tu reto · " + rk.secciones[i].titulo, titulo: plano(it.texto), sub: "Márcalo cuando lo cumplas", pts: 5, href: "#/reto/" + i }); }
    } else {
      const c = D.cursos.find((x) => x.id === D.club.reto?.curso && x.abierto);
      const l = c && lecciones(c).find((x) => !visto(x.id));
      if (l && !(aMedias && sig.c === c)) out.push({ tipo: "clase", c, l, ic: "🏁", ceja: "Tu reto", titulo: l.titulo, sub: `${D.club.reto.titulo || c.titulo}${l.seg ? " · " + dur(l.seg) : ""}`, pts: 10, href: enlace(c, l) });
    }
    if (sig && !aMedias && !out.some((x) => x.l === sig.l)) out.push(deClase(sig, "Tu próxima clase"));
    return out;
  }

  // ---------- inicio ----------
  function inicio() {
    document.title = "Inicio · La Komu";
    const j = D.juego;
    const h = new Date().getHours();
    const saludo = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
    const kasa = j.perfil?.kasa;
    const hoy = pasosDeHoy();
    const uno = hoy[0];
    const misiones = misionesVisibles();
    const hechas = misiones.filter((m) => m.hecha).length;
    const tarjetaHoy = () => {
      if (!uno) return `<div class="caja s8"><h2>¡Estás al día!</h2><p class="sub">No te queda nada pendiente. Las clases nuevas aparecen aquí apenas las subamos.</p></div>`;
      if (uno.tipo === "clase") { const a = avance(uno.c); return `<a class="caja seguir s8" href="${uno.href}">
          <div class="seguir-img"><img src="${esc(portada(uno.c))}" alt=""><span class="play"><svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg></span></div>
          <div class="seguir-txt"><p class="ceja">${esc(uno.ceja)}</p><h3>${esc(uno.titulo)}</h3><p>${esc(uno.sub)} · <b class="pts-chip">+10 pts</b></p>${a.h ? `<div class="seguir-av"><div class="bloques fina" style="--p:${a.p.toFixed(3)}"><i></i></div><small>${a.h} de ${a.t}</small></div>` : ""}<span class="btn oro sm">Ver clase</span></div></a>`; }
      const dentro = `<span class="ico-paso">${uno.tipo === "paso" && kasa ? `<img src="${escudo(kasa)}" alt="">` : `<span style="font-size:28px">${uno.ic}</span>`}</span><div class="seguir-txt"><p class="ceja">${esc(uno.ceja)}</p><h3>${esc(uno.titulo)}</h3><p>${esc(uno.sub)} · <b class="pts-chip">+${uno.pts} pts</b></p><span class="btn oro sm">${uno.tipo === "paso" ? "Ir a mi reto" : "Elegir"}</span></div>`;
      return uno.href ? `<a class="caja seguir sin-img s8" href="${uno.href}">${dentro}</a>` : `<button class="caja seguir sin-img s8" type="button" data-acc="${uno.acc}" style="text-align:left;font:inherit;color:inherit">${dentro}</button>`;
    };
    $("#vista").innerHTML = `
      <section class="hero">
        <img src="${innerWidth < 700 ? IMG.heroM : IMG.hero}" alt="" fetchpriority="high">
        <div class="hero-in">
          ${kasa ? `<img class="escudo" src="${escudo(kasa)}" alt="Escudo de la ${esc(KASA[kasa])}">` : escudoVacio()}
          <div>
            <div class="saludo"><h1>${saludo}${primerNombre() ? ", " + esc(primerNombre()) : ""}</h1><button class="racha-chip" type="button" data-acc="dia"></button></div>
            <p class="kasa">${kasa ? `<b>${esc(KASA[kasa])}</b>` : `<button class="lnk" type="button" data-acc="perfil">Elige tu kasa</button>`} · Miembro ${esc(NIVEL[D.yo.nivel] || "")}</p>
          </div>
        </div>
      </section>
      <div class="rejilla">
        ${tarjetaHoy()}
        <div class="caja s4 racha-caja">
          <div class="racha-num ${j.racha ? "viva" : ""}"><span class="fuego">🔥</span><div><b>${j.racha} ${j.racha === 1 ? "día" : "días"}</b><span>${j.racha > 1 ? "seguidos entrando. ¡No la cortes!" : j.racha ? "Vuelve mañana para seguir tu racha" : "Entra mañana y empieza tu racha"}</span></div></div>
          <div class="semana-dots">${semanaHtml()}</div>
          <button class="btn linea sm" type="button" data-acc="dia">Ver mi día${hoy.length > 1 ? ` · ${hoy.length} pasos` : ""}</button>
        </div>
        <div class="pila s7">
        <section class="caja">
          <div class="caja-tit"><h2>Tus primeros pasos</h2><span class="pts-chip">${hechas} de ${misiones.length}</span></div>
          <div class="misiones-prog"><div class="bloques fina" style="--p:${(hechas / Math.max(1, misiones.length)).toFixed(3)}"><i></i></div></div>
          <ul class="misiones">${misiones.map(mision).join("")}</ul>
        </section>
        </div>
        <div class="pila s5">
          <section class="caja">
            <div class="caja-tit"><h2>Esta semana en vivo</h2><a href="#/calendario">Calendario →</a></div>
            ${agendaHtml()}
          </section>
          <section class="caja">
            <div class="caja-tit"><h2>${kasa ? "El ranking de tu kasa" : "Ranking"}</h2><a href="#/ranking">Ver todo →</a></div>
            <div id="rank-mini"><p class="rank-vacio">Cargando…</p></div>
          </section>
        </div>
      </div>`;
    pintarTope();
    enlazarMisiones();
    rankMini();
  }
  const semanaHtml = () => D.juego.semana.map((d, i) => `<div class="${d.entro ? "si" : ""} ${i === 6 ? "hoy" : ""}"><i>${d.entro ? "✓" : ""}</i>${DIAS[new Date(d.dia + "T12:00:00Z").getUTCDay()]}</div>`).join("");

  /** «Tu día»: se abre al tocar la racha. Lo que toca hoy (el reto o el video que dejó), y cómo va su nivel. */
  function hojaDia() {
    const j = D.juego, hoy = pasosDeHoy();
    const cerrar = abrirCapa(`<button class="cerrar" type="button" id="b-x" aria-label="Cerrar">✕</button><div class="hoja">
      <div class="racha-num ${j.racha ? "viva" : ""}"><span class="fuego">🔥</span><div><b>${j.racha} ${j.racha === 1 ? "día" : "días"} de racha</b><span>${j.racha > 1 ? "Cada día que entras suma 5 pts; cada 7 seguidos, 25 más" : "Entra mañana también: cada día suma 5 pts"}</span></div></div>
      <div class="semana-dots">${semanaHtml()}</div>
      <h3>${hoy.length ? "Tus próximos pasos de hoy" : "Hoy"}</h3>
      <div class="hoja-pasos">${hoy.length ? hoy.map((x) => `<a href="${x.href || "#/"}" ${x.acc ? `data-acc="${x.acc}"` : ""}><span class="ic">${x.ic}</span><span><b>${esc(x.titulo)}</b><small>${esc(x.ceja)} · +${x.pts} pts</small></span><span class="ir">→</span></a>`).join("") : `<p class="rank-vacio">Estás al día. Date una vuelta por las clases.</p>`}</div>
      <h3>Tu nivel</h3>
      <div class="nivel-linea"><b>Nivel ${j.rango.n}</b><span>${pts(j.pts)} pts</span></div>
      <div class="bloques" style="--p:${Math.min(1, j.progreso).toFixed(3)}"><i></i></div>
      <p class="peque" style="margin:10px 0 0">${j.siguiente ? `Te faltan <b>${pts(j.siguiente.desde - j.pts)} pts</b> para el Nivel ${j.siguiente.n}` : "Llegaste al nivel más alto"} · <a href="#/niveles">cómo se suman</a></p></div>`);
    $("#b-x").onclick = () => cerrar();
    $("#capa").querySelectorAll("a").forEach((a) => (a.onclick = (e) => { cerrar(true); if (a.dataset.acc === "perfil") { e.preventDefault(); bienvenida(1); } }));
    $("#b-x").focus();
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
      if (m.id === "perfil") acc = `<button class="btn linea sm" data-acc="perfil" type="button">Elegir</button>`;
      else if (m.id === "primera-clase") { const c = D.cursos.find((x) => x.id === D.club.primeraClase?.curso); if (c) acc = `<a class="btn linea sm" href="${enlace(c)}">Ver</a>`; }
      else if (m.id === "primer-curso") acc = `<a class="btn linea sm" href="#/clases">Ir</a>`;
      else if (!m.auto && link) acc = guarda.get("lk_fui_" + m.id) ? `<a class="btn linea sm" href="${esc(link)}" target="_blank" rel="noopener">Ir</a><button class="btn oro sm" data-hecho="${m.id}" type="button">Ya lo hice</button>` : `<a class="btn oro sm" href="${esc(link)}" target="_blank" rel="noopener" data-fui="${m.id}">Ir</a>`;
    }
    return `<li class="mision ${m.hecha ? "hecha" : ""}"><span class="ck">${m.hecha ? "✓" : ""}</span><div><div class="m-tit">${esc(m.titulo)}</div><div class="m-txt">${esc(m.texto)}</div></div><div class="mision-acc"><span class="pts-chip">+${m.pts}</span>${acc}</div></li>`;
  }
  function enlazarMisiones() {
    document.querySelectorAll("[data-acc=perfil]").forEach((b) => (b.onclick = () => bienvenida(1)));
    document.querySelectorAll("[data-acc=dia]").forEach((b) => (b.onclick = hojaDia));
    // primero va (el link se abre en otra pestaña); al volver ya puede marcarla
    document.querySelectorAll("[data-fui]").forEach((a) => (a.onclick = () => { guarda.set("lk_fui_" + a.dataset.fui, "1"); setTimeout(() => { if (!/^#\/curso\//.test(location.hash)) ruta(); }, 600); }));
    document.querySelectorAll("[data-hecho]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const r = await jugar({ accion: "mision", id: b.dataset.hecho }, b);
      if (r) setTimeout(ruta, 700); else b.disabled = false;
    }));
  }

  // ---------- agenda y calendario: las clases en vivo (hora de Lima, UTC-5) ----------
  const L = (ms) => new Date(ms - 5 * 3600000); // reloj de Lima leído con getUTC*
  function proximas(semanas = 1) {
    const ahora = Date.now(), lima = L(ahora), out = [];
    for (const a of D.club.agenda || []) {
      const [hh, mm] = String(a.hora || "20:00").split(":").map(Number);
      const dif = (a.dia - lima.getUTCDay() + 7) % 7;
      let ini = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate() + dif, hh + 5, mm || 0);
      if (ini + 90 * 60000 < ahora) ini += 7 * 86400000; // ya pasó (con hora y media de clase): la de la otra semana
      for (let s = 0; s < semanas; s++) out.push({ ...a, ini: ini + s * 7 * 86400000 });
    }
    return out.sort((x, y) => x.ini - y.ini);
  }
  const horaLima = (dl) => `${((dl.getUTCHours() + 11) % 12) + 1}${dl.getUTCMinutes() ? ":" + String(dl.getUTCMinutes()).padStart(2, "0") : ""} ${dl.getUTCHours() < 12 ? "a. m." : "p. m."}`;
  function cuando(ini) {
    const min = Math.round((ini - Date.now()) / 60000);
    const dl = L(ini), hoy = L(Date.now()).toISOString().slice(0, 10), manana = L(Date.now() + 86400000).toISOString().slice(0, 10);
    const hora = horaLima(dl);
    if (min <= 0) return "En vivo ahora";
    if (min < 60) return `Empieza en ${min} min`;
    if (dl.toISOString().slice(0, 10) === hoy) return `Hoy, ${hora} · en ${Math.floor(min / 60)} h ${min % 60} min`;
    if (dl.toISOString().slice(0, 10) === manana) return `Mañana, ${hora}`;
    if (min < 7 * 1440) return `El ${DIAS_LARGO[dl.getUTCDay()]}, ${hora}`;
    return `${DIAS_LARGO[dl.getUTCDay()][0].toUpperCase() + DIAS_LARGO[dl.getUTCDay()].slice(1)} ${dl.getUTCDate()}, ${hora}`;
  }
  const claseHtml = (a, prox, extra = "") => { const dl = L(a.ini); return `<div class="clase ${prox ? "prox" : ""}"><div class="dia">${DIAS[dl.getUTCDay()]}<b>${dl.getUTCDate()}</b></div><div>${prox ? `<div class="vivo-tag">${esc(cuando(a.ini))}</div>` : ""}<h3>${esc(a.titulo)}</h3><p>${prox ? esc(a.texto) : esc(cuando(a.ini))}</p>${extra}</div></div>`; };
  function agendaHtml() {
    const ps = proximas();
    if (!ps.length) return `<p class="rank-vacio">Pronto publicamos el calendario.</p>`;
    return `<div class="agenda">${ps.map((a, i) => claseHtml(a, i === 0)).join("")}</div>${D.club.agendaNota ? `<p class="agenda-nota">${esc(D.club.agendaNota)}</p>` : ""}`;
  }
  /** Link para guardar la clase en Google Calendar, repetida cada semana. */
  function aCalendario(a) {
    const z = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent("La Komu · " + a.titulo) + "&dates=" + z(a.ini) + "/" + z(a.ini + 3600000) + "&details=" + encodeURIComponent((a.texto || "") + "\n\nEl link de la clase llega por el grupo de miembros.") + "&recur=" + encodeURIComponent("RRULE:FREQ=WEEKLY");
  }
  function calendario() {
    document.title = "Calendario · La Komu";
    const ps = proximas(3);
    const v = $("#vista");
    if (!ps.length) { v.innerHTML = `<div class="cabeza"><div><p class="ceja">Clases en vivo</p><h1>Calendario</h1></div></div><div class="vacio">Pronto publicamos el calendario.</div>`; return; }
    // semanas de lunes a domingo, en Lima
    const lunes = (ms) => { const d = L(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); };
    const esta = lunes(Date.now());
    const nombre = (n) => (n === 0 ? "Esta semana" : n === 1 ? "La próxima semana" : `En ${n} semanas`);
    let antes = -1, html = "";
    ps.forEach((a, i) => {
      const n = Math.round((lunes(a.ini) - esta) / (7 * 86400000));
      if (n !== antes) { html += `${antes >= 0 ? "</div>" : ""}<h2 class="cal-sem">${nombre(n)}</h2><div class="agenda">`; antes = n; }
      html += claseHtml(a, i === 0, n === 0 || i === 0 ? `<a class="lnk" href="${esc(aCalendario(a))}" target="_blank" rel="noopener">Guardar en mi calendario ↗</a>` : "");
    });
    v.innerHTML = `<div class="cabeza"><div><p class="ceja">Clases en vivo · hora de Lima</p><h1>Calendario</h1><p>Lo que viene en La Komu. ${esc(D.club.agendaNota || "")}</p></div></div>
      <section class="caja">${html}</div></section>`;
  }

  // ---------- ranking por kasas ----------
  async function traerRanking(cual) {
    if (rankCache[cual] && Date.now() - rankCache[cual].t < 60000) return rankCache[cual].d;
    const r = await fetch("/api/miembros/ranking?cual=" + cual, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return null;
    const d = await r.json();
    rankCache[cual] = { t: Date.now(), d };
    return d;
  }
  const PUESTO = ["1.er lugar", "2.º lugar", "3.er lugar"];
  const filaRank = (f) => `<li class="${f.yo ? "yo" : ""}"><span class="pos">${f.pos}</span><span class="quien"><span>${esc(f.nombre)}${f.yo ? " (tú)" : ""}</span><small>Nv ${f.rango.n}</small></span><span class="p">${pts(f.pts)}</span></li>`;
  /** El top de una kasa; si la persona es de esa kasa y no está entre los que se ven, su fila va al final. */
  const listaKasa = (k, cuantos) => { const top = k.top.slice(0, cuantos); return top.length ? `<ol class="rank">${top.map(filaRank).join("")}${k.yo && !top.some((f) => f.yo) ? filaRank(k.yo) : ""}</ol>` : `<p class="rank-vacio">Todavía nadie de esta kasa suma puntos. ¡Sé el primero!</p>`; };
  async function rankMini() {
    const d = await traerRanking("mes");
    const caja = $("#rank-mini");
    if (!caja) return;
    if (!d) { caja.innerHTML = `<p class="rank-vacio">No se pudo cargar el ranking.</p>`; return; }
    const mia = D.juego.perfil?.kasa, ks = d.kasas || [];
    const k = ks.find((x) => x.kasa === mia);
    const tira = ks.some((x) => x.pts > 0) ? `<a class="copa-mini" href="#/ranking">${ks.map((x) => `<span class="${x.kasa === mia ? "mia" : ""}">${escudoMini(x.kasa)}${pts(x.pts)}</span>`).join("")}<small>${k ? (k.puesto === 1 ? "Tu kasa va primera 🏆" : `Tu kasa va ${k.puesto}.ª`) : "Las 3 kasas"}</small></a>` : "";
    caja.innerHTML = (k ? listaKasa(k, 5) : `<p class="rank-vacio">Elige tu kasa para entrar al ranking. <button class="lnk" type="button" data-acc="perfil">Elegirla</button></p>`) + tira;
    caja.querySelectorAll("[data-acc=perfil]").forEach((b) => (b.onclick = () => bienvenida(1)));
  }
  async function ranking(cual) {
    document.title = "Ranking · La Komu";
    const v = $("#vista");
    v.innerHTML = `<div class="cabeza"><div><p class="ceja">Las 3 kasas</p><h1>Ranking</h1><p>Cada punto que sumas también suma para tu kasa: clases, días seguidos, tu reto y tus primeros pasos.</p></div><a class="btn linea sm" href="#/niveles">Cómo se suman los puntos</a></div>
      <div class="tabs"><button type="button" data-cual="mes" class="${cual === "mes" ? "si" : ""}">Este mes</button><button type="button" data-cual="siempre" class="${cual === "siempre" ? "si" : ""}">De siempre</button></div>
      <div id="rank-full"><p class="rank-vacio">Cargando…</p></div>`;
    v.querySelectorAll("[data-cual]").forEach((b) => (b.onclick = () => ranking(b.dataset.cual)));
    const d = await traerRanking(cual);
    const caja = $("#rank-full");
    if (!caja) return;
    if (!d) { caja.innerHTML = `<div class="vacio">No se pudo cargar el ranking. Recarga la página.</div>`; return; }
    const mia = D.juego.perfil?.kasa, ks = d.kasas || [];
    const hayPts = ks.some((k) => k.pts > 0);
    const pod = (k) => (k ? `<div class="kasa-pod p${k.puesto} ${k.kasa === mia ? "mia" : ""}"><span class="puesto">${hayPts ? PUESTO[k.puesto - 1] : "Sin puntos aún"}</span><img src="${escudo(k.kasa)}" alt=""><b>${esc(KASA[k.kasa])}</b><span class="p">${pts(k.pts)} pts</span><small>${k.miembros} ${k.miembros === 1 ? "komunitario" : "komunitarios"}</small>${k.kasa === mia ? "<em>Tu kasa</em>" : ""}</div>` : "");
    // primero la kasa de la persona (quién va ganando adentro); después las otras, en su orden
    const orden = [...ks.filter((k) => k.kasa === mia), ...ks.filter((k) => k.kasa !== mia)];
    caja.innerHTML = `<div class="kasas-podio">${pod(ks[1])}${pod(ks[0])}${pod(ks[2])}</div>
      ${mia ? "" : `<div class="vacio" style="margin-bottom:22px">Todavía no tienes kasa: elígela para sumar con tu equipo. <button class="lnk" type="button" data-acc="perfil">Elegir mi kasa</button></div>`}
      ${orden.map((k) => `<section class="caja kasa-top ${k.kasa === mia ? "mia" : ""}"><div class="kasa-top-cab"><img src="${escudo(k.kasa)}" alt=""><div><h2>${esc(KASA[k.kasa])}${k.kasa === mia ? " · la tuya" : ""}</h2><small>${hayPts ? PUESTO[k.puesto - 1] + " · " : ""}Top ${Math.max(1, Math.min(10, k.top.length))} ${cual === "mes" ? "del mes" : "de siempre"}</small></div><span class="p">${pts(k.pts)} pts</span></div>${listaKasa(k, 10)}</section>`).join("")}`;
    caja.querySelectorAll("[data-acc=perfil]").forEach((b) => (b.onclick = () => bienvenida(1)));
  }

  // ---------- niveles ----------
  function niveles() {
    document.title = "Niveles · La Komu";
    const j = D.juego;
    $("#vista").innerHTML = `<div class="cabeza"><div><p class="ceja">Tu camino</p><h1>Niveles</h1><p>${j.deSkool ? "Tu nivel de Skool vino contigo. " : ""}Tienes <b>${pts(j.pts)} pts</b>: estás en el <b>Nivel ${j.rango.n}</b>${j.siguiente ? ` y te faltan ${pts(j.siguiente.desde - j.pts)} para el ${j.siguiente.n}` : ""}.</p></div></div>
      <div class="rejilla">
        <section class="caja s7"><ol class="escalera">${D.rangos.slice().reverse().map((r) => `<li class="escalon ${r.n === j.rango.n ? "ahora" : r.n < j.rango.n ? "ya" : ""}"><span class="nv-num">${r.n}</span><div><h3>Nivel ${r.n}</h3><small>${r.n === j.rango.n ? "Estás aquí" : r.n < j.rango.n ? "Ya lo pasaste" : `Te faltan ${pts(r.desde - j.pts)} pts`}</small></div><span class="req">${r.desde ? pts(r.desde) + " pts" : "Al entrar"}</span></li>`).join("")}</ol></section>
        <section class="caja s5"><h2>Cómo se suman puntos</h2><p class="sub">Mientras más usas La Komu, más subes.</p>
          <div class="como">
            <div><b>+10</b><span>por cada clase que ves (cuenta al ver el 70 % del video)</span></div>
            <div><b>+50</b><span>por terminar un curso entero</span></div>
            <div><b>+5</b><span>por cada día que entras</span></div>
            <div><b>+25</b><span>por cada 7 días seguidos</span></div>
            <div><b>+5</b><span>por cada paso de tu reto</span></div>
            <div><b>+10 a +30</b><span>por tus primeros pasos</span></div>
          </div>
          ${j.historial.length ? `<h2 style="margin-top:22px">Lo último que sumaste</h2><ul class="lista-incluye" style="margin-top:10px">${j.historial.map((x) => `<li><span class="pts-chip">${x.pts > 0 ? "+" : ""}${pts(x.pts)}</span><span>${esc(x.motivo)}</span></li>`).join("")}${j.skoolPts ? `<li><span class="pts-chip">+${pts(j.skoolPts)}</span><span>Tu nivel de Skool, que vino contigo</span></li>` : ""}</ul>` : ""}
        </section>
      </div>`;
  }

  // ---------- perfil: tu cuenta, tu nivel y lo que incluye tu membresía ----------
  function perfil() {
    document.title = "Tu perfil · La Komu";
    const j = D.juego, links = D.club.links || {}, kasa = j.perfil?.kasa;
    const desde = D.yo.desde ? new Date(D.yo.desde).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }) : "";
    const tema = temaGuardado();
    $("#vista").innerHTML = `<section class="perfil-cab">
        <div class="perfil-av">${esc(inicial())}<b class="avatar-nv">${j.rango.n}</b></div>
        <div><h1>${esc(D.yo.nombre || "Komunitario")}</h1><p>Miembro ${esc(NIVEL[D.yo.nivel] || "")}${j.deSkool ? " · komunitario desde Skool" : desde ? " desde el " + esc(desde) : ""}${kasa ? " · " + esc(KASA[kasa]) : ""}</p></div>
        ${kasa ? `<img class="escudo" src="${escudo(kasa)}" alt="">` : ""}
        <div class="perfil-nv"><div class="nivel-linea"><b>Nivel ${j.rango.n}</b><span>${pts(j.pts)} pts · 🔥 ${j.racha} ${j.racha === 1 ? "día" : "días"}</span></div><div class="bloques" style="--p:${Math.min(1, j.progreso).toFixed(3)}"><i></i></div><small>${j.siguiente ? `Te faltan ${pts(j.siguiente.desde - j.pts)} pts para el Nivel ${j.siguiente.n}` : "Llegaste al nivel más alto"} · <a href="#/niveles">ver los niveles</a></small></div>
      </section>
      <section class="caja"><div class="caja-tit"><h2>Tu cuenta</h2></div><div class="ajustes">
        <div class="ajuste"><div><b>Nombre</b><small>${esc(D.yo.nombre || "Sin nombre")} · así sales en el ranking</small></div><button class="btn linea sm" type="button" id="b-nombre">Cambiar</button></div>
        <div class="ajuste"><div><b>Kasa</b><small>${kasa ? esc(KASA[kasa]) : "Todavía no eliges"}</small></div><button class="btn linea sm" type="button" id="b-kasa">${kasa ? "Cambiar" : "Elegir"}</button></div>
        <div class="ajuste"><div><b>Apariencia</b><small>Clara, oscura o como esté tu celular</small></div><div class="tabs" role="group" aria-label="Apariencia">${[["claro", "Clara"], ["oscuro", "Oscura"], ["auto", "Automática"]].map(([k, t]) => `<button type="button" data-ap="${k}" class="${tema === k ? "si" : ""}" aria-pressed="${tema === k}">${t}</button>`).join("")}</div></div>
        <div class="ajuste"><div><b>Contraseña</b><small>Te mandamos un correo con el botón para cambiarla</small></div><button class="btn linea sm" type="button" id="b-clave2">Cambiar</button></div>
        <div class="ajuste"><div><b>Correo</b><small>${esc(D.yo.correo)}</small></div><button class="btn linea sm" type="button" id="b-salir2">Cerrar sesión</button></div>
      </div></section>
      <h2 class="sec-tit">Tu membresía</h2>
      <div class="beneficios">${(D.club.beneficios || []).map((b) => {
        const hecho = b.mision && j.misiones.find((m) => m.id === b.mision)?.hecha;
        const link = b.link ? links[b.link] : "";
        let boton = "";
        if (b.curso) { const c = D.cursos.find((x) => x.id === b.curso); if (c && !c.lecciones) boton = `<span class="muted peque">Pronto</span>`; else if (c && !c.abierto) boton = `<span class="muted peque">🔒 Solo ${esc(NIVEL[c.nivel] || "Premium")}</span>`; else if (c) boton = `<a class="btn linea sm" href="${c.id === D.club.reto?.curso ? "#/reto" : enlace(c)}">${esc(b.boton)}</a>`; }
        else if (b.ir === "agenda") boton = `<a class="btn linea sm" href="#/calendario">${esc(b.boton)}</a>`;
        else if (b.mision && !hecho) boton = link ? `<a class="btn oro sm" href="${esc(link)}" target="_blank" rel="noopener">${esc(b.boton)}</a>` : `<span class="muted" style="font-size:13px">Te escribimos para coordinarlo</span>`;
        return `<div class="beneficio ${hecho ? "hecho" : ""}"><span class="ico">${icono(b.icono)}</span><h3>${esc(b.titulo)}</h3><p>${esc(b.texto)}</p>${boton}</div>`;
      }).join("")}</div>`;
    $("#b-kasa").onclick = () => bienvenida(1);
    $("#b-nombre").onclick = cambiarNombre;
    $("#b-salir2").onclick = salir;
    $("#b-clave2").onclick = async () => {
      const b = $("#b-clave2"); b.disabled = true;
      try { await pideEntrar({ correo: D.yo.correo, olvide: true }); avisar("Revisa tu correo: te mandamos el botón para cambiar tu contraseña"); }
      catch (e) { avisar(esc(e.message)); b.disabled = false; }
    };
    document.querySelectorAll("[data-ap]").forEach((b) => (b.onclick = () => { ponerTema(b.dataset.ap); document.querySelectorAll("[data-ap]").forEach((x) => { x.classList.toggle("si", x === b); x.setAttribute("aria-pressed", x === b); }); }));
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
    const esReto = !retoDeKasa() && c.id === D.club.reto?.curso;
    const volver = esReto ? `<a class="volver" href="#/reto">← El reto</a>` : `<a class="volver" href="#/clases">← Clases</a>`;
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
        <div class="rep-barra"><div class="rep-vel" role="group" aria-label="Velocidad">${[1, 1.25, 1.5, 2].map((x) => `<button type="button" data-vel="${x}" class="${x === vel ? "si" : ""}">${String(x).replace(".", ",")}x</button>`).join("")}</div><span class="rep-visto" id="rep-visto"><span class="bloques fina" style="--p:${visto(l.id) ? 1 : 0}"><i></i></span><span id="rep-nota">${visto(l.id) ? "Clase vista" : "Se marca sola al ver el 70 % · +10 pts"}</span></span></div>`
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
            ${visto(l.id) ? `<span class="vista-ok">✓ Clase vista</span>` : l.video ? `<span class="muted peque" id="nota-vista">Tus 10 pts llegan solos al ver el 70 % del video</span>` : l.pendiente ? `<span class="muted peque">Se podrá marcar cuando esté el video</span>` : `<button class="btn crema" id="b-vista" type="button">Marcar como vista · +10 pts</button>`}
            <div class="der">${ant ? `<a class="btn linea" href="${enlace(c, ant)}">← Anterior</a>` : ""}${sig ? `<a class="btn oro" href="${enlace(c, sig)}">Siguiente →</a>` : `<a class="btn linea" href="${esReto ? "#/reto" : "#/clases"}">Volver ${esReto ? "al reto" : "a las clases"}</a>`}</div>
          </div>
        </article>
      </div>`;
    document.querySelector(".indice a.activa")?.scrollIntoView({ block: "nearest" });
    let enviando = false, noAntes = 0;
    const marcar = async (origen) => {
      if (visto(l.id) || enviando || Date.now() < noAntes) return;
      enviando = true;
      const yaTerminado = D.juego.cursos.includes(c.id);
      // 425 = el servidor todavía no da por vista la clase (no pasó el tiempo mínimo): se vuelve a intentar sola, sin avisos
      const r = await jugar({ accion: "vista", curso: c.id, leccion: l.id }, origen, origen === vid ? (st, j) => { noAntes = Date.now() + (st === 425 ? Math.min(120, Number(j?.falta) || 20) : 30) * 1000; } : null);
      enviando = false;
      if (!r) return;
      if (!yaTerminado && D.juego.cursos.includes(c.id)) setTimeout(() => encolar(() => terminaste(c)), 900);
      if (!document.contains(origen)) return; // ya se fue a otra clase
      const bv = $("#b-vista") || $("#nota-vista");
      if (bv) bv.outerHTML = `<span class="vista-ok">✓ Clase vista</span>`;
      const nota = $("#rep-nota"); if (nota) nota.textContent = "Clase vista";
      $("#rep-visto .bloques")?.style.setProperty("--p", 1);
      const ck = document.querySelector(`.indice a[data-l="${CSS.escape(l.id)}"] .ck`);
      if (ck) { ck.classList.add("si"); ck.textContent = "✓"; }
      const a2 = avance(c), cab = $(".indice-cab");
      if (cab) { cab.querySelector(".fila").innerHTML = `<span>${a2.h} de ${a2.t} vistas</span><span>${Math.round(a2.p * 100)}%</span>`; cab.querySelector(".bloques").style.setProperty("--p", a2.p.toFixed(3)); }
    };
    const vid = $("#video");
    const bv = $("#b-vista");
    if (bv) bv.onclick = () => marcar(bv);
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
    // La clase cuenta cuando se vio el 70 % del video de verdad: se suman los segundos reproducidos (a 1x o a 2x), no la posición.
    // Adelantar la barra no suma, y el servidor además mide el tiempo desde el primer play.
    const META = 0.7, claveV = "lk_visto_" + l.id;
    let vistos = Number(guarda.get(claveV)) || 0, tAntes = null, guardado = vistos, dioPlay = false;
    const pintaVisto = () => {
      const d = vid.duration || l.seg || 0, nota = $("#rep-nota"), barra = $("#rep-visto .bloques");
      if (!d || !nota || visto(l.id)) return;
      const p = Math.min(1, vistos / d);
      barra?.style.setProperty("--p", p.toFixed(3));
      nota.textContent = p >= META ? "Ya casi: un momento más y se marca" : p > 0.01 ? `Llevas ${Math.round(p * 100)} % · se marca sola al 70 %` : "Se marca sola al ver el 70 % · +10 pts";
    };
    vid.addEventListener("seeking", () => { tAntes = null; });
    vid.addEventListener("play", () => {
      tAntes = vid.currentTime;
      if (!dioPlay && !visto(l.id)) { dioPlay = true; jugar({ accion: "viendo", curso: c.id, leccion: l.id }, null, () => { dioPlay = false; }); }
    });
    vid.addEventListener("loadedmetadata", pintaVisto);
    let ultimo = 0;
    vid.addEventListener("timeupdate", () => {
      const t = vid.currentTime;
      if (tAntes != null && !vid.seeking && !vid.paused) { const d = t - tAntes; if (d > 0 && d < 3) vistos += d; }
      tAntes = t;
      if (vistos - guardado >= 4) { guardado = vistos; guarda.set(claveV, String(Math.floor(vistos))); pintaVisto(); }
      if (!visto(l.id) && vid.duration && vistos >= vid.duration * META) marcar(vid);
      if (Math.abs(t - ultimo) > 5) { ultimo = t; guarda.set(clave, String(Math.floor(t))); }
    });
    let reloj5 = null;
    const parar = () => { clearInterval(reloj5); reloj5 = null; cajaSig.hidden = true; };
    vid.addEventListener("ended", () => {
      guarda.del(clave);
      if (vid.duration && vistos >= vid.duration * META) marcar(vid);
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
    const rk = retoDeKasa();
    if (rk) return retoKasa(rk);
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
        <li class="paso ${hecho ? "hecho" : ""}"><span class="nodo">🏁</span><span class="tit"><b>${hecho ? "¡Terminaste el reto!" : "La meta"}</b><small>+50 pts por terminar el curso</small></span><span></span></li></ol>`;
  }
  /** El reto de su kasa: un checklist por pasos; dentro de cada paso, las clases que lo explican. Cada quien ve solo el de su kasa. */
  function retoKasa(rk) {
    document.title = "Tu reto · La Komu";
    const kasa = D.juego.perfil.kasa;
    const todos = itemsReto(rk);
    const hechos = () => todos.filter((x) => pasoHecho(x.id)).length;
    const claseDe = (ref) => { const c = D.cursos.find((x) => x.id === ref.curso); const l = c?.abierto ? lecciones(c).find((x) => x.id === ref.leccion) : null; return c ? { c, l } : null; };
    const item = (x) => { const si = pasoHecho(x.id); return `<li><div class="paso-item ${si ? "si" : ""}" role="checkbox" tabindex="0" aria-checked="${si}" data-paso="${esc(x.id)}"><span class="ck">${si ? "✓" : ""}</span><span class="t">${enLinea(x.texto)}</span></div></li>`; };
    const cuenta = (s) => `${(s.items || []).filter((x) => pasoHecho(x.id)).length} de ${(s.items || []).length}`;
    const h = hechos();
    $("#vista").innerHTML = `<section class="reto-cab con-escudo"><img class="escudo" src="${escudo(kasa)}" alt="">
        <div><p class="ceja">El reto de la ${esc(KASA[kasa])}</p><h1>${esc(rk.titulo)}</h1><p>${esc(rk.bajada || "")}</p>
          <div class="nivel-linea"><span id="reto-cuenta">${h} de ${todos.length} pasos</span><span id="reto-pct">${Math.round((h / todos.length) * 100)}%</span></div><div class="bloques" id="reto-barra" style="--p:${(h / todos.length).toFixed(3)}"><i></i></div></div>
        <div class="reto-dia" id="reto-meta" ${h === todos.length ? "" : "hidden"}><b>🏁</b><span>Reto cumplido</span></div></section>
      ${rk.texto ? `<div class="texto" style="margin:0 0 22px">${texto(rk.texto)}</div>` : ""}
      ${rk.secciones.map((s, i) => {
        const cls = (s.clases || []).map(claseDe).filter(Boolean);
        return `<section class="caja check-sec" id="sec-${i}"><div class="caja-tit"><h2><span class="n">${i + 1}</span>${esc(s.titulo)}</h2><span class="pts-chip" data-cuenta="${i}">${cuenta(s)}</span></div>
          ${s.texto ? `<div class="texto">${texto(s.texto)}</div>` : ""}
          <ul class="pasos-lista">${(s.items || []).map(item).join("")}</ul>
          ${cls.length ? `<div class="clases-paso"><h3>Las clases de este paso</h3><div>${cls.map(({ c, l }) => (l ? `<a href="${enlace(c, l)}"><span class="pl ${visto(l.id) ? "ok" : ""}">${visto(l.id) ? "✓" : `<svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg>`}</span><span><b>${esc(l.titulo)}</b><small>${esc(c.titulo)}${l.seg ? " · " + dur(l.seg) : ""}</small></span><span class="pts-chip">${visto(l.id) ? "Vista" : "+10"}</span></a>` : `<a href="${enlace(c)}"><span class="pl ok">🔒</span><span><b>${esc(c.titulo)}</b><small>Solo ${esc(NIVEL[c.nivel] || "Premium")}</small></span><span></span></a>`)).join("")}</div></div>` : ""}
        </section>`;
      }).join("")}
      ${rk.ia?.prompt ? `<section class="caja ia"><h2>${esc(rk.ia.titulo || "Hazlo guiado con tu IA")}</h2><p class="sub">${esc(rk.ia.texto || "")}</p><pre id="ia-prompt" tabindex="0">${esc(rk.ia.prompt)}</pre><button class="btn linea sm" type="button" id="b-copiar">Copiar el prompt</button></section>` : ""}
      ${rk.nota ? `<p class="reto-nota">${esc(rk.nota)}</p>` : ""}`;
    const alternar = async (el) => {
      if (el.dataset.yendo) return;
      el.dataset.yendo = "1";
      const hecho = !pasoHecho(el.dataset.paso), eraTodo = hechos() === todos.length;
      const r = await jugar({ accion: "paso", id: el.dataset.paso, hecho }, el);
      delete el.dataset.yendo;
      if (!r || !document.contains(el)) return;
      el.classList.toggle("si", hecho); el.setAttribute("aria-checked", hecho); el.querySelector(".ck").textContent = hecho ? "✓" : "";
      const n = hechos();
      $("#reto-cuenta").textContent = `${n} de ${todos.length} pasos`; $("#reto-pct").textContent = Math.round((n / todos.length) * 100) + "%";
      $("#reto-barra").style.setProperty("--p", (n / todos.length).toFixed(3));
      $("#reto-meta").hidden = n !== todos.length;
      rk.secciones.forEach((s, i) => { const c = document.querySelector(`[data-cuenta="${i}"]`); if (c) c.textContent = cuenta(s); });
      if (n === todos.length && !eraTodo) { confeti(); avisar("🏁 <b>¡Reto cumplido!</b>"); }
    };
    document.querySelectorAll("[data-paso]").forEach((el) => {
      el.onclick = (e) => { if (!e.target.closest("a")) alternar(el); };
      el.onkeydown = (e) => { if ((e.key === " " || e.key === "Enter") && !e.target.closest("a")) { e.preventDefault(); alternar(el); } };
    });
    const bc = $("#b-copiar");
    if (bc) bc.onclick = async () => { try { await navigator.clipboard.writeText(rk.ia.prompt); bc.textContent = "Copiado ✓"; } catch { const s = getSelection(), rg = document.createRange(); rg.selectNodeContents($("#ia-prompt")); s.removeAllRanges(); s.addRange(rg); bc.textContent = "Selecciónalo y cópialo"; } setTimeout(() => { bc.textContent = "Copiar el prompt"; }, 2500); };
  }

  // ---------- puntos: la acción va al servidor; aquí, monedas y avisos ----------
  /** `alFallar(status, respuesta)`: si se pasa, el fallo no se le avisa a la persona (lo que el video manda solo, por detrás). */
  async function jugar(cuerpo, origen, alFallar) {
    let r;
    try { r = await fetch("/api/miembros/juego", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }); } catch { if (alFallar) alFallar(0, null); else avisar("Sin conexión. Intenta de nuevo"); return null; }
    if (r.status === 401) { location.reload(); return null; }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) { if (alFallar) alFallar(r.status, j); else avisar(esc(j?.error || "Algo falló. Intenta de nuevo")); return null; }
    D.juego = j.juego;
    D.juego.pasos = D.juego.pasos || [];
    rankCache = {};
    pintarTope();
    if (j.ganados > 0) { monedas(origen); avisar(`<b>+${j.ganados} pts</b> ${cuerpo.accion === "vista" ? (j.ganados >= 60 ? "· Clase vista y curso terminado" : "· Clase vista") : cuerpo.accion === "perfil" ? "· Ya tienes kasa" : cuerpo.accion === "paso" ? (j.ganados >= 50 ? "· Paso marcado y reto cumplido" : "· Paso de tu reto") : "· Paso cumplido"}`, true); }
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
    const cerrar = abrirCapa(`<div class="premio"><p class="ceja">¡Subiste de nivel!</p><div class="nv-grande">${r.n}</div><h2>Ahora eres Nivel ${r.n}</h2><p>${r.n < D.rangos.length ? `Vas ${r.n} de ${D.rangos.length}. Sigue así: cada clase te acerca al Nivel ${r.n + 1}.` : "Llegaste a lo más alto de La Komu."}</p><button class="btn oro grande" type="button" id="b-ok">¡Vamos!</button></div>`);
    confeti();
    $("#b-ok").onclick = () => cerrar();
    $("#b-ok").focus();
  }
  /** Terminó un curso entero: +50 y, si era el reto, la bandera. */
  function terminaste(c) {
    const esReto = !retoDeKasa() && c.id === D.club.reto?.curso;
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
        <p>Aquí están tus clases, el reto de tu kasa y todo lo que incluye tu membresía.</p>
        <ul class="lista-incluye"><li><span>🎥</span><span>Todas las clases de La Komu, a tu ritmo, y las nuevas cada semana</span></li><li><span>🔥</span><span>Cada día que entras y cada clase que ves suman puntos</span></li><li><span>🏆</span><span>Con los puntos subes de nivel, del 1 al 9, y sumas para tu kasa${D.juego.deSkool ? ". Tu nivel de Skool vino contigo" : ""}</span></li></ul>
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
        <div class="premio-acc">${l ? `<a class="btn oro grande" href="${enlace(c, l)}" id="b-fin">Ver mi primera clase</a>` : `<a class="btn oro grande" href="#/clases" id="b-fin">Ver las clases</a>`}<button class="lnk" type="button" id="b-aldea">Dar una vuelta primero</button></div></div>`;
      confeti();
      // el link cambia de vista por su cuenta (hashchange); «conocer la aldea» se queda en el inicio, ya con su escudo
      $("#b-fin").onclick = () => cerrar(true);
      $("#b-aldea").onclick = () => cerrar();
      $("#b-fin").focus();
    };
    (paso === 1 ? p1 : p0)();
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
      pintarTope();
      cerrar(true);
      avisar("Listo, nombre guardado");
      if (!/^#\/curso\//.test(location.hash)) ruta();
    };
  }
  async function salir() { await fetch("/api/miembros/salir", { method: "POST" }).catch(() => {}); location.replace("/miembros/"); }
  $("#b-salir").onclick = salir;

  cargar();
})();
