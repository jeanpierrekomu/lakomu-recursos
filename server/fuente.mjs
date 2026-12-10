// Regla de FUENTE (paquete v1.6, §5.3), en este orden:
// 1. utm_content empieza con kw-webinar → manychat
// 2. utm_source: manychat → manychat · email → correo · meta → anuncio · dario → dario
// 3. cualquier otro valor o vacío → organico
const POR_SOURCE = { manychat: "manychat", email: "correo", meta: "anuncio", dario: "dario" };

export function calcularFuente({ utm_source = "", utm_content = "" } = {}) {
  const c = String(utm_content ?? "").toLowerCase().trim();
  const s = String(utm_source ?? "").toLowerCase().trim();
  if (c.startsWith("kw-webinar")) return "manychat";
  return POR_SOURCE[s] || "organico";
}

export function limpiarUtm(v) {
  return (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/[^\w.\-~+%@ ]/g, "").trim().slice(0, 100);
}
