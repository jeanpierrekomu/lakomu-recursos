(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var n = "", g = -1, kid = "";
try { n = sessionStorage.getItem("lk_nombre") || ""; g = Number(sessionStorage.getItem("lk_grupo") || -1); kid = sessionStorage.getItem("lk_kasa") || ""; } catch(e){}
/* respaldo: la landing manda la kasa y el grupo en el # (#k=emprendedor&g=1) por si sessionStorage está bloqueado */
try {
  var hp = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (!kid && /^[a-z_]{1,30}$/.test(hp.get("k") || "")) { kid = hp.get("k"); if (/^\d{1,2}$/.test(hp.get("g") || "")) g = Number(hp.get("g")); }
  if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
} catch(e){}
if (isNaN(g)) g = -1;
if (n) $("g-nombre").textContent = ", " + n;
/* la kasa que le asignó Pablo: se revela con una animación y recién ahí corre el contador */
var kasas = [];
try { kasas = JSON.parse($("g-kasas").textContent) || []; } catch(e){}
var k = kasas.filter(function(x){ return x.id === kid; })[0];
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var espera = 0;
if (k){
  try { document.documentElement.setAttribute("data-kasa", k.id); } catch(e){}
  $("g-kasa").hidden = false;
  var fe = document.querySelector(".g-festejo"); if (fe) fe.hidden = true; /* la revelación ocupa su lugar */
  /* 12-dic (Rodrigo): si la kasa tiene su escudo (escudo-<kasa> en /assets/img), va el escudo; si no, el dibujo de siempre */
  if (k.escudo){ var im = new Image(); im.alt = "Escudo de la " + k.nombre; im.decoding = "async"; im.src = k.escudo; $("gk-icono").classList.add("escudo"); $("gk-icono").appendChild(im); $("g-kasa").classList.add("con-escudo"); }
  else $("gk-icono").innerHTML = k.svg || "";
  $("g-k-nombre").textContent = k.nombre;
  if (k.noche) $("g-k-noche").textContent = "Tu noche es la " + k.noche.n + ": " + k.noche.dia + ", «" + k.noche.titulo + "». Entra a las 3, pero esa es para ti";
  $("g-k-grupo").textContent = k.grupo || "";
  $("g-grupo-de").textContent = "WhatsApp de tu kasa";
  espera = reducido ? 0 : 1700;
  setTimeout(function(){ $("gk-sobre").hidden = true; $("gk-revela").hidden = false; $("g-kasa").classList.add("abierta"); }, reducido ? 0 : 1300);
}
$("g-titulo").focus({preventScroll:true});

/* el grupo que le tocó (reparto parejo del servidor); si no hay dato, uno al azar */
var a = $("g-grupo"); if (!a) return;
/* el grupo de su kasa (el servidor dice cuál de sus grupos le tocó); sin kasa, uno de los generales */
var grupos = k && k.grupos && k.grupos.length ? k.grupos : [];
if (!grupos.length){ try { grupos = JSON.parse($("g-grupos").textContent) || []; } catch(e){} }
if (grupos.length){ if (!(g >= 0 && g < grupos.length)) g = Math.floor(Math.random() * grupos.length); a.href = grupos[g]; }
if (k) a.setAttribute("aria-label", "Entrar al grupo de WhatsApp de la " + k.nombre);
/* bot de WhatsApp (12-dic, Darío): el mensaje ya escrito lleva su nombre; el bot la reconoce por su número */
var bot = $("g-bot");
if (bot && n){
  var pl = bot.getAttribute("data-mensaje") || "", num = bot.getAttribute("data-numero") || "";
  if (pl && num) bot.href = "https://wa.me/" + num + "?text=" + encodeURIComponent(pl.replace("{nombre}", n));
}

/* temporizador: a los 10 segundos lo lleva al grupo, salvo que toque «espera» */
/* si ya lo mandamos a WhatsApp en esta visita (recargó o volvió con «atrás»), no lo mandamos otra vez: solo queda el botón */
var yaIdo = false;
try { yaIdo = !!(history.state && history.state.lkWa); } catch(e){}
function marcaIdo(){ try { history.replaceState({lkWa: 1}, ""); } catch(e){} }
/* sin kasa no sabemos a qué grupo le toca: no lo mandamos solo a uno al azar, que use el botón */
var sinKasa = kasas.length > 0 && !k;
var T = 10, quedan = T, arco = $("g-arco"), L = 2 * Math.PI * 19, timer = $("g-timer"), parar = $("g-parar"), id = null, pend = null;
function pinta(){
  $("g-seg").textContent = quedan; $("g-seg-t").textContent = quedan;
  arco.style.strokeDashoffset = String(L * (1 - quedan / T));
}
function detener(texto){
  clearInterval(id); id = null; parar.hidden = true;
  timer.classList.add("parado");
  timer.querySelector("small").textContent = texto;
}
function arranca(){
  pend = null;
  timer.hidden = false; parar.hidden = false;
  arco.style.strokeDasharray = L;
  pinta();
  id = setInterval(function(){
    quedan--; pinta();
    if (quedan <= 0) abreGrupo();
  }, 1000);
}
/* 11-dic (Hugo): WhatsApp se abre en OTRA pestaña, para que lakomu.org siga abierta si la persona estaba leyendo (el pase VIP).
   Los navegadores suelen bloquear una pestaña nueva que no sale de un toque: si la bloquean y la persona estaba leyendo
   (bajó, tocó o escribió), no le cambiamos la página: queda el botón. Si no hizo nada, la llevamos como antes. */
var leyendo = false;
function lee(){ leyendo = true; } /* cuenta desde que carga: quien baja en el primer segundo también está leyendo */
["scroll", "wheel", "touchstart", "keydown"].forEach(function(t){ try { window.addEventListener(t, lee, { passive: true }); } catch(e){} });
function abreGrupo(){
  marcaIdo();
  var w = null;
  try { w = window.open(a.href, "_blank"); } catch(e){}
  if (w){ try { w.opener = null; } catch(e){} detener("Listo, se abrió en otra pestaña"); timer.classList.add("ok"); return; }
  if (leyendo){ detener("Lo dejamos aquí para que sigas leyendo: entra con el botón cuando quieras"); timer.classList.add("ok"); return; }
  detener("Abriendo WhatsApp…"); location.href = a.href;
}
if (yaIdo){
  timer.hidden = false; timer.classList.add("parado", "ok"); parar.hidden = true;
  timer.querySelector("small").textContent = "Listo, entra cuando quieras con el botón";
} else if (!sinKasa) pend = setTimeout(arranca, espera);
/* «espera» también queda anotado: si recarga después de pararlo, no lo mandamos solo */
function para(foco){ clearTimeout(pend); pend = null; marcaIdo(); detener("Listo, entra cuando quieras con el botón"); timer.classList.add("ok"); if (foco) a.focus(); }
parar.addEventListener("click", function(){ para(true); });
/* para el botón del pase VIP: detiene el contador aunque todavía no haya arrancado, sin mover el foco ni la página */
parar.lkPara = function(){ para(false); };
/* el botón abre el grupo en otra pestaña: aquí queda dicho, no «abriendo…» para siempre */
a.addEventListener("click", function(){ clearTimeout(pend); pend = null; marcaIdo(); if (id){ detener("Listo, se abrió en otra pestaña"); timer.classList.add("ok"); } });
/* el botón del bot también abre WhatsApp: el contador ya no le cambia la página */
if (bot) bot.addEventListener("click", function(){ para(false); });
if (reducido) arco.style.transition = "none";
/* de vuelta desde WhatsApp con «atrás»: el texto ya no dice «abriendo…» */
window.addEventListener("pageshow", function(e){ var sm = timer.querySelector("small"); if (e.persisted && !id && /[Aa]briendo/.test(sm.textContent)) sm.textContent = "Listo, entra cuando quieras con el botón"; });
})();

/* Pase VIP (2026-12-10; desde el 12-dic va ARRIBA del grupo, pedido de Rodrigo: la gente solo veía el grupo): el pase de su kasa. El botón pide al servidor el pago (con su correo y kasa) y, si falla, usa el link fijo. */
(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var v = null, kid = "", correo = "";
try { v = JSON.parse($("g-vip-datos").textContent); } catch(e){}
try { kid = sessionStorage.getItem("lk_kasa") || ""; correo = sessionStorage.getItem("lk_correo") || ""; } catch(e){}
if (!kid) { try { kid = (document.documentElement.getAttribute("data-kasa") || ""); } catch(e){} }
if (!v || !v.kasas || !kid || !v.kasas[kid]) return;
if (v.hasta && Date.now() >= v.hasta) return;
var k = v.kasas[kid];
$("g-vip-ceja").textContent = v.ceja || "";
(function(t, h){ h.textContent = ""; var m = /(US\$\s?[\d.,]+)/.exec(t); if (!m) { h.textContent = t; return; }
  var sp = document.createElement("span"); sp.className = "gv-precio"; sp.textContent = m[1];
  h.appendChild(document.createTextNode(t.slice(0, m.index))); h.appendChild(sp); h.appendChild(document.createTextNode(t.slice(m.index + m[1].length))); })(v.titulo || "", $("g-vip-t"));
$("g-vip-texto").textContent = k.bajada || v.texto || "";
var inc = $("g-vip-incluye");
[].concat(k.incluye || []).forEach(function(t){ var li = document.createElement("li"); li.textContent = t; inc.appendChild(li); });
var ul = $("g-vip-notas");
(v.notas || []).forEach(function(t){ var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
var b = $("g-vip-btn");
b.textContent = v.boton || "Quiero mi pase VIP";
b.href = k.link;
$("g-vip-pago").textContent = v.pago || "";
$("g-vip").hidden = false;
/* con el pase arriba, el grupo queda debajo como segunda opción: su botón pasa a blanco para no competir con el dorado */
(function(gg){ if (gg) gg.classList.add("tras-vip"); })(document.querySelector(".g-grupo"));
/* Pablo animado: con «reducir movimiento» queda quieto en su imagen */
(function(vd){ if (!vd) return; try { if (matchMedia("(prefers-reduced-motion: reduce)").matches){ vd.removeAttribute("autoplay"); vd.pause(); } else { var pr = vd.play(); if (pr && pr.catch) pr.catch(function(){}); } } catch(e){} })($("gv-pablo"));
var yendo = false, cerro = false;
b.addEventListener("click", function(e){
  /* el contador al grupo de WhatsApp no lo puede sacar de la página mientras va a pagar */
  var parar = $("g-parar"); if (parar && parar.lkPara) parar.lkPara(); else if (parar && !parar.hidden) parar.click();
  try { if (window.fbq) window.fbq("track", "InitiateCheckout", { value: v.valor, currency: v.moneda, content_name: "pase-vip-" + kid }); } catch(x){}
  /* ya cerró (dejó la página abierta y pasó la hora, o el servidor dice 410): no se le manda a pagar */
  var cerrado = function(){ listo = true; yendo = true; b.removeAttribute("aria-busy"); b.removeAttribute("href"); b.setAttribute("aria-disabled", "true"); b.textContent = "El pase VIP ya cerró"; };
  var listo = false, ir = function(u){ if (listo) return; listo = true; location.assign(u || k.link); };
  if (cerro) { e.preventDefault(); return; }
  if (v.hasta && Date.now() >= v.hasta) { e.preventDefault(); cerro = true; return cerrado(); }
  if (!window.fetch) return;
  e.preventDefault();
  if (yendo) return; yendo = true;
  b.setAttribute("aria-busy", "true"); b.textContent = "Un momento…";
  setTimeout(function(){ ir(); }, 6000);
  fetch("/api/vip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kasa: kid, correo: correo }) })
    .then(function(r){ if (r.status === 410){ cerro = true; cerrado(); return null; } return r.json().catch(function(){ return {}; }); })
    .then(function(j){ if (cerro) return; ir(j && j.ok && j.url); })
    .catch(function(){ ir(); });
});
/* vuelve con «atrás» desde Whop: el botón no se queda en «un momento…» */
window.addEventListener("pageshow", function(ev){ if (ev.persisted && yendo && !cerro){ yendo = false; b.textContent = v.boton || "Quiero mi pase VIP"; b.removeAttribute("aria-busy"); } });
})();
