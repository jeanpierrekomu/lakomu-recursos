/* Landing del webinar · cuenta regresiva, barra del celular, formulario, UTM. Sin dependencias. */
(function(){
"use strict";
var D = JSON.parse(document.getElementById("datos").textContent);
var $ = function(s,c){ return (c||document).querySelector(s); }, $$ = function(s,c){ return Array.prototype.slice.call((c||document).querySelectorAll(s)); };
var params = new URLSearchParams(location.search);
var reducido = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- siempre abre arriba ---------- */
/* si la persona ya había entrado y bajado, el navegador (y el de Instagram o WhatsApp) le devuelve la página donde la dejó:
   quien toca el link de nuevo caía en la última sección. un link con # (por ejemplo #registro) sí va a su sección */
try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch(e){}
function arriba(){ if (!location.hash) window.scrollTo(0, 0); }
arriba();
window.addEventListener("pageshow", function(e){ if (!e.persisted) arriba(); }); /* volver con «atrás» (página guardada tal cual) no se toca */

/* ---------- UTM: se guardan al entrar (sobreviven si la persona navega dentro del sitio) ---------- */
var UTM = ["utm_source","utm_medium","utm_campaign","utm_content"], utm = {};
try { var prev = JSON.parse(sessionStorage.getItem("lk_utm") || "null"); } catch(e){ prev = null; }
var llegan = {};
try { params.forEach(function(v, k){ var kk = k.toLowerCase(); if (UTM.indexOf(kk) !== -1 && v && !llegan[kk]) llegan[kk] = v; }); } catch(e){} /* UTM_SOURCE o utm_source valen igual */
var hayUtm = UTM.some(function(k){ return llegan[k]; });
UTM.forEach(function(k){ utm[k] = ((hayUtm ? llegan[k] : prev && prev[k]) || "").trim().slice(0,100); });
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
  /* franja de arriba: «hoy», «mañana» o el día de la próxima noche (cambia a medianoche, por eso va antes del corte) */
  var cuandoTxt = "";
  if (e.tipo === "vivo") cuandoTxt = "en vivo ahora";
  else if (e.tipo === "antes"){
    var hoyA = new Date(ahora() + D.desfaseMs).toISOString().slice(0,10), faltanD = Math.round((Date.parse(D.noches[e.i].fecha) - Date.parse(hoyA)) / 86400000);
    cuandoTxt = (faltanD <= 0 ? "hoy" : faltanD === 1 ? "mañana" : "el " + D.noches[e.i].dia) + ", " + D.horaTexto;
  }
  /* con los cupos de La Komu en la portada, la franja ya no habla del bootcamp (ver ofPintar) */
  if (!ofOn) $$("[data-aviso-cuando]").forEach(function(a){ if (a.textContent !== cuandoTxt) a.textContent = cuandoTxt; });
  /* mientras una noche está en vivo la franja no repite «en vivo» («Bootcamp gratuito en vivo · en vivo ahora») */
  if (!ofOn) $$("[data-aviso] > b").forEach(function(t){
    if (!t.dataset.txt) t.dataset.txt = t.textContent;
    var txt = e.tipo === "vivo" ? t.dataset.txt.replace(/\s+en vivo$/i, "") : t.dataset.txt;
    if (t.textContent !== txt) t.textContent = txt;
  });
  if (clave === previo) return;
  previo = clave;
  if (!ofOn) $$("[data-aviso]").forEach(function(a){ a.hidden = e.tipo === "paso"; });
  if (typeof calAlDia === "function") calAlDia();
  $$("[data-cd]").forEach(function(el){ el.classList.toggle("sin-cd", e.tipo !== "antes"); });
  $$("[data-cd-kicker]").forEach(function(k){ k.textContent = e.tipo === "antes" && e.i > 0 ? "La noche " + (e.i+1) + " empieza en" : "Empieza en"; });
  var html = "";
  if (e.tipo === "antes" && e.i > 0) html = "<strong>La noche " + e.i + " ya pasó</strong> · " + (ahora() >= CIERRE ? "si te registraste, el link de la siguiente está en tu grupo y en tu correo" : "todavía llegas a las siguientes");
  if (e.tipo === "vivo") html = "<strong>en vivo ahora · noche " + (e.i+1) + "</strong> · si te registraste, el link está en el grupo y en tu correo";
  if (e.tipo === "paso") html = "<strong>ya pasó</strong> · fue en vivo, sin repetición pública";
  $$("[data-cd-estado]").forEach(function(m){ m.innerHTML = html; });
}
/* ---------- cupos cerrados (reunión 9-dic): al empezar la noche 1 la página queda en pie, pero ya no registra ---------- */
var CIERRE = D.cierre ? Date.parse(D.cierre) : NaN, cerrado = false;
function cerrar(){
  if (cerrado || !(ahora() >= CIERRE)) return;
  cerrado = true;
  if (LL){ modoLlamada(); ofPedir(); setInterval(ofPedir, 60000); return; }
  document.documentElement.classList.add("cerrado");
  /* los botones siguen llevando a #registro, donde se explica que ya cerró (el onboarding ya no se abre) */
  $$('a.btn[href="#registro"]').forEach(function(a){ a.textContent = D.cerradoTexto; });
  $$(".cupos").forEach(function(c){ c.textContent = D.cerradoTexto; });
  $$("[data-aviso-cupos]").forEach(function(c){ c.hidden = true; });
  var ab = $(".abrir-onb"); if (ab){ ab.textContent = D.cerradoTexto; ab.disabled = true; }
  var intro = $(".reg-intro");
  if (intro && D.cerradoDetalle){ var p = document.createElement("p"); p.className = "cerrado-detalle"; p.textContent = D.cerradoDetalle; intro.appendChild(p); }
  var rf = $(".reg-form"); if (rf) rf.hidden = true;
  if (window.__lkOnb && window.__lkOnb.open) window.__lkOnb.close();
  ofPedir(); setInterval(ofPedir, 60000);
}
/* ---------- «agenda tu llamada 1 a 1» (18-dic, Rodrigo) ----------
   cerrado el registro al bootcamp, el mismo formulario sigue abierto para dejar los datos y pedir la llamada. cambian los textos
   (los del bootcamp ya no aplican), no hay grupo ni kasa que descubrir y al terminar va a /llamada/ */
var LL = D.llamada || null, llamada = false;
function pon(sel, txt){ if (!txt) return; $$(sel).forEach(function(el){ el.textContent = txt; }); }
function modoLlamada(){
  llamada = true;
  document.documentElement.classList.add("llamada");
  $$('a.btn[href="#registro"]').forEach(function(a){ a.textContent = a.classList.contains("chico") || a.closest(".barra-movil") ? LL.botonCorto : LL.boton; });
  $$(".cupos").forEach(function(c){ c.hidden = true; });
  $$("[data-aviso-cupos]").forEach(function(c){ c.hidden = true; });
  pon(".reg-intro .ceja", LL.ceja); pon("#h-reg", LL.titulo); pon(".reg-intro .bajada", LL.bajada); pon(".reg-intro .mini", LL.mini);
  pon(".abrir-onb", LL.abrir); pon("#onb-titulo", LL.tituloForm); pon("#p-correo", LL.preguntaCorreo); pon("#aviso-texto", LL.avisoCorto); pon("#a-correo", LL.ayudaCorreo); pon("#a-wa", LL.ayudaWhatsapp);
  pon("#f-felic", LL.felicitaciones); pon('label[for="f-espera"]', LL.pregunta); pon("#f-enviar .solo-pasos", LL.botonFinal); pon("#f-enviar .sin-pasos", LL.botonFinal);
  /* el video de «descubre tu kasa» y la pantalla de Pablo analizando son del bootcamp */
  $$(".kasa-elegida").forEach(function(k){ k.parentNode.removeChild(k); });
  var an = $("#analiza"); if (an) an.parentNode.removeChild(an);
  var bm = $("#barra-movil small"); if (bm && LL.barra) bm.textContent = LL.barra;
  /* la portada deja de hablar de las fechas del bootcamp (con la oferta abierta, ofPintar pone encima los cupos) */
  pon(".hero .ceja", LL.ceja); $$(".hero .cuando").forEach(function(c){ c.textContent = ""; });
  /* en la portada: el botón principal pide la llamada y el enlace de al lado lleva a la oferta (si está abierta lo ajusta ofPintar) */
  /* 18-dic (audio de Rodrigo, 1:29 p. m.): la página deja de anunciar el bootcamp como algo por venir. se esconden «qué aprenderás», la fecha
     con su contador, «para las 3 noches necesitas» y las preguntas del bootcamp (landing.css › .llamada); salen «así es tu llamada» y sus preguntas */
  if (LL.tituloPagina) document.title = LL.tituloPagina;
  var como = $("#como");
  if (como){
    como.hidden = false;
    $$('a[href="#webinar"]').forEach(function(a){ a.href = "#como"; a.textContent = LL.nav || a.textContent; });
  }
  $$("#dolor .ceja").forEach(function(c){ c.hidden = true; });
  if (LL.dolorPuente) $$("#dolor .d-puente").forEach(function(d){ d.textContent = LL.dolorPuente; });
  var hayFaq = $$("#preguntas details[data-llamada]");
  if (hayFaq.length){
    hayFaq.forEach(function(d){ d.hidden = false; });
    $$("#preguntas details[data-bootcamp]").forEach(function(d){ d.hidden = true; d.open = false; });
    pon("#h-faq", LL.preguntasTitulo);
  }
}
/* ---------- cupos de La Komu en la portada (18-dic, Rodrigo) ----------
   el bootcamp ya pasó y el registro cerró: mientras la oferta siga abierta, arriba van los cupos que quedan (los de /unete/) y los
   botones llevan a /unete/. si la oferta no está abierta o /api/oferta no responde, la página se queda en «cupos cerrados» */
var OF = D.oferta || null, ofOn = false, ofCaja = null;
/* «6 de 30 cupos disponibles» (18-dic, audio de Rodrigo): una barra de un tramo por cupo y la cuenta debajo, pegada al botón */
function medHacer(el, total){
  el.className = "medidor"; el.hidden = false;
  el.innerHTML = '<div class="med-barra" role="img"></div><p class="med-t"></p><p class="med-d"></p>';
  for (var i = 0; i < total; i++) $(".med-barra", el).appendChild(document.createElement("i"));
  if (OF.medidorDetalle) $(".med-d", el).textContent = OF.medidorDetalle; else $(".med-d", el).hidden = true;
}
function medPintar(el, quedan, total){
  var bl = $(".med-barra", el).children, i, t = $(".med-t", el);
  for (i = 0; i < bl.length; i++) bl[i].className = i < total - quedan ? "t" : "";
  $(".med-barra", el).setAttribute("aria-label", quedan + " de " + total + " cupos disponibles");
  var frase = quedan === 0 ? (OF.llenos || OF.avisoLlenos) : (quedan === 1 && OF.medidor1 ? OF.medidor1 : OF.medidor), corte = frase.indexOf("{n} de {t}");
  t.textContent = "";
  if (quedan > 0 && corte >= 0){
    /* «6 de 30» va destacado; el resto de la frase, normal */
    t.appendChild(document.createTextNode(frase.slice(0, corte)));
    var b = document.createElement("b"); b.textContent = quedan; t.appendChild(b);
    var de = document.createElement("span"); de.textContent = " de " + total; t.appendChild(de);
    t.appendChild(document.createTextNode(frase.slice(corte + 10)));
  } else t.textContent = frase.replace("{n}", quedan).replace("{t}", total);
  el.classList.toggle("pocos", quedan > 0 && quedan <= 10);
  el.classList.toggle("llenos", quedan === 0);
}
function ofPedir(){
  if (!OF || !cerrado || !window.fetch) return;
  fetch("/api/oferta", { headers: { accept: "application/json" } }).then(function(r){ return r.json(); })
    .then(function(d){ if (d && d.ok && d.estado === "abierta" && d.cupos > 0) ofPintar(d); }).catch(function(){});
}
function ofPintar(d){
  var total = Math.floor(d.cupos), quedan = Math.max(0, Math.min(total, Math.floor(d.quedan))), tomados = total - quedan, i;
  if (!ofOn){
    ofOn = true;
    document.documentElement.classList.add("con-oferta");
    /* el medidor va justo debajo del botón de la portada, y otro igual debajo del botón de «así es tu llamada» */
    ofCaja = document.createElement("div"); ofCaja.id = "hero-of"; ofCaja.setAttribute("data-medidor", "");
    var acc = $(".hero .acc"); if (acc) acc.parentNode.insertBefore(ofCaja, acc.nextSibling);
    $$("[data-medidor]").forEach(function(m){ medHacer(m, total); });
    var ceja = $(".hero .ceja"); if (ceja && OF.ceja) ceja.textContent = OF.ceja;
    /* la nota de cuándo cierra ya va dentro del medidor: no se repite debajo */
    var cu = $(".hero .cuando"); if (cu) cu.textContent = OF.medidorDetalle ? "" : OF.nota || "";
    if (llamada){ var en = $(".hero .acc .enl"); if (en){ en.href = OF.url; en.textContent = LL.oferta || OF.boton; en.setAttribute("data-cta", "hero-oferta"); } }
    else $$('a.btn[href="#registro"]').forEach(function(a){ a.href = OF.url; a.textContent = OF.boton; });
    $$("[data-aviso]").forEach(function(a){ a.href = OF.url; });
    $$("[data-aviso-cuando]").forEach(function(a){ a.textContent = OF.avisoCuando; a.hidden = !OF.avisoCuando; });
  }
  $$("[data-medidor]").forEach(function(m){ medPintar(m, quedan, total); });
  var av = quedan > 1 ? OF.aviso.replace("{n}", quedan) : quedan === 1 ? OF.aviso1 : OF.avisoLlenos;
  $$("[data-aviso]").forEach(function(a){ var b = $("b", a); if (b && av){ b.textContent = av; a.hidden = false; } });
  var bm = $("#barra-movil small");
  if (bm){ bm.textContent = ""; bm.appendChild(document.createTextNode(llamada && LL.barra ? LL.barra : OF.barra)); bm.appendChild(document.createElement("br")); bm.appendChild(document.createTextNode(quedan > 1 ? (OF.barraCupos ? OF.barraCupos.replace("{n}", quedan).replace("{t}", total) : "Quedan " + quedan + " cupos") : quedan === 1 ? "Queda 1 cupo" : "Últimos cupos")); }
}
/* ---------- etapas (15-dic): después de cada noche la portada invita a la siguiente ---------- */
var ETAPAS = (D.etapas || []).map(function(e){ return {t: Date.parse(e.desde), e: e}; }).filter(function(x){ return !isNaN(x.t); });
var etapaHecha = -1;
function conOro(el, txt){
  el.textContent = "";
  var i = txt.toLowerCase().indexOf("camino al millón");
  if (i < 0){ el.textContent = txt; return; }
  el.appendChild(document.createTextNode(txt.slice(0, i)));
  var s = document.createElement("span"); s.className = "oro"; s.textContent = txt.slice(i, i + 16); el.appendChild(s);
  el.appendChild(document.createTextNode(txt.slice(i + 16)));
}
function etapa(){
  if (cerrado) return;
  var t = ahora(), k = -1;
  for (var i = 0; i < ETAPAS.length; i++) if (t >= ETAPAS[i].t) k = i;
  if (k === etapaHecha || k < 0) return;
  etapaHecha = k;
  var e = ETAPAS[k].e;
  var h = $("#h-hero"); if (h && e.titular) conOro(h, e.titular);
  var b = $(".bajada"); if (b && e.bajada) b.textContent = e.bajada;
  var r = $("#h-reg"); if (r && e.registroTitular) conOro(r, e.registroTitular);
  /* los botones chicos (cabecera y barra del celular) se quedan con su texto corto: el largo no entra a 320 px */
  if (e.cta) $$('a.btn[href="#registro"]').forEach(function(a){ if (!a.classList.contains("chico") && !a.closest(".barra-movil")) a.textContent = e.cta; });
}
pintar(); cerrar(); etapa(); setInterval(function(){ pintar(); cerrar(); etapa(); }, 1000);
try {
  var zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zona && zona !== "America/Lima" && zona !== "America/Bogota" && zona !== "America/Guayaquil"){
    $("#hora-local").textContent = "En tu hora (" + zona.replace(/_/g," ") + "): " +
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

/* ---------- aparecer al hacer scroll (sin animación si la persona la pidió reducida) ---------- */
if ("IntersectionObserver" in window && !reducido.matches){
  document.documentElement.classList.add("anima");
  var io = new IntersectionObserver(function(es){ es.forEach(function(en){ if (en.isIntersecting){ en.target.classList.add("visto"); io.unobserve(en.target); } }); }, {rootMargin:"0px 0px -8% 0px"});
  $$(".revela").forEach(function(el){ io.observe(el); });
}

/* ---------- calendario de las 3 noches ---------- */
var cal = $(".cal");
if (cal){
  var selNoche = function(i){
    $$("[data-noche]", cal).forEach(function(b){ b.setAttribute("aria-pressed", String(+b.dataset.noche === i)); });
    $$(".cal-noche", cal).forEach(function(pn){ pn.hidden = +pn.dataset.panel !== i; });
  };
  cal.addEventListener("click", function(e){ var b = e.target.closest("[data-noche]"); if (b) selNoche(+b.dataset.noche); });
  var hoy = new Date(ahora() + D.desfaseMs).toISOString().slice(0,10);
  var celdaHoy = $('[data-f="' + hoy + '"]', cal); if (celdaHoy) celdaHoy.classList.add("hoy");
  var textoFalta = function(i){
    var t = ahora(), n = NOCHES[i];
    if (t >= n.ini + DUR) return i < NOCHES.length - 1 && !(t >= CIERRE) ? "Ya pasó · únete a la próxima noche" : "Ya pasó · fue en vivo, sin repetición pública";
    if (t >= n.ini) return "En vivo ahora";
    var dias = Math.round((Date.parse(D.noches[i].fecha) - Date.parse(hoy)) / 86400000);
    if (dias <= 0) return "Es hoy, a las " + D.horaTexto;
    if (dias === 1) return "Es mañana";
    return "Faltan " + dias + " días";
  };
  var calAlDia = function(){
    $$("[data-falta]", cal).forEach(function(el){ el.textContent = textoFalta(+el.dataset.falta); });
    /* la noche que ya pasó queda marcada en la semana */
    $$("[data-noche]", cal).forEach(function(b){
      var i = +b.dataset.noche, ya = ahora() >= NOCHES[i].ini + DUR, s = $("small", b);
      b.classList.toggle("c-paso", ya);
      if (s) s.textContent = ya ? "Ya pasó" : "Noche " + (i + 1);
    });
  };
  calAlDia();
  var e0 = estado(); selNoche(e0.tipo === "paso" ? 0 : e0.i);
}

/* ---------- galería: cada foto cuenta qué pasó ---------- */
var hd = $("#historias-datos"), dh = $("#historia");
if (hd && dh){
  var H = JSON.parse(hd.textContent), seq = [], pos = 0, hOrigen = null;
  H.forEach(function(h, hi){ h.fotos.forEach(function(f){ seq.push({h: hi, f: f}); }); });
  var pintarH = function(){
    var x = seq[pos], h = H[x.h], img = $("#hi-img");
    img.src = x.f.src; img.alt = x.f.alt; img.width = x.f.w; img.height = x.f.h;
    $("#hi-cuenta").textContent = (pos + 1) + " / " + seq.length;
    $("#hi-titulo").textContent = h.titulo; $("#hi-texto").textContent = h.texto;
    var fl = $("#hi-falta"); fl.hidden = !h.falta; fl.textContent = h.falta ? "Vista de revisión · falta contar: " + h.falta : "";
    $$(".hi-flecha", dh).forEach(function(b){ b.hidden = seq.length < 2; });
  };
  var moverH = function(d){ pos = (pos + d + seq.length) % seq.length; pintarH(); };
  document.addEventListener("click", function(e){
    var b = e.target.closest(".foto-abrir"); if (!b) return;
    hOrigen = b; var hi = +b.dataset.h;
    pos = seq.findIndex(function(x){ return x.h === hi; }); pintarH();
    if (typeof dh.showModal === "function") dh.showModal(); else dh.setAttribute("open","");
  });
  $$("[data-paso]", dh).forEach(function(b){ b.addEventListener("click", function(){ moverH(+b.dataset.paso); }); });
  dh.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") moverH(1); if (e.key === "ArrowLeft") moverH(-1); });
  var x0 = null;
  dh.addEventListener("touchstart", function(e){ x0 = e.touches[0].clientX; }, {passive:true});
  dh.addEventListener("touchend", function(e){ if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 45) moverH(dx < 0 ? 1 : -1); });
  $$("[data-cerrar]", dh).forEach(function(b){ b.addEventListener("click", function(){ dh.close(); }); });
  dh.addEventListener("click", function(e){ if (e.target === dh) dh.close(); });
  dh.addEventListener("close", function(){ if (hOrigen) hOrigen.focus({preventScroll:true}); });
}

/* ---------- membresía: lo principal primero, el resto plegado; cada portada se abre ---------- */
var adentro = $("#adentro");
if (adentro){
  var verTodo = $(".ver-todo", adentro), resto = $("#resto-lista");
  if (verTodo) verTodo.addEventListener("click", function(){
    var abrir = verTodo.getAttribute("aria-expanded") !== "true";
    verTodo.setAttribute("aria-expanded", String(abrir)); resto.hidden = !abrir;
    if (abrir){ var p1 = $(".tarjeta", resto); if (p1) p1.focus({preventScroll:true}); }
  });
  var dlg = $("#detalle"), origen = null;
  adentro.addEventListener("click", function(ev){
    var t = ev.target.closest(".tarjeta, .dest"); if (!t) return;
    origen = t;
    $("#d-img").src = t.dataset.img; $("#d-img").alt = "Portada en pixel art de «" + t.dataset.titulo + "»";
    $("#d-grupo").textContent = t.dataset.grupo; $("#d-titulo").textContent = t.dataset.titulo; $("#d-linea").textContent = t.dataset.linea;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open","");
  });
  $$("[data-cerrar]", dlg).forEach(function(x){ x.addEventListener("click", function(){ dlg.close(); }); });
  dlg.addEventListener("click", function(ev){ if (ev.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function(){ if (origen) origen.focus({preventScroll:true}); });
}

/* ---------- registro: onboarding por pasos en una ventana ---------- */
var form = $("#form"), btn = $("#f-enviar"), t0 = Date.now();
var MSG = {
  nombre: "Escribe tu nombre para saber cómo decirte",
  correo: "Revisa tu correo, parece que le falta algo",
  wa: D.waObligatorio ? "Pon tu WhatsApp con el código de tu país, por ejemplo +51 999 999 999" : "Ponlo con el código de tu país, por ejemplo +51 999 999 999",
  ocup: "Elige la opción que más se parezca a lo que haces",
  m18: "Marca la casilla para confirmar que tienes 18 años o más",
  perfil: "Elige una opción para seguir",
  espera: "Cuéntanos en unas palabras qué esperas, para armar el bootcamp pensando en ti"
};
function marcado(n){ var r = form.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ""; }
function telLimpio(){
  var v = $("#f-wa").value.replace(/[\s().-]/g,"");
  /* «51987654321» (con el 51 pegado, sin +) en Perú: se le quita el 51 en vez de dar error */
  if (v.charAt(0) !== "+" && $("#f-pais").value === "51" && /^519\d{8}$/.test(v)) v = v.slice(2);
  return v;
}
var reglas = {
  nombre: function(){ var v = $("#f-nombre").value.trim(); return v.length >= 2 && v.length <= 60 && /^[\p{L}][\p{L}\p{M} '’.-]*$/u.test(v); },
  /* la misma regla que el servidor (CORREO en server/validar.mjs): si no, «josé@gmail.com» o «juan@gmail.com.» pasaban acá y el
     servidor los rechazaba recién después de las preguntas, con un aviso que no decía qué dato corregir */
  correo: function(){ var v = $("#f-correo").value.trim().toLowerCase(); return /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+(xn--[a-z0-9-]{2,}|[a-z]{2,})$/.test(v) && v.length <= 120 && v.indexOf("@") <= 64; },
  wa: function(){
    var v = telLimpio(); if (!v) return !D.waObligatorio;
    var cod = $("#f-pais").value;
    if (v.charAt(0) === "+") return /^\+\d{8,15}$/.test(v) && (v.indexOf("+51") !== 0 || /^\+519\d{8}$/.test(v));
    if (!/^\d+$/.test(v)) return false;
    if (cod === "51") return /^9\d{8}$/.test(v);
    return v.length >= 6 && v.length <= 12;
  },
  ocup: function(){ return !!marcado("ocupacion"); },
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
  el.addEventListener("blur", function(){ if (el.value && el.type !== "radio") { tocado[k] = true; validar(k, true); } });
});
form.addEventListener("change", function(e){ if (e.target.name === "ocupacion"){ tocado.ocup = true; validar("ocup", true); } });
$("#f-pais").addEventListener("change", function(){ if (telLimpio()) { tocado.wa = true; validar("wa", true); } });
var esp = $("#f-espera");
/* 11-dic (Rodrigo): la pregunta abierta del final ya no se puede saltar */
function esperaOk(mostrar){ var ok = esp.value.trim().length >= 3; if (mostrar || esp.getAttribute("aria-invalid") === "true"){ $("#e-espera").textContent = ok ? "" : MSG.espera; esp.setAttribute("aria-invalid", String(!ok)); } return ok; }
esp.addEventListener("input", function(){ $("#c-espera").textContent = esp.value.length + " / 280"; esperaOk(false); });
function e164(){ var v = telLimpio(); if (!v) return ""; if (v.charAt(0) === "+") return v; return "+" + $("#f-pais").value + v.replace(/^0+/,""); }

/* pasos: el formulario se muda a una ventana y se responde de a una pregunta */
var TODOS = $$(".paso-f", form), actual = 0, onb = null, sig = $("#onb-sig");
var CAMPOS_PASO = {nombre:["nombre"], correo:["correo"], whatsapp:["wa","m18"], ocupacion:["ocup"], final:[]};
var leadEnviado = false;
var registrado = false, terminado = false, analizando = false, huellaReg = "", ultimo = {kasa:"", grupo:-1};
/* ramas: una pregunta con data-si solo aparece si lo contestado antes coincide */
function respuesta(campo){ return campo === "ocupacion" ? marcado("ocupacion") : marcado("p_" + campo); }
function toca(p){
  if (!p.dataset.si) return true;
  var si = JSON.parse(p.dataset.si);
  return Object.keys(si).every(function(c){ return si[c].indexOf(respuesta(c)) !== -1; });
}
function activos(){ return TODOS.filter(toca); }
/* contador fijo (ronda 2): el total es el camino más largo; si una rama es más corta, se salta el número que falta */
function campoRama(p){ return p.dataset.si ? Object.keys(JSON.parse(p.dataset.si))[0] : ""; }
var RAMAS = {};
TODOS.forEach(function(p){
  var c = campoRama(p); if (!c) return;
  var si = JSON.parse(p.dataset.si)[c];
  RAMAS[c] = RAMAS[c] || {};
  si.forEach(function(v){ RAMAS[c][v] = (RAMAS[c][v] || 0) + 1; });
});
function maxRama(c){ var m = 0; for (var v in RAMAS[c]) m = Math.max(m, RAMAS[c][v]); return m; }
var TOTAL = TODOS.filter(function(p){ return !p.dataset.si; }).length + Object.keys(RAMAS).reduce(function(t, c){ return t + maxRama(c); }, 0);
function numeros(lista){
  var n = 0, out = [];
  lista.forEach(function(p, k){
    n++; out.push(n);
    var c = campoRama(p) || (RAMAS[p.dataset.paso] ? p.dataset.paso : "");
    var sig = lista[k + 1];
    if (c && !(sig && campoRama(sig) === c)){
      var r = respuesta(c);
      if (r) n += maxRama(c) - (RAMAS[c][r] || 0);
    }
  });
  return out;
}
var PASOS = activos();
function pasoDe(k){ var el = $(campos[k]); return activos().indexOf(el.closest(".paso-f")); }
function mostrar(i){
  PASOS = activos();
  actual = Math.max(0, Math.min(i, PASOS.length - 1));
  i = actual;
  TODOS.forEach(function(p){ p.hidden = p !== PASOS[i]; });
  var ultimo = i === PASOS.length - 1;
  if (!ultimo) $$(".kv video", form).forEach(function(vd){ try { vd.pause(); } catch(e){} });
  sig.hidden = ultimo; btn.hidden = !ultimo;
  $("#onb-atras").disabled = i === 0;
  /* reunión 9-dic: las primeras preguntas avanzan rápido y luego más despacio */
  var x = Math.min(numeros(PASOS)[i], TOTAL) / TOTAL;
  $("#onb-barra").style.width = Math.round(Math.pow(x, 0.55) * 100) + "%";
  $(".onb-prog").classList.toggle("lleno", i === PASOS.length - 1);
  var num = numeros(PASOS)[i];
  if (i === PASOS.length - 1) num = TOTAL;
  $("#onb-n").textContent = Math.min(num, TOTAL) + " de " + TOTAL;
  var p = PASOS[i];
  var nom = $("#f-nombre").value.trim().split(/\s+/)[0];
  $$("[data-hola]", form).forEach(function(h){ h.textContent = nom ? "Un gusto, " + nom + ". " : ""; });
  if (analizando) p.hidden = true; /* si cerró y reabrió mientras Pablo analiza, sigue la pantalla de Pablo */
  /* en el último paso el foco va al botón: si cae en la respuesta abierta, el teclado del celular se abre solo y tapa el video y el botón */
  var foco = p.dataset.paso === "final" ? btn : p.querySelector("input:checked") || p.querySelector("input:not([type=hidden]), textarea, select");
  if (foco && onb && onb.open) setTimeout(function(){ foco.focus({preventScroll:true}); }, 30);
}
function perfil(){
  var o = {};
  activos().forEach(function(p){ if (p.dataset.paso in CAMPOS_PASO) return; var v = marcado("p_" + p.dataset.paso); if (v) o[p.dataset.paso] = v; });
  return o;
}
/* ronda 3: ya no se puede saltar. cada pregunta del perfil pide una opción */
function perfilOk(p, mostrarErr){
  if (!p.hasAttribute("data-perfil")) return true;
  var ok = !!p.querySelector("input:checked"), e = $("#e-p-" + p.dataset.paso);
  if (mostrarErr && e) e.textContent = ok ? "" : MSG.perfil;
  return ok;
}
form.addEventListener("change", function(e){ var p = e.target.closest("[data-perfil]"); if (p) perfilOk(p, true); });
function seguir(){
  if (sig.getAttribute("aria-busy") === "true") return;
  var p = PASOS[actual], ks = CAMPOS_PASO[p.dataset.paso] || [];
  var malos = ks.filter(function(k){ tocado[k] = true; return !validar(k, true); });
  if (malos.length){ $(campos[malos[0]]).focus(); return; }
  if (!perfilOk(p, true)){ var r0 = p.querySelector("input"); if (r0) r0.focus(); return; }
  if (actual >= PASOS.length - 1) return;
  if (p.dataset.paso === "whatsapp" && !leadEnviado && !llamada){
    leadEnviado = true;
    var dl = datosForm();
    try { fetch("/api/lead", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({nombre: dl.nombre, correo: dl.correo, whatsapp: dl.whatsapp, mayor18: true, web: dl.web, ms: dl.ms, utm_source: dl.utm_source, utm_medium: dl.utm_medium, utm_campaign: dl.utm_campaign, utm_content: dl.utm_content}), credentials:"same-origin", keepalive:true}).catch(function(){}); } catch(e){}
  }
  /* al pasar al último paso se registra de verdad: ahí ya dice «ya estás registrado» */
  if (PASOS[actual + 1].dataset.paso === "final" && !registrado){
    sig.setAttribute("aria-busy","true"); sig.disabled = true; sig.textContent = llamada && LL.enviando ? LL.enviando : "Registrando…";
    var an = $("#analiza"), t0a = Date.now(), msA = an ? Number(an.dataset.ms) || 3600 : 0;
    analizando = true; $("#onb-atras").disabled = true;
    if (an){
      p.hidden = true; an.hidden = false; $(".onb-pie").hidden = true;
      cargaEscena();
      var lis = $$("li", an);
      lis.forEach(function(li, j){ li.classList.remove("ok"); setTimeout(function(){ li.classList.add("ok"); }, (j + 1) * msA / (lis.length + 1)); });
      /* barra de carga de videojuego: se llena por bloques hasta el 100 % */
      var bloques = $$(".a-bloques i", an), pct = $(".a-pct", an);
      var pinta = function(){ var x = Math.min(100, Math.round((Date.now() - t0a) / msA * 100)), n = Math.floor(x / 100 * bloques.length);
        bloques.forEach(function(b, j){ b.classList.toggle("ok", j < n); }); if (pct) pct.textContent = x + "%"; return x; };
      pinta(); var ivA = setInterval(function(){ if (pinta() >= 100 || an.hidden) clearInterval(ivA); }, 90);
    }
    enviar(false, function(ok, err){
      var espera = Math.max(0, msA - (Date.now() - t0a));
      setTimeout(function(){
      if (an){ an.hidden = true; $(".onb-pie").hidden = false; }
      sig.removeAttribute("aria-busy"); sig.disabled = false; sig.textContent = "Seguir"; analizando = false; $("#onb-atras").disabled = false;
      if (!ok){ p.hidden = false; var res = $("#resumen-err"); res.hidden = false; res.textContent = err; res.focus(); return; }
      $("#resumen-err").hidden = true;
      registrado = true; huellaReg = huella();
      marcarRegistroAds();
      var nom = $("#f-nombre").value.trim().split(/\s+/)[0];
      var fe = $("#f-felic"); fe.dataset.base = fe.dataset.base || fe.textContent;
      fe.textContent = (nom ? nom + ", " : "") + fe.dataset.base;
      mostrar(actual + 1);
      }, ok ? espera : 0);
    });
    return;
  }
  mostrar(actual + 1);
}
/* la escena pixel art de «Pablo analiza» se baja recién cuando se abre el registro (no pesa en la primera carga) */
function cargaEscena(){ $$("#analiza img[data-src]").forEach(function(im){ im.src = im.getAttribute("data-src"); im.removeAttribute("data-src"); }); }
function abrirOnb(){
  if (!onb || (cerrado && !llamada)) return false;
  cargaEscena();
  if (!onb.open){ if (typeof onb.showModal === "function") onb.showModal(); else onb.setAttribute("open",""); }
  mostrar(actual);
  return true;
}
if (typeof HTMLDialogElement === "function"){
  onb = document.createElement("dialog");
  window.__lkOnb = onb;
  onb.className = "onb"; onb.id = "onb"; onb.setAttribute("aria-labelledby", "onb-titulo");
  document.body.appendChild(onb); onb.appendChild(form);
  form.classList.add("modo-pasos");
  $(".reg-form").hidden = true; $(".tarj").classList.add("solo");
  var ab = $(".abrir-onb"); ab.hidden = false; ab.addEventListener("click", abrirOnb);
  sig.addEventListener("click", seguir);
  $("#onb-atras").addEventListener("click", function(){ if (actual > 0 && !analizando) mostrar(actual - 1); });
  $("#onb-cerrar").addEventListener("click", function(){ onb.close(); });
  /* si ya quedó registrado y cierra la ventana, igual lo llevamos a gracias para que entre al grupo */
  onb.addEventListener("close", function(){ if (registrado && !terminado){ terminado = true; irAGracias(); } });
  onb.addEventListener("click", function(e){ if (e.target === onb) onb.close(); });
  form.addEventListener("keydown", function(e){
    if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && e.target.type !== "submit" && actual < PASOS.length - 1){ e.preventDefault(); seguir(); }
  });
  /* tocar una opción ya responde: pasa sola a la siguiente pregunta */
  form.addEventListener("click", function(e){
    var r = e.target.closest(".opcion input"); if (!r) return;
    setTimeout(function(){ if (r.checked && PASOS[actual].contains(r)) seguir(); }, 750);
  });
  mostrar(0);
}

/* desplazamiento a anclas; los botones de registro abren el onboarding */
document.addEventListener("click", function(e){
  var a = e.target.closest('a[href^="#"]'); if (!a) return;
  var id = a.getAttribute("href").slice(1), dest = id && document.getElementById(id); if (!dest) return;
  e.preventDefault();
  var abierto = a.closest("dialog[open]"); if (abierto && abierto !== onb) abierto.close();
  if (id === "registro" && abrirOnb()) return;
  dest.scrollIntoView({behavior: reducido.matches ? "auto" : "smooth", block:"start"});
  history.replaceState(null, "", "#" + id);
  if (id === "registro") setTimeout(function(){ $("#f-nombre").focus({preventScroll:true}); }, reducido.matches ? 0 : 500);
});

function datosForm(){
  return {
    nombre: $("#f-nombre").value.trim(),
    correo: $("#f-correo").value.trim().toLowerCase(),
    whatsapp: e164(),
    ocupacion: marcado("ocupacion"),
    perfil: perfil(),
    espera: esp.value.trim().slice(0,280),
    mayor18: true,
    marketing: $("#f-mkt").checked,
    web: $("#f-web").value,
    ms: Date.now() - t0,
    utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign, utm_content: utm.utm_content
  };
}
/* píxel de Meta: el registro cuenta una sola vez, al quedar registrado (Lead y CompleteRegistration, para que los ads elijan cuál optimizar) */
var marcado_ads = false;
function marcarRegistroAds(){
  if (marcado_ads || typeof window.fbq !== "function") return;
  marcado_ads = true;
  var id = "reg-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  try {
    if (llamada){ window.fbq("track", "Lead", {content_name: "llamada 1 a 1"}, {eventID: id + "-l"}); return; }
    window.fbq("track", "Lead", {content_name: "camino al millon"}, {eventID: id + "-l"});
    window.fbq("track", "CompleteRegistration", {content_name: "camino al millon", status: true}, {eventID: id + "-r"});
  } catch(e){}
}
/* POST con tiempo máximo: con señal mala el fetch puede no responder nunca y la pantalla quedaría colgada */
function postJson(url, cuerpo, ms){
  return new Promise(function(ok, mal){
    var ctl = typeof AbortController === "function" ? new AbortController() : null, fin = false;
    var t = setTimeout(function(){ if (fin) return; fin = true; try { if (ctl) ctl.abort(); } catch(e){} mal(new Error("tiempo")); }, ms);
    function cierra(f, v){ if (fin) return; fin = true; clearTimeout(t); f(v); }
    var op = {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(cuerpo), credentials:"same-origin"};
    if (ctl) op.signal = ctl.signal;
    fetch(url, op).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ cierra(ok, {st:r.status, j:j}); }); }, function(e){ cierra(mal, e); });
  });
}
function huella(){ var d = datosForm(); return JSON.stringify([d.nombre, d.correo, d.whatsapp, d.ocupacion, d.perfil]); }
/* gracias recibe la kasa y el grupo también por el # de la dirección: sessionStorage puede estar bloqueado (modo privado, navegadores de apps) */
function irAGracias(){
  if (llamada){ location.assign(LL.url); return; }
  var h = ultimo.kasa ? "#k=" + encodeURIComponent(ultimo.kasa) + (ultimo.grupo >= 0 ? "&g=" + ultimo.grupo : "") : "";
  location.assign("/gracias/" + h);
}
function enviar(conFinal, listo){
  var datos = datosForm();
  if (!conFinal){ datos.espera = ""; datos.marketing = false; }
  var intento = 0, hecho = false;
  function termina(ok, err){ if (hecho) return; hecho = true; listo(ok, err); }
  (function mandar(){
    postJson("/api/registro", datos, 10000).then(function(x){
      if (x.st >= 200 && x.st < 300 && x.j.ok){
        var kc = x.j.kasa || x.j.casa;
        if (kc) ultimo.kasa = kc;
        if (typeof x.j.grupo === "number") ultimo.grupo = x.j.grupo;
        try {
          sessionStorage.setItem("lk_nombre", datos.nombre.split(/\s+/)[0]);
          if (datos.correo) sessionStorage.setItem("lk_correo", String(datos.correo).trim().toLowerCase());
          if (typeof x.j.grupo === "number") sessionStorage.setItem("lk_grupo", String(x.j.grupo));
          if (kc) sessionStorage.setItem("lk_kasa", kc);
        } catch(e){}
        return termina(true);
      }
      if ((x.st >= 500 || x.st === 429) && intento < 2){ intento++; return setTimeout(mandar, 1200 * intento); }
      termina(false, x.j && x.j.error ? x.j.error : "No pudimos registrarte. Intenta de nuevo en un momento");
    }, function(){ if (intento < 2){ intento++; return setTimeout(mandar, 1200 * intento); } termina(false, "Parece que se cortó la conexión. Revisa tu internet e intenta de nuevo"); });
  })();
}

var enviando = false;
form.addEventListener("submit", function(e){
  e.preventDefault();
  if (enviando) return;
  var malos = Object.keys(campos).filter(function(k){ tocado[k] = true; return !validar(k, true); });
  var res = $("#resumen-err");
  if (malos.length){
    if (onb) mostrar(pasoDe(malos[0]));
    res.hidden = false;
    res.textContent = malos.length === 1 ? "Revisa un dato antes de seguir" : "Revisa " + malos.length + " datos antes de seguir";
    $(campos[malos[0]]).focus();
    return;
  }
  if (onb){
    var falta = activos().filter(function(p){ return !perfilOk(p, true); })[0];
    if (falta){ mostrar(activos().indexOf(falta)); return; }
  }
  if (!esperaOk(true)){ esp.focus(); return; }
  res.hidden = true;
  enviando = true; btn.setAttribute("aria-busy","true"); btn.disabled = true;
  /* ya registrado: el último paso solo suma la respuesta abierta y la casilla. si falla, igual sigue a gracias */
  var hayExtra = esp.value.trim() || $("#f-mkt").checked || (registrado && huella() !== huellaReg); /* o si cambió sus respuestas después de registrarse */
  if (registrado && !hayExtra){ terminado = true; irAGracias(); return; }
  enviar(true, function(ok, err){
    if (ok) marcarRegistroAds();
    /* un respiro antes de salir para que el evento del píxel alcance a irse */
    if (ok || registrado){ terminado = true; setTimeout(irAGracias, typeof window.fbq === "function" ? 300 : 0); return; }
    enviando = false; btn.removeAttribute("aria-busy"); btn.disabled = false; res.hidden = false; res.textContent = err; res.focus();
  });
});
/* volver con «atrás» desde gracias (bfcache): el botón no se queda en «un momento…» */
window.addEventListener("pageshow", function(e){
  if (!e.persisted || !enviando) return;
  enviando = false; terminado = false; btn.removeAttribute("aria-busy"); btn.disabled = false;
});
})();

/* 11-dic: el video largo de Rodrigo. Arranca solo y sin sonido cuando se ve (los subtítulos van en el video) y se pausa al salir;
   al tocar «escúchalo con sonido» vuelve al inicio con sonido y controles. Con ahorro de datos o menos movimiento no arranca solo.
   La barra por bloques y el tiempo siguen al video. */
(function(){
  var m = document.querySelector("[data-vsl]"); if (!m) return;
  var v = m.querySelector("video"), b = m.querySelector("[data-vsl-play]");
  var barra = document.querySelector("[data-vsl-barra]"), tiempo = document.querySelector("[data-vsl-tiempo]");
  var quieto = false, sonando = false;
  /* en celular, la versión liviana (540p, ~11 MB en vez de 22): la mayoría llega de los anuncios con datos móviles */
  try { var mv = v.getAttribute("data-movil"); if (mv && matchMedia("(max-width: 760px)").matches) v.src = mv; } catch(e){}
  try { quieto = (navigator.connection && navigator.connection.saveData) || matchMedia("(prefers-reduced-motion: reduce)").matches; } catch(e){}
  function mmss(t){ t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ":" + ("0" + (t % 60)).slice(-2); }
  v.addEventListener("timeupdate", function(){
    if (!v.duration) return;
    if (barra) barra.style.width = (100 * v.currentTime / v.duration).toFixed(2) + "%";
    if (tiempo) tiempo.textContent = mmss(v.currentTime) + " / " + mmss(v.duration);
  });
  v.addEventListener("ended", function(){ if (!sonando) return; sonando = false; m.classList.remove("con-sonido"); v.controls = false; });
  b.addEventListener("click", function(){
    sonando = true; m.classList.add("con-sonido");
    v.muted = false; v.controls = true; v.preload = "auto";
    try { v.currentTime = 0; } catch(e){}
    var p = v.play(); if (p && p.catch) p.catch(function(){});
    try { if (window.fbq) fbq("trackCustom", "VideoRodrigo"); } catch(e){}
  });
  if (!("IntersectionObserver" in window)) return;
  new IntersectionObserver(function(es){
    es.forEach(function(e){
      if (sonando) { if (!e.isIntersecting && !v.paused) v.pause(); return; }
      if (quieto) return; /* con ahorro de datos o menos movimiento no arranca solo, pero sí se pausa al salir si lo puso con sonido */
      /* «metadata» y no «auto»: si la persona sigue de largo, el navegador deja de bajar el video en vez de traérselo entero */
      if (e.isIntersecting) { v.preload = "metadata"; var p = v.play(); if (p && p.catch) p.catch(function(){}); }
      else if (!v.paused) v.pause();
    });
  }, { threshold: .5 }).observe(m);
})();
