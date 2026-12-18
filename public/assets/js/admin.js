/* Panel /admin de La Komu: ordenado como hugorocha.pe/admin. Pide la clave, trae /api/admin/metricas
   por periodo y dibuja cada página. Sin librerías (la CSP no deja scripts de afuera). */
(function(){
"use strict";
var $ = function(s){ return document.querySelector(s); };
var $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]; }); };
/* miles con punto y decimales con coma, como se escribe en La Komu (10.000; 23,4 %) */
var nf = new Intl.NumberFormat("es-AR");
var pct = function(x, dec){ return x == null || !isFinite(x) ? "—" : (x * 100).toLocaleString("es-AR", {maximumFractionDigits: dec == null ? 1 : dec}) + " %"; };
var dCorto = function(d){ return new Date(d + "T12:00:00Z").toLocaleDateString("es-PE", {weekday: "short", day: "numeric", timeZone: "UTC"}); };
var dLargo = function(d){ return new Date(d + "T12:00:00Z").toLocaleDateString("es-PE", {weekday: "short", day: "numeric", month: "short", timeZone: "UTC"}); };
var dNum = function(d){ var p = d.split("-"); return Number(p[2]) + "/" + Number(p[1]); };

var CLAVE = "lk_admin", PER = "lk_admin_periodo";
var token = "", periodo = "todo", vista = "res", metrica = "registros";
try { token = sessionStorage.getItem(CLAVE) || ""; periodo = sessionStorage.getItem(PER) || "todo"; } catch(e){}
var D = null, R = null, G = null, gViejo = false, gCargando = false, gTab = "ok", gVer = 200;
/* CRM: C es el seguimiento guardado en el servidor ({estados, fichas por correo}) */
var C = null, cCargando = false, cViejo = false, cFiltro = "todos", cVer = 200;
/* cYo: el nombre de quien está anotando (se queda en este navegador); cHist: historiales ya leídos */
var YO = "lk_crm_yo", cYo = "", cHist = {}, cNombres = null;
/* la ficha de una persona se abre encima, en una ventana (18-dic, Rodrigo); pfE: el correo de la que está abierta */
var pf = $("#pf"), pfE = "";
try { cYo = localStorage.getItem(YO) || ""; } catch(e){}

var VISTAS = {
  res: ["Resumen", function(){ var a = D && D.avance; return a && a.faltanDias > 0 ? "Faltan " + a.faltanDias + (a.faltanDias === 1 ? " día" : " días") + " para la primera noche del bootcamp (" + dLargo(a.metaFecha) + ")." : "Cómo va el registro al bootcamp."; }],
  reg: ["Registrados", "Quiénes se registraron, con su WhatsApp para escribirles. «A medias» son los que dejaron sus datos y no terminaron."],
  crm: ["CRM", "El seguimiento de cada registrado: en qué va, qué día toca volver a escribirle y una nota para el equipo. Toca un nombre para abrir su ficha."],
  qui: ["Quiénes son", "Lo que contestaron al registrarse."],
  fue: ["De dónde llegan", "De dónde vino cada registro, según la UTM del link, y cuántos de cada fuente se registran."],
  vis: ["Visitas", "Cuánta gente abre la landing y cuántos de ellos se registran."],
  esp: ["Qué esperan", "Lo que escribieron en «¿qué esperas del bootcamp?» y, quien pidió su llamada 1 a 1, lo que quiere resolver."],
  mie: ["Miembros", "Quiénes entran a la zona de miembros (lakomu.org/miembros): los que pagaron la membresía, los de Skool y los que agregues aquí."]
};
var NOMBRE_PER = {hoy: "Hoy", ayer: "Ayer", "7d": "Últimos 7 días", "30d": "Últimos 30 días", todo: "Desde el inicio"};
var VS = {hoy: "vs ayer", ayer: "vs el día anterior", "7d": "vs los 7 días anteriores", "30d": "vs los 30 días anteriores"};

/* ---------- datos ---------- */
function pedir(ruta){ return fetch(ruta, {headers: {Authorization: "Bearer " + token}, cache: "no-store"}); }

function cargar(forzar){
  var b = $("#refrescar"); b.disabled = true;
  return pedir("/api/admin/metricas?periodo=" + encodeURIComponent(periodo) + (forzar ? "&refrescar=1" : "")).then(function(r){
    if (r.status === 401) { cerrar("Esa clave no es. Es lo que va después de ADMIN_TOKEN= en Dokploy › Environment."); return; }
    if (r.status === 429) { cerrar("Demasiados intentos con la clave equivocada. Espera 15 minutos y vuelve a intentar."); return; }
    return r.json().catch(function(){ throw new Error("El servidor respondió algo inesperado (código " + r.status + "). Intenta de nuevo en un momento."); }).then(function(j){
      if (!j.ok) throw new Error(j.error || "No se pudo cargar.");
      try { sessionStorage.setItem(CLAVE, token); } catch(e){}
      D = j; abrir();
      if (forzar) { R = null; C = null; }
      gViejo = forzar ? "forzar" : true; cViejo = true; /* la lista de personas se vuelve a pedir al verla (el servidor la guarda 2 minutos) */
      dibujar();
    });
  }).catch(function(e){
    if (!D) { mostrarPuerta(); $("#lk-e").textContent = e.message || "No se pudo cargar."; }
    else avisar(e.message || "No se pudo actualizar.");
  }).then(function(){ b.disabled = false; });
}

function cargarRespuestas(){
  if (R) return Promise.resolve(R);
  return pedir("/api/admin/respuestas").then(function(r){ return r.json(); }).then(function(j){
    if (!j.ok) throw new Error(j.error || "No se pudieron leer las respuestas.");
    R = j.respuestas || []; return R;
  });
}

function cargarRegistrados(forzar){
  if (gCargando) return;
  gCargando = true;
  pedir("/api/admin/registrados" + (forzar ? "?refrescar=1" : "")).then(function(r){
    if (r.status === 401) { cerrar("La clave cambió. Vuelve a entrar."); throw null; }
    return r.json();
  }).then(function(j){
    if (!j.ok) throw new Error(j.error || "No se pudo leer la lista.");
    G = j; gViejo = false; if (vista === "esp" && R) setTimeout(pEsperan, 0);
    if (pfE) { pfInfo(); pfSeg(); }
  }).catch(function(e){ if (e) avisar(e.message || "No se pudo leer la lista."); })
    .then(function(){ gCargando = false; if (vista === "reg" && D) pRegistrados(); if (vista === "crm" && D) pCrm(); });
}

function avisar(t){ var a = $("#aviso"); a.textContent = t || ""; a.hidden = !t; }

/* ---------- puerta ---------- */
function mostrarPuerta(){ $("#lock").hidden = false; $("#app").hidden = true; setTimeout(function(){ $("#lk-p").focus(); }, 0); }
function abrir(){ $("#lock").hidden = true; $("#app").hidden = false; }
function cerrar(msg){
  token = ""; D = null; R = null; G = null; C = null;
  if (pf.open) pf.close();
  try { sessionStorage.removeItem(CLAVE); } catch(e){}
  $("#lk-p").value = ""; $("#lk-e").textContent = msg || "";
  mostrarPuerta();
}

/* ---------- navegación ---------- */
function ir(v, sinHash){
  if (!VISTAS[v]) v = "res";
  vista = v;
  $$(".nv").forEach(function(b){ if (b.dataset.v === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  $$("[data-view]").forEach(function(s){ s.hidden = s.dataset.view !== v; });
  $("#csv").hidden = v !== "esp" && v !== "reg" && v !== "crm";
  $("#rng").hidden = v === "mie" || v === "crm"; /* miembros y el seguimiento no van por periodo */
  if (!sinHash && location.hash !== "#" + v) history.replaceState(null, "", v === "res" ? location.pathname : "#" + v);
  ocultarTip();
  if (D) dibujar();
  window.scrollTo(0, 0);
}

/* ---------- piezas ---------- */
function delta(act, ant, puntos){
  if (ant == null || act == null || !VS[periodo]) return "";
  var dif = puntos ? (act - ant) * 100 : (ant ? (act - ant) / ant * 100 : null);
  if (dif === null) return act ? "<b class=\"up\">nuevo</b> " + VS[periodo] : "";
  if (Math.abs(dif) < 0.05) return "igual " + VS[periodo];
  var t = (dif > 0 ? "▲ " : "▼ ") + Math.abs(dif).toLocaleString("es-AR", {maximumFractionDigits: 1}) + (puntos ? " pts" : " %");
  return "<b class=\"" + (dif > 0 ? "up" : "down") + "\">" + t + "</b> " + VS[periodo];
}

function kpi(o){
  var tag = o.go ? "button" : "div";
  return "<" + tag + " class=\"kpi" + (o.hi ? " hi" : "") + "\"" + (o.go ? " data-go=\"" + o.go + "\" type=\"button\"" : "") + ">" +
    "<span class=\"l\">" + esc(o.l) + "</span><span class=\"n\">" + esc(o.n) + "</span>" +
    (o.meta != null ? "<span class=\"meta\"><i style=\"width:" + Math.min(100, o.meta * 100).toFixed(1) + "%\"></i></span>" : "") +
    "<span class=\"d\">" + (o.d || "") + "</span></" + tag + ">";
}

/* barras horizontales: el nombre a la izquierda, un número en la punta y el % al lado */
function barras(nodo, filas, op){
  op = op || {};
  var total = op.total != null ? op.total : filas.reduce(function(s, f){ return s + f.n; }, 0);
  var lista = filas.slice(0, op.tope || 10);
  if (filas.length > lista.length) lista.push({texto: "Otros (" + (filas.length - lista.length) + ")", n: filas.slice(lista.length).reduce(function(s, f){ return s + f.n; }, 0)});
  if (!lista.length || (!total && !op.escala)) { nodo.innerHTML = "<p class=\"empty\">" + (op.vacio || "Todavía no hay datos en este periodo.") + "</p>"; return; }
  var escala = op.escala || Math.max.apply(null, lista.map(function(f){ return f.n; })) || 1;
  nodo.innerHTML = lista.map(function(f){
    var p = op.escala ? f.n / op.escala : (total ? f.n / total : 0);
    return "<div class=\"br" + (f.clase ? " " + f.clase : "") + "\" tabindex=\"0\" data-tip=\"" + esc(f.tip || (f.texto + ": " + nf.format(f.n) + (total ? " (" + pct(f.n / total) + ")" : ""))) + "\">" +
      "<span class=\"k\"><span>" + esc(f.texto) + "</span>" + (f.chip ? "<em class=\"chip " + f.clase + "\">" + esc(f.chip) + "</em>" : "") + "</span>" +
      "<span class=\"v\">" + nf.format(f.n) + "<small>" + pct(p, 0) + "</small></span>" +
      "<span class=\"tr\"><i style=\"width:" + Math.min(100, f.n / escala * 100).toFixed(1) + "%\"></i></span></div>";
  }).join("");
}

function filaGrupo(g){
  var f = {texto: g.texto, n: g.n, tip: g.texto + ": " + nf.format(g.n) + " de " + nf.format(g.max) + " (" + pct(g.n / g.max, 0) + ")"};
  if (g.casa && g.n >= g.max) { f.clase = "lleno"; f.chip = "lleno"; }
  else if (g.casa && g.n >= g.max * 0.9) { f.clase = "casi"; f.chip = "casi lleno"; }
  return f;
}

/* columnas por día: una sola medida; número solo en la más alta y en la última */
function columnas(nodo, serie, campo){
  var val = function(s){ return s[campo] == null ? 0 : s[campo]; };
  var fmt = campo === "conversion" ? function(v){ return pct(v); } : function(v){ return nf.format(v); };
  var nombre = {registros: "registros", visitas: "visitantes", conversion: "de conversión"}[campo];
  if (!serie.length || serie.every(function(s){ return !val(s); })) { nodo.innerHTML = "<p class=\"empty\">Todavía no hay " + (campo === "conversion" ? "visitas para calcularla" : nombre) + " en estos días.</p>"; return; }
  var max = Math.max.apply(null, serie.map(val)) || 1, iMax = serie.map(val).lastIndexOf(max);
  nodo.innerHTML = "<div class=\"cols\">" + serie.map(function(s, i){
    var v = val(s), h = Math.round(v / max * 168);
    var etiqueta = (i === iMax || i === serie.length - 1) && v ? "<b style=\"bottom:" + (h + 6) + "px\">" + fmt(v) + "</b>" : "";
    var tip = dLargo(s.dia) + "|" + fmt(v) + " " + nombre + (campo === "registros" && s.visitas ? "|" + nf.format(s.visitas) + " visitantes" : "");
    return "<div class=\"col" + (s.sel ? "" : " off") + (v ? "" : " cero") + "\" tabindex=\"0\" data-tip2=\"" + esc(tip) + "\" aria-label=\"" + esc(tip.replace(/\|/g, ": ")) + "\"><i style=\"height:" + h + "px\"></i>" + etiqueta + "</div>";
  }).join("") + "</div><div class=\"eje\"><span>" + dNum(serie[0].dia) + "</span><span>" + dNum(serie[serie.length - 1].dia) + "</span></div>";
}

/* ---------- tooltip ---------- */
var tip = $("#tip");
function mostrarTip(el){
  var t2 = el.getAttribute("data-tip2"), t = el.getAttribute("data-tip");
  if (t2) { var p = t2.split("|"); tip.innerHTML = "<span>" + esc(p[0]) + "</span><b>" + esc(p[1]) + "</b>" + (p[2] ? "<span>" + esc(p[2]) + "</span>" : ""); }
  else tip.textContent = t;
  tip.hidden = false;
  var r = el.getBoundingClientRect(), x = r.left + r.width / 2 - tip.offsetWidth / 2;
  x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, x));
  var y = r.top - tip.offsetHeight - 8; if (y < 8) y = r.bottom + 8;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
function ocultarTip(){ tip.hidden = true; }
["mouseover", "focusin"].forEach(function(ev){ document.addEventListener(ev, function(e){ var el = e.target.closest && e.target.closest("[data-tip],[data-tip2]"); if (el) mostrarTip(el); }); });
["mouseout", "focusout"].forEach(function(ev){ document.addEventListener(ev, function(e){ var el = e.target.closest && e.target.closest("[data-tip],[data-tip2]"); if (el) ocultarTip(); }); });
window.addEventListener("scroll", ocultarTip, {passive: true});

/* ---------- páginas ---------- */
function dibujar(){
  var v = VISTAS[vista];
  $("#ph-t").textContent = v[0];
  $("#ph-s").textContent = typeof v[1] === "function" ? v[1]() : v[1];
  $$("#rng button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.r === periodo)); });
  $("#upd").textContent = "Actualizado " + new Date(D.actualizado).toLocaleTimeString("es-PE", {hour: "numeric", minute: "2-digit"});
  avisar(D.aviso);
  $("#n-reg").textContent = nf.format(D.avance.total); $("#n-reg").hidden = !D.avance.total;
  ({res: pResumen, reg: pRegistrados, crm: pCrm, qui: pQuienes, fue: pFuentes, vis: pVisitas, esp: pEsperan, mie: pMiembros})[vista]();
}

/* registro a medias: dejaron sus datos y no terminaron (no cuentan como registrados) */
function incompletosHtml(i){
  if (!i || !i.activo) return "";
  return "<div><p>Dejaron sus datos en el primer paso (hayan terminado o no)</p><b>" + (i.dejaronDatos == null ? "—" : nf.format(i.dejaronDatos)) + "</b></div>" +
    "<div><p>Esperando el correo «te falta un paso»</p><b>" + nf.format(i.pendientes || 0) + "</b></div>" +
    "<div><p>Correos «te falta un paso» enviados" + (i.correoActivo ? "" : " (apagado)") + "</p><b>" + nf.format(i.correosEnviados || 0) + "</b></div>";
}

function pResumen(){
  var P = D.periodo, A = D.anterior, av = D.avance;
  $("#kpis").innerHTML = [
    kpi({hi: true, go: "reg", l: "Registrados", n: nf.format(av.total), meta: av.total / av.meta, d: pct(av.total / av.meta) + " de la meta de " + nf.format(av.meta)}),
    kpi({go: "vis", l: "Registros · " + NOMBRE_PER[periodo], n: nf.format(P.registros), d: delta(P.registros, A && A.registros) || "hoy " + nf.format(D.hoy) + " · ayer " + nf.format(D.ayer)}),
    kpi({go: "vis", l: "Visitantes", n: nf.format(P.visitantes), d: delta(P.visitantes, A && A.visitantes) || nf.format(P.vistas) + " vistas de la landing"}),
    kpi({go: "fue", l: "Conversión", n: pct(P.conversion), d: delta(P.conversion, A && A.conversion, true) || "registrados ÷ visitantes"})
  ].join("");
  $("#ch-t").textContent = {registros: "Registros por día", visitas: "Visitantes por día", conversion: "Conversión por día"}[metrica];
  $$("#ch-m button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.m === metrica)); });
  columnas($("#chart"), D.serie, metrica);
  var enPer = D.serie.filter(function(s){ return s.sel; });
  var mejor = enPer.reduce(function(m, s){ return s.registros > (m ? m.registros : -1) ? s : m; }, null);
  var dias = enPer.length || 1;
  $("#strip").innerHTML =
    "<div><p>Promedio por día</p><b>" + nf.format(Math.round(P.registros / dias)) + "</b></div>" +
    "<div><p>Mejor día" + (mejor && mejor.registros ? " · " + esc(dCorto(mejor.dia)) : "") + "</p><b>" + (mejor && mejor.registros ? nf.format(mejor.registros) : "—") + "</b></div>" +
    (av.proyeccion != null
      ? "<div><p>Al ritmo de los últimos 7 días, el " + esc(dLargo(av.metaFecha)) + " serían</p><b>≈ " + nf.format(av.proyeccion) + "</b></div>"
      : "<div><p>Faltan para la meta</p><b>" + nf.format(Math.max(0, av.meta - av.total)) + "</b></div>") +
    incompletosHtml(D.incompletos);
  var V = D.vip;
  $("#r-vip-card").hidden = !V;
  if (V) {
    $("#r-vip-s").textContent = nf.format(V.pases) + (V.pases === 1 ? " pase vendido" : " pases vendidos") + " · " + (V.moneda === "USD" ? "US$ " : V.moneda + " ") + nf.format(V.monto) + " · desde el inicio" + (V.reembolsados ? " · " + nf.format(V.reembolsados) + " reembolsado(s)" : "");
    barras($("#r-vip"), (D.casas || []).map(function(c){ return {texto: c.nombre, n: V.porKasa[c.id] || 0}; }).concat(V.porKasa.sin_kasa ? [{texto: "Sin kasa", n: V.porKasa.sin_kasa}] : []), {vacio: "Todavía nadie compró el pase VIP."});
  }
  barras($("#r-gru"), D.grupos.filter(function(g){ return g.casa; }).map(filaGrupo), {escala: (D.grupos[0] || {}).max || 1024, tope: 12, vacio: "Todavía no hay grupos configurados."});
  barras($("#r-fue"), D.porFuente.filter(function(f){ return f.n; }), {tope: 6});
  barras($("#r-cas"), D.porCasa, {});
}

function pQuienes(){
  $("#q-ocu-s").textContent = nf.format(D.periodo.registros) + " registros · " + NOMBRE_PER[periodo].toLowerCase();
  barras($("#q-ocu"), D.ocupacion, {});
  $("#q-preg").innerHTML = D.preguntas.map(function(q, i){
    return "<div class=\"card preg\"><div class=\"ch\"><h3>" + esc(q.pregunta) + "</h3><small>" + nf.format(q.respondieron) + " respondieron</small></div><div class=\"bars\" id=\"q-" + i + "\"></div></div>";
  }).join("");
  D.preguntas.forEach(function(q, i){ barras($("#q-" + i), q.opciones.map(function(o){ return {texto: o.texto, n: o.n}; }), {total: q.respondieron, tope: 12, vacio: "Nadie la contestó en este periodo."}); });
}

function pFuentes(){
  /* por link: el nombre claro del link y, debajo, de qué fuente es */
  var links = D.porLink || [];
  $("#l-rows").innerHTML = links.length ? links.map(function(l){
    return "<tr><td class=\"c-main\"><b>" + esc(l.texto) + "</b>" + (l.fuente ? "<span class=\"sub\">" + esc(l.fuente) + "</span>" : "") + "</td><td class=\"num\" data-l=\"Visitantes\">" + (l.visitas ? nf.format(l.visitas) : "—") + "</td><td class=\"num\" data-l=\"Registrados\">" + nf.format(l.n) + "</td><td class=\"num\" data-l=\"Conversión\">" + pct(l.conversion) + "</td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"4\">Todavía no hay visitas ni registros en este periodo.</td></tr>";
  if (D.linksDesde) $("#l-desde").textContent = "visitantes por link desde el " + D.linksDesde.split("-").reverse().join("/") + " · conversión = registrados ÷ visitantes de ese link";
  var filas = D.porFuente;
  $("#f-rows").innerHTML = filas.length ? filas.map(function(f){
    return "<tr><td class=\"c-main\"><b>" + esc(f.texto) + "</b></td><td class=\"num\" data-l=\"Registrados\">" + nf.format(f.n) + "</td><td class=\"num\" data-l=\"Visitantes\">" + (f.visitas ? nf.format(f.visitas) : "—") + "</td><td class=\"num\" data-l=\"Conversión\">" + pct(f.conversion) + "</td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"4\">Todavía no hay registros en este periodo.</td></tr>";
  barras($("#f-src"), D.utmSource, {});
  barras($("#f-cam"), D.utmCampaign, {});
  barras($("#f-con"), D.utmContent, {});
}

function pVisitas(){
  var P = D.periodo, A = D.anterior, enPer = D.serie.filter(function(s){ return s.sel; });
  $("#v-kpis").innerHTML = [
    kpi({hi: true, l: "Visitantes · " + NOMBRE_PER[periodo], n: nf.format(P.visitantes), d: delta(P.visitantes, A && A.visitantes) || "personas distintas por día"}),
    kpi({l: "Vistas", n: nf.format(P.vistas), d: "veces que se abrió la landing"}),
    kpi({l: "Promedio por día", n: nf.format(Math.round(P.visitantes / (enPer.length || 1))), d: "visitantes"}),
    kpi({go: "fue", l: "Conversión", n: pct(P.conversion), d: delta(P.conversion, A && A.conversion, true) || "registrados ÷ visitantes"})
  ].join("");
  columnas($("#v-chart"), D.serie, "visitas");
  var filas = enPer.slice().reverse();
  $("#v-rows").innerHTML = filas.length ? filas.map(function(s){
    return "<tr><td class=\"c-main dt\">" + esc(dLargo(s.dia)) + "</td><td class=\"num\" data-l=\"Registros\">" + nf.format(s.registros) + "</td><td class=\"num\" data-l=\"Visitantes\">" + nf.format(s.visitas) + "</td><td class=\"num\" data-l=\"Vistas\">" + nf.format(s.vistas) + "</td><td class=\"num\" data-l=\"Conversión\">" + pct(s.conversion) + "</td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"5\">Sin días en este periodo.</td></tr>";
}

var OCUP = {dependiente: "Trabajo en una empresa", independiente: "Trabajo por mi cuenta", negocio: "Tengo mi negocio", estudiante: "Estudio", estudia_trabaja: "Estudio y trabajo", sin_trabajo: "Ahora no estoy trabajando"};
var FUENTE = {anuncio: "Anuncios", correo: "Correo", manychat: "ManyChat", dario: "Darío", organico: "Orgánico"};
function pEsperan(){
  var rows = $("#e-rows");
  if (!R) { rows.innerHTML = "<tr><td class=\"none\" colspan=\"4\">Cargando…</td></tr>"; cargarRespuestas().then(function(){ if (vista === "esp") pEsperan(); }).catch(function(e){ rows.innerHTML = "<tr><td class=\"none\" colspan=\"4\">" + esc(e.message) + "</td></tr>"; }); return; }
  var sel = $("#e-o");
  if (sel.options.length === 1) Object.keys(OCUP).forEach(function(k){ var o = document.createElement("option"); o.value = k; o.textContent = OCUP[k]; sel.appendChild(o); });
  var q = $("#e-q").value.trim().toLowerCase(), oc = sel.value, P = D.periodo;
  /* 18-dic (Rodrigo): lo que cada persona quiere resolver en su llamada 1 a 1 va con su nombre (así lo dice el aviso de ese formulario).
     Las del bootcamp se guardaron sin nombre: el que sale lo emparejó el servidor por orden de registro. Al tocar el nombre se abre su ficha */
  if (!G && !gCargando) cargarRegistrados();
  var deLlamada = ((G && G.registrados) || []).filter(function(r){ return r.lt; }).map(function(r){ return {fecha: /^\d{4}-/.test(r.ll || "") ? r.ll : r.d, respuesta: r.lt, ocupacion: r.o, fuente: r.f, e: r.e, n: r.n || r.e, tipo: "llamada"}; });
  var bootcamp = R.map(function(r){ return {fecha: r.fecha, respuesta: r.respuesta, ocupacion: r.ocupacion, fuente: r.fuente, e: r.correo || null, n: r.quien || null, tipo: "bootcamp"}; });
  var todas = deLlamada.concat(bootcamp).sort(function(x, y){ return x.fecha < y.fecha ? 1 : x.fecha > y.fecha ? -1 : 0; });
  var lista = todas.filter(function(r){ return r.fecha >= P.desde && r.fecha <= P.hasta && (!oc || r.ocupacion === oc) && (!q || (String(r.respuesta) + " " + (r.n || "")).toLowerCase().indexOf(q) >= 0); });
  $("#n-esp").textContent = nf.format(todas.length); $("#n-esp").hidden = !todas.length;
  $("#e-n").textContent = nf.format(lista.length) + (lista.length === 1 ? " respuesta" : " respuestas");
  rows.innerHTML = lista.length ? lista.slice(0, 500).map(function(r){
    var quien;
    if (r.e && r.n) quien = "<button type=\"button\" class=\"e-quien\" data-e=\"" + esc(r.e) + "\" title=\"Abrir su ficha\">" + esc(r.n) + "</button>" + (r.tipo === "llamada" ? "<em class=\"llam\">Llamada</em>" : "");
    else quien = "<span class=\"e-anon\" title=\"No se pudo emparejar con un registrado\">sin nombre</span>";
    return "<tr><td class=\"dt\">" + esc(dCorto(r.fecha)) + "</td><td data-l=\"Quién\">" + quien + "</td><td class=\"wr\">" + esc(r.respuesta) + "</td><td data-l=\"Ocupación\">" + esc(OCUP[r.ocupacion] || r.ocupacion) + "</td><td data-l=\"Fuente\">" + esc(FUENTE[r.fuente] || r.fuente) + "</td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"5\">" + (todas.length ? "Ninguna respuesta con ese filtro." : "Todavía nadie contestó la pregunta abierta.") + "</td></tr>";
}

/* Registrados: la lista de personas (pedido de Rodrigo, 2026-12-09) */
function nombreKasa(k){ var c = (D.casas || []).filter(function(x){ return x.id === k; })[0]; return c ? c.nombre : k; }
/* 11-dic (Rodrigo): el recorrido de cada persona (qué contestó en cada pregunta) y por qué cayó en su kasa */
function pregs(){ return (G && G.preguntas) || []; }
function etiqueta(q, v){ var o = (q.opciones || []).filter(function(x){ return (Array.isArray(x) ? x[0] : x.valor) === v; })[0]; return o ? (Array.isArray(o) ? o[1] : o.texto) : v; }
function respuestaDe(r, campo){ return campo === "ocupacion" ? r.o : (r.r || {})[campo]; }
function textoCampo(campo, v){
  if (campo === "ocupacion") return { p: "¿A qué te dedicas?", t: OCUP[v] || v };
  var q = pregs().filter(function(x){ return x.id === campo; })[0];
  return { p: q ? q.pregunta : campo, t: q ? etiqueta(q, v) : v };
}
/* la misma regla que el servidor (server/casas.mjs): se revisan en orden y gana la primera condición que coincide */
function motivoKasa(r){
  var R = (G && G.reglas) || { lista: [] };
  for (var i = 0; i < R.lista.length; i++){
    var c = R.lista[i];
    for (var j = 0; j < c.cuando.length; j++){
      var cond = c.cuando[j], ok = true;
      for (var campo in cond){ if (cond[campo].indexOf(respuestaDe(r, campo)) < 0){ ok = false; break; } }
      if (ok) return { k: c.id, campos: Object.keys(cond) };
    }
  }
  return { k: R.porDefecto, campos: [] };
}
function porKasa(r){
  if (!r.k) return "";
  var m = motivoKasa(r);
  if (m.k !== r.k) return "Cayó en " + esc(nombreKasa(r.k)) + " con una regla anterior; con la de hoy le tocaría " + esc(nombreKasa(m.k)) + ".";
  if (!m.campos.length) return "Cayó en " + esc(nombreKasa(r.k)) + " porque ninguna otra regla le calzó (es la kasa por defecto).";
  return "Cayó en " + esc(nombreKasa(r.k)) + " porque " + m.campos.map(function(c){ var x = textoCampo(c, respuestaDe(r, c)); return "en «" + esc(x.p) + "» respondió «" + esc(x.t) + "»"; }).join(" y ") + ".";
}
/* 18-dic (Rodrigo): quién pidió su llamada 1 a 1 y quién llegó después del bootcamp (no está en la lista del bootcamp) */
function llamHtml(r){
  return (r.ll ? "<em class=\"llam\" title=\"Pidió su llamada 1 a 1" + (/^\d{4}-/.test(r.ll) ? " el " + esc(r.ll) : "") + "\">Llamada</em>" : "") +
    (r.nb ? "<em class=\"fuera\" title=\"Llegó después del bootcamp: no está en la lista del bootcamp\">Nuevo</em>" : "");
}
function pasaLlam(r, v){ return !v || (v === "ll" ? !!r.ll : v === "nb" ? !!r.nb : v === "bc" ? !r.nb && !r.fuera : true); }
function filtrarRegistrados(){
  var lista = (gTab === "medias" ? G.aMedias : G.registrados) || [];
  /* sin tildes: «jose» encuentra a «José» */
  var llano = function(t){ t = String(t).toLowerCase(); try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch(e){} return t; };
  var q = llano($("#r-q").value.trim()), qd = q.replace(/\D/g, ""), k = $("#r-k").value, f = $("#r-f").value, P = D.periodo;
  var pc = $("#r-p").value, pv = $("#r-pv").value, ql = gTab === "medias" ? "" : $("#r-l").value;
  return lista.filter(function(r){
    if (!pasaLlam(r, ql)) return false;
    if (pc && pv && respuestaDe(r, pc) !== pv) return false;
    if (periodo !== "todo" && !(r.d >= P.desde && r.d <= P.hasta)) return false;
    if (k && r.k !== k) return false;
    if (f && r.f !== f) return false;
    if (!q) return true;
    return llano(r.n + " " + r.e).indexOf(q) >= 0 || (qd.length >= 3 && String(r.w).replace(/\D/g, "").indexOf(qd) >= 0);
  });
}
function pRegistrados(){
  var rows = $("#r-rows");
  if (!G || gViejo) cargarRegistrados(gViejo === "forzar");
  if (!G) { rows.innerHTML = "<tr><td class=\"none\" colspan=\"6\">Cargando…</td></tr>"; return; }
  var selK = $("#r-k"), selF = $("#r-f");
  if (selK.options.length === 1) (D.casas || []).forEach(function(c){ var o = document.createElement("option"); o.value = c.id; o.textContent = c.nombre; selK.appendChild(o); });
  if (selF.options.length === 1) Object.keys(FUENTE).forEach(function(k){ var o = document.createElement("option"); o.value = k; o.textContent = FUENTE[k]; selF.appendChild(o); });
  var selP = $("#r-p");
  if (selP.options.length === 1){
    var op = function(v, t){ var o = document.createElement("option"); o.value = v; o.textContent = t; selP.appendChild(o); };
    op("ocupacion", "¿A qué te dedicas?");
    pregs().forEach(function(q){ op(q.id, q.pregunta); });
  }
  var hayMedias = G.aMedias != null;
  if (!hayMedias) gTab = "ok";
  $$("#r-tab button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.t === gTab)); if (b.dataset.t === "medias") b.hidden = !hayMedias; });
  $("#r-n-ok").textContent = nf.format(G.registrados.length);
  $("#r-n-me").textContent = hayMedias ? nf.format(G.aMedias.length) : "";
  var lista = filtrarRegistrados();
  $("#r-n").textContent = nf.format(lista.length) + (lista.length === 1 ? " persona" : " personas");
  rows.innerHTML = lista.length ? lista.slice(0, gVer).map(function(r){
    var wa = String(r.w || "").replace(/\D/g, "");
    var grupo = r.g && /\d+$/.test(r.g) ? "grupo " + r.g.match(/\d+$/)[0] : "";
    var utm = [r.uca, r.uc].filter(Boolean).join(" · ");
    return "<tr><td class=\"dt\">" + (r.d ? esc(dLargo(r.d)) : "—") + "</td>" +
      "<td class=\"c-main\">" + (gTab === "medias" ? "<b>" + esc(r.n || "(sin nombre)") + "</b>" : "<button class=\"p-ver p-nom\" type=\"button\" data-e=\"" + esc(r.e) + "\" title=\"Abrir su ficha\"><b>" + esc(r.n || "(sin nombre)") + "</b></button>") + (r.v ? "<em class=\"vip\">VIP</em>" : "") + llamHtml(r) + "<small>" + esc(r.e) + "</small>" +
        (gTab === "medias" ? "" : "<button class=\"p-ver ver-rec\" type=\"button\" data-e=\"" + esc(r.e) + "\">ver ficha</button>") + "</td>" +
      "<td data-l=\"WhatsApp\">" + (wa.length >= 7 ? "<a class=\"wa\" href=\"https://wa.me/" + esc(wa) + "\" target=\"_blank\" rel=\"noopener\" title=\"Abrir el chat\">" + esc(r.w) + "</a>" : "—") + "</td>" +
      "<td data-l=\"Kasa\">" + (r.k ? esc(nombreKasa(r.k)) + (grupo ? "<span class=\"sub\">" + esc(grupo) + "</span>" : "") : "—") + "</td>" +
      "<td data-l=\"Fuente\">" + esc(FUENTE[r.f] || r.f || "—") + (utm ? "<span class=\"sub\">" + esc(utm) + "</span>" : "") + "</td>" +
      "<td data-l=\"Ocupación\">" + esc(OCUP[r.o] || r.o || "—") + "</td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"6\">" + ((gTab === "medias" ? G.aMedias : G.registrados).length ? "Nadie con ese filtro en este periodo." : gTab === "medias" ? "Nadie dejó el registro a medias." : "Todavía no hay registrados.") + "</td></tr>";
  $("#r-mas").hidden = lista.length <= gVer;
  $("#r-mas").textContent = "Ver " + nf.format(Math.min(200, lista.length - gVer)) + " más";
  $("#r-nota").innerHTML = gTab === "medias"
    ? "Dejaron nombre, correo y WhatsApp en el primer paso, pero no terminaron. No cuentan en «Registrados» ni en la meta. Si después terminan, pasan solos a la otra pestaña."
    : "Sale de la lista de Brevo del bootcamp y se actualiza cada 2 minutos. «Descargar CSV» baja lo que estás viendo, con los filtros puestos. Son datos personales: no los compartas fuera del equipo.";
  /* pases VIP que no se pudieron unir a un registrado (pagó con otro correo): que el equipo los ubique a mano */
  var su = G.vipSueltos || [];
  if (gTab !== "medias" && su.length) $("#r-nota").innerHTML += "<br><b>" + nf.format(su.length) + (su.length === 1 ? " Pase VIP pagado" : " Pases VIP pagados") + " con un correo que no está en esta lista:</b> " +
    su.slice(0, 50).map(function(x){ return esc(x.e || "sin correo (pago " + x.p + ")") + (x.k ? " (" + esc(nombreKasa(x.k)) + (x.d ? ", " + esc(dLargo(x.d)) : "") + ")" : ""); }).join(" · ") + ". Búscalos en Whop › Pagos.";
}

/* ---------- CRM: el seguimiento de cada registrado ---------- */
function cargarCrm(){
  if (cCargando) return;
  cCargando = true; cViejo = false;
  pedir("/api/admin/crm").then(function(r){
    if (r.status === 401) { cerrar("La clave cambió. Vuelve a entrar."); throw null; }
    return r.json();
  }).then(function(j){
    if (!j.ok) throw new Error(j.error || "No se pudo leer el seguimiento.");
    C = j; cHist = {};
  }).catch(function(e){ if (e) avisar(e.message || "No se pudo leer el seguimiento."); })
    .then(function(){ cCargando = false; if (vista === "crm" && D && C) pCrm(); if (pfE && C) { pfInfo(); pfSeg(); cargarHistorial(pfE); } });
}
function hoyLima(){ return new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10); }
/* quien ya pagó la membresía (lo dice la lista de miembros: Whop o una venta anotada) sale como «Pagó», lo haya marcado alguien o no */
function pagoDe(e){ return (C && C.pagos && C.pagos[e]) || null; }
/* La lista del CRM: los registrados del bootcamp y, además, quien pagó la membresía con un correo que no está entre ellos
   (16-dic, pedido de Rodrigo: que se vea solo quién pagó). De esos solo se sabe el nombre y el correo del pago. */
var cFuera = {};
function personasCrm(){
  var enLista = {}, extra = [];
  cFuera = {};
  G.registrados.forEach(function(r){ enLista[r.e] = 1; });
  Object.keys((C && C.pagos) || {}).forEach(function(e){
    if (enLista[e]) return;
    cFuera[e] = 1; extra.push({e: e, n: C.pagos[e].n || "", w: "", k: "", r: {}, fuera: true});
  });
  return extra.length ? extra.concat(G.registrados) : G.registrados;
}
function fichaCrm(e){
  var x = (C && C.fichas[e]) || {s: "nuevo", f: "", n: "", q: ""}, p = pagoDe(e);
  return p && !p.v && x.s !== "pago" ? {s: "pago", f: x.f, n: x.n, q: x.q, t: x.t} : x;
}
function textoPago(e){
  var p = pagoDe(e); if (!p) return "";
  var cuotas = p.c ? p.c[0] + " de " + p.c[1] + " cuotas" : "";
  if (p.v) return "Cuota vencida" + (cuotas ? ": pagó " + cuotas : "") + " (ya no tiene acceso)";
  return (p.o === "venta" ? "Pagó · venta anotada en Miembros" : "Pagó en la web") + (p.d ? " el " + diaCorto(p.d) : "") + (cuotas ? " · " + cuotas : "");
}
function cerrada(x){ return x.s === "pago" || x.s === "no"; }
/* ya llegó el día de volver a escribirle y todavía no pagó ni dijo que no */
function tocaHoy(x){ return Boolean(x.f) && x.f <= hoyLima() && !cerrada(x); }
function diasSin(x){ var t = Date.parse(x.t || ""); return isNaN(t) ? 0 : Math.floor((Date.now() - t) / 864e5); }
/* olvidada: está en curso, no tiene día para volver a escribirle y nadie la mueve hace 3 días o más */
function olvidada(x){ return x.s !== "nuevo" && !cerrada(x) && !x.f && diasSin(x) >= 3; }
/* orden de la lista: vencidas, las de hoy, en curso sin fecha, sin contactar, con fecha más adelante y, al final, las cerradas */
function urgencia(x){ var h = hoyLima(); if (cerrada(x)) return 5; if (x.f) return x.f < h ? 0 : x.f === h ? 1 : 4; return x.s === "nuevo" ? 3 : 2; }
function diaCorto(f){ try { return new Date(f + "T12:00:00Z").toLocaleDateString("es-PE", {day: "numeric", month: "short", timeZone: "UTC"}); } catch(e){ return f; } }
function horaCorta(t){ var d = new Date(t); if (isNaN(d)) return ""; try { return d.toLocaleString("es-PE", {day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Lima"}); } catch(e){ return d.toLocaleString(); } }
function nombreEstado(s){ var n = s; C.estados.forEach(function(e){ if (e[0] === s) n = e[1]; }); return n; }
/* la línea chica debajo del correo: quién la lleva y si se está quedando */
function metaCrm(x, e){
  var p = [], pago = textoPago(e);
  if (pago) p.push(pago);
  if (cFuera[e]) p.push("no se registró al bootcamp con este correo");
  if (x.q) p.push("A cargo de " + x.q);
  if (olvidada(x)) p.push("sin mover hace " + diasSin(x) + " días");
  else if (x.f && x.f < hoyLima() && !cerrada(x)) p.push("se pasó la fecha");
  return p.join(" · ");
}
function cuentaCrm(){
  var personas = personasCrm(), c = {todos: personas.length, hoy: 0, olv: 0}, nombres = {};
  C.estados.forEach(function(e){ c[e[0]] = 0; });
  personas.forEach(function(r){ var x = fichaCrm(r.e); c[x.s] = (c[x.s] || 0) + 1; if (tocaHoy(x)) c.hoy++; if (olvidada(x)) c.olv++; if (x.q) nombres[x.q] = 1; });
  $("#k-est").innerHTML = [["todos", "Todos"], ["hoy", "Toca hoy"], ["olv", "Olvidados"]].concat(C.estados).map(function(e){
    return "<button type=\"button\" data-s=\"" + esc(e[0]) + "\" aria-pressed=\"" + (cFiltro === e[0]) + "\"" + (e[0] === "olv" ? " title=\"En curso, sin fecha para volver a escribirles y sin moverse hace 3 días o más\"" : "") + ">" + esc(e[1]) + " <span>" + nf.format(c[e[0]] || 0) + "</span></button>";
  }).join("");
  $("#n-crm").textContent = nf.format(c.hoy); $("#n-crm").hidden = !c.hoy;
  var fuera = Object.keys(cFuera).length;
  $("#k-fuera").hidden = !fuera;
  $("#k-fuera").textContent = fuera ? nf.format(fuera) + (fuera === 1 ? " persona de esta lista pagó" : " personas de esta lista pagaron") + " la membresía con un correo que no está entre los registrados del bootcamp: " + (fuera === 1 ? "sale" : "salen") + " en «Pagó», sin WhatsApp ni kasa (ese dato no viene con el pago)." : "";
  /* los nombres del equipo que ya llevan a alguien: para el filtro y para sugerirlos al escribir */
  if (cYo) nombres[cYo] = 1;
  var lista = Object.keys(nombres).sort(function(a, b){ return a.localeCompare(b); }), firma = lista.join("\n");
  if (firma !== cNombres) {
    cNombres = firma;
    var sel = $("#k-r"), antes = sel.value;
    sel.innerHTML = "<option value=\"\">Todo el equipo</option><option value=\"-\">Sin responsable</option>" + lista.map(function(n){ return "<option value=\"" + esc(n) + "\">" + esc(n) + "</option>"; }).join("");
    sel.value = antes; if (sel.value !== antes) sel.value = "";
    $("#k-nombres").innerHTML = lista.map(function(n){ return "<option value=\"" + esc(n) + "\">"; }).join("");
  }
}
/* el historial de una persona: en cada línea solo lo que cambió esa vez */
function htmlHistorial(e){
  var h = cHist[e];
  if (!h) return "<p class=\"k-hv\">Cargando el historial…</p>";
  if (h === "error") return "<p class=\"k-hv\">No se pudo leer el historial.</p>";
  var filas = [];
  h.forEach(function(x, i){
    var a = h[i + 1] || {s: "nuevo", f: "", n: "", q: ""}, c = [];
    if (x.s !== a.s) c.push("pasó a <b>" + esc(nombreEstado(x.s)) + "</b>");
    if (x.f !== a.f) c.push(x.f ? "volver a escribirle el <b>" + esc(diaCorto(x.f)) + "</b>" : "quitó la fecha");
    if ((x.q || "") !== (a.q || "")) c.push(x.q ? "a cargo de <b>" + esc(x.q) + "</b>" : "quedó sin responsable");
    if (x.n !== a.n) c.push(x.n ? "nota: «" + esc(x.n) + "»" : "borró la nota");
    if (c.length) filas.push("<li><span class=\"dt\">" + esc(horaCorta(x.t)) + "</span><span>" + (x.p ? "<b>" + esc(x.p) + "</b>: " : "") + c.join(" · ") + "</span></li>");
  });
  return filas.length ? "<ol class=\"k-hist\">" + filas.join("") + "</ol>" : "<p class=\"k-hv\">Todavía no hay movimientos.</p>";
}
function cargarHistorial(e){
  fetch("/api/admin/crm/historial", {method: "POST", headers: {Authorization: "Bearer " + token, "content-type": "application/json"}, cache: "no-store", body: JSON.stringify({correo: e})})
    .then(function(r){ return r.json(); })
    .then(function(j){ cHist[e] = j.ok ? j.historial : "error"; }, function(){ cHist[e] = "error"; })
    .then(function(){ var h = $("#pf-hist"); if (pfE === e && C && h) h.innerHTML = htmlHistorial(e); });
}

/* ---------- la ficha de una persona: una ventana encima de la lista (18-dic, pedido de Rodrigo) ----------
   Junta lo que antes estaba repartido: su kasa y por qué cayó ahí, lo que respondió al registrarse, lo que espera
   (o lo que quiere resolver en su llamada), el seguimiento del equipo y el historial. Se abre desde el CRM, Registrados y «Qué esperan». */
function personaDe(e){
  var r = null;
  ((G && G.registrados) || []).some(function(x){ if (x.e === e) r = x; return Boolean(r); });
  if (!r && C && C.pagos && C.pagos[e]) r = {e: e, n: C.pagos[e].n || "", w: "", k: "", r: {}, fuera: true};
  return r || {e: e, n: "", w: "", k: "", r: {}, falta: true};
}
/* la respuesta del bootcamp que el servidor emparejó con este correo (por orden de registro: puede no ser la suya) */
function esperaDe(e){ var x = null; (R || []).some(function(r){ if (r.correo === e) x = r; return Boolean(x); }); return x; }
function pfInfo(){
  var cab = $("#pf-cab"), inf = $("#pf-inf"); if (!pfE || !cab || !inf) return;
  var e = pfE, r = personaDe(e), wa = String(r.w || "").replace(/\D/g, ""), pago = C ? textoPago(e) : "";
  var grupo = r.g && /\d+$/.test(r.g) ? "grupo " + r.g.match(/\d+$/)[0] : "", utm = [r.uca, r.uc].filter(Boolean).join(" · ");
  var tags = (r.v ? "<em class=\"vip\">VIP</em>" : "") + llamHtml(r) + (r.fuera ? "<em class=\"fuera\" title=\"Pagó la membresía con un correo que no está entre los registrados del bootcamp\">Sin registro</em>" : "");
  cab.innerHTML = "<div><h2 id=\"pf-n\">" + esc(r.n || "(sin nombre)") + "</h2>" + (tags ? "<p class=\"pf-tags\">" + tags + "</p>" : "") +
    "<p class=\"pf-c\"><span>" + esc(e) + "</span>" + (wa.length >= 7 ? "<a class=\"wa\" href=\"https://wa.me/" + esc(wa) + "\" target=\"_blank\" rel=\"noopener\" title=\"Abrir el chat\">WhatsApp " + esc(r.w) + "</a>" : "") + "</p></div>";
  var dato = function(l, v, sub){ return v ? "<div><dt>" + l + "</dt><dd>" + esc(v) + (sub ? "<span class=\"sub\">" + esc(sub) + "</span>" : "") + "</dd></div>" : ""; };
  var datos = dato("Kasa", r.k ? nombreKasa(r.k) : "", grupo) + dato(r.nb ? "Llegó" : "Se registró", r.d ? dLargo(r.d) : "", r.nb ? "después del bootcamp" : "") +
    dato("Fuente", FUENTE[r.f] || r.f || "", utm) + dato("Membresía", pago);
  var esp = esperaDe(e), por = G ? porKasa(r) : "";
  inf.innerHTML = (r.falta && !G ? "<p class=\"k-hv\">Cargando sus datos…</p>" : "") +
    (datos ? "<dl class=\"pf-d\">" + datos + "</dl>" : "") +
    temaHtml(r) +
    (esp ? "<div class=\"k-tema pf-esp\"><p class=\"k-ans-t\">Qué espera del bootcamp" + (esp.fecha ? "<span>" + esc(dCorto(esp.fecha)) + "</span>" : "") + "</p><blockquote>" + esc(esp.respuesta) + "</blockquote>" +
      "<p class=\"por\">Las respuestas del bootcamp se guardaron sin nombre: esta se emparejó por orden de registro y puede no ser la suya.</p></div>" : "") +
    (G && !r.fuera && !r.falta ? respuestasHtml(r, por) : "");
}
/* el seguimiento dentro de la ficha: los mismos 4 campos de la fila; lo que no tiene el cursor se pone al día */
function pfSeg(){
  var box = $("#pf-seg"); if (!pfE || !box) return;
  if (!C) { box.innerHTML = "<p class=\"k-hv\">Cargando el seguimiento…</p>"; return; }
  var e = pfE, y = fichaCrm(e), pg = pagoDe(e), fijo = Boolean(pg && !pg.v), nom = personaDe(e).n || e;
  if (!box.querySelector(".pf-s")) box.innerHTML = "<div class=\"pf-seg\">" +
    "<label class=\"k-rl\"><span>Estado</span><select class=\"inp pf-s\" aria-label=\"Estado de " + esc(nom) + "\">" + C.estados.map(function(x){ return "<option value=\"" + esc(x[0]) + "\">" + esc(x[1]) + "</option>"; }).join("") + "</select></label>" +
    "<label class=\"k-rl\"><span>Volver a escribirle</span><input class=\"inp pf-f\" type=\"date\"></label>" +
    "<label class=\"k-rl\"><span>A cargo de</span><input class=\"inp pf-q\" type=\"text\" maxlength=\"40\" list=\"k-nombres\" autocomplete=\"off\" placeholder=\"Nadie todavía\"></label>" +
    "<label class=\"k-rl pf-nl\"><span>Nota</span><textarea class=\"inp pf-nt\" maxlength=\"500\" rows=\"2\" placeholder=\"Agregar una nota\"></textarea></label></div>" +
    "<p class=\"pf-meta\" hidden></p><p class=\"pf-msg\" id=\"pf-msg\" role=\"status\" hidden></p>";
  var a = document.activeElement, s = box.querySelector(".pf-s"), f = box.querySelector(".pf-f"), q = box.querySelector(".pf-q"), n = box.querySelector(".pf-nt"), m = box.querySelector(".pf-meta");
  if (a !== s) s.value = y.s;
  s.setAttribute("data-s", y.s); s.disabled = fijo; s.title = fijo ? "Ya pagó: lo dice la lista de miembros" : "";
  if (a !== f) f.value = y.f || "";
  if (a !== q) q.value = y.q || "";
  if (a !== n) n.value = y.n || "";
  var t = metaCrm(y, e); m.textContent = t; m.hidden = !t;
}
function abrirFicha(e){
  if (!e) return;
  pfE = e; pf.classList.remove("ok", "mal");
  $("#pf-in").innerHTML = "<header class=\"pf-h\"><div class=\"pf-t\" id=\"pf-cab\"></div><button class=\"pf-x\" type=\"button\" aria-label=\"Cerrar la ficha\" autofocus>✕</button></header><div class=\"pf-b\"><div id=\"pf-seg\"></div><div class=\"pf-inf\" id=\"pf-inf\"></div>" +
    "<div class=\"pf-sec\"><p class=\"k-ans-t\">Historial</p><div id=\"pf-hist\"><p class=\"k-hv\">Cargando el historial…</p></div></div></div>";
  pfInfo(); pfSeg();
  if (!G && !gCargando) cargarRegistrados();
  if (!R) cargarRespuestas().then(function(){ if (pfE === e) pfInfo(); }, function(){});
  if (!C || cViejo) cargarCrm(); /* al llegar, pone el seguimiento y pide el historial */
  else if (cHist[e] && cHist[e] !== "error") $("#pf-hist").innerHTML = htmlHistorial(e);
  else { delete cHist[e]; cargarHistorial(e); }
  if (!pf.open) pf.showModal();
  pf.scrollTop = 0;
}
/* antes de cerrar, lo que se estaba escribiendo se guarda (el navegador avisa el cambio al salir del campo) */
function cerrarFicha(){ var a = document.activeElement; if (a && pf.contains(a) && a.blur) a.blur(); if (pf.open) pf.close(); }
function filaCrm(e){ var hallada = null; $$("#k-rows tr[data-e]").forEach(function(tr){ if (tr.getAttribute("data-e") === e) hallada = tr; }); return hallada; }
/* forzar: cuando lo pide la persona (un filtro, la búsqueda). Si es el refresco automático y alguien está escribiendo en una fila, no se repinta. */
/* Calificación (15-dic): cuánto se parece cada lead a quienes ya pagan La Komu. Los pesos vienen de config › crm.calificacion. */
function calificar(r){
  var K = G && G.calificacion; if (!K) return null;
  var resp = r.r || {}, pts = 0, por = [], hay = false;
  var suma = function(tabla, valor, etiqueta){
    if (!tabla || !valor || !(valor in tabla)) return;
    hay = true; var p = Number(tabla[valor]) || 0; pts += p;
    if (p > 0) por.push(etiqueta + " (+" + p + ")");
  };
  suma(K.ocupacion, r.o, OCUP[r.o] || r.o);
  [["ahorroMes", "Puede separar"], ["invertir", "Quiere empezar"], ["rubro", "Rubro"]].forEach(function(c){
    var v = resp[c[0]]; if (!v) return;
    var x = textoCampo(c[0], v); suma(K[c[0]], v, c[1] + ": " + x.t);
  });
  if (r.v && K.vip){ hay = true; pts += Number(K.vip) || 0; por.push("Compró el pase VIP (+" + K.vip + ")"); }
  if (!hay) return null;
  return {n: pts, l: pts >= K.a ? "A" : pts >= K.b ? "B" : "C", por: por};
}
/* verde = coincide con quien ya paga · amarillo = más o menos · rojo = no tan caliente */
var CAL_TXT = {A: "Coincide", B: "Más o menos", C: "No tan caliente"};
function calPuntos(c){ return c.n + (c.n === 1 ? " punto" : " puntos"); }
function calHtml(c){ return c ? "<em class=\"cal cal-" + c.l.toLowerCase() + "\" title=\"" + esc(calPuntos(c) + " · " + (c.por.join(" · ") || "nada suma")) + "\">" + CAL_TXT[c.l] + "</em>" : ""; }
/* lo que quiere resolver en su llamada 1 a 1 (va con su nombre: así lo dice el aviso de ese formulario) */
function temaHtml(r){
  return r.lt ? "<div class=\"k-tema\"><p class=\"k-ans-t\">Qué quiere resolver en su llamada" + (/^\d{4}-/.test(r.ll || "") ? "<span>la pidió el " + esc(dCorto(r.ll)) + "</span>" : "") + "</p><blockquote>" + esc(r.lt) + "</blockquote></div>" : "";
}
/* todo lo que respondió en el registro, su calificación y por qué cayó en su kasa */
function respuestasHtml(r, por){
  var filas = [["ocupacion", r.o]].concat(pregs().filter(function(q){ return (r.r || {})[q.id]; }).map(function(q){ return [q.id, r.r[q.id]]; })).filter(function(f){ return f[1]; });
  var c = calificar(r);
  return "<div class=\"k-ans\"><p class=\"k-ans-t\">Lo que respondió al registrarse" + (c ? " " + calHtml(c) + "<span>" + esc(calPuntos(c)) + "</span>" : "") + "</p>" +
    (filas.length ? "<ol class=\"rec\">" + filas.map(function(f){ var x = textoCampo(f[0], f[1]); return "<li><span>" + esc(x.p) + "</span><b>" + esc(x.t) + "</b></li>"; }).join("") + "</ol>" : "<p class=\"por\">No hay respuestas guardadas de esta persona.</p>") +
    (c && c.por.length ? "<p class=\"por\">Suma por: " + esc(c.por.join(" · ")) + "</p>" : "") + (por ? "<p class=\"por\">" + por + "</p>" : "") + "</div>";
}
/* la lista del CRM con los filtros puestos y en su orden: la usan la tabla y el CSV */
function listaCrm(){
  var llano = function(t){ t = String(t).toLowerCase(); try { t = t.normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch(e){} return t; };
  var q = llano($("#k-q").value.trim()), qd = q.replace(/\D/g, ""), k = $("#k-k").value, qr = $("#k-r").value, qc = $("#k-c").value, ql = $("#k-l").value;
  var lista = [];
  personasCrm().forEach(function(r, i){
    var x = fichaCrm(r.e);
    if (cFiltro === "hoy" ? !tocaHoy(x) : cFiltro === "olv" ? !olvidada(x) : cFiltro !== "todos" && x.s !== cFiltro) return;
    if (k && r.k !== k) return;
    if (!pasaLlam(r, ql)) return;
    if (qr === "-" ? x.q : qr && x.q !== qr) return;
    if (q && !(llano(r.n + " " + r.e + " " + (x.n || "") + " " + (x.q || "")).indexOf(q) >= 0 || (qd.length >= 3 && String(r.w).replace(/\D/g, "").indexOf(qd) >= 0))) return;
    var c = calificar(r);
    if (qc === "-" ? c : qc && (!c || c.l !== qc)) return;
    lista.push({r: r, x: x, u: urgencia(x), i: i, c: c});
  });
  /* primero lo urgente; a igual urgencia y fecha, primero quien más se parece a quien ya paga */
  lista.sort(function(a, b){ return a.u - b.u || (a.x.f || "").localeCompare(b.x.f || "") || (b.c ? b.c.n : -1) - (a.c ? a.c.n : -1) || a.i - b.i; });
  return lista;
}
function pCrm(forzar){
  var rows = $("#k-rows");
  if (!G || gViejo) cargarRegistrados(gViejo === "forzar");
  if (!C || cViejo) cargarCrm();
  if (!G || !C) { rows.innerHTML = "<tr><td class=\"none\" colspan=\"6\">Cargando…</td></tr>"; return; }
  var selK = $("#k-k");
  if (selK.options.length === 1) (D.casas || []).forEach(function(c){ var o = document.createElement("option"); o.value = c.id; o.textContent = c.nombre; selK.appendChild(o); });
  cuentaCrm();
  if (!forzar && rows.contains(document.activeElement)) return;
  var lista = listaCrm();
  $("#k-n").textContent = nf.format(lista.length) + (lista.length === 1 ? " persona" : " personas");
  rows.innerHTML = lista.length ? lista.slice(0, cVer).map(function(o){
    var r = o.r, x = o.x, wa = String(r.w || "").replace(/\D/g, ""), nom = r.n || r.e, meta = metaCrm(x, r.e), pg = pagoDe(r.e), fijo = pg && !pg.v;
    return "<tr data-e=\"" + esc(r.e) + "\" class=\"" + (tocaHoy(x) ? "toca" : "") + (o.u === 0 ? " venc" : "") + (pg && pg.v ? " cuota" : "") + "\">" +
      "<td class=\"c-main\"><button class=\"p-ver p-nom\" type=\"button\" title=\"Abrir su ficha\"><b>" + esc(r.n || "(sin nombre)") + "</b></button>" + (r.v ? "<em class=\"vip\">VIP</em>" : "") + llamHtml(r) +
        calHtml(o.c) + (r.fuera ? "<em class=\"fuera\" title=\"Pagó la membresía con un correo que no está entre los registrados del bootcamp\">Sin registro</em>" : "") + "<small>" + esc(r.e) + "</small>" +
        "<span class=\"k-meta\"" + (meta ? "" : " hidden") + ">" + esc(meta) + "</span>" +
        "<button class=\"p-ver k-h\" type=\"button\">ver ficha</button></td>" +
      "<td data-l=\"WhatsApp\">" + (wa.length >= 7 ? "<a class=\"wa\" href=\"https://wa.me/" + esc(wa) + "\" target=\"_blank\" rel=\"noopener\" title=\"Abrir el chat\">" + esc(r.w) + "</a>" : "—") + "</td>" +
      "<td data-l=\"Kasa\" title=\"" + (r.k ? esc(nombreKasa(r.k)) : "") + "\">" + (r.k ? esc(nombreKasa(r.k).replace(/^[ck]asa del\s+/i, "")) : "—") + "</td>" +
      "<td data-l=\"Estado\"><select class=\"inp k-s\" data-s=\"" + esc(x.s) + "\"" + (fijo ? " disabled title=\"Ya pagó: lo dice la lista de miembros\"" : "") + " aria-label=\"Estado de " + esc(nom) + "\">" + C.estados.map(function(e){ return "<option value=\"" + esc(e[0]) + "\"" + (e[0] === x.s ? " selected" : "") + ">" + esc(e[1]) + "</option>"; }).join("") + "</select></td>" +
      "<td data-l=\"Volver a escribirle\"><input class=\"inp k-f\" type=\"date\" value=\"" + esc(x.f || "") + "\" aria-label=\"Día para volver a escribirle a " + esc(nom) + "\"></td>" +
      "<td data-l=\"Nota\"><input class=\"inp k-n\" type=\"text\" maxlength=\"500\" value=\"" + esc(x.n || "") + "\" placeholder=\"Agregar una nota\" aria-label=\"Nota sobre " + esc(nom) + "\"></td></tr>";
  }).join("") : "<tr><td class=\"none\" colspan=\"6\">" + (G.registrados.length || Object.keys(cFuera).length ? "Nadie con ese filtro." : "Todavía no hay registrados.") + "</td></tr>";
  $("#k-mas").hidden = lista.length <= cVer;
  $("#k-mas").textContent = "Ver " + nf.format(Math.min(200, lista.length - cVer)) + " más";
}
/* guarda SOLO el campo que se acaba de cambiar (cual: estado, sigue, nota o quien), desde la fila o desde la ficha; lo demás lo
   conserva el servidor como esté guardado en ese momento, así dos personas con el panel abierto no se borran cosas. La tabla no
   se repinta para no sacar el cursor de donde está: la fila y la ficha se ponen al día con lo que devuelve el servidor. */
function guardarCrm(e, cual, valor){
  var antes = C.fichas[e];
  valor = cual === "nota" ? String(valor).trim().slice(0, 500) : cual === "quien" ? String(valor).trim().slice(0, 40) : String(valor);
  var a = antes || {s: "nuevo", f: "", n: "", q: ""}, x = {s: a.s, f: a.f, n: a.n, q: a.q || "", t: new Date().toISOString()};
  x[{estado: "s", sigue: "f", nota: "n", quien: "q"}[cual]] = valor;
  /* quien la mueve primero se la queda, salvo que alguien ya la lleve (el servidor hace lo mismo con lo que tenga guardado) */
  if (cual !== "quien" && !x.q && cYo && (x.s !== "nuevo" || x.f || x.n)) x.q = cYo;
  var cambios = {}; cambios[cual] = valor;
  var marca = function(quita, pone){ [filaCrm(e), pfE === e ? pf : null].forEach(function(n){ if (!n) return; quita.forEach(function(c){ n.classList.remove(c); }); if (pone) n.classList.add(pone); }); };
  var dice = function(t){ var m = pfE === e ? $("#pf-msg") : null; if (m) { m.textContent = t; m.hidden = !t; } };
  /* pone en la fila y en la ficha lo que haya quedado, también lo que otra persona cambió mientras tanto (menos el campo donde está el cursor) */
  var pinta = function(){
    var y = fichaCrm(e), tr = filaCrm(e), act = document.activeElement;
    if (tr) {
      var sel = tr.querySelector(".k-s"), inF = tr.querySelector(".k-f"), inN = tr.querySelector(".k-n");
      if (act !== sel) sel.value = y.s;
      if (act !== inF) inF.value = y.f || "";
      if (act !== inN) inN.value = y.n || "";
      sel.setAttribute("data-s", y.s);
      tr.classList.toggle("toca", tocaHoy(y)); tr.classList.toggle("venc", urgencia(y) === 0);
      var m = tr.querySelector(".k-meta"), t = metaCrm(y, e); m.textContent = t; m.hidden = !t;
    }
    if (pfE === e) pfSeg();
    if (G) cuentaCrm();
  };
  C.fichas[e] = x; marca(["ok", "mal"]); pinta();
  fetch("/api/admin/crm", {method: "POST", headers: {Authorization: "Bearer " + token, "content-type": "application/json"}, cache: "no-store", body: JSON.stringify({correo: e, cambios: cambios, por: cYo})}).then(function(r){
    if (r.status === 401) { cerrar("La clave cambió. Vuelve a entrar."); throw null; }
    return r.json().catch(function(){ throw new Error("No se pudo guardar. Intenta de nuevo."); });
  }).then(function(j){
    if (!j.ok) throw new Error(j.error || "No se pudo guardar.");
    if (!C) return;
    C.fichas[e] = j.ficha; avisar(""); pinta();
    marca([], "ok"); dice("Guardado ✓"); setTimeout(function(){ marca(["ok"]); var m = $("#pf-msg"); if (m && m.textContent === "Guardado ✓") dice(""); }, 1500);
    delete cHist[e]; if (pfE === e) cargarHistorial(e);
  }).catch(function(err){
    if (!err) return;
    if (C) { if (antes) C.fichas[e] = antes; else delete C.fichas[e]; pinta(); }
    marca([], "mal");
    var t = (err.message || "No se pudo guardar.") + " El cambio no quedó guardado.";
    avisar(t); dice(t);
  });
}

function csvRegistrados(){
  var celda = function(x){ var v = String(x == null ? "" : x); if (/^[=+\-@\t\r]/.test(v) && !/^\+\d[\d ]{5,20}$/.test(v)) v = "'" + v; return "\"" + v.replace(/"/g, "\"\"") + "\""; };
  var P = pregs();
  var filas = filtrarRegistrados().map(function(r){ return [r.d, r.n, r.e, r.w, r.k ? nombreKasa(r.k) : "", r.g, FUENTE[r.f] || r.f, r.us, r.uca, r.uc, OCUP[r.o] || r.o, r.m ? "sí" : "no", r.v ? "sí" : "no", r.ll || "", r.nb ? "sí" : "no"]
    .concat(P.map(function(q){ var v = (r.r || {})[q.id]; return v ? etiqueta(q, v) : ""; })).map(celda).join(","); });
  return "\ufeffdia,nombre,correo,whatsapp,kasa,grupo,fuente,utm_source,utm_campaign,utm_content,ocupacion,acepta_marketing,pase_vip,pidio_llamada_1a1,llego_despues_del_bootcamp" + P.map(function(q){ return "," + celda(q.pregunta); }).join("") + "\n" + filas.join("\n");
}
/* CRM (16-dic, pedido de Jean): todo el seguimiento en un CSV. Baja lo que se está viendo; sin filtros, a todos. */
function csvCrm(){
  var celda = function(x){ var v = String(x == null ? "" : x); if (/^[=+\-@\t\r]/.test(v) && !/^\+\d[\d ]{5,20}$/.test(v)) v = "'" + v; return "\"" + v.replace(/"/g, "\"\"") + "\""; };
  var P = pregs();
  var filas = listaCrm().map(function(o){
    var r = o.r, x = o.x, c = o.c, pg = pagoDe(r.e);
    return [r.n, r.e, r.w, r.k ? nombreKasa(r.k) : "", r.g, nombreEstado(x.s), x.f, x.n, x.q, x.t ? horaCorta(x.t) : "",
      c ? CAL_TXT[c.l] : "", c ? c.n : "", c ? c.por.join(" · ") : "",
      pg ? (pg.v ? "cuota vencida" : "sí") : "no", pg ? (pg.o === "venta" ? "venta anotada en Miembros" : "en la web") : "", pg ? pg.d : "", pg && pg.c ? pg.c[0] + " de " + pg.c[1] : "",
      r.fuera || r.nb ? "no" : "sí", r.d, FUENTE[r.f] || r.f, r.us, r.uca, r.uc, OCUP[r.o] || r.o, r.v ? "sí" : "no", r.ll || "", r.lt || ""]
      .concat(P.map(function(q){ var v = (r.r || {})[q.id]; return v ? etiqueta(q, v) : ""; })).map(celda).join(",");
  });
  return "\ufeffnombre,correo,whatsapp,kasa,grupo,estado,volver_a_escribirle,nota,a_cargo_de,ultimo_cambio,calificacion,puntos,suma_por,pago_membresia,como_pago,dia_del_pago,cuotas,registrado_al_bootcamp,dia_de_registro,fuente,utm_source,utm_campaign,utm_content,ocupacion,pase_vip,pidio_llamada_1a1,quiere_resolver_en_su_llamada" + P.map(function(q){ return "," + celda(q.pregunta); }).join("") + "\n" + filas.join("\n");
}
function bajar(blob, nombre){
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
}

/* ---------- eventos ---------- */
$("#lk-f").addEventListener("submit", function(e){
  e.preventDefault();
  /* acepta también la línea entera copiada de Dokploy («ADMIN_TOKEN=…»), con comillas o espacios */
  token = $("#lk-p").value.replace(/^\s*ADMIN_TOKEN\s*=\s*/i, "").replace(/["'\s]/g, "");
  $("#lk-e").textContent = "";
  cargar(false);
});
document.addEventListener("click", function(e){
  var t = e.target.closest("[data-v],[data-go]");
  if (t) { ir(t.dataset.v || t.dataset.go); return; }
  var r = e.target.closest("#rng button");
  if (r && r.dataset.r !== periodo) { periodo = r.dataset.r; try { sessionStorage.setItem(PER, periodo); } catch(x){} cargar(false); return; }
  var tb = e.target.closest("#r-tab button");
  if (tb) { gTab = tb.dataset.t; gVer = 200; pRegistrados(); return; }
  var m = e.target.closest("#ch-m button");
  if (m) { metrica = m.dataset.m; pResumen(); }
});
$("#refrescar").addEventListener("click", function(){ cargar(true); });
$("#salir").addEventListener("click", function(){ cerrar(""); });
$("#e-q").addEventListener("input", function(){ if (R) pEsperan(); });
/* el nombre abre la ficha de esa persona ahí mismo, sin cambiar de página */
$("#e-rows").addEventListener("click", function(e){ var b = e.target.closest(".e-quien"); if (b) abrirFicha(b.getAttribute("data-e")); });
$("#e-o").addEventListener("change", function(){ if (R) pEsperan(); });
$("#r-q").addEventListener("input", function(){ gVer = 200; if (G) pRegistrados(); });
$("#r-k").addEventListener("change", function(){ gVer = 200; if (G) pRegistrados(); });
$("#r-f").addEventListener("change", function(){ gVer = 200; if (G) pRegistrados(); });
$("#r-l").addEventListener("change", function(){ gVer = 200; if (G) pRegistrados(); });
/* filtro por respuesta: primero la pregunta, después qué contestó */
$("#r-p").addEventListener("change", function(){
  var c = this.value, s = $("#r-pv");
  s.innerHTML = ""; s.hidden = !c;
  if (c){
    var ops = c === "ocupacion" ? Object.keys(OCUP).map(function(k){ return [k, OCUP[k]]; }) : ((pregs().filter(function(q){ return q.id === c; })[0] || {}).opciones || []).map(function(o){ return Array.isArray(o) ? o : [o.valor, o.texto]; });
    ops.forEach(function(o){ var e = document.createElement("option"); e.value = o[0]; e.textContent = o[1]; s.appendChild(e); });
  }
  gVer = 200; if (G) pRegistrados();
});
$("#r-pv").addEventListener("change", function(){ gVer = 200; if (G) pRegistrados(); });
$("#r-rows").addEventListener("click", function(e){ var b = e.target.closest(".p-ver"); if (b) abrirFicha(b.getAttribute("data-e")); });
$("#r-mas").addEventListener("click", function(){ gVer += 200; pRegistrados(); });
/* CRM */
$("#k-est").addEventListener("click", function(e){ var b = e.target.closest("button[data-s]"); if (!b) return; cFiltro = b.dataset.s; cVer = 200; if (G && C) pCrm(true); });
$("#k-q").addEventListener("input", function(){ cVer = 200; if (G && C) pCrm(true); });
$("#k-k").addEventListener("change", function(){ cVer = 200; if (G && C) pCrm(true); });
$("#k-c").addEventListener("change", function(){ cVer = 200; if (G && C) pCrm(true); });
$("#k-l").addEventListener("change", function(){ cVer = 200; if (G && C) pCrm(true); });
$("#k-r").addEventListener("change", function(){ cVer = 200; if (G && C) pCrm(true); });
$("#k-mas").addEventListener("click", function(){ cVer += 200; pCrm(true); });
$("#k-yo").value = cYo;
$("#k-yo").addEventListener("change", function(){ cYo = this.value.trim().slice(0, 40); this.value = cYo; try { localStorage.setItem(YO, cYo); } catch(e){} if (G && C) cuentaCrm(); });
$("#k-rows").addEventListener("change", function(e){
  var tr = e.target.closest("tr[data-e]"); if (!tr || !C) return;
  var t = e.target, cual = t.classList.contains("k-s") ? "estado" : t.classList.contains("k-f") ? "sigue" : t.classList.contains("k-n") ? "nota" : "";
  if (cual) guardarCrm(tr.getAttribute("data-e"), cual, t.value);
});
$("#k-rows").addEventListener("click", function(e){ var b = e.target.closest(".p-ver"); if (b) abrirFicha(b.closest("tr").getAttribute("data-e")); });
/* la ficha: se guarda al cambiar cada campo; se cierra con la ✕, con Escape o tocando afuera */
pf.addEventListener("change", function(e){
  if (!C || !pfE) return;
  var t = e.target, cual = t.classList.contains("pf-s") ? "estado" : t.classList.contains("pf-f") ? "sigue" : t.classList.contains("pf-nt") ? "nota" : t.classList.contains("pf-q") ? "quien" : "";
  if (cual) guardarCrm(pfE, cual, t.value);
});
pf.addEventListener("click", function(e){ if (e.target === pf || e.target.closest(".pf-x")) cerrarFicha(); });
pf.addEventListener("cancel", function(){ var a = document.activeElement; if (a && pf.contains(a) && a.blur) a.blur(); });
pf.addEventListener("close", function(){ pfE = ""; pf.classList.remove("ok", "mal"); });
$("#csv").addEventListener("click", function(){
  if (vista === "crm") { if (G && C) bajar(new Blob([csvCrm()], {type: "text/csv;charset=utf-8"}), "crm-bootcamp-" + hoyLima() + ".csv"); else avisar("Espera a que cargue la lista."); return; }
  if (vista === "reg") { if (G) bajar(new Blob([csvRegistrados()], {type: "text/csv;charset=utf-8"}), (gTab === "medias" ? "a-medias" : "registrados") + "-bootcamp.csv"); return; }
  pedir("/api/admin/respuestas.csv").then(function(r){ if (!r.ok) throw new Error("No se pudo descargar."); return r.blob(); }).then(function(b){
    var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "respuestas-bootcamp.csv";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }).catch(function(e){ avisar(e.message); });
});
/* ---------- miembros ---------- */
var M = null, mCargando = false;
var NIVEL = {basico: "Básico", premium: "Premium", vip: "VIP"};
var fecha = function(s){ return s ? new Date(s).toLocaleDateString("es-PE", {day: "numeric", month: "short", year: "2-digit"}) : "—"; };
function cargarMiembros(){
  if (mCargando) return;
  mCargando = true;
  pedir("/api/admin/miembros").then(function(r){ if (r.status === 401) { cerrar("La clave cambió. Vuelve a entrar."); throw null; } return r.json(); })
    .then(function(j){ if (!j.ok) throw new Error(j.error || "No se pudo leer la lista de miembros."); M = j; })
    .catch(function(e){ if (e) avisar(e.message); })
    .then(function(){ mCargando = false; if (vista === "mie" && D) pMiembros(); });
}
function pMiembros(){
  if (!M) { $("#m-rows").innerHTML = '<tr><td colspan="6" class="note">Cargando…</td></tr>'; cargarMiembros(); return; }
  var c = M.conteo;
  $("#n-mie").textContent = nf.format(c.total); $("#n-mie").hidden = !c.total;
  $("#m-kpis").innerHTML = kpi({l: "Miembros activos", n: nf.format(c.total), d: nf.format(c.basico) + " básico"}) + kpi({l: "Premium y VIP", n: nf.format(c.premium + c.vip), d: nf.format(c.vip) + " VIP"}) + kpi({l: "Cursos", n: nf.format(M.cursos), d: esc(M.faltan ? M.faltan + " archivos por subir" : nf.format(M.archivos) + " archivos")}) + kpi({l: "Correo de acceso", n: M.correoActivo ? "Activo" : "Apagado", d: M.accesoPronto ? "al pagar llega solo la confirmación: el acceso se manda al abrir" : M.whop ? "Whop conectado" : "falta MEMBRESIA_WHOP"}) + (M.oferta ? kpi({l: "Cupos de la oferta", n: nf.format(M.oferta.tomados) + " de " + nf.format(M.oferta.cupos), d: M.oferta.estado === "abierta" ? "quedan " + nf.format(M.oferta.quedan) : M.oferta.estado === "antes" ? "todavía no abre" : "ya cerró"}) : "");
  var q = $("#m-q").value.trim().toLowerCase(), f = $("#m-f").value;
  var filas = M.miembros.filter(function(m){
    if (f === "baja" ? m.activo : !m.activo) return false;
    if (f && f !== "baja" && m.nivel !== f && m.origen.split("+").indexOf(f) < 0) return false;
    return !q || (m.correo + " " + m.nombre).toLowerCase().indexOf(q) >= 0;
  });
  $("#m-n").textContent = nf.format(filas.length) + (filas.length === 1 ? " persona" : " personas");
  $("#m-rows").innerHTML = filas.slice(0, 500).map(function(m){
    return "<tr><td><b>" + esc(m.nombre || "—") + "</b><br><small class=\"mono\">" + esc(m.correo) + "</small></td><td><span class=\"chip\">" + esc(NIVEL[m.nivel] || m.nivel) + "</span></td><td>" + esc(m.origen) + (m.cuotas ? "<br><small>" + m.cuotas.pagadas + " de " + m.cuotas.total + " cuotas" + (m.cuotas.vence && m.activo ? " · la siguiente hasta el " + fecha(new Date(m.cuotas.vence).toISOString()) : "") + "</small>" : "") + (m.baja === "cuota" ? "<br><small><b>Cortado: cuota vencida</b></small>" : "") + "</td><td>" + fecha(m.desde) + "</td><td>" + fecha(m.ultimoAcceso) + (m.activo ? "<br><small>" + (m.clave ? "Ya creó su contraseña" : "Sin contraseña todavía") + "</small>" : "") + "</td><td class=\"m-acc\">" +
      (m.activo ? "<button class=\"lnk\" data-m=\"enlace\" data-e=\"" + esc(m.correo) + "\">Link</button> <button class=\"lnk\" data-m=\"enviar\" data-e=\"" + esc(m.correo) + "\">Reenviar correo</button> <button class=\"lnk\" data-m=\"baja\" data-e=\"" + esc(m.correo) + "\">Dar de baja</button>" : "<button class=\"lnk\" data-m=\"alta\" data-e=\"" + esc(m.correo) + "\" data-n=\"" + esc(m.nivel) + "\">Reactivar</button>") + "</td></tr>";
  }).join("") || '<tr><td colspan="6" class="note">Nadie todavía.</td></tr>';
}
function accionMiembro(cuerpo){
  return fetch("/api/admin/miembros", {method: "POST", headers: {Authorization: "Bearer " + token, "content-type": "application/json"}, body: JSON.stringify(cuerpo)})
    .then(function(r){ return r.json(); }).then(function(j){ if (!j.ok) throw new Error(j.error || "No se pudo."); return j; });
}
$("#m-q").addEventListener("input", function(){ if (M) pMiembros(); });
$("#m-f").addEventListener("change", function(){ if (M) pMiembros(); });
$("#m-alta").addEventListener("submit", function(e){
  e.preventDefault();
  var msg = $("#m-msg");
  accionMiembro({accion: "alta", correo: $("#m-correo").value, nombre: $("#m-nombre").value, nivel: $("#m-nivel").value, enviar: $("#m-enviar").checked, venta: $("#m-venta").checked})
    .then(function(j){ msg.textContent = "Listo: " + j.miembro.correo + (j.enviado === "ok" ? " · le llegó el correo con su acceso." : j.enviado ? " · el correo NO salió (" + j.enviado + "): usa «Link»." : "."); $("#m-correo").value = ""; $("#m-nombre").value = ""; $("#m-venta").checked = false; M = null; pMiembros(); })
    .catch(function(x){ msg.textContent = x.message; });
});
$("#m-rows").addEventListener("click", function(e){
  var b = e.target.closest("[data-m]"); if (!b) return;
  var accion = b.getAttribute("data-m"), correo = b.getAttribute("data-e");
  if (accion === "baja" && !window.confirm("¿Dar de baja a " + correo + "? Deja de poder entrar al momento.")) return;
  b.disabled = true;
  accionMiembro({accion: accion, correo: correo, nivel: b.getAttribute("data-n") || undefined}).then(function(j){
    if (accion === "enlace") {
      var listo = function(){ b.textContent = "Copiado ✓"; };
      if (navigator.clipboard) navigator.clipboard.writeText(j.link).then(listo, function(){ window.prompt("Copia el link:", j.link); });
      else window.prompt("Copia el link:", j.link);
    } else if (accion === "enviar") b.textContent = j.enviado === "ok" ? "Enviado ✓" : "No salió (" + j.enviado + ")";
    else { M = null; pMiembros(); }
  }).catch(function(x){ avisar(x.message); }).then(function(){ b.disabled = false; });
});

window.addEventListener("hashchange", function(){ ir(location.hash.slice(1), true); });
/* se actualiza solo cada 2 minutos mientras la pestaña está a la vista */
setInterval(function(){ if (token && D && !document.hidden) cargar(false); }, 120000);

ir(location.hash.slice(1), true);
if (token) cargar(false); else mostrarPuerta();
})();
