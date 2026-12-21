/* Modo edición (solo en tu compu, con node servir.mjs). Botón «Editar página»:
   · tocas un texto y escribes encima
   · tocas una pieza (botón, título, foto, tarjeta, sección) y le salen flechas para moverla y un botón para eliminarla
   Guardar lo manda a ediciones.json y la página se vuelve a armar sola. No sale en la versión para publicar. */
(function(){
"use strict";
if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
var $$ = function(s, c){ return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
var editando = false, cambios = {}, original = {}, ocupado = false;
var pila = [], sel = null, sobre = null;
var estado = {quitados: {}};
try { estado = JSON.parse(document.getElementById("k-ed-estado").textContent); } catch (e) {}
var yaQuitados = Object.keys(estado.quitados || {});

var caja = document.createElement("div");
caja.className = "k-editor";
caja.innerHTML = '<button type="button" class="k-ed-abrir">✎ Editar página</button>' +
  '<ul class="k-ed-lista" hidden></ul>' +
  '<div class="k-ed-panel" hidden><div class="k-ed-info"><b>Modo edición</b><span class="k-ed-n"></span></div>' +
  '<button type="button" class="k-ed-deshacer" disabled>↶ Deshacer</button><button type="button" class="k-ed-elim" hidden></button>' +
  '<button type="button" class="k-ed-rest">Volver a lo original</button><button type="button" class="k-ed-cancel">Cancelar</button><button type="button" class="k-ed-guardar" disabled>Guardar</button></div>' +
  '<p class="k-ed-aviso" role="status" hidden></p>';
document.body.appendChild(caja);
var q = function(s){ return caja.querySelector(s); };
var abrir = q(".k-ed-abrir"), panel = q(".k-ed-panel"), cuenta = q(".k-ed-n"), guardar = q(".k-ed-guardar"), aviso = q(".k-ed-aviso"), deshacer = q(".k-ed-deshacer"), elim = q(".k-ed-elim"), lista = q(".k-ed-lista");

/* la barrita que sale sobre la pieza elegida */
var herr = document.createElement("div");
herr.className = "k-editor k-ed-herr"; herr.hidden = true;
herr.innerHTML = '<span class="k-ed-que"></span><button type="button" data-h="antes"></button><button type="button" data-h="despues"></button><button type="button" data-h="padre" title="Elegir el grupo que la contiene">⤴ Grupo</button><button type="button" data-h="quitar" class="k-ed-borrar">🗑 Eliminar</button>';
document.body.appendChild(herr);
var hQue = herr.querySelector(".k-ed-que"), hAntes = herr.querySelector('[data-h="antes"]'), hDesp = herr.querySelector('[data-h="despues"]'), hPadre = herr.querySelector('[data-h="padre"]');

function avisar(t, mal){ aviso.textContent = t; aviso.hidden = false; aviso.classList.toggle("mal", !!mal); clearTimeout(avisar.t); avisar.t = setTimeout(function(){ aviso.hidden = true; }, mal ? 7000 : 2600); }
function total(){ return Object.keys(cambios).length + pila.length; }
function pintaCuenta(){
  var n = total();
  cuenta.textContent = n ? n + (n === 1 ? " cambio sin guardar" : " cambios sin guardar") : "Toca un texto para escribir, o una pieza para moverla o eliminarla";
  guardar.disabled = !n || ocupado; deshacer.disabled = !pila.length;
  elim.hidden = !yaQuitados.length; elim.textContent = "Eliminados (" + yaQuitados.length + ")";
}
function limpio(t){ return t.replace(/\s+/g, " ").trim(); }

/* ---- piezas: nombre, hermanas, mover, eliminar ---- */
function nombre(el){
  var id = el.getAttribute("data-b");
  if (/^sec\./.test(id)) return "Sección";
  if (/^(nav|pie)\./.test(id) && !el.matches(".btn")) return "Enlace del menú";
  if (el.matches(".btn")) return "Botón";
  if (el.matches("h1,h2,h3")) return "Título";
  if (el.matches(".k-chip,.ceja")) return "Etiqueta";
  if (el.matches(".k-player")) return "Video";
  if (el.matches(".k-escena,figure")) return "Foto";
  if (el.matches("ul,ol,.acc,.resto,.galeria")) return "Grupo";
  if (el.matches("li")) return "Tarjeta";
  return "Texto";
}
function etiqueta(el){ var todo = limpio(el.innerText || el.textContent), t = todo.slice(0, 46); return nombre(el) + (t ? " · " + t + (todo.length > 46 ? "…" : "") : ""); }
function hermanas(el){ return Array.prototype.filter.call(el.parentNode.children, function(c){ return c.hasAttribute("data-b"); }); }
function padreDe(el){ return el.parentNode && el.parentNode.closest ? el.parentNode.closest("[data-b]") : null; }
function cambiar(a, b){ var m = document.createComment(""); a.replaceWith(m); b.replaceWith(a); m.replaceWith(b); }
function deLado(el, hs){ var otra = hs[hs.indexOf(el) + 1] || hs[hs.indexOf(el) - 1]; if (!otra) return false; var r = el.getBoundingClientRect(), o = otra.getBoundingClientRect(); return Math.abs(r.top - o.top) < Math.min(r.height, o.height) * .6 && Math.abs(r.left - o.left) > 8; }

function elegir(el){
  if (sel) sel.classList.remove("k-ed-sel");
  sel = el || null;
  if (sel) sel.classList.add("k-ed-sel");
  colocar();
}
function colocar(){
  if (!editando || !sel || !sel.isConnected){ herr.hidden = true; return; }
  var hs = hermanas(sel), i = hs.indexOf(sel), lado = deLado(sel, hs);
  hQue.textContent = nombre(sel);
  hAntes.textContent = lado ? "←" : "↑"; hDesp.textContent = lado ? "→" : "↓";
  hAntes.title = lado ? "Mover a la izquierda" : "Subir"; hDesp.title = lado ? "Mover a la derecha" : "Bajar";
  hAntes.disabled = i <= 0; hDesp.disabled = i < 0 || i >= hs.length - 1;
  hAntes.hidden = hDesp.hidden = hs.length < 2;
  hPadre.hidden = !padreDe(sel);
  herr.hidden = false;
  var r = sel.getBoundingClientRect(), alto = herr.offsetHeight, ancho = herr.offsetWidth;
  var barra = document.getElementById("barra"), tope = (barra ? barra.offsetHeight : 0) + 6;
  var fondo = window.innerHeight - alto - 90, y = r.top - alto - 8;
  if (y < tope) y = r.bottom + 8 <= fondo ? Math.max(tope, r.bottom + 8) : Math.max(tope, r.top + 8); /* sin sitio arriba: va debajo; si la pieza es muy alta, adentro */
  y = Math.min(y, fondo);
  herr.style.top = Math.round(y) + "px";
  herr.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8))) + "px";
}
function mover(dir){
  if (!sel) return; var hs = hermanas(sel), otra = hs[hs.indexOf(sel) + dir]; if (!otra) return;
  var el = sel; cambiar(el, otra);
  pila.push({tipo: "mover", el: el, otra: otra, grupo: el.parentNode});
  el.scrollIntoView({block: "nearest"}); colocar(); pintaCuenta();
}
function quitar(el){
  var hueco = document.createComment("quitado"), p = padreDe(el);
  pila.push({tipo: "quitar", el: el, hueco: hueco, id: el.getAttribute("data-b"), etiqueta: etiqueta(el)});
  el.classList.remove("k-ed-sel", "k-ed-sobre"); el.replaceWith(hueco);
  if (sel === el || (sel && !sel.isConnected)) elegir(null);
  pintaCuenta(); return p;
}
function atras(){
  var op = pila.pop(); if (!op) return;
  if (op.tipo === "mover"){ cambiar(op.el, op.otra); elegir(op.el); }
  else { op.hueco.replaceWith(op.el); elegir(op.el); op.el.scrollIntoView({block: "nearest"}); }
  pintaCuenta();
}
herr.addEventListener("click", function(e){
  var b = e.target.closest("[data-h]"); if (!b || !sel) return;
  var h = b.getAttribute("data-h");
  if (h === "antes") mover(-1); else if (h === "despues") mover(1);
  else if (h === "padre") elegir(padreDe(sel));
  else if (h === "quitar") quitar(sel);
});
deshacer.addEventListener("click", atras);

/* ---- entrar y salir ---- */
function entrar(){
  if (editando) return;
  editando = true; document.body.classList.add("k-editando"); abrir.hidden = true; panel.hidden = false;
  $$(".revela").forEach(function(x){ x.classList.add("visto"); });
  $$(".rejilla[hidden]").forEach(function(x){ x.hidden = false; x.setAttribute("data-ed-abierto", ""); });
  $$("[data-ed]").forEach(function(el){
    var c = el.getAttribute("data-ed"); if (!(c in original)) original[c] = el.textContent;
    try { el.contentEditable = "plaintext-only"; } catch (e) { el.contentEditable = "true"; }
    el.spellcheck = false;
  });
  $$("[data-ed-img]").forEach(function(fig){
    var b = document.createElement("button"); b.type = "button"; b.className = "k-ed-foto"; b.textContent = "Cambiar foto";
    b.addEventListener("click", function(){ elegirFoto(fig.getAttribute("data-ed-img")); });
    fig.appendChild(b);
  });
  $$("[data-ed-videos]").forEach(function(c){
    var b = document.createElement("button"); b.type = "button"; b.className = "k-ed-video"; b.textContent = "＋ Agregar video";
    b.addEventListener("click", elegirVideo); c.appendChild(b);
  });
  pintaCuenta();
}
function salir(){
  while (pila.length) atras();
  elegir(null); if (sobre) sobre.classList.remove("k-ed-sobre"); sobre = null;
  editando = false; document.body.classList.remove("k-editando"); abrir.hidden = false; panel.hidden = true; lista.hidden = true;
  $$("[data-ed]").forEach(function(el){ el.removeAttribute("contenteditable"); el.classList.remove("k-ed-cambio"); el.textContent = original[el.getAttribute("data-ed")]; });
  $$("[data-ed-abierto]").forEach(function(x){ x.hidden = true; x.removeAttribute("data-ed-abierto"); });
  $$(".k-ed-foto, .k-ed-video").forEach(function(b){ b.remove(); });
  cambios = {}; pintaCuenta();
}

/* ---- textos ---- */
document.addEventListener("input", function(e){
  var el = e.target.closest && e.target.closest("[data-ed]"); if (!el || !editando) return;
  var c = el.getAttribute("data-ed"), v = el.textContent, cambio = limpio(v) !== limpio(original[c]);
  $$('[data-ed="' + c + '"]').forEach(function(o){ if (o !== el) o.textContent = v; o.classList.toggle("k-ed-cambio", cambio); });
  if (cambio) cambios[c] = limpio(v); else delete cambios[c];
  pintaCuenta(); colocar();
});
document.addEventListener("keydown", function(e){
  if (!editando) return;
  var el = e.target.closest && e.target.closest("[data-ed]");
  if (el && (e.key === "Enter" || e.key === "Escape")){ e.preventDefault(); el.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s"){ e.preventDefault(); if (!guardar.disabled) guardar.click(); return; }
  if (el) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z"){ e.preventDefault(); atras(); }
  else if (e.key === "Escape") elegir(null);
  else if (sel && (e.key === "Delete" || e.key === "Backspace")){ e.preventDefault(); quitar(sel); }
});
document.addEventListener("paste", function(e){
  var el = e.target.closest && e.target.closest("[data-ed]"); if (!el || !editando) return;
  e.preventDefault(); document.execCommand("insertText", false, limpio((e.clipboardData || window.clipboardData).getData("text")));
});
/* mientras editas, los botones y enlaces de la página no hacen nada: un toque elige la pieza */
function esMio(t){ return t.closest && t.closest(".k-editor, .k-ed-foto, .k-ed-video"); }
["click", "submit", "dragstart"].forEach(function(tipo){
  document.addEventListener(tipo, function(e){
    if (!editando || esMio(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    if (tipo === "click"){ lista.hidden = true; elegir(e.target.closest ? e.target.closest("[data-b]") : null); }
  }, true);
});
document.addEventListener("mouseover", function(e){
  if (!editando) return;
  var b = esMio(e.target) ? null : (e.target.closest ? e.target.closest("[data-b]") : null);
  if (b === sobre) return;
  if (sobre) sobre.classList.remove("k-ed-sobre");
  sobre = b; if (sobre) sobre.classList.add("k-ed-sobre");
});
window.addEventListener("scroll", colocar, {passive: true}); window.addEventListener("resize", colocar);
window.addEventListener("beforeunload", function(e){ if (editando && total() && !ocupado){ e.preventDefault(); e.returnValue = ""; } });

/* ---- guardar ---- */
function enviar(ruta, opciones, bien, espera){
  ocupado = true; pintaCuenta(); avisar(espera || "Guardando…"); clearTimeout(avisar.t);
  fetch(ruta, opciones).then(function(r){ return r.json().then(function(j){ if (!r.ok || !j.ok) throw new Error(j.error || "no se pudo guardar"); return j; }); })
    .then(function(){ sessionStorage.setItem("k-ed-vuelta", JSON.stringify({y: window.scrollY, t: bien, editar: bien !== "Volvió a lo original"})); location.reload(); })
    .catch(function(err){ ocupado = false; pintaCuenta(); avisar("No se guardó: " + err.message, true); });
}
function json(datos){ return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(datos)}; }
abrir.addEventListener("click", entrar);
q(".k-ed-cancel").addEventListener("click", salir);
guardar.addEventListener("click", function(){
  /* un texto que dejaste vacío: se elimina su pieza (si es lo único que tiene) */
  var vacios = Object.keys(cambios).filter(function(c){ return !cambios[c] && c.indexOf("k:diarios.videos.") !== 0; }); /* el nombre y la frase de un video sí pueden quedar vacíos */
  for (var i = 0; i < vacios.length; i++){
    var el = $$('[data-ed="' + vacios[i] + '"]')[0], b = el && el.closest("[data-b]");
    if (b && $$("[data-ed]", b).length === 1){ quitar(b); pila[pila.length - 1].etiqueta = nombre(b) + " · " + limpio(original[vacios[i]] || "").slice(0, 46); delete cambios[vacios[i]]; }
    else if (el){ avisar("Dejaste un texto vacío. Escribe algo ahí o elimina la pieza con 🗑", true); el.focus(); return; }
    else delete cambios[vacios[i]];
  }
  var quitados = {}, grupos = [], orden = [];
  pila.forEach(function(op){
    if (op.tipo === "quitar") quitados[op.id] = op.etiqueta;
    else if (grupos.indexOf(op.grupo) < 0) grupos.push(op.grupo);
  });
  grupos.forEach(function(g){ if (!g.isConnected) return; var ids = Array.prototype.filter.call(g.children, function(c){ return c.hasAttribute("data-b"); }).map(function(c){ return c.getAttribute("data-b"); }); if (ids.length > 1) orden.push(ids); });
  enviar("/_editor/guardar", json({cambios: cambios, quitados: quitados, orden: orden}), "Guardado");
});
q(".k-ed-rest").addEventListener("click", function(){
  if (!window.confirm("Esto borra TODO lo que cambiaste desde la página (textos, foto, lo que moviste y lo que eliminaste) y vuelve a lo original. ¿Seguro?")) return;
  enviar("/_editor/restaurar", {method: "POST"}, "Volvió a lo original");
});
/* lo eliminado y guardado se puede traer de vuelta */
elim.addEventListener("click", function(){
  if (!lista.hidden){ lista.hidden = true; return; }
  lista.innerHTML = "";
  yaQuitados.forEach(function(id){
    var li = document.createElement("li"), s = document.createElement("span"), b = document.createElement("button");
    s.textContent = estado.quitados[id] || id; b.type = "button"; b.textContent = "Recuperar";
    b.addEventListener("click", function(){ if (total() && !window.confirm("Tienes cambios sin guardar que se van a perder. ¿Recuperar igual?")) return; pila = []; cambios = {}; enviar("/_editor/recuperar", json({id: id}), "Recuperado"); });
    li.appendChild(s); li.appendChild(b); lista.appendChild(li);
  });
  lista.hidden = false;
});
function sinPerder(){ return !total() || window.confirm("Tienes cambios sin guardar que se van a perder (guárdalos primero). ¿Seguir igual?"); }
function elegirVideo(){
  if (!sinPerder()) return;
  var inp = document.createElement("input"); inp.type = "file"; inp.accept = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm";
  inp.addEventListener("change", function(){
    var a = inp.files && inp.files[0]; if (!a) return;
    if (a.size > 700 * 1024 * 1024){ avisar("El video pesa más de 700 MB. Prueba con uno más liviano", true); return; }
    pila = []; cambios = {};
    enviar("/_editor/video?nombre=" + encodeURIComponent(a.name), {method: "POST", headers: {"Content-Type": "application/octet-stream"}, body: a}, "Video agregado", "Subiendo y preparando el video… puede tardar un par de minutos, no cierres la página");
  });
  inp.click();
}
function elegirFoto(clave){
  if (!sinPerder()) return;
  var inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/jpeg,image/png,image/webp";
  inp.addEventListener("change", function(){
    var a = inp.files && inp.files[0]; if (!a) return;
    if (a.size > 15 * 1024 * 1024){ avisar("La foto pesa más de 15 MB. Prueba con una más liviana", true); return; }
    pila = []; cambios = {};
    enviar("/_editor/subir?clave=" + encodeURIComponent(clave) + "&nombre=" + encodeURIComponent(a.name), {method: "POST", headers: {"Content-Type": "application/octet-stream"}, body: a}, "Foto cambiada");
  });
  inp.click();
}

/* al volver de guardar: sigues editando, en la misma altura de la página */
pintaCuenta();
try {
  var vuelta = JSON.parse(sessionStorage.getItem("k-ed-vuelta") || "null");
  if (vuelta){
    sessionStorage.removeItem("k-ed-vuelta"); document.documentElement.style.scrollBehavior = "auto";
    if (vuelta.editar) entrar();
    window.scrollTo(0, vuelta.y); avisar(vuelta.t + " ✓");
  }
} catch (e) {}
})();
