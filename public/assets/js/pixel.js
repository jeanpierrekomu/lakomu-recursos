/* Píxel de Meta (el código base que da Meta, en archivo propio porque la CSP no deja scripts en línea).
   Solo se carga si el servidor tiene META_PIXEL_ID. El registro lo marca landing.js con Lead y CompleteRegistration. */
(function(){
"use strict";
var yo = document.currentScript, id = yo && yo.getAttribute("data-pixel");
if (!id || window.fbq) return;
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
window.fbq("init", id);
window.fbq("track", "PageView");
})();
