(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var n = "", g = -1;
try { n = sessionStorage.getItem("lk_nombre") || ""; g = Number(sessionStorage.getItem("lk_grupo") || -1); } catch(e){}
if (n) $("g-nombre").textContent = ", " + n;
$("g-titulo").focus({preventScroll:true});

/* el grupo que le tocó (reparto parejo del servidor); si no hay dato, uno al azar */
var a = $("g-grupo"); if (!a) return;
var grupos = [];
try { grupos = JSON.parse($("g-grupos").textContent) || []; } catch(e){}
if (grupos.length > 1){ if (!(g >= 0 && g < grupos.length)) g = Math.floor(Math.random() * grupos.length); a.href = grupos[g]; }

/* temporizador: a los 10 segundos lo lleva al grupo, salvo que toque «espera» */
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var T = 10, quedan = T, arco = $("g-arco"), L = 2 * Math.PI * 19, timer = $("g-timer"), parar = $("g-parar"), id = null;
timer.hidden = false; parar.hidden = false;
arco.style.strokeDasharray = L;
function pinta(){
  $("g-seg").textContent = quedan; $("g-seg-t").textContent = quedan;
  arco.style.strokeDashoffset = String(L * (1 - quedan / T));
}
function detener(texto){
  clearInterval(id); id = null; parar.hidden = true;
  timer.classList.add("parado");
  timer.querySelector("small").textContent = texto;
}
pinta();
id = setInterval(function(){
  quedan--; pinta();
  if (quedan <= 0){ detener("abriendo WhatsApp…"); location.href = a.href; }
}, 1000);
parar.addEventListener("click", function(){ detener("listo, entra cuando quieras con el botón"); timer.classList.add("ok"); a.focus(); });
a.addEventListener("click", function(){ if (id) detener("abriendo WhatsApp…"); });
if (reducido) arco.style.transition = "none";
})();
