/* Landing de La Komu · barra, aparecer al bajar, fotos y portadas. Sin dependencias. */
(function(){
"use strict";
var $ = function(s,c){ return (c||document).querySelector(s); }, $$ = function(s,c){ return Array.prototype.slice.call((c||document).querySelectorAll(s)); };
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)");

/* barra superior: se vuelve sólida al bajar */
var barra = $("#barra");
var enlaces = $$("nav a[href^='#']", barra).map(function(a){ return {a: a, el: $(a.getAttribute("href"))}; }).filter(function(x){ return x.el; });
/* si la portada oscura ya no es lo primero de la página, la barra va sólida desde arriba */
var primera = $("main > section"), sinPortada = !primera || !primera.classList.contains("k-hero");
function alScroll(){
  barra.classList.toggle("solida", sinPortada || window.scrollY > 40);
  var actual = enlaces[0], corte = window.innerHeight * .4;
  enlaces.forEach(function(x){ if (x.el.getBoundingClientRect().top <= corte) actual = x; });
  enlaces.forEach(function(x){ if (x === actual) x.a.setAttribute("aria-current", "true"); else x.a.removeAttribute("aria-current"); });
}
window.addEventListener("scroll", alScroll, {passive:true}); window.addEventListener("resize", alScroll); alScroll();

/* aparecer al hacer scroll (sin animación si la persona la pidió reducida) */
if ("IntersectionObserver" in window && !reducido.matches){
  document.documentElement.classList.add("anima");
  var io = new IntersectionObserver(function(es){ es.forEach(function(en){ if (en.isIntersecting){ en.target.classList.add("visto"); io.unobserve(en.target); } }); }, {rootMargin:"0px 0px -8% 0px"});
  $$(".revela").forEach(function(el){ io.observe(el); });
}

/* portada: la foto se endereza y crece un poco mientras bajas */
var foto = $("[data-escena]");
if (foto && !reducido.matches && window.matchMedia("(min-width: 900px)").matches){
  var pintaFoto = function(){ var p = Math.min(1, window.scrollY / (window.innerHeight * .55)); foto.style.transform = "rotateX(" + ((1 - p) * 9).toFixed(2) + "deg) scale(" + (.95 + .05 * p).toFixed(4) + ")"; };
  var pendF = false;
  window.addEventListener("scroll", function(){ if (pendF) return; pendF = true; requestAnimationFrame(function(){ pendF = false; pintaFoto(); }); }, {passive:true}); pintaFoto();
}

/* cifras: cuentan desde cero cuando entran en pantalla */
var cifras = $$("[data-n]");
if (cifras.length && "IntersectionObserver" in window && !reducido.matches){
  var ioC = new IntersectionObserver(function(es){ es.forEach(function(en){
    if (!en.isIntersecting) return; ioC.unobserve(en.target);
    var el = en.target, n = +el.getAttribute("data-n"), pre = el.getAttribute("data-pre") || "", t0 = performance.now();
    var listo = false, fin = function(){ listo = true; el.textContent = pre + n; };
    (function paso(t){ if (listo) return; var p = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - p, 3); el.textContent = pre + Math.round(n * e); if (p < 1) requestAnimationFrame(paso); else listo = true; })(t0);
    setTimeout(fin, 1600);
  }); }, {threshold: .6});
  cifras.forEach(function(el){ ioC.observe(el); });
}

/* video: botón grande para darle play */
$$(".k-play").forEach(function(b){
  var v = $("video", b.parentNode);
  b.addEventListener("click", function(){ b.hidden = true; v.controls = true; v.play(); });
});
/* un solo video sonando a la vez */
$$("video").forEach(function(v){ v.addEventListener("play", function(){ $$("video").forEach(function(o){ if (o !== v) o.pause(); }); }); });

/* galería: cada foto cuenta qué pasó */
var hd = $("#historias-datos"), dh = $("#historia");
if (hd && dh){
  var H = JSON.parse(hd.textContent), seq = [], pos = 0, hOrigen = null;
  H.forEach(function(h, hi){ h.fotos.forEach(function(f){ seq.push({h: hi, f: f}); }); });
  var pintarH = function(){
    var x = seq[pos], h = H[x.h], img = $("#hi-img");
    img.src = x.f.src; img.alt = x.f.alt; img.width = x.f.w; img.height = x.f.h;
    $("#hi-cuenta").textContent = (pos + 1) + " / " + seq.length;
    $("#hi-titulo").textContent = h.titulo; $("#hi-texto").textContent = h.texto;
    var fl = $("#hi-falta"); fl.hidden = !h.falta; fl.textContent = h.falta ? "Vista de revisión · falta contar: " + h.falta : "";
    $$(".hi-flecha", dh).forEach(function(b){ b.hidden = seq.length < 2; });
  };
  var moverH = function(d){ pos = (pos + d + seq.length) % seq.length; pintarH(); };
  document.addEventListener("click", function(e){
    var b = e.target.closest(".foto-abrir"); if (!b) return;
    hOrigen = b; var hi = +b.dataset.h;
    pos = seq.findIndex(function(x){ return x.h === hi; }); pintarH();
    if (typeof dh.showModal === "function") dh.showModal(); else dh.setAttribute("open","");
  });
  $$("[data-paso]", dh).forEach(function(b){ b.addEventListener("click", function(){ moverH(+b.dataset.paso); }); });
  dh.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") moverH(1); if (e.key === "ArrowLeft") moverH(-1); });
  var x0 = null;
  dh.addEventListener("touchstart", function(e){ x0 = e.touches[0].clientX; }, {passive:true});
  dh.addEventListener("touchend", function(e){ if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 45) moverH(dx < 0 ? 1 : -1); });
  $$("[data-cerrar]", dh).forEach(function(b){ b.addEventListener("click", function(){ dh.close(); }); });
  dh.addEventListener("click", function(e){ if (e.target === dh) dh.close(); });
  dh.addEventListener("close", function(){ if (hOrigen) hOrigen.focus({preventScroll:true}); });
}

/* membresía: lo principal primero, el resto plegado; cada portada se abre */
var adentro = $("#adentro");
if (adentro){
  var verTodo = $(".ver-todo", adentro), resto = $("#resto-lista");
  if (verTodo) verTodo.addEventListener("click", function(){
    var abrir = verTodo.getAttribute("aria-expanded") !== "true";
    verTodo.setAttribute("aria-expanded", String(abrir)); resto.hidden = !abrir;
    if (abrir){ var p1 = $(".tarjeta", resto); if (p1) p1.focus({preventScroll:true}); }
  });
  var dlg = $("#detalle"), origen = null;
  adentro.addEventListener("click", function(ev){
    var t = ev.target.closest(".tarjeta, .dest"); if (!t) return;
    origen = t;
    $("#d-img").src = t.dataset.img; $("#d-img").alt = "Portada en pixel art de «" + t.dataset.titulo + "»";
    $("#d-grupo").textContent = t.dataset.grupo; $("#d-titulo").textContent = t.dataset.titulo; $("#d-linea").textContent = t.dataset.linea;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open","");
  });
  $$("[data-cerrar]", dlg).forEach(function(x){ x.addEventListener("click", function(){ dlg.close(); }); });
  dlg.addEventListener("click", function(ev){ if (ev.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function(){ if (origen) origen.focus({preventScroll:true}); });
}
})();
