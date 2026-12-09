/* Panel /admin: pide la clave, trae /api/admin/metricas y dibuja. Sin librerías (la CSP no deja scripts de afuera). */
(function(){
"use strict";
var $ = function(id){ return document.getElementById(id); };
var CLAVE = "lk_admin";
/* miles con punto y decimales con coma, como se escribe en La Komu (10.000; 23,4 %) */
var nf = new Intl.NumberFormat("es-AR");
var pct = function(x, dec){ return x == null ? "—" : (x * 100).toLocaleString("es-AR", {maximumFractionDigits: dec == null ? 1 : dec}) + " %"; };
var token = "";
try { token = sessionStorage.getItem(CLAVE) || ""; } catch(e){}
var datos = null;

function el(tag, clase, texto){ var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
function vaciar(n){ while (n.firstChild) n.removeChild(n.firstChild); }

function pedir(ruta){
  return fetch(ruta, {headers: {Authorization: "Bearer " + token}, cache: "no-store"});
}

function entrar(forzar){
  var b = $("refrescar"); b.disabled = true;
  return pedir("/api/admin/metricas" + (forzar ? "?refrescar=1" : "")).then(function(r){
    if (r.status === 401) { salir("esa clave no es. cópiala de Dokploy › Environment: lo que va después de ADMIN_TOKEN= (48 letras y números)"); return; }
    return r.json().then(function(j){
      if (!j.ok) throw new Error(j.error || "no se pudo cargar");
      try { sessionStorage.setItem(CLAVE, token); } catch(e){}
      datos = j; $("login").hidden = true; $("panel").hidden = false; $("acciones").hidden = false;
      dibujar(j);
    });
  }).catch(function(e){
    if (!datos) { $("login").hidden = false; mostrarError(e.message || "no se pudo cargar"); }
    else { $("aviso").textContent = e.message || "no se pudo actualizar"; $("aviso").hidden = false; }
  }).then(function(){ b.disabled = false; });
}

function mostrarError(t){ var e = $("error"); e.textContent = t; e.hidden = false; }

function salir(msg){
  token = ""; datos = null;
  try { sessionStorage.removeItem(CLAVE); } catch(e){}
  $("panel").hidden = true; $("acciones").hidden = true; $("login").hidden = false;
  $("token").value = "";
  if (msg) mostrarError(msg); else $("error").hidden = true;
  $("token").focus();
}

/* ---- tooltip ---- */
var tip = $("tip");
function mostrarTip(e, texto){
  tip.textContent = texto; tip.hidden = false;
  var r = e.currentTarget.getBoundingClientRect();
  var x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
  var y = r.top - tip.offsetHeight - 8; if (y < 8) y = r.bottom + 8;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
function ocultarTip(){ tip.hidden = true; }
window.addEventListener("scroll", ocultarTip, {passive: true});

function diaCorto(d){ var p = d.split("-"); return Number(p[2]) + "/" + Number(p[1]); }
function diaLargo(d){ return new Date(d + "T12:00:00Z").toLocaleDateString("es-PE", {weekday: "short", day: "numeric", month: "short", timeZone: "UTC"}); }

/* Columnas por día: una sola serie, número solo en la más alta y en la última. */
function columnas(nodo, serie, campo, nombre){
  vaciar(nodo);
  var padre = nodo.parentNode, ejes = padre.querySelector(".p-ejes"); if (ejes) ejes.remove();
  if (!serie.length || serie.every(function(s){ return !s[campo]; })) { nodo.appendChild(el("p", "p-vacio", "todavía no hay " + nombre)); return; }
  var max = Math.max.apply(null, serie.map(function(s){ return s[campo]; })) || 1;
  var iMax = serie.map(function(s){ return s[campo]; }).lastIndexOf(max);
  serie.forEach(function(s, i){
    var c = el("div", "p-col"); c.tabIndex = 0;
    var alto = Math.round(s[campo] / max * 150);
    c.style.setProperty("--h", alto + "px");
    var barra = el("i"); barra.style.height = alto + "px"; c.appendChild(barra);
    if ((i === iMax || i === serie.length - 1) && s[campo]) c.appendChild(el("b", null, nf.format(s[campo])));
    var texto = diaLargo(s.dia) + ": " + nf.format(s[campo]) + " " + nombre;
    c.setAttribute("aria-label", texto);
    c.addEventListener("mouseenter", function(e){ mostrarTip(e, texto); });
    c.addEventListener("focus", function(e){ mostrarTip(e, texto); });
    c.addEventListener("mouseleave", ocultarTip); c.addEventListener("blur", ocultarTip);
    nodo.appendChild(c);
  });
  var ej = el("div", "p-ejes");
  ej.appendChild(el("span", null, diaCorto(serie[0].dia)));
  ej.appendChild(el("span", null, diaCorto(serie[serie.length - 1].dia)));
  nodo.insertAdjacentElement("afterend", ej);
}

/* Barras horizontales: el nombre a la izquierda, un número en la punta; el % va en el tooltip. */
function barras(nodo, filas, opciones){
  opciones = opciones || {};
  vaciar(nodo);
  var total = opciones.total || filas.reduce(function(s, f){ return s + f.n; }, 0);
  var lista = filas.slice(0, opciones.tope || 12);
  if (filas.length > lista.length) {
    var resto = filas.slice(lista.length).reduce(function(s, f){ return s + f.n; }, 0);
    lista.push({texto: "otros (" + (filas.length - lista.length) + ")", n: resto});
  }
  if (!lista.length || !total && !opciones.escala) { nodo.appendChild(el("p", "p-vacio", "todavía no hay datos")); return; }
  var escala = opciones.escala || Math.max.apply(null, lista.map(function(f){ return f.n; })) || 1;
  lista.forEach(function(f){
    var fila = el("div", "p-barra" + (f.clase ? " " + f.clase : ""));
    var t = el("span", "t", f.texto);
    if (f.estado) t.appendChild(el("span", "p-estado", f.estado));
    fila.appendChild(t);
    var n = el("span", "n", nf.format(f.n));
    if (opciones.conPct && total) n.appendChild(el("small", null, pct(f.n / total, 0)));
    fila.appendChild(n);
    var r = el("div", "r"), s = el("span"); s.style.width = Math.min(100, f.n / escala * 100) + "%"; r.appendChild(s); fila.appendChild(r);
    var texto = f.tip || (f.texto + ": " + nf.format(f.n) + (total ? " (" + pct(f.n / total) + ")" : ""));
    fila.tabIndex = 0;
    fila.addEventListener("mouseenter", function(e){ mostrarTip(e, texto); });
    fila.addEventListener("focus", function(e){ mostrarTip(e, texto); });
    fila.addEventListener("mouseleave", ocultarTip); fila.addEventListener("blur", ocultarTip);
    nodo.appendChild(fila);
  });
}

function dibujar(d){
  var fecha = new Date(d.actualizado);
  $("actualizado").textContent = "actualizado " + fecha.toLocaleTimeString("es-PE", {hour: "numeric", minute: "2-digit"});
  $("aviso").hidden = !d.aviso; $("aviso").textContent = d.aviso || "";

  $("k-total").textContent = nf.format(d.total);
  var avance = Math.min(1, d.total / d.meta);
  $("k-relleno").style.width = (avance * 100) + "%";
  $("k-barra").setAttribute("aria-valuemax", d.meta); $("k-barra").setAttribute("aria-valuenow", d.total);
  $("k-meta").textContent = pct(d.total / d.meta) + " de la meta de " + nf.format(d.meta);
  $("k-hoy").textContent = nf.format(d.hoy);
  $("k-ayer").textContent = "ayer " + nf.format(d.ayer);
  $("k-visitas").textContent = nf.format(d.visitas.unicas);
  $("k-visitas-hoy").textContent = "hoy " + nf.format(d.visitas.hoy) + " · " + nf.format(d.visitas.vistas) + " vistas en total";
  $("k-conv").textContent = pct(d.conversion);

  columnas($("c-registros"), d.serie, "registros", "registros");
  columnas($("c-visitas"), d.serie, "visitas", "visitantes");
  var tb = $("t-dias"); vaciar(tb);
  d.serie.slice().reverse().forEach(function(s){
    var tr = el("tr");
    [diaLargo(s.dia), nf.format(s.registros), nf.format(s.visitas), s.visitas ? pct(s.registros / s.visitas) : "—"].forEach(function(v){ tr.appendChild(el("td", null, v)); });
    tb.appendChild(tr);
  });

  barras($("b-casas"), d.porCasa, {conPct: true});

  var lleno = 0;
  var grupos = d.grupos.map(function(g){
    var f = {texto: g.texto, n: g.n, tip: g.texto + ": " + nf.format(g.n) + " de " + nf.format(g.max) + " (" + pct(g.n / g.max, 0) + ")"};
    if (g.n >= g.max) { f.clase = "lleno"; f.estado = "lleno"; lleno++; }
    else if (g.n >= g.max * 0.9) { f.clase = "casi"; f.estado = "casi lleno"; }
    return f;
  });
  $("g-sub").textContent = "la barra completa son " + nf.format(d.grupos[0] ? d.grupos[0].max : 1024) + " personas, el tope de un grupo" + (lleno ? " · " + lleno + " lleno(s): hay que abrir otro" : "");
  barras($("b-grupos"), grupos, {escala: d.grupos[0] ? d.grupos[0].max : 1024, tope: 30});

  var tf = $("t-fuentes").tBodies[0]; vaciar(tf);
  d.porFuente.forEach(function(f){
    var tr = el("tr");
    [f.texto, nf.format(f.n), f.visitas ? nf.format(f.visitas) : "—", pct(f.conversion)].forEach(function(v){ tr.appendChild(el("td", null, v)); });
    tf.appendChild(tr);
  });

  barras($("b-source"), d.utmSource, {conPct: true});
  barras($("b-campaign"), d.utmCampaign, {conPct: true});
  barras($("b-content"), d.utmContent, {conPct: true});
  barras($("b-ocupacion"), d.ocupacion, {conPct: true});

  var cont = $("preguntas"); vaciar(cont);
  d.preguntas.forEach(function(q){
    var b = el("div");
    b.appendChild(el("h3", null, q.pregunta));
    b.appendChild(el("p", "p-sub", nf.format(q.respondieron) + " respondieron"));
    var lista = el("div", "p-barras"); b.appendChild(lista);
    barras(lista, q.opciones.map(function(o){ return {texto: o.texto, n: o.n}; }), {conPct: true, total: q.respondieron});
    cont.appendChild(b);
  });
}

$("login").addEventListener("submit", function(e){
  e.preventDefault();
  /* acepta también la línea entera copiada de Dokploy («ADMIN_TOKEN=…»), con comillas o espacios */
  token = $("token").value.replace(/^\s*ADMIN_TOKEN\s*=\s*/i, "").replace(/["'\s]/g, ""); $("error").hidden = true;
  entrar(false);
});
$("refrescar").addEventListener("click", function(){ entrar(true); });
$("salir").addEventListener("click", function(){ salir(); });
$("csv").addEventListener("click", function(){
  pedir("/api/admin/respuestas.csv").then(function(r){
    if (!r.ok) throw new Error("no se pudo bajar");
    return r.blob();
  }).then(function(b){
    var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "respuestas-bootcamp.csv";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }).catch(function(e){ $("aviso").textContent = e.message; $("aviso").hidden = false; });
});
/* se actualiza solo cada 2 minutos mientras la pestaña está a la vista */
setInterval(function(){ if (token && datos && !document.hidden) entrar(false); }, 120000);

if (token) entrar(false); else $("token").focus();
})();
