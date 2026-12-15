/* Vuelta desde Whop después de pagar la membresía. Whop manda aquí también si el pago falla o se cancela: se mira ?status= antes de festejar.
   El alta en la zona de miembros la hace el aviso de Whop al servidor; esto solo muestra el mensaje y marca la compra en el píxel. */
(function(){
"use strict";
var q = new URLSearchParams(location.search);
var st = (q.get("status") || "").toLowerCase();
var pago = q.get("payment_id") || q.get("payment") || q.get("receipt_id") || q.get("receipt") || q.get("checkout_id") || "";
var main = document.getElementById("ol");
if (st === "failed" || st === "canceled" || st === "cancelled" || st === "error") {
  document.getElementById("ol-ok").hidden = true;
  document.getElementById("ol-fallo").hidden = false;
  return;
}
/* La compra se marca en el píxel solo si de verdad viene del pago: abrir la página a mano no cuenta una venta falsa en los anuncios. */
var extra = false; try { q.forEach(function(){ extra = true; }); } catch(e){}
var deWhop = pago || st || extra || /(^|\.)whop\.com$/i.test((function(){ try { return new URL(document.referrer).hostname; } catch(e){ return ""; } })());
/* una sola vez por pago */
var clave = "lk_of_" + (pago || "x");
var ya = false;
try { ya = !!sessionStorage.getItem(clave); sessionStorage.setItem(clave, "1"); } catch(e){}
try { if (pago){ ya = ya || !!localStorage.getItem(clave); localStorage.setItem(clave, "1"); } } catch(e){}
function compra(){
  if (ya || !deWhop || !window.fbq) return;
  var datos = { value: Number(main.getAttribute("data-valor")) || 0, currency: main.getAttribute("data-moneda") || "USD", content_name: "membresia-komu" };
  if (pago) window.fbq("track", "Purchase", datos, { eventID: pago }); else window.fbq("track", "Purchase", datos);
}
if (window.fbq) compra(); else window.addEventListener("load", compra);
})();
