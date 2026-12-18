/* Zona de adentro: inicio con la clase en vivo a pantalla completa, grabadas con buscador, calendario y directorio. Horas de Lima. */
(function(){
"use strict";
var K = window.Komu, D = K.D, $ = function(s){ return document.querySelector(s); }, $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
var img = function(n, t){ return "../assets/membresia/" + K.esc(n) + "-" + t + ".webp"; };
function foto(n, sizes){ return '<img src="' + img(n, 600) + '" srcset="' + img(n, 600) + " 600w, " + img(n, 1460) + ' 1460w" sizes="' + sizes + '" alt="" width="600" height="296" loading="lazy">'; }

/* secciones, con la dirección (#grabadas) para poder compartir o volver */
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
ir(location.hash.slice(1) || "inicio");

/* ---- inicio: la clase en vivo (o la próxima) a todo el ancho ---- */
function falta(p){ /* minutos hasta que empiece, si la clase tiene hora */
  if (typeof p.h.h !== "number") return null;
  var n = K.ahora(); return Math.round((p.f.getTime() - Date.UTC(n.a, n.m, n.d)) / 60000) + p.h.h * 60 - n.min;
}
function enTexto(min){
  var d = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60), m = min % 60;
  return "empieza en " + (d ? d + (d === 1 ? " día" : " días") + (h ? " y " + h + " h" : "") : h ? h + " h" + (m ? " " + m + " min" : "") : m + " min");
}
var ultimo = "";
function pintaAhora(){
  var v = K.enVivo()[0], p = K.proximas(1)[0], h = v || (p && p.h), caja = $("#k-ahora");
  var punto = $(".k-ad-tabs .pt"); if (punto) punto.classList.toggle("vivo", !!v);
  if (!h){ caja.hidden = true; return; }
  var min = v ? null : falta(p);
  var cuando = v ? "<b>En vivo</b><span> · empezó a las " + K.esc(h.hora) + ", hora de Lima</span>"
    : "<b>" + (p.hoy ? "Hoy" : p.manana ? "Mañana" : K.may(K.DIAS[p.f.getUTCDay()]) + " " + p.f.getUTCDate()) + "</b>" + (h.hora ? "<span> · " + K.esc(h.hora) + ", hora de Lima</span>" : "") + (min > 0 ? "<span> · " + enTexto(min) + "</span>" : "");
  var html = '<div class="k-bill-img"><img src="' + img(h.img, 1460) + '" alt="" width="1460" height="720"></div><div class="k-bill-t"><span class="k-chip' + (v ? " vivo" : "") + '"><i></i>' + (v ? "En vivo ahora" : p.hoy ? "Hoy toca" : "Próxima clase en vivo") + "</span><h1>" + K.esc(h.nombre) + '</h1><p class="k-bill-q">' + K.esc(h.que) + '</p><p class="k-bill-c">' + cuando + '</p><div class="k-bill-acc">' +
    (h.vivo ? '<a class="btn" href="' + K.esc(h.vivo) + '" target="_blank" rel="noopener">' + (v ? "Entrar a la clase" : "Ir a la sala") + "</a>" : "") +
    '<button type="button" class="btn' + (h.vivo ? " linea" : "") + '" data-a="calendario">Ver calendario</button></div>' +
    (h.vivo ? "" : '<p class="k-bill-n">El link para entrar aparece aquí el día de la clase</p>') + "</div>";
  if (html === ultimo) return;
  ultimo = html; caja.hidden = false;
  caja.className = "k-bill" + (h.letrero === "right" ? " der" : "") + (v ? " vivo" : "");
  caja.innerHTML = html;
}
pintaAhora(); setInterval(pintaAhora, 30000);

/* ---- inicio: las clases de esta semana (lunes a domingo), solo los días que tienen clase ---- */
(function(){
  var n = K.ahora(), lunes = Date.UTC(n.a, n.m, n.d) - ((n.dow + 6) % 7) * 864e5, html = "", cuenta = 0, i;
  for (i = 0; i < 7; i++) (function(f){
    var dow = f.getUTCDay(), hoy = dow === n.dow, pasado = f.getTime() < Date.UTC(n.a, n.m, n.d);
    K.delDia(dow).forEach(function(h){
      cuenta++;
      html += '<li class="' + (hoy ? "hoy" : pasado ? "pasado" : "") + '" style="--c:' + h.color + '">' + (h.vivo ? '<a class="k-tarj" href="' + K.esc(h.vivo) + '" target="_blank" rel="noopener">' : '<div class="k-tarj">') +
        '<span class="k-tarj-img">' + foto(h.img, "(max-width:759px) 72vw, 24vw") + (hoy ? "<em>Hoy</em>" : "") + '</span><span class="k-tarj-d">' + K.may(K.DIAS[dow]) + " " + f.getUTCDate() + "</span><b>" + K.esc(h.nombre) + "</b><small>" + (h.hora ? K.esc(h.hora) + " · hora de Lima" : "En vivo") + "</small>" + (h.vivo ? "</a>" : "</div>") + "</li>";
    });
  })(new Date(lunes + i * 864e5));
  var ul = $("#k-semana"); ul.style.setProperty("--n", Math.max(cuenta, 3)); ul.innerHTML = html;
})();

/* ---- grabadas: eliges el programa por su portada y abajo salen sus clases; el buscador mira en todos ---- */
var elegido = D.grabadas[0] ? D.grabadas[0].id : "";
function cuantas(g){ return g.total || g.lista.length; }
function tarjeta(g, sel){ return '<li><button type="button" class="k-tarj" data-prog="' + K.esc(g.id) + '"' + (sel ? ' aria-current="true"' : "") + '><span class="k-tarj-img">' + foto(g.img, "(max-width:759px) 56vw, 19vw") + "</span><b>" + K.esc(g.nombre) + "</b><small>" + cuantas(g) + " clases</small></button></li>"; }
function fila(c){
  var t = '<span class="n">' + K.esc(c[0]) + '</span><span class="t">' + K.esc(c[1]) + "</span>";
  return "<li>" + (c[2] ? '<a href="' + K.esc(c[2]) + '" target="_blank" rel="noopener">' + t + '<span class="ver"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg>Ver</span></a>' : '<span class="sin">' + t + "</span>") + "</li>";
}
function sinTildes(s){ return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
function pintaGrab(){
  var q = sinTildes($("#k-q").value.trim()), caja = $("#k-caps"), html = "";
  $("#k-progs").classList.toggle("todos", !!q);
  $("#k-progs").innerHTML = D.grabadas.map(function(g){ return tarjeta(g, !q && g.id === elegido); }).join("");
  if (q){
    var total = 0;
    D.grabadas.forEach(function(g){
      var hay = g.lista.filter(function(c){ return sinTildes(c[1]).indexOf(q) >= 0; }); total += hay.length;
      if (hay.length) html += '<h3 class="k-caps-g">' + K.esc(g.nombre) + "</h3><ol>" + hay.map(fila).join("") + "</ol>";
    });
    caja.innerHTML = '<p class="k-caps-res">' + (total ? total + (total === 1 ? " clase encontrada" : " clases encontradas") : "No encontré ninguna clase con ese nombre. Prueba con otra palabra") + "</p>" + html;
    return;
  }
  var g = D.grabadas.filter(function(x){ return x.id === elegido; })[0]; if (!g){ caja.innerHTML = ""; return; }
  caja.innerHTML = '<div class="k-caps-cab"><h2>' + K.esc(g.nombre) + "</h2><span>" + cuantas(g) + " clases grabadas</span></div><ol>" + g.lista.map(fila).join("") + "</ol>" + (g.nota ? '<p class="k-caps-nota">' + K.esc(g.nota) + "</p>" : "");
}
$("#k-progs-inicio").innerHTML = D.grabadas.map(function(g){ return tarjeta(g, false); }).join("");
document.addEventListener("click", function(e){
  var b = e.target.closest("[data-prog]"), a = e.target.closest("[data-a]");
  if (b){ elegido = b.getAttribute("data-prog"); $("#k-q").value = ""; pintaGrab(); if ($("#p-grabadas").hidden) ir("grabadas"); }
  else if (a) ir(a.getAttribute("data-a"));
});
$("#k-q").addEventListener("input", pintaGrab);
pintaGrab();

/* ---- directorio: el equipo y las kasas (los komunitarios aparecen cuando aceptan salir) ---- */
$("#k-dir").innerHTML = '<h2>Equipo</h2><ul class="k-dir">' + D.directorio.equipo.map(function(p){ return '<li class="k-ficha"><span class="av">' + (p.img ? '<img src="../assets/img/' + K.esc(p.img) + '" alt="">' : K.esc(p.letra || p.nombre.charAt(0))) + "</span><div><b>" + K.esc(p.nombre) + "</b><small>" + K.esc(p.rol) + "</small></div></li>"; }).join("") + "</ul>" +
  '<h2>Las kasas</h2><ul class="k-dir-kasas">' + D.kasas.map(function(k){ return '<li><img src="../assets/img/escudo-' + K.esc(k.id) + '.webp" alt="" width="216" height="216" loading="lazy"><b>' + K.esc(k.nombre) + "</b>" + (k.frase ? "<small>" + K.esc(k.frase) + "</small>" : "") + "</li>"; }).join("") + "</ul>" +
  '<p class="k-dir-nota">Los komunitarios aparecen aquí cuando aceptan salir en el directorio</p>';
})();
