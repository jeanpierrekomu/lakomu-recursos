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
  $("g-kasa").hidden = false;
  var fe = document.querySelector(".g-festejo"); if (fe) fe.hidden = true; /* la revelación ocupa su lugar */
  $("gk-icono").innerHTML = k.svg || "";
  $("g-k-nombre").textContent = k.nombre;
  if (k.noche) $("g-k-noche").textContent = "tu noche es la " + k.noche.n + ": " + k.noche.dia + ", «" + k.noche.titulo + "». entra a las 3, pero esa es para ti";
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
if (k) a.setAttribute("aria-label", "entrar al grupo de WhatsApp de la " + k.nombre);

/* temporizador: a los 10 segundos lo lleva al grupo, salvo que toque «espera» */
/* si ya lo mandamos a WhatsApp en esta visita (recargó o volvió con «atrás»), no lo mandamos otra vez: solo queda el botón */
var yaIdo = false;
try { yaIdo = !!(history.state && history.state.lkWa); } catch(e){}
function marcaIdo(){ try { history.replaceState({lkWa: 1}, ""); } catch(e){} }
/* sin kasa no sabemos a qué grupo le toca: no lo mandamos solo a uno al azar, que use el botón */
var sinKasa = kasas.length > 0 && !k;
var T = 10, quedan = T, arco = $("g-arco"), L = 2 * Math.PI * 19, timer = $("g-timer"), parar = $("g-parar"), id = null;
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
  timer.hidden = false; parar.hidden = false;
  arco.style.strokeDasharray = L;
  pinta();
  id = setInterval(function(){
    quedan--; pinta();
    if (quedan <= 0){ detener("abriendo WhatsApp…"); marcaIdo(); location.href = a.href; }
  }, 1000);
}
if (yaIdo){
  timer.hidden = false; timer.classList.add("parado", "ok"); parar.hidden = true;
  timer.querySelector("small").textContent = "listo, entra cuando quieras con el botón";
} else if (!sinKasa) setTimeout(arranca, espera);
/* «espera» también queda anotado: si recarga después de pararlo, no lo mandamos solo */
parar.addEventListener("click", function(){ marcaIdo(); detener("listo, entra cuando quieras con el botón"); timer.classList.add("ok"); a.focus(); });
a.addEventListener("click", function(){ marcaIdo(); if (id) detener("abriendo WhatsApp…"); });
if (reducido) arco.style.transition = "none";
/* de vuelta desde WhatsApp con «atrás»: el texto ya no dice «abriendo…» */
window.addEventListener("pageshow", function(e){ var sm = timer.querySelector("small"); if (e.persisted && !id && /abriendo/.test(sm.textContent)) sm.textContent = "listo, entra cuando quieras con el botón"; });
})();
