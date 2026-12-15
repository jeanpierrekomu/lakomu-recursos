/* Horario y calendario de La Komu (hora de Lima). Lo usan la landing y la zona de adentro. */
(function(){
"use strict";
var K = window.Komu = {};
var el = document.getElementById("datos");
K.D = el ? JSON.parse(el.textContent) : {horario: []};
K.DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
K.MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
K.esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); };
K.may = function(s){ return s.charAt(0).toUpperCase() + s.slice(1); };
/* «ahora» en Lima (UTC-5, sin horario de verano) */
K.ahora = function(){ var d = new Date(Date.now() - 5 * 3600e3); return {a: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes()}; };
K.delDia = function(dow){ return K.D.horario.filter(function(h){ return h.dia === dow; }); };
K.enVivo = function(){ var n = K.ahora(); return K.delDia(n.dow).filter(function(h){ return typeof h.h === "number" && n.min >= h.h * 60 && n.min < h.h * 60 + (h.min || 60); }); };
/* las próximas n clases, desde hoy (las de hoy que ya terminaron no cuentan) */
K.proximas = function(n){
  var hoy = K.ahora(), out = [], base = Date.UTC(hoy.a, hoy.m, hoy.d), i, f;
  for (i = 0; i < 28 && out.length < n; i++){
    f = new Date(base + i * 864e5);
    K.delDia(f.getUTCDay()).forEach(function(h){
      if (i === 0 && typeof h.h === "number" && hoy.min >= h.h * 60 + (h.min || 60)) return;
      if (out.length < n) out.push({h: h, f: f, hoy: i === 0, manana: i === 1});
    });
  }
  return out;
};
K.cuando = function(p){ return (p.hoy ? "Hoy" : p.manana ? "Mañana" : K.may(K.DIAS[p.f.getUTCDay()]) + " " + p.f.getUTCDate()) + (p.h.hora ? " · " + p.h.hora : ""); };
K.pintarProximas = function(ol, n){
  if (!ol) return;
  ol.innerHTML = K.proximas(n || 5).map(function(p){
    return '<li style="--c:' + p.h.color + '"><span class="k-prox-f"><b>' + (p.hoy ? "Hoy" : p.manana ? "Mañana" : p.f.getUTCDate()) + "</b><small>" + (p.hoy || p.manana ? K.DIAS[p.f.getUTCDay()] : K.DIAS[p.f.getUTCDay()].slice(0, 3) + " · " + K.MESES[p.f.getUTCMonth()].slice(0, 3)) + '</small></span><span class="k-prox-t"><b>' + K.esc(p.h.nombre) + "</b><small>" + K.esc(p.h.hora ? p.h.hora + " · hora de Lima" : "En vivo") + "</small></span></li>";
  }).join("");
};
/* calendario del mes: puntos de color por clase; al tocar un día, lo que toca */
K.calendario = function(caja){
  var hoy = K.ahora(), a = hoy.a, m = hoy.m, sel = {a: hoy.a, m: hoy.m, d: hoy.d};
  function pintar(){
    var primero = new Date(Date.UTC(a, m, 1)), dias = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(), hueco = (primero.getUTCDay() + 6) % 7, h = "", d, dow, cl, cls, pasado;
    h += '<div class="kcal-cab"><button type="button" data-mes="-1" aria-label="Mes anterior">‹</button><b>' + K.may(K.MESES[m]) + " " + a + '</b><button type="button" data-mes="1" aria-label="Mes siguiente">›</button></div>';
    h += '<div class="kcal-dias" aria-hidden="true">' + ["L", "M", "M", "J", "V", "S", "D"].map(function(x){ return "<span>" + x + "</span>"; }).join("") + "</div>";
    h += '<div class="kcal-mes">' + new Array(hueco + 1).join("<span></span>");
    for (d = 1; d <= dias; d++){
      dow = (hueco + d) % 7; dow = new Date(Date.UTC(a, m, d)).getUTCDay(); cl = K.delDia(dow);
      pasado = Date.UTC(a, m, d) < Date.UTC(hoy.a, hoy.m, hoy.d);
      cls = (a === hoy.a && m === hoy.m && d === hoy.d ? " hoy" : "") + (a === sel.a && m === sel.m && d === sel.d ? " sel" : "") + (pasado ? " pasado" : "") + (cl.length ? " con" : "");
      h += '<button type="button" class="kcal-d' + cls + '" data-d="' + d + '" aria-label="' + d + " de " + K.MESES[m] + (cl.length ? ": " + cl.map(function(x){ return x.nombre; }).join(", ") : ": sin clase") + '"><b>' + d + "</b><i>" + cl.map(function(x){ return '<u style="background:' + x.color + '"></u>'; }).join("") + "</i></button>";
    }
    h += "</div>";
    var fs = new Date(Date.UTC(sel.a, sel.m, sel.d)), cs = K.delDia(fs.getUTCDay());
    h += '<div class="kcal-det" aria-live="polite"><span class="ceja">' + K.may(K.DIAS[fs.getUTCDay()]) + " " + sel.d + " de " + K.MESES[sel.m] + "</span>" + (cs.length ? cs.map(function(x){ return '<p style="--c:' + x.color + '"><b>' + K.esc(x.nombre) + (x.hora ? " · " + K.esc(x.hora) : "") + "</b>" + K.esc(x.que) + "</p>"; }).join("") : '<p class="vacio">Ese día no hay clase en vivo. Aprovecha las grabadas</p>') + "</div>";
    h += '<div class="kcal-ley">' + K.D.horario.map(function(x){ return '<span><u style="background:' + x.color + '"></u>' + K.esc(x.nombre) + "</span>"; }).join("") + "</div>";
    caja.innerHTML = h;
  }
  caja.addEventListener("click", function(e){
    var b = e.target.closest("[data-mes]"), d = e.target.closest("[data-d]");
    if (b){ m += +b.getAttribute("data-mes"); if (m < 0){ m = 11; a--; } if (m > 11){ m = 0; a++; } pintar(); var x = caja.querySelector('[data-mes="' + b.getAttribute("data-mes") + '"]'); if (x) x.focus({preventScroll: true}); }
    else if (d){ sel = {a: a, m: m, d: +d.getAttribute("data-d")}; pintar(); var y = caja.querySelector('[data-d="' + sel.d + '"]'); if (y) y.focus({preventScroll: true}); }
  });
  pintar();
};
Array.prototype.forEach.call(document.querySelectorAll("[data-kcal]"), K.calendario);
K.pintarProximas(document.getElementById("k-prox"), 5);
})();
