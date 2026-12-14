/* /vip/ (14-dic, pedido de Hugo): la página del Pase VIP para el correo a todos los registrados.
   La kasa llega en el link del correo (?k={{ contact.CASA }}); si no viene, la persona la elige.
   El ticket y el pago son los mismos de gracias: el botón pide a /api/vip el pago de su kasa y, si falla, usa el link fijo de Whop. */
(function(){
"use strict";
var $ = function(s){ return document.getElementById(s); };
var v = null, kasas = [];
try { v = JSON.parse($("g-vip-datos").textContent); } catch(e){}
try { kasas = JSON.parse($("g-kasas").textContent) || []; } catch(e){}
var abierto = function(){ return v && v.kasas && !(v.hasta && Date.now() >= v.hasta); };

function cerrar(){
  $("g-vip").hidden = true; $("vv-elige").hidden = true; $("vv-faq").hidden = true; $("vv-cuenta").hidden = true;
  $("vv-cerrado").hidden = false;
}
if (!abierto()) { cerrar(); return; }

/* «Kasa del Ahorrador», «ahorrador 1» (el GRUPO de Brevo) o «ahorrador»: todo sirve */
var sinTilde = function(s){ return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
function kasaDe(txt){
  var t = sinTilde(txt);
  if (!t) return "";
  for (var id in v.kasas) if (t.indexOf(id) !== -1) return id;
  return "";
}
var q = new URLSearchParams(location.search);
var kid = kasaDe(q.get("k") || q.get("kasa"));
if (!kid) { try { kid = kasaDe(sessionStorage.getItem("lk_kasa")); } catch(e){} }
var info = function(id){ for (var i = 0; i < kasas.length; i++) if (kasas[i].id === id) return kasas[i]; return { id: id, nombre: id }; };

/* elegir kasa */
var caja = $("vv-kasas");
Object.keys(v.kasas).forEach(function(id){
  var k = info(id);
  var b = document.createElement("button");
  b.type = "button"; b.className = "vv-kasa"; b.setAttribute("data-k", id);
  if (k.escudo) { var im = new Image(); im.src = k.escudo; im.alt = ""; im.width = 72; im.height = 72; im.decoding = "async"; b.appendChild(im); }
  var s = document.createElement("span"); s.textContent = k.nombre || id; b.appendChild(s);
  b.addEventListener("click", function(){ elegir(id, true); });
  caja.appendChild(b);
});
$("vv-cambiar").addEventListener("click", function(){
  $("g-vip").hidden = true; $("vv-cambiar").hidden = true; $("vv-escudo").hidden = true;
  $("vv-elige").hidden = false;
  try { $("vv-elige").scrollIntoView({ behavior: "smooth", block: "start" }); } catch(e){}
});

/* el ticket de la kasa */
var b = $("g-vip-btn");
$("g-vip-ceja").textContent = v.ceja || "";
(function(t, h){ h.textContent = ""; var m = /(US\$\s?[\d.,]+)/.exec(t); if (!m) { h.textContent = t; return; }
  var sp = document.createElement("span"); sp.className = "gv-precio"; sp.textContent = m[1];
  h.appendChild(document.createTextNode(t.slice(0, m.index))); h.appendChild(sp); h.appendChild(document.createTextNode(t.slice(m.index + m[1].length))); })(v.titulo || "", $("g-vip-t"));
var ul = $("g-vip-notas");
(v.notas || []).forEach(function(t){ var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
$("g-vip-pago").textContent = v.pago || "";
b.textContent = v.boton || "Quiero mi pase VIP";
$("vv-faq-agenda").textContent = (v.notas && v.notas[0] ? v.notas[0] + ". " : "") + "La sesión dura 30 minutos y es solo para tu caso.";
$("vv-faq-komu").textContent = v.notas && v.notas[1] ? v.notas[1] + "." : "";
$("vv-faq-pago").textContent = (v.pago || "Pago seguro con Whop") + ". Es un solo pago, sin suscripción.";

function elegir(id, porToque){
  kid = id;
  var k = v.kasas[id], n = info(id);
  $("g-vip-texto").textContent = k.bajada || v.texto || "";
  var inc = $("g-vip-incluye"); inc.textContent = "";
  [].concat(k.incluye || []).forEach(function(t){ var li = document.createElement("li"); li.textContent = t; inc.appendChild(li); });
  b.href = k.link;
  var esc = $("vv-escudo");
  if (n.escudo) { esc.src = n.escudo; esc.alt = "Escudo de la " + (n.nombre || id); esc.hidden = false; } else esc.hidden = true;
  $("vv-ceja").textContent = (n.nombre ? n.nombre + " · " : "") + "Pase VIP";
  $("vv-elige").hidden = true;
  $("g-vip").hidden = false; $("vv-cambiar").hidden = false; $("vv-faq").hidden = false;
  try { var u = new URL(location.href); u.searchParams.set("k", id); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch(e){}
  try { sessionStorage.setItem("lk_kasa", id); } catch(e){}
  if (porToque) { try { $("g-vip").scrollIntoView({ behavior: "smooth", block: "start" }); } catch(e){} }
  try { if (window.fbq) window.fbq("track", "ViewContent", { value: v.valor, currency: v.moneda, content_name: "pase-vip-" + id }); } catch(x){}
}
if (kid && v.kasas[kid]) elegir(kid, false); else { $("vv-elige").hidden = false; $("vv-faq").hidden = false; }

/* Pablo animado: con «reducir movimiento» queda quieto */
(function(vd){ if (!vd) return; try { if (matchMedia("(prefers-reduced-motion: reduce)").matches){ vd.removeAttribute("autoplay"); vd.pause(); } else { var pr = vd.play(); if (pr && pr.catch) pr.catch(function(){}); } } catch(e){} })($("gv-pablo"));

/* cuenta regresiva hasta que cierra (el inicio de la noche 1) */
(function(){
  if (!v.hasta) return;
  var cuenta = $("vv-cuenta"), dd = $("vv-d"), hh = $("vv-h"), mm = $("vv-m"), ss = $("vv-s");
  var dos = function(n){ return (n < 10 ? "0" : "") + n; };
  var tic = function(){
    var r = v.hasta - Date.now();
    if (r <= 0) { clearInterval(t); cerrar(); return; }
    var s = Math.floor(r / 1000);
    dd.textContent = Math.floor(s / 86400); hh.textContent = dos(Math.floor(s % 86400 / 3600)); mm.textContent = dos(Math.floor(s % 3600 / 60)); ss.textContent = dos(s % 60);
    dd.parentNode.hidden = s < 86400;
  };
  var t = setInterval(tic, 1000); tic(); cuenta.hidden = false;
})();

/* el botón: igual que en gracias */
var yendo = false, cerro = false;
var ocupado = function(){ b.removeAttribute("aria-busy"); b.removeAttribute("href"); b.setAttribute("aria-disabled", "true"); b.textContent = "El pase VIP ya cerró"; };
b.addEventListener("click", function(e){
  if (!kid || !v.kasas[kid]) { e.preventDefault(); return; }
  var k = v.kasas[kid];
  try { if (window.fbq) window.fbq("track", "InitiateCheckout", { value: v.valor, currency: v.moneda, content_name: "pase-vip-" + kid }); } catch(x){}
  var listo = false, ir = function(u){ if (listo) return; listo = true; location.assign(u || k.link); };
  if (cerro) { e.preventDefault(); return; }
  if (v.hasta && Date.now() >= v.hasta) { e.preventDefault(); cerro = true; return ocupado(); }
  if (!window.fetch) return;
  e.preventDefault();
  if (yendo) return; yendo = true;
  b.setAttribute("aria-busy", "true"); b.textContent = "Un momento…";
  setTimeout(function(){ ir(); }, 6000);
  fetch("/api/vip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kasa: kid, correo: "" }) })
    .then(function(r){ if (r.status === 410){ cerro = true; listo = true; ocupado(); return null; } return r.json().catch(function(){ return {}; }); })
    .then(function(j){ if (cerro) return; ir(j && j.ok && j.url); })
    .catch(function(){ ir(); });
});
window.addEventListener("pageshow", function(ev){ if (ev.persisted && yendo && !cerro){ yendo = false; b.textContent = v.boton || "Quiero mi pase VIP"; b.removeAttribute("aria-busy"); } });
})();
