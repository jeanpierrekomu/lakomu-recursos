/* /unete/: la página de venta de la oferta del bootcamp (50 cupos a US$ 300, hasta el lunes 21).
   Tres estados según la hora: antes de que Rodrigo la anuncie, abierta y cerrada. Lo que manda es el servidor:
   /api/oferta dice cuántos cupos quedan y /api/oferta/pago ya no entrega el pago cuando cerró. */
(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var d = null;
try { d = JSON.parse($("of-datos").textContent); } catch(e){}
var q = new URLSearchParams(location.search);
/* ?ahora=2026-12-16T02:00:00Z para ver cada estado (solo cambia lo que se ve; el servidor usa su propio reloj) */
var desfase = 0;
(function(){ var a = Date.parse(q.get("ahora") || ""); if (isFinite(a)) desfase = a - Date.now(); })();
var ahora = function(){ return Date.now() + desfase; };
var forzada = "";
var estado = function(){
  if (forzada) return forzada;
  if (!d) return "antes";
  if (d.cierra && ahora() >= d.cierra) return "cerrada";
  if (d.abre && ahora() < d.abre) return "antes";
  return "abierta";
};
var visto = "";
function pintar(){
  var e = estado();
  if (e === visto) return;
  visto = e;
  $("of-antes").hidden = e !== "antes"; $("of-abierta").hidden = e !== "abierta"; $("of-cerrada").hidden = e !== "cerrada";
  if (e !== "abierta") $("of-barra").hidden = true;
  if (e === "abierta") abrir();
}

/* ---- cupos: un bloque por cupo; los tomados se apagan ---- */
var cajaCupos = $("of-cupos"), bloques = $("of-bloques"), hechos = false;
function cupos(j){
  var total = Math.max(1, Number(j.cupos) || (d && d.cupos) || 50), tomados = Math.max(0, Number(j.tomados) || 0);
  var quedan = Math.max(0, total - tomados);
  if (!hechos || bloques.children.length !== total) {
    bloques.textContent = "";
    for (var i = 0; i < total; i++) bloques.appendChild(document.createElement("i"));
    hechos = true;
  }
  /* se llenan de izquierda a derecha, como una barra */
  for (var k = 0; k < total; k++) bloques.children[k].className = k < Math.min(tomados, total) ? "t" : "";
  bloques.setAttribute("aria-label", quedan + " cupos disponibles de " + total);
  $("of-quedan").textContent = quedan;
  $("of-quedan-t").textContent = quedan === 1 ? "cupo disponible de " + total : "cupos disponibles de " + total;
  cajaCupos.classList.toggle("pocos", quedan > 0 && quedan <= 10);
  var ll = $("of-llenos");
  if (quedan === 0 && d.llenos) { ll.textContent = d.llenos; ll.hidden = false; cajaCupos.classList.add("llenos"); }
  else { ll.hidden = true; cajaCupos.classList.remove("llenos"); }
  $("of-barra-t").textContent = quedan > 0 ? (quedan === 1 ? "Queda 1 cupo" : "Quedan " + quedan + " cupos") : "Un año de La Komu";
  cajaCupos.hidden = false;
}
function pedirCupos(){
  if (!window.fetch || document.hidden || estado() !== "abierta") return;
  fetch("/api/oferta", { headers: { accept: "application/json" } })
    .then(function(r){ return r.ok ? r.json() : null; })
    .then(function(j){ if (j && j.ok) cupos(j); })
    .catch(function(){});
}

/* ---- cuenta regresiva hasta el cierre ---- */
function cuenta(){
  if (!d.cierra) return;
  var dd = $("of-d"), hh = $("of-h"), mm = $("of-m"), ss = $("of-s");
  var dos = function(n){ return (n < 10 ? "0" : "") + n; };
  var tic = function(){
    var r = d.cierra - ahora();
    if (r <= 0) { clearInterval(t); pintar(); return; }
    var s = Math.floor(r / 1000);
    dd.textContent = Math.floor(s / 86400); hh.textContent = dos(Math.floor(s % 86400 / 3600)); mm.textContent = dos(Math.floor(s % 3600 / 60)); ss.textContent = dos(s % 60);
    dd.parentNode.hidden = s < 86400;
  };
  var t = setInterval(tic, 1000); tic(); $("of-cuenta").hidden = false;
}

/* ---- formas de pago: cada una tiene su link y la página muestra solo esa (15-dic, pedido de Rodrigo) ----
   /unete/ = la primera (1 pago); /unete/?plan=2 = 2 cuotas; /unete/?plan=3 = 3 cuotas. La de 1 pago no menciona las cuotas. */
var planes = (d && d.planes) || [], plan = planes[0] || null;
(function(){ var pedido = q.get("plan"); for (var i = 0; i < planes.length; i++) if (planes[i].id === pedido) plan = planes[i]; })();
var enCuotas = !!plan && plan.cuotas > 1;
function pintarPlan(){
  if (!plan) return;
  var principal = document.querySelector("[data-of-principal]");
  if (principal && planes.length > 1) { principal.textContent = plan.boton; textos[botones.indexOf(principal)] = plan.boton; }
  if (enCuotas) {
    /* el precio grande es el de la cuota; debajo, cuánto se paga hoy, cuándo el resto y el total */
    var t = $("of-t"), antes = t.querySelector("s"), precio = t.querySelector("b"), sello = t.querySelector("em");
    if (antes) antes.hidden = true;
    if (precio) precio.textContent = plan.precio;
    if (sello) sello.textContent = plan.titulo;
    if (plan.detalle) $("of-nota").textContent = plan.detalle;
    var bp = document.querySelector("#of-barra p b"); if (bp) bp.textContent = plan.precio;
  }
  [].forEach.call(document.querySelectorAll("[data-ver]"), function(x){ x.hidden = x.getAttribute("data-ver") !== (enCuotas ? "cuotas" : "pago"); });
}

/* ---- pagar ---- */
var botones = [].slice.call(document.querySelectorAll("[data-of-pagar]"));
var yendo = false, cerro = false;
var textos = botones.map(function(b){ return b.textContent; });
function ocupar(si){ botones.forEach(function(b, i){ if (si) { b.setAttribute("aria-busy", "true"); b.textContent = "Un momento…"; } else { b.removeAttribute("aria-busy"); b.textContent = textos[i]; } }); }
function apagar(txt){ botones.forEach(function(b){ b.removeAttribute("aria-busy"); b.removeAttribute("href"); b.setAttribute("aria-disabled", "true"); b.textContent = txt; }); }
function pagar(e){
  e.preventDefault();
  if (cerro || yendo) return;
  if (estado() !== "abierta") { pintar(); return; }
  try { if (window.fbq) window.fbq("track", "InitiateCheckout", { value: (plan && plan.valor) || d.valor, currency: d.moneda, content_name: "membresia-komu" + (enCuotas ? "-" + plan.id : "") }); } catch(x){}
  var listo = false, fijo = plan ? plan.link : "";
  var ir = function(u){
    if (listo) return; listo = true;
    if (u || fijo) location.assign(u || fijo);
    else { yendo = false; ocupar(false); apagar("El pago se abre en unos minutos"); cerro = true; }
  };
  yendo = true; ocupar(true);
  if (!window.fetch) return ir();
  setTimeout(function(){ ir(); }, 6000);
  fetch("/api/oferta/pago", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: plan ? plan.id : "" }) })
    .then(function(r){ if (r.status === 410){ cerro = true; listo = true; yendo = false; return r.json().catch(function(){ return {}; }).then(function(j){ forzada = j && j.estado === "antes" ? "antes" : "cerrada"; pintar(); return null; }); } return r.json().catch(function(){ return {}; }); })
    .then(function(j){ if (cerro) return; ir(j && j.ok && j.url); })
    .catch(function(){ ir(); });
}
botones.forEach(function(b){ b.addEventListener("click", pagar); });
window.addEventListener("pageshow", function(ev){ if (ev.persisted && yendo && !cerro){ yendo = false; ocupar(false); } });

/* ---- la barra fija: solo cuando ningún botón de pago está a la vista ---- */
function barra(){
  var bar = $("of-barra");
  if (!("IntersectionObserver" in window)) return;
  var aLaVista = new Set();
  var io = new IntersectionObserver(function(es){
    es.forEach(function(x){ if (x.isIntersecting) aLaVista.add(x.target); else aLaVista.delete(x.target); });
    bar.hidden = estado() !== "abierta" || aLaVista.size > 0;
    document.body.classList.toggle("of-con-barra", !bar.hidden);
  }, { threshold: 0.2 });
  botones.forEach(function(b){ if (!bar.contains(b)) io.observe(b); });
}

var abierta = false;
function abrir(){
  if (abierta) return; abierta = true;
  if (d.cuotas) {
    $("of-cuotas-t").textContent = d.cuotas.texto; $("of-cuotas-b").textContent = d.cuotas.boton; $("of-cuotas-b").href = d.cuotas.url;
    $("of-cuotas").hidden = false;
  }
  pintarPlan();
  cuenta(); barra(); pedirCupos();
  setInterval(pedirCupos, 30000);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) pedirCupos(); });
  try { if (window.fbq) window.fbq("track", "ViewContent", { value: (plan && plan.valor) || d.valor, currency: d.moneda, content_name: "membresia-komu" + (enCuotas ? "-" + plan.id : "") }); } catch(x){}
}

pintar();
/* la página puede estar abierta desde antes del anuncio: cambia sola cuando llega la hora */
setInterval(pintar, 5000);
})();
