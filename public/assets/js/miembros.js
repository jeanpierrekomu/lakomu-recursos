// Zona de miembros de La Komu: la puerta (correo → link) y los cursos (lista, índice, video, texto y recursos).
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const NIVEL = { basico: "Miembro", premium: "Premium", vip: "VIP" };
  let datos = null; // { yo, cursos }

  // ---- avance (en este navegador) ----
  const CLAVE = "lk_vistas";
  const vistas = (() => { try { return JSON.parse(localStorage.getItem(CLAVE) || "{}"); } catch { return {}; } })();
  const marcar = (k, si) => { if (si) vistas[k] = 1; else delete vistas[k]; try { localStorage.setItem(CLAVE, JSON.stringify(vistas)); } catch {} };
  const k = (c, l) => c + "/" + l;

  /** Texto de las lecciones (copiado de Skool): párrafos, listas «- » y «1. », títulos «## » y links [texto](https://…). Todo escapado. */
  function texto(md) {
    const enLinea = (s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    return String(md || "").split(/\n{2,}/).map((b) => {
      const ls = b.split("\n");
      if (ls.every((l) => /^- /.test(l))) return "<ul>" + ls.map((l) => "<li>" + enLinea(l.slice(2)) + "</li>").join("") + "</ul>";
      if (ls.every((l) => /^\d+\. /.test(l))) return "<ol>" + ls.map((l) => "<li>" + enLinea(l.replace(/^\d+\. /, "")) + "</li>").join("") + "</ol>";
      if (/^## /.test(b)) return "<h3>" + enLinea(b.slice(3)) + "</h3>";
      return "<p>" + ls.map(enLinea).join("<br>") + "</p>";
    }).join("");
  }
  const dur = (s) => (s ? (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`) : "");
  const lecciones = (c) => (c.secciones || []).flatMap((s) => s.lecciones);

  // ---- la puerta ----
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

  // ---- la zona ----
  async function cargar() {
    let r;
    try { r = await fetch("/api/miembros/cursos", { credentials: "same-origin", cache: "no-store" }); } catch { $("#cargando").textContent = "Sin conexión. Recarga la página."; return; }
    if (r.status === 401) return puerta();
    if (!r.ok) { $("#cargando").textContent = "Algo falló. Recarga la página."; return; }
    datos = await r.json();
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);
    $("#cargando").hidden = true;
    $("#puerta").hidden = true;
    $("#app").hidden = false;
    $("#yo-nombre").textContent = datos.yo.nombre || datos.yo.correo;
    const ch = $("#yo-nivel"); ch.textContent = NIVEL[datos.yo.nivel] || ""; ch.className = "chip " + datos.yo.nivel;
    $("#b-salir").onclick = async () => { await fetch("/api/miembros/salir", { method: "POST" }).catch(() => {}); location.replace("/miembros/"); };
    addEventListener("hashchange", ruta);
    ruta();
  }

  function ruta() {
    const [, cid, lid] = (location.hash.match(/^#\/curso\/([^/]+)(?:\/([^/]+))?/) || []);
    const v = $("#vista");
    if (cid) {
      const c = datos.cursos.find((x) => x.id === decodeURIComponent(cid));
      if (c) { curso(c, lid && decodeURIComponent(lid)); v.focus({ preventScroll: true }); return; }
    }
    lista();
  }

  function lista() {
    const v = $("#vista");
    document.title = "Cursos · La Komu";
    if (!datos.cursos.length) { v.innerHTML = `<h1>Cursos</h1><div class="vacio">Estamos subiendo las clases. Vuelve en un rato.</div>`; return; }
    v.innerHTML = `<h1>Cursos</h1><p class="bajada">Hola${datos.yo.nombre ? ", " + esc(datos.yo.nombre.split(/\s+/)[0]) : ""}. Aquí están todas las clases de La Komu.</p><div class="grid">${datos.cursos.map((c) => {
      const ls = c.abierto ? lecciones(c) : [];
      const hechas = ls.filter((l) => vistas[k(c.id, l.id)]).length;
      const pct = ls.length ? Math.round((hechas / ls.length) * 100) : 0;
      return `<a class="curso" href="#/curso/${encodeURIComponent(c.id)}">
        <div class="curso-img">${c.portada ? `<img src="${esc(c.portada)}" alt="" loading="lazy">` : ""}${c.abierto ? "" : `<span class="curso-candado">🔒 Solo ${esc(NIVEL[c.nivel] || "Premium")}</span>`}</div>
        <div class="curso-cuerpo"><h2>${esc(c.titulo)}</h2><p>${esc(c.texto)}</p>
        <span class="meta">${c.lecciones} ${c.lecciones === 1 ? "lección" : "lecciones"}${c.abierto && ls.length ? ` · ${pct}%` : ""}</span>
        ${c.abierto ? `<div class="avance" aria-hidden="true"><i style="width:${pct}%"></i></div>` : ""}</div></a>`;
    }).join("")}</div>`;
  }

  function curso(c, lid) {
    const v = $("#vista");
    document.title = c.titulo + " · La Komu";
    if (!c.abierto) {
      v.innerHTML = `<a class="volver" href="#/">← Cursos</a><h1>${esc(c.titulo)}</h1><div class="vacio">Este curso es para miembros ${esc(NIVEL[c.nivel] || "Premium")}. Escríbenos por WhatsApp si quieres subir de nivel.</div>`;
      return;
    }
    const ls = lecciones(c);
    if (!ls.length) { v.innerHTML = `<a class="volver" href="#/">← Cursos</a><h1>${esc(c.titulo)}</h1><div class="vacio">Pronto.</div>`; return; }
    const l = ls.find((x) => x.id === lid) || ls.find((x) => !vistas[k(c.id, x.id)]) || ls[0];
    const i = ls.indexOf(l), sig = ls[i + 1], ant = ls[i - 1];
    const enlace = (x) => `#/curso/${encodeURIComponent(c.id)}/${encodeURIComponent(x.id)}`;
    const indice = c.secciones.map((s) => `${s.titulo ? `<h3>${esc(s.titulo)}</h3>` : ""}${s.lecciones.map((x) => `<a href="${enlace(x)}" class="${x === l ? "activa" : ""}" ${x === l ? 'aria-current="page"' : ""}><span class="ck ${vistas[k(c.id, x.id)] ? "si" : ""}">${vistas[k(c.id, x.id)] ? "✓" : ""}</span><span>${esc(x.titulo)}</span></a>`).join("")}`).join("");
    const medio = l.video
      ? `<div class="reproductor"><video id="video" controls playsinline preload="metadata" controlslist="nodownload" src="${esc(l.video)}"></video></div>`
      : l.videoExterno
        ? `<div class="pronto"><div><b>Video fuera de la plataforma</b><a class="btn oro" href="${esc(l.videoExterno)}" target="_blank" rel="noopener">Ver el video</a></div></div>`
        : (l.pendiente ? `<div class="pronto"><div><b>Pronto</b>Estamos subiendo este video. Vuelve en un rato.</div></div>` : "");
    v.innerHTML = `<a class="volver" href="#/">← Cursos</a>
      <div class="curso-vista">
        <nav class="indice" aria-label="Lecciones"><h2>${esc(c.titulo)}</h2>${indice}</nav>
        <article class="leccion">
          ${medio}
          <h1>${esc(l.titulo)}</h1>
          ${l.seg ? `<p class="meta">${dur(l.seg)}</p>` : ""}
          <div class="texto">${texto(l.texto)}</div>
          ${l.recursos?.length ? `<div class="recursos"><h2>Recursos</h2>${l.recursos.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">📎 ${esc(r.titulo)}</a>`).join("")}</div>` : ""}
          <div class="acciones">
            <button class="btn ${vistas[k(c.id, l.id)] ? "linea" : "noche"}" id="b-vista" type="button">${vistas[k(c.id, l.id)] ? "Vista ✓ (desmarcar)" : "Marcar como vista"}</button>
            ${ant ? `<a class="btn linea" href="${enlace(ant)}">← Anterior</a>` : ""}
            ${sig ? `<a class="btn oro" href="${enlace(sig)}">Siguiente →</a>` : ""}
          </div>
        </article>
      </div>`;
    $("#b-vista").onclick = () => { marcar(k(c.id, l.id), !vistas[k(c.id, l.id)]); curso(c, l.id); };
    const vid = $("#video");
    if (vid) vid.addEventListener("ended", () => { marcar(k(c.id, l.id), true); if (sig) location.hash = enlace(sig); else curso(c, l.id); });
    scrollTo({ top: 0 });
  }

  cargar();
})();
