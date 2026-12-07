(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var json = function(id, def){ try { return JSON.parse($(id).textContent) || def; } catch(e){ return def; } };
var n = "", g = -1, casa = "";
try { n = sessionStorage.getItem("lk_nombre") || ""; g = Number(sessionStorage.getItem("lk_grupo") || -1); casa = sessionStorage.getItem("lk_casa") || ""; } catch(e){}
if (n) $("g-nombre").textContent = ", " + n;
$("g-titulo").focus({preventScroll:true});

var a = $("g-grupo"); if (!a) return;
var elegir = function(lista){ return lista[g >= 0 && g < lista.length ? g : Math.floor(Math.random() * lista.length)]; };

/* temporizador: a los 10 segundos lo lleva al grupo, salvo que toque «espera» */
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
function arrancar(){
  timer.hidden = false; parar.hidden = false;
  arco.style.strokeDasharray = L;
  if (reducido) arco.style.transition = "none";
  pinta();
  id = setInterval(function(){
    quedan--; pinta();
    if (quedan <= 0){ detener("abriendo WhatsApp…"); location.href = a.href; }
  }, 1000);
}
parar.addEventListener("click", function(){ detener("listo, entra cuando quieras con el botón"); timer.classList.add("ok"); a.focus(); });
a.addEventListener("click", function(){ if (id) detener("abriendo WhatsApp…"); });

/* casas: si el servidor le asignó una, primero la descubre y después va al grupo de su casa */
var casas = json("g-casas", {}), c = casas[casa];
if (c && c.grupos && c.grupos.length){
  a.href = elegir(c.grupos);
  a.textContent = "entrar al grupo de la " + c.nombre;
  a.hidden = true;
  var boton = $("g-descubre");
  boton.hidden = false;
  boton.addEventListener("click", function(){
    boton.hidden = true;
    $("g-casa-nombre").textContent = c.nombre;
    $("g-casa-linea").textContent = c.linea;
    $("g-casa").hidden = false;
    a.hidden = false;
    $("g-casa-nombre").focus({preventScroll:true});
    arrancar();
  });
  return;
}

/* sin casa (por ejemplo, llegó directo a esta página): un grupo general, como antes */
var grupos = json("g-grupos", []);
if (grupos.length > 1) a.href = elegir(grupos);
arrancar();
})();
