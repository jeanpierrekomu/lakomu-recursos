/* Vuelta desde Whop (Pase VIP). Whop manda aquí también si el pago falla o se cancela: se mira ?status= antes de festejar.
   Lo que cuenta de verdad es el aviso de Whop al servidor; esto solo muestra el mensaje y marca la compra en el píxel. */
(function(){
"use strict";
var q = new URLSearchParams(location.search);
var st = (q.get("status") || "").toLowerCase();
var pago = q.get("payment") || q.get("payment_id") || "";
var kasa = /^[a-z_]{1,30}$/.test(q.get("k") || "") ? q.get("k") : "";
var g = null; try { kasa = kasa || sessionStorage.getItem("lk_kasa") || ""; g = sessionStorage.getItem("lk_grupo"); } catch(e){}
var main = document.getElementById("vip");
var grupo = document.getElementById("vip-grupo");
if (kasa) grupo.href = "/grupo/" + encodeURIComponent(kasa + (g !== null && /^\d{1,2}$/.test(g) ? " " + (Number(g) + 1) : ""));
if (st === "failed" || st === "canceled" || st === "cancelled") {
  document.getElementById("vip-ok").hidden = true;
  document.getElementById("vip-fallo").hidden = false;
  document.getElementById("vip-volver").hidden = false;
  grupo.hidden = true;
  return;
}
/* una sola vez por pago (recargar no cuenta otra compra) */
var clave = "lk_vip_" + (pago || "x");
var ya = false; try { ya = !!sessionStorage.getItem(clave); sessionStorage.setItem(clave, "1"); } catch(e){}
function compra(){
  if (ya || !window.fbq) return;
  var datos = { value: Number(main.getAttribute("data-valor")) || 0, currency: main.getAttribute("data-moneda") || "USD", content_name: "pase-vip" + (kasa ? "-" + kasa : "") };
  if (pago) window.fbq("track", "Purchase", datos, { eventID: pago }); else window.fbq("track", "Purchase", datos);
}
if (window.fbq) compra(); else window.addEventListener("load", compra);
})();
