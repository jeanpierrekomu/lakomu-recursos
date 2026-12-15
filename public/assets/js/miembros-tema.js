// El tema (claro u oscuro) se pone antes de pintar, para que la página no parpadee. «auto» sigue al sistema.
(() => {
  let t = "auto";
  try { t = localStorage.getItem("lk_tema") || "auto"; } catch {}
  const oscuro = t === "oscuro" || (t !== "claro" && !matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.tema = oscuro ? "oscuro" : "claro";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", oscuro ? "#101130" : "#FBF3E2");
})();
