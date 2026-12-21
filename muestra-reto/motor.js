/* Motor común de los retos por kasa (muestra). Cada reto (emprendedor.js, inversionista.js) entrega sus 5 misiones
   y este archivo pone lo que comparten: cabecera, pasos, voz de Pablo, números que cuentan, celebración y guardado.
   Lo que la persona escribe se guarda solo en este aparato (localStorage): no viaja a ningún servidor. */
window.retoKasa = async (kasaId, hacer) => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sol = (n) => "S/ " + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const num = (v) => {
    let s = String(v ?? "").replace(/[^\d.,]/g, ""), dec = "";
    const m = s.match(/[.,](\d{1,2})$/);
    if (m) { dec = "." + m[1]; s = s.slice(0, m.index); }
    const n = Number(s.replace(/[.,]/g, "") + dec);
    return Number.isFinite(n) ? n : 0;
  };
  const mdl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const md = (t) => String(t || "").split(/\n{2,}/).map((b) => {
    const l = b.split("\n");
    return l.every((x) => x.startsWith("- ")) ? "<ul>" + l.map((x) => "<li>" + mdl(x.slice(2)) + "</li>").join("") + "</ul>" : "<p>" + mdl(l.join(" ")) + "</p>";
  }).join("");
  const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  const DIAS_PL = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"];
  const app = $("#app");

  let D;
  try { D = await (await fetch("/datos.json?k=" + kasaId, { cache: "no-store" })).json(); }
  catch { app.innerHTML = `<p class="r-vacio">No se pudo abrir el reto. Recarga la página.</p>`; app.removeAttribute("aria-busy"); return; }

  const S = {}, F = {};
  let nueva = 0, reinicio = false, ultimo = -1, reloj = 0;

  /* ── piezas ── */
  const ico = (n, c = "") => `<img class="ico${c ? " " + c : ""}" src="/iconos/${n}.png" alt="" width="64" height="64">`;
  const chip = (a, v, txt, on, ic) => `<button type="button" class="r-chip${ic ? " con-ico" : ""}" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on ? "true" : "false"}">${ic ? ico(ic) : ""}${esc(txt)}</button>`;
  const cu = (k, v) => `<b data-cu="${k}" data-v="${Math.round(v)}">${sol(v)}</b>`; // soles que cuentan hasta su valor
  const cun = (k, v) => `<span data-cu="${k}" data-v="${Math.round(v)}" data-t="n">${Math.round(v)}</span>`; // lo mismo, número suelto
  const soles = (k, attr, v, extra = "") => `<div class="soles"><i>S/</i><input ${attr}="${k}" inputmode="decimal" autocomplete="off" value="${esc(v)}"${extra}></div>`;
  const item = (id) => { for (const s of D.secciones) for (const it of s.items) if (it.id === id) return it.texto; return ""; };
  const tarea = (id) => `<button type="button" class="r-tarea${S.fuera[id] ? " si" : ""}" data-a="fuera" data-v="${id}" aria-pressed="${S.fuera[id] ? "true" : "false"}"><span class="r-ck" aria-hidden="true"></span><span>${mdl(item(id))}</span></button>`;
  const fuera = (ids) => (ids && ids.length ? `<div class="r-fuera"><p class="ceja">Fuera de la pantalla</p>${ids.map(tarea).join("")}</div>` : "");
  const pablo = (html) => (html ? `<img src="/assets/img/pablo-pensando.webp" alt="" width="52" height="52"><p>${html}</p>` : "");
  const enMeses = (n) => { const f = new Date(); f.setMonth(f.getMonth() + n); return f.toLocaleDateString("es-PE", { month: "long", year: "numeric" }); };
  const alterna = (lista, v, max) => { const i = lista.indexOf(v); if (i >= 0) lista.splice(i, 1); else if (!max || lista.length < max) lista.push(v); else return false; return true; };
  const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function avisar(t) { const a = $("#aviso"); a.textContent = t; a.hidden = false; clearTimeout(reloj); reloj = setTimeout(() => { a.hidden = true; }, 3200); }
  async function copiar(texto, dicho = "Copiado") {
    try { await navigator.clipboard.writeText(texto); }
    catch { const t = document.createElement("textarea"); t.value = texto; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove(); }
    avisar(dicho);
  }

  const T = { $, esc, sol, num, mdl, md, D, S, F, ico, chip, cu, cun, soles, item, tarea, enMeses, alterna, avisar, copiar, DIAS, DIAS_PL, pinta: () => pinta(), vivo: () => vivo(), guardar: () => guardar() };
  const R = hacer(T), M = R.M;

  const leer = () => { try { return JSON.parse(localStorage.getItem(R.clave)) || {}; } catch { return {}; } };
  const guardar = () => { try { localStorage.setItem(R.clave, JSON.stringify(S)); } catch {} };
  const puntos = () => S.hechos.reduce((a, i) => a + M[i].pts, 0) + (S.hechos.length === 5 ? R.ptsReto : 0);

  /* ── el dibujo que se construye: cada misión le pone una parte ── */
  function dibujo(n) {
    const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
    const g = (p, s) => (n >= p ? `<g class="${nueva === p ? "k-nueva" : ""}">${s}</g>` : "");
    return `<svg viewBox="0 -1 28 23" shape-rendering="crispEdges" role="img" aria-label="Tu kasa: ${n} de 5 partes construidas">
      ${r(0, 20, 28, 2, "#2f3168")}${r(2, 20, 3, 1, "#3d4080")}${r(22, 20, 4, 1, "#3d4080")}${r(9, 21, 5, 1, "#25275a")}
      ${n < 2 ? `<rect x="6.5" y="10.5" width="15" height="9" fill="none" stroke="rgba(251,169,32,.45)" stroke-width=".3" stroke-dasharray="1 1"/>` : ""}
      ${R.dibujo(n, r, g)}</svg>`;
  }

  /* ── pantallas ── */
  function cabecera() {
    const n = S.hechos.length;
    return `<section class="r-cab"><img class="r-fondo" src="/assets/img/hero-1024.webp" alt="">
      <img class="escudo" src="/assets/img/escudo-${kasaId}.webp" alt="" width="84">
      <div><p class="ceja">${esc(R.ceja)}</p><h1>${esc(D.titulo)}</h1>
        <p class="r-baj">${esc(D.bajada.replace(/^Tu checklist/i, "Tu plan"))}</p>
        <p class="r-intro">${R.intro}</p></div>
      <figure class="r-kasa">${dibujo(n)}<figcaption>${n === 5 ? "Tu kasa está completa" : `Tu kasa: ${n} de 5 partes`}</figcaption></figure>
    </section>
    <nav class="r-pasos" aria-label="Pasos del reto"><ol>${R.cortos.map((t, i) => {
      const hecho = i < 5 ? S.hechos.includes(i) : n === 5, abre = i <= n;
      return `<li><button type="button" data-a="ir" data-v="${i}" class="${hecho ? "hecho" : ""}${S.paso === i ? " actual" : ""}"${abre ? "" : " disabled"}${S.paso === i ? ' aria-current="step"' : ""}><i>${ico(R.iconos[i])}${hecho ? '<em aria-hidden="true">✓</em>' : ""}</i><span>${t}</span></button></li>`;
    }).join("")}</ol></nav>`;
  }
  function mision(i) {
    const m = M[i], s = D.secciones[i], ya = S.hechos.includes(i);
    return `<section class="caja r-mis" id="mis">
      <p class="ceja">Misión ${i + 1} de 5</p><h2>${ico(R.iconos[i], "t-ico")}${esc(m.titulo || s.titulo)}</h2><p class="sub">${m.baj}</p>
      ${m.html()}
      <div class="r-voz" id="voz" aria-live="polite"></div>
      ${m.cierre ? m.cierre() : ""}
      ${fuera(m.fuera)}
      ${s.texto ? `<details class="r-explica"><summary>Cómo lo explica Rodrigo</summary>${md(s.texto)}</details>` : ""}
      <div class="r-acc">${i ? `<button type="button" class="btn linea" data-a="ir" data-v="${i - 1}">Atrás</button>` : "<span></span>"}
        <span class="r-falta" id="falta"></span>
        <button type="button" class="btn oro grande" data-a="listo" id="b-listo">${i === 4 ? "Ver mi plan" : ya ? "Seguir" : "Listo, siguiente"}</button></div>
    </section>`;
  }
  function plan() {
    const p = R.plan(), fila = ([k, v]) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "");
    return `<section class="caja r-plan" id="mis">
      <p class="ceja">Reto completo</p><h2>${ico(R.iconos[5], "t-ico")}Mi plan en una página</h2><p class="sub">${p.sub}</p>
      <dl class="r-dl">${p.filas.map(fila).join("")}</dl>
      ${p.extra || ""}
      ${fuera(p.fuera)}
      <div class="r-acc no-imp"><button type="button" class="btn linea" data-a="ir" data-v="4">Ajustar mi plan</button><span></span><button type="button" class="btn oro" data-a="imprimir">Imprimir o guardar en PDF</button></div>
    </section>
    ${p.despues || ""}
    <p class="reto-nota">${esc(D.nota)}</p>
    <p class="r-reinicio no-imp"><button type="button" data-a="reiniciar">${reinicio ? "¿Seguro? Toca otra vez y se borran tus datos de este aparato" : "Empezar de nuevo"}</button></p>`;
  }

  const antes = new Map();
  function animar() { // cada número marcado con data-cu sube o baja desde el valor que tenía
    for (const el of document.querySelectorAll("[data-cu]")) {
      const k = el.dataset.cu, a = Number(el.dataset.v), de = antes.get(k) ?? 0, txt = (n) => (el.dataset.t === "n" ? String(Math.round(n)) : sol(n));
      antes.set(k, a);
      if (de === a || quieto()) continue;
      const t0 = performance.now();
      el.textContent = txt(de);
      const paso = (t) => { if (!el.isConnected) return; const x = Math.min(1, (t - t0) / 450), e = 1 - (1 - x) ** 3; el.textContent = txt(de + (a - de) * e); if (x < 1) requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
    }
  }
  function vivo() {
    const i = S.paso;
    $("#pts").innerHTML = `${ico("moneda")}<b data-cu="pts" data-v="${puntos()}" data-t="n">${puntos()}</b><span> puntos</span>`;
    if (i > 4) { R.vivoPlan?.(); return animar(); }
    const m = M[i], falta = m.falta();
    if (m.vivo) m.vivo();
    $("#voz").innerHTML = pablo(m.voz());
    $("#falta").textContent = falta;
    $("#b-listo").disabled = !!falta;
    animar();
  }
  function cerrarFiesta() { const f = $("#fest"); if (f) { f.remove(); $("#mis h2")?.setAttribute("tabindex", "-1"); $("#mis h2")?.focus({ preventScroll: true }); } }
  function celebrar(i, pts) { // al completar una misión: la kasa gana su parte, en grande
    cerrarFiesta();
    const n = S.hechos.length, fin = n === 5, col = ["#FBA920", "#FFF7E6", "#FF6257", "#8fe0a0", "#B9BBDD"];
    nueva = n;
    const d = document.createElement("div");
    d.className = "r-fest"; d.id = "fest"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "fest-t");
    d.innerHTML = `<div class="f-conf" aria-hidden="true">${quieto() ? "" : [...Array(34)].map((_, j) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${col[j % col.length]};animation-delay:${(Math.random() * 0.9).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.6).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join("")}</div>
      <div class="f-caja"><div class="f-kasa">${dibujo(n)}</div>
        <p class="ceja">${fin ? "Reto completo" : `Misión ${i + 1} de 5 completa`}</p>
        <h2 id="fest-t">${fin ? "Tu kasa está completa" : `Tu kasa ya tiene ${R.partes[n - 1]}`}</h2>
        <p class="f-pts">${ico("moneda")}<b>+${pts}</b> puntos${fin ? ` · incluye +${R.ptsReto} por terminar el reto` : ""}</p>
        <button type="button" class="btn oro grande" id="fest-b">${fin ? "Ver mi plan" : `Seguir: ${R.cortos[i + 1]}`}</button></div>`;
    nueva = 0;
    document.body.appendChild(d);
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("#fest-b")) cerrarFiesta(); });
    $("#fest-b").focus();
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarFiesta(); });
  function pinta() {
    app.innerHTML = cabecera() + (S.paso < 5 ? mision(S.paso) : plan());
    app.removeAttribute("aria-busy");
    if (S.paso !== ultimo) $("#mis")?.classList.add("entra");
    ultimo = S.paso;
    vivo(); guardar(); nueva = 0;
  }
  const subir = () => $("#mis")?.scrollIntoView({ block: "start", behavior: quieto() ? "auto" : "smooth" });

  /* ── acciones comunes; cada reto suma las suyas ── */
  const A = {
    ir(v) { S.paso = Math.max(0, Math.min(Number(v), S.hechos.length === 5 ? 5 : S.hechos.length)); pinta(); subir(); },
    fuera(id) { S.fuera[id] = !S.fuera[id]; pinta(); },
    listo() {
      const i = S.paso;
      if (M[i].falta()) return;
      let gano = 0;
      if (!S.hechos.includes(i)) {
        S.hechos.push(i); nueva = S.hechos.length;
        const fin = S.hechos.length === 5;
        if (fin) S.fin = new Date().toISOString();
        gano = M[i].pts + (fin ? R.ptsReto : 0);
      }
      S.paso = Math.min(i + 1, S.hechos.length === 5 ? 5 : S.hechos.length); pinta(); subir();
      if (gano) celebrar(i, gano);
    },
    imprimir() { window.print(); },
    reiniciar() {
      if (!reinicio) { reinicio = true; return pinta(); }
      reinicio = false; try { localStorage.removeItem(R.clave); } catch {}
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, structuredClone(R.base)); antes.clear(); pinta(); scrollTo(0, 0);
    },
    ...R.A,
  };
  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || b.disabled) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (a !== "reiniciar") reinicio = false;
    A[a]?.(v);
    // el mismo botón sigue con el foco después de repintar (para quien usa teclado)
    if (document.activeElement === document.body && v !== undefined) $(`[data-a="${a}"][data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
  });
  app.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.k) S[t.dataset.k] = t.type === "range" ? Number(t.value) : t.value;
    else if (t.dataset.f) F[t.dataset.f] = t.value;
    else if (!R.alEscribir?.(t)) return;
    guardar(); vivo();
  });
  app.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.en) { e.preventDefault(); A[e.target.dataset.en](); } });

  Object.assign(S, structuredClone(R.base), leer());
  S.hechos = S.hechos.filter((i) => i >= 0 && i < 5);
  S.paso = Math.max(0, Math.min(S.paso, S.hechos.length === 5 ? 5 : S.hechos.length));
  pinta();
};
