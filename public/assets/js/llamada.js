/* /llamada/: a donde llega quien pidió su llamada 1 a 1 desde la portada (18-dic, Rodrigo).
   Saluda por su nombre y deja el mensaje de WhatsApp ya escrito con él. Los datos ya quedaron guardados al enviar el formulario. */
(function(){
"use strict";
var nombre = "";
try { nombre = (sessionStorage.getItem("lk_nombre") || "").trim().slice(0, 40); } catch(e){}
var h = document.getElementById("ll-titulo");
if (h && nombre) h.textContent = nombre + ", " + h.getAttribute("data-base").charAt(0).toLowerCase() + h.getAttribute("data-base").slice(1);
var b = document.getElementById("ll-boton");
if (b && b.getAttribute("data-wa")){
  var msg = (b.getAttribute("data-msg") || "").replace("{nombre}", nombre || "").replace(/\s*Soy\s*$/, "").trim();
  b.href = "https://wa.me/" + b.getAttribute("data-wa") + (msg ? "?text=" + encodeURIComponent(msg) : "");
}
})();
