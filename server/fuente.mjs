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
  // Solo texto o número: un objeto o una lista que llegue por JSON no se vuelve «[object Object]». Se conservan las letras con
  // tilde y la ñ (los nombres de campaña de Meta las traen); se quita lo que no sea letra, número, espacio o _ . - ~ + % @.
  return (typeof v === "string" || typeof v === "number" ? String(v) : "").normalize("NFC").replace(/[^\p{L}\p{N}_.\-~+%@ ]/gu, "").trim().slice(0, 100);
}
