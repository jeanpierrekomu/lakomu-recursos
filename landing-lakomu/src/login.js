/* Login de muestra: no lee, no guarda ni manda lo que se escriba. Solo pasa a la zona de adentro. */
(function(){
"use strict";
var f = document.getElementById("k-form");
if (f) f.addEventListener("submit", function(e){ e.preventDefault(); f.reset(); location.href = "../adentro/"; });
})();
