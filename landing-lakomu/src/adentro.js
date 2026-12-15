/* Zona de adentro (muestra): en vivo primero, grabadas, calendario y directorio. */
(function(){
"use strict";
var K = window.Komu, D = K.D, $ = function(s){ return document.querySelector(s); }, $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };

/* pestañas, con la dirección (#grabadas) para poder compartir o volver */
var tabs = $$("[data-ir]"), ORDEN = tabs.map(function(t){ return t.getAttribute("data-ir"); });
function ir(id, foco){
  if (ORDEN.indexOf(id) < 0) id = ORDEN[0];
  tabs.forEach(function(t){ var s = t.getAttribute("data-ir") === id; t.setAttribute("aria-selected", String(s)); t.tabIndex = s ? 0 : -1; if (s && foco) t.focus(); });
  ORDEN.forEach(function(x){ $("#p-" + x).hidden = x !== id; });
  if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  window.scrollTo(0, 0);
}
tabs.forEach(function(t, i){
  t.addEventListener("click", function(){ ir(t.getAttribute("data-ir")); });
  t.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") ir(ORDEN[(i + 1) % ORDEN.length], true); if (e.key === "ArrowLeft") ir(ORDEN[(i + ORDEN.length - 1) % ORDEN.length], true); });
});
window.addEventListener("hashchange", function(){ ir(location.hash.slice(1)); });
ir(location.hash.slice(1) || "vivo");

/* en vivo: qué hay ahora o qué sigue, y las clases de la semana */
function boton(h, texto){ return h.vivo ? '<a class="btn chico" href="' + K.esc(h.vivo) + '" target="_blank" rel="noopener">' + texto + "</a>" : '<span class="btn chico" aria-disabled="true" title="Falta el link de la clase">' + texto + "</span>"; }
function pintaAhora(){
  var v = K.enVivo()[0], p = K.proximas(1)[0], h = v || (p && p.h), caja = $("#k-ahora");
  if (!h){ caja.innerHTML = ""; return; }
  var punto = $(".k-ad-tabs .pt"); if (punto) punto.classList.toggle("vivo", !!v);
  caja.className = "k-ahora" + (v ? " vivo" : "");
  caja.innerHTML = '<img src="../assets/membresia/' + K.esc(h.img) + '-1460.webp" alt="" width="1460" height="720"><div class="k-ahora-t"><span class="k-chip ' + (v ? "vivo" : "") + '"><i></i>' + (v ? "En vivo ahora" : p.hoy ? "Hoy toca" : "Próxima clase en vivo") + "</span><h1>" + K.esc(h.nombre) + "</h1><p>" + K.esc(h.que) + '</p><p class="k-ahora-c">' + (v ? "Empezó a las " + K.esc(h.hora) : K.esc(K.cuando(p))) + (h.hora || v ? " · hora de Lima" : "") + "</p>" + boton(h, v ? "Entrar a la clase" : "Entrar cuando empiece") + "</div>";
}
pintaAhora(); setInterval(pintaAhora, 60000);
$("#k-vivos").innerHTML = D.horario.map(function(h){
  return '<li style="--c:' + h.color + '"><img src="../assets/membresia/' + K.esc(h.img) + '-600.webp" alt="" width="600" height="296" loading="lazy"><div><span class="ceja">' + K.esc(K.may(K.DIAS[h.dia])) + (h.hora ? " · " + K.esc(h.hora) : "") + "</span><b>" + K.esc(h.nombre) + "</b><p>" + K.esc(h.que) + "</p>" + boton(h, "Entrar a la clase") + "</div></li>";
}).join("");

/* grabadas: cada programa se abre y muestra sus clases */
$("#k-grab").innerHTML = D.grabadas.map(function(g, i){
  var lista = g.lista.map(function(c){ var t = '<span class="n">' + K.esc(c[0]) + "</span><span>" + K.esc(c[1]) + "</span>"; return "<li>" + (c[2] ? '<a href="' + K.esc(c[2]) + '" target="_blank" rel="noopener">' + t + '<span class="ver">Ver ›</span></a>' : '<span class="sin">' + t + "</span>") + "</li>"; }).join("");
  return '<details class="k-prog"' + (i === 0 ? " open" : "") + '><summary><img src="../assets/membresia/' + K.esc(g.img) + '-600.webp" alt="" width="600" height="296" loading="lazy"><span><b>' + K.esc(g.nombre) + "</b><small>" + g.lista.length + " clases grabadas</small></span></summary><ol>" + lista + "</ol>" + (g.nota ? '<p class="k-prog-nota">' + K.esc(g.nota) + "</p>" : "") + "</details>";
}).join("");

/* directorio: el equipo y las fichas por kasa (sin datos de miembros reales) */
var filtro = "todos";
function pintaDir(){
  var eq = D.directorio.equipo.map(function(p){ return '<li class="k-ficha eq" data-k="equipo"><span class="av">' + (p.img ? '<img src="../assets/img/' + K.esc(p.img) + '" alt="">' : K.esc(p.letra || p.nombre.charAt(0))) + "</span><b>" + K.esc(p.nombre) + "</b><small>" + K.esc(p.rol) + '</small><span class="et">Equipo</span></li>'; }).join("");
  var fichas = D.kasas.map(function(k){ return [0, 1, 2].map(function(){ return '<li class="k-ficha vacia" data-k="' + K.esc(k.id) + '"><span class="av"><img src="../assets/img/escudo-' + K.esc(k.id) + '.webp" alt=""></span><i class="l1"></i><i class="l2"></i><span class="et">' + K.esc(k.nombre) + "</span></li>"; }).join(""); }).join("");
  $("#k-dir").innerHTML = eq + fichas;
  $$("#k-dir li").forEach(function(li){ li.hidden = filtro !== "todos" && li.getAttribute("data-k") !== filtro; });
}
$("#k-dir-filtros").innerHTML = [["todos", "Todos"], ["equipo", "Equipo"]].concat(D.kasas.map(function(k){ return [k.id, k.nombre]; })).map(function(f, i){ return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (i === 0) + '">' + K.esc(f[1]) + "</button>"; }).join("");
$("#k-dir-filtros").addEventListener("click", function(e){ var b = e.target.closest("[data-f]"); if (!b) return; filtro = b.getAttribute("data-f"); $$("#k-dir-filtros button").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); }); pintaDir(); });
pintaDir();
})();
