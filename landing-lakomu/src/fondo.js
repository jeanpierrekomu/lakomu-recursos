/* Fondo dinámico: estrellas que titilan, luciérnagas doradas que suben y, cada tanto, una estrella fugaz.
   En píxeles cuadrados, como el arte de La Komu. Se detiene cuando no se ve y queda quieto si la persona pidió menos movimiento. */
(function(){
"use strict";
var quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function fondo(cv){
  var ctx = cv.getContext("2d"), W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
  var cielo = +(cv.getAttribute("data-cielo") || 1), dens = +(cv.getAttribute("data-fondo") || 1), est = [], luc = [], fug = null, visible = true, t0 = 0, raf = 0;
  var R = Math.random;
  function nuevaLuc(inicio){ return {x: R() * W, y: inicio ? R() * H : H + 8, vy: 8 + R() * 20, vx: (R() - .5) * 10, s: R() < .3 ? 4 : 3, f: R() * 6.28}; }
  function medir(){
    var r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    est = []; luc = [];
    var n = Math.min(260, Math.round(W * H * cielo / 8500 * dens)), m = Math.min(46, Math.round(W / 55 * dens)), i;
    for (i = 0; i < n; i++) est.push({x: R() * W, y: R() * H * cielo, s: R() < .14 ? 3 : 2, f: R() * 6.28, v: .5 + R() * 1.7});
    for (i = 0; i < m; i++) luc.push(nuevaLuc(true));
    if (quieto) pintar(0);
  }
  function pintar(t){
    var dt = Math.min(.05, (t - t0) / 1000 || 0), s = t / 1000, i, e, a; t0 = t;
    ctx.clearRect(0, 0, W, H);
    for (i = 0; i < est.length; i++){ e = est[i]; a = .18 + .72 * Math.abs(Math.sin(s * e.v + e.f)); ctx.fillStyle = "rgba(255,247,230," + a.toFixed(3) + ")"; ctx.fillRect(Math.round(e.x), Math.round(e.y), e.s, e.s); }
    for (i = 0; i < luc.length; i++){
      e = luc[i]; e.y -= e.vy * dt; e.x += e.vx * dt + Math.sin(s * 1.1 + e.f) * .35;
      if (e.y < -10 || e.x < -10 || e.x > W + 10) luc[i] = e = nuevaLuc(false);
      a = (.2 + .65 * Math.abs(Math.sin(s * 1.4 + e.f))) * Math.min(1, e.y / (H * .25));
      ctx.fillStyle = "rgba(251,169,32," + (a * .22).toFixed(3) + ")"; ctx.fillRect(Math.round(e.x) - e.s, Math.round(e.y) - e.s, e.s * 3, e.s * 3);
      ctx.fillStyle = "rgba(255,214,120," + a.toFixed(3) + ")"; ctx.fillRect(Math.round(e.x), Math.round(e.y), e.s, e.s);
    }
    if (!fug && !quieto && R() < dt * .14) fug = {x: R() * W * .7, y: R() * H * .3, vx: 380 + R() * 160, vy: 130 + R() * 70, vida: 0};
    if (fug){
      fug.vida += dt; fug.x += fug.vx * dt; fug.y += fug.vy * dt;
      for (i = 0; i < 7; i++){ a = (1 - i / 7) * Math.max(0, 1 - fug.vida / .9); ctx.fillStyle = "rgba(255,247,230," + a.toFixed(3) + ")"; ctx.fillRect(Math.round(fug.x - i * fug.vx * .012), Math.round(fug.y - i * fug.vy * .012), 3, 3); }
      if (fug.vida > .9 || fug.x > W + 40) fug = null;
    }
    if (!quieto && visible) raf = requestAnimationFrame(pintar);
  }
  function arrancar(){ cancelAnimationFrame(raf); if (!quieto && visible) raf = requestAnimationFrame(pintar); }
  medir();
  var tm; window.addEventListener("resize", function(){ clearTimeout(tm); tm = setTimeout(function(){ medir(); arrancar(); }, 150); });
  if ("IntersectionObserver" in window) new IntersectionObserver(function(es){ visible = es[es.length - 1].isIntersecting; arrancar(); }).observe(cv);
  document.addEventListener("visibilitychange", function(){ if (document.hidden) cancelAnimationFrame(raf); else arrancar(); });
  arrancar();
}
Array.prototype.forEach.call(document.querySelectorAll("canvas[data-fondo]"), fondo);
})();
