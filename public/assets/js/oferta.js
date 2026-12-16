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
    .then(function(j){
      if (cerro || listo) return;
      /* el servidor dio el plan de Whop: el cobro se abre aquí mismo, sin salir de la página */
      if (j && j.ok && j.plan && window.Promise && $("of-cobro")) { listo = true; yendo = false; ocupar(false); abrirPago(j.plan, j.url || fijo); return; }
      ir(j && j.ok && j.url);
    })
    .catch(function(){ ir(); });
}

/* ---- el pago dentro de la página (16-dic, idea de Rayyan): el cobro de Whop (Whop Elements) montado en una ventana sobre /unete/.
   No lleva llave ni pasa datos de pago por aquí: el formulario vive en un marco de Whop. El alta la sigue haciendo el aviso de Whop
   al servidor. Si el script no carga o el cobro falla, se va al link de Whop de siempre. ---- */
var WHOP_JS = "https://cdn.whop.com/elements/amber/elements.js";
var whopListo = null, cobro = null, pagoT = 0;
function cargarWhop(){
  if (whopListo) return whopListo;
  whopListo = new Promise(function(ok, mal){
    if (window.WhopElements) return ok();
    var s = document.createElement("script");
    s.src = WHOP_JS; s.async = true; s.setAttribute("data-whop-elements", "");
    s.onload = function(){ if (window.WhopElements) ok(); else mal(new Error("sin WhopElements")); };
    s.onerror = function(){ mal(new Error("no cargó")); };
    document.head.appendChild(s);
  });
  whopListo.catch(function(){ whopListo = null; });
  return whopListo;
}
function cerrarPago(){
  clearTimeout(pagoT);
  try { if (cobro) cobro.destroy(); } catch(x){}
  cobro = null;
  $("of-cobro").hidden = true; $("of-cobro-whop").innerHTML = "";
  document.documentElement.classList.remove("of-pagando");
}
function abrirPago(planWhop, url){
  var caja = $("of-cobro"), carga = $("of-cobro-carga"), fuera = $("of-cobro-fuera"), vivo = true;
  var aWhop = function(){ if (!vivo) return; vivo = false; cerrarPago(); if (url) location.assign(url); };
  var cargo = function(){ clearTimeout(pagoT); carga.hidden = true; fuera.classList.remove("fuerte"); };
  $("of-cobro-plan").textContent = plan ? " · " + (enCuotas ? plan.titulo + " de " + plan.precio : plan.precio) : "";
  carga.hidden = false; carga.textContent = "Abriendo el pago seguro…";
  if (url) fuera.href = url; fuera.hidden = !url; fuera.classList.remove("fuerte");
  caja.hidden = false; document.documentElement.classList.add("of-pagando");
  $("of-cobro-x").onclick = function(){ vivo = false; cerrarPago(); };
  $("of-cobro-x").focus();
  /* si a los 15 s no pintó, no se saca a nadie de la página (puede estar escribiendo): se resalta el link de Whop */
  clearTimeout(pagoT);
  pagoT = setTimeout(function(){ if (!vivo) return; carga.textContent = "Está tardando más de lo normal."; fuera.classList.add("fuerte"); }, 15000);
  cargarWhop().then(function(){
    if (!vivo) return;
    cobro = window.WhopElements({ locale: "es" }).checkout.create({
      plan: planWhop,
      locale: "es",
      returnUrl: location.origin + "/unete/listo/",
      metadata: { origen: "unete", plan: plan ? String(plan.id) : "" },
      appearance: { theme: { appearance: "dark", accentColor: "amber" } },
      onComplete: function(c){
        /* pagó: a la página de gracias, que marca la compra en el píxel (el alta la hace el aviso de Whop al servidor) */
        if (!c || c.result !== "payment") return;
        vivo = false;
        location.assign("/unete/listo/?status=succeeded&payment=" + encodeURIComponent(c.paymentId || ""));
      }
    });
    cobro.create("checkout", { onReady: cargo, onError: function(){ aWhop(); } }).mount("#of-cobro-whop");
    /* por si onReady no avisa: en cuanto el marco de Whop tiene alto, ya se ve */
    var n = 0, mira = setInterval(function(){
      var f = $("of-cobro-whop").querySelector("iframe");
      if (!vivo || ++n > 60) return clearInterval(mira);
      if (f && f.offsetHeight > 120) { clearInterval(mira); cargo(); }
    }, 500);
  }).catch(function(){ aWhop(); });
}
document.addEventListener("keydown", function(e){ if (e.key === "Escape" && $("of-cobro") && !$("of-cobro").hidden) $("of-cobro-x").click(); });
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
