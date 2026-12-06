/* Landing del webinar · cuenta regresiva, barra del celular, formulario, UTM. Sin dependencias. */
(function(){
"use strict";
var D = JSON.parse(document.getElementById("datos").textContent);
var $ = function(s,c){ return (c||document).querySelector(s); }, $$ = function(s,c){ return Array.prototype.slice.call((c||document).querySelectorAll(s)); };
var params = new URLSearchParams(location.search);
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- UTM: se guardan al entrar (sobreviven si la persona navega dentro del sitio) ---------- */
var UTM = ["utm_source","utm_medium","utm_campaign","utm_content"], utm = {};
try { var prev = JSON.parse(sessionStorage.getItem("lk_utm") || "null"); } catch(e){ prev = null; }
var hayUtm = UTM.some(function(k){ return params.get(k); });
UTM.forEach(function(k){ utm[k] = ((hayUtm ? params.get(k) : prev && prev[k]) || "").trim().slice(0,100); });
try { sessionStorage.setItem("lk_utm", JSON.stringify(utm)); } catch(e){}

/* ---------- cuenta regresiva a las 3 noches ---------- */
var NOCHES = D.noches.map(function(n){ return {ini: Date.parse(n.inicio), dia: n.dia}; });
var DUR = D.duracionMin * 60000, desfase = 0, sim = params.get("ahora");
if (sim && !isNaN(Date.parse(sim))) desfase = Date.parse(sim) - Date.now(); // ?ahora=2026-12-16T01:30:00Z para probar
function ahora(){ return Date.now() + desfase; }
function dos(n){ return (n<10?"0":"")+n; }
function estado(){
  var t = ahora();
  for (var i = 0; i < NOCHES.length; i++){
    var n = NOCHES[i];
    if (t < n.ini) return {tipo:"antes", i:i, falta:n.ini - t};
    if (t < n.ini + DUR) return {tipo:"vivo", i:i};
  }
  return {tipo:"paso"};
}
var previo = "";
function pintar(){
  var e = estado(), clave = e.tipo + e.i;
  if (e.tipo === "antes"){
    var s = Math.floor(e.falta/1000), v = {d: Math.floor(s/86400), h: Math.floor(s%86400/3600), m: Math.floor(s%3600/60), s: s%60};
    $$("[data-u]").forEach(function(el){ el.textContent = dos(v[el.getAttribute("data-u")]); });
  }
  if (clave === previo) return;
  previo = clave;
  $$("[data-cd]").forEach(function(el){ el.classList.toggle("sin-cd", e.tipo !== "antes"); });
  $$("[data-cd-kicker]").forEach(function(k){ k.textContent = e.tipo === "antes" && e.i > 0 ? "la noche " + (e.i+1) + " empieza en" : "empieza en"; });
  var html = "";
  if (e.tipo === "antes" && e.i > 0) html = "<strong>la noche " + e.i + " ya pasó</strong> · todavía llegas a las siguientes";
  if (e.tipo === "vivo") html = "<strong>en vivo ahora · noche " + (e.i+1) + "</strong> · si te registraste, el link está en el grupo y en tu correo";
  if (e.tipo === "paso") html = "<strong>ya pasó</strong> · quienes se registraron reciben la repetición por correo";
  $$("[data-cd-estado]").forEach(function(m){ m.innerHTML = html; });
}
pintar(); setInterval(pintar, 1000);
try {
  var zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zona && zona !== "America/Lima" && zona !== "America/Bogota" && zona !== "America/Guayaquil"){
    $("#hora-local").textContent = "en tu hora (" + zona.replace(/_/g," ") + "): " +
      new Intl.DateTimeFormat("es", {hour:"numeric", minute:"2-digit"}).format(new Date(NOCHES[0].ini));
  }
} catch(e){}

/* ---------- barra superior y barra fija del celular ---------- */
var barra = $("#barra"), bm = $("#barra-movil"), hero = $("#inicio"), reg = $("#registro");
function alScroll(){ barra.classList.toggle("solida", window.scrollY > 40); }
window.addEventListener("scroll", alScroll, {passive:true}); alScroll();
if ("IntersectionObserver" in window){
  var hv = true, rv = false, pbm = function(){ bm.classList.toggle("ver", !hv && !rv); };
  new IntersectionObserver(function(es){ hv = es[es.length-1].isIntersecting; pbm(); }).observe(hero);
  new IntersectionObserver(function(es){ rv = es[es.length-1].isIntersecting; pbm(); }, {rootMargin:"0px 0px -30% 0px"}).observe(reg);
}

/* desplazamiento a anclas; al ir al registro, el foco va al primer campo */
document.addEventListener("click", function(e){
  var a = e.target.closest('a[href^="#"]'); if (!a) return;
  var id = a.getAttribute("href").slice(1), dest = id && document.getElementById(id); if (!dest) return;
  e.preventDefault();
  dest.scrollIntoView({behavior: reducido.matches ? "auto" : "smooth", block:"start"});
  history.replaceState(null, "", "#" + id);
  if (id === "registro") setTimeout(function(){ $("#f-nombre").focus({preventScroll:true}); }, reducido.matches ? 0 : 500);
});

/* ---------- membresía: filtros y detalle ---------- */
var rej = $(".rejilla");
if (rej){
  var filtros = $$(".filtros button");
  filtros.forEach(function(f){ f.addEventListener("click", function(){
    filtros.forEach(function(o){ o.setAttribute("aria-pressed", String(o === f)); });
    $$("li", rej).forEach(function(li){ li.hidden = !(f.dataset.g === "todo" || li.dataset.g === f.dataset.g); });
  }); });
  var dlg = $("#detalle"), origen = null;
  rej.addEventListener("click", function(ev){
    var t = ev.target.closest(".tarjeta"); if (!t) return;
    origen = t;
    $("#d-img").src = t.dataset.img; $("#d-img").alt = "portada en pixel art de «" + t.dataset.titulo + "»";
    $("#d-grupo").textContent = t.dataset.grupo; $("#d-titulo").textContent = t.dataset.titulo; $("#d-linea").textContent = t.dataset.linea;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open","");
  });
  $$("[data-cerrar]", dlg).forEach(function(x){ x.addEventListener("click", function(){ dlg.close(); }); });
  dlg.addEventListener("click", function(ev){ if (ev.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function(){ if (origen) origen.focus({preventScroll:true}); });
}

/* ---------- formulario ---------- */
var form = $("#form"), btn = $("#f-enviar"), t0 = Date.now();
var MSG = {
  nombre: "escribe tu nombre para saber cómo decirte",
  correo: "revisa tu correo, parece que le falta algo",
  wa: D.waObligatorio ? "pon tu WhatsApp con el código de tu país, por ejemplo +51 999 999 999" : "ponlo con el código de tu país, por ejemplo +51 999 999 999",
  ocup: "elige la opción que más se parezca a lo que haces",
  m18: "este webinar es solo para mayores de 18"
};
function telLimpio(){ return $("#f-wa").value.replace(/[\s().-]/g,""); }
var reglas = {
  nombre: function(){ var v = $("#f-nombre").value.trim(); return v.length >= 2 && v.length <= 60 && /^[\p{L}][\p{L}\p{M} '’.-]*$/u.test(v); },
  correo: function(){ var v = $("#f-correo").value.trim(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120; },
  wa: function(){
    var v = telLimpio(); if (!v) return !D.waObligatorio;
    var cod = $("#f-pais").value;
    if (v.charAt(0) === "+") return /^\+\d{8,15}$/.test(v) && (v.indexOf("+51") !== 0 || /^\+519\d{8}$/.test(v));
    if (!/^\d+$/.test(v)) return false;
    if (cod === "51") return /^9\d{8}$/.test(v);
    return v.length >= 6 && v.length <= 12;
  },
  ocup: function(){ return !!$("#f-ocup").value; },
  m18: function(){ return $("#f-18").checked; }
};
var campos = {nombre:"#f-nombre", correo:"#f-correo", wa:"#f-wa", ocup:"#f-ocup", m18:"#f-18"};
var tocado = {};
function validar(k, mostrar){
  var ok = reglas[k](), el = $(campos[k]);
  if (mostrar || tocado[k]){ $("#e-" + (k === "m18" ? "18" : k)).textContent = ok ? "" : MSG[k]; el.setAttribute("aria-invalid", String(!ok)); }
  return ok;
}
Object.keys(campos).forEach(function(k){
  var el = $(campos[k]);
  el.addEventListener("input", function(){ if (tocado[k]) validar(k, false); });
  el.addEventListener("change", function(){ tocado[k] = true; validar(k, true); });
  el.addEventListener("blur", function(){ if (el.value) { tocado[k] = true; validar(k, true); } });
});
$("#f-pais").addEventListener("change", function(){ if (telLimpio()) { tocado.wa = true; validar("wa", true); } });
var esp = $("#f-espera");
esp.addEventListener("input", function(){ $("#c-espera").textContent = esp.value.length + " / 280"; });

function e164(){ var v = telLimpio(); if (!v) return ""; if (v.charAt(0) === "+") return v; return "+" + $("#f-pais").value + v.replace(/^0+/,""); }

var enviando = false;
form.addEventListener("submit", function(e){
  e.preventDefault();
  if (enviando) return;
  var malos = Object.keys(campos).filter(function(k){ tocado[k] = true; return !validar(k, true); });
  var res = $("#resumen-err");
  if (malos.length){
    res.hidden = false;
    res.textContent = malos.length === 1 ? "revisa un dato antes de seguir" : "revisa " + malos.length + " datos antes de seguir";
    $(campos[malos[0]]).focus();
    return;
  }
  res.hidden = true;
  var datos = {
    nombre: $("#f-nombre").value.trim(),
    correo: $("#f-correo").value.trim().toLowerCase(),
    whatsapp: e164(),
    ocupacion: $("#f-ocup").value,
    espera: esp.value.trim().slice(0,280),
    mayor18: true,
    marketing: $("#f-mkt").checked,
    web: $("#f-web").value,
    ms: Date.now() - t0,
    utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign, utm_content: utm.utm_content
  };
  enviando = true; btn.setAttribute("aria-busy","true"); btn.disabled = true;
  var intento = 0;
  (function mandar(){
    fetch("/api/registro", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(datos), credentials:"same-origin"})
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {st:r.status, j:j}; }); })
      .then(function(x){
        if (x.st >= 200 && x.st < 300 && x.j.ok){
          try { sessionStorage.setItem("lk_nombre", datos.nombre.split(/\s+/)[0]); } catch(e){}
          location.assign("/gracias/");
          return;
        }
        if ((x.st >= 500 || x.st === 429) && intento < 2){ intento++; return setTimeout(mandar, 1200 * intento); }
        fallo(x.j && x.j.error ? x.j.error : "no pudimos registrarte. intenta de nuevo en un momento");
      })
      .catch(function(){ if (intento < 2){ intento++; return setTimeout(mandar, 1200 * intento); } fallo("parece que se cortó la conexión. revisa tu internet e intenta de nuevo"); });
  })();
  function fallo(t){ enviando = false; btn.removeAttribute("aria-busy"); btn.disabled = false; res.hidden = false; res.textContent = t; res.focus(); }
});
})();
