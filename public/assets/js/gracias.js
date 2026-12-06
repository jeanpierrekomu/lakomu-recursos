(function(){
"use strict";
var n = "";
try { n = sessionStorage.getItem("lk_nombre") || ""; } catch(e){}
if (n) document.getElementById("g-nombre").textContent = ", " + n;
document.getElementById("g-titulo").focus({preventScroll:true});
})();
