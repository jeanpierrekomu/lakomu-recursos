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

/**
 * Cada link que se reparte (correo, bio de Instagram, anuncio…) se reconoce por su utm_source + utm_content.
 * La clave va en minúsculas: «Bio-Rodrigo» y «bio-rodrigo» son el mismo link.
 */
export function claveLink(utm_source = "", utm_content = "") {
  return `${limpiarUtm(utm_source).toLowerCase()}|${limpiarUtm(utm_content).toLowerCase()}`;
}

// Los links que se le dieron a Rodrigo (Downloads/Links UTM - Camino al Millon.txt), con un nombre que se entienda sin saber de UTM.
const LINKS = {
  "instagram|bio-lakomu": "Bio de Instagram de La Komu",
  "instagram|bio-rodrigo": "Bio de Instagram de Rodrigo",
  "instagram|historias": "Historias de Instagram",
  "email|recordatorio-incompleto": "Correo automático «te falta un paso»",
  "dario|": "DMs de Darío",
  "|": "Sin link (entró directo o se lo pasaron)",
};

/** Nombre del link para el panel. Los que no están en la lista se arman con su fuente y su utm_content. */
export function textoLink(clave) {
  if (LINKS[clave]) return LINKS[clave];
  const [s = "", c = ""] = String(clave).split("|");
  let m;
  if (s === "email") {
    if ((m = c.match(/^invitacion-?(\d+)$/))) return `Correo a la lista · invitación ${m[1]}`;
    if ((m = c.match(/^recordatorio-?(\d+)$/))) return `Correo a la lista · recordatorio ${m[1]}`;
    return c ? `Correo · ${c}` : "Correo (sin detalle)";
  }
  if (c.startsWith("kw-")) return `ManyChat · palabra «${c.slice(3)}»`;
  if (s === "manychat") return c ? `ManyChat · ${c}` : "ManyChat";
  if (s === "meta") return c ? `Anuncio de Meta · ${c}` : "Anuncios de Meta (sin nombre de anuncio)";
  if (s === "dario") return `DMs de Darío · ${c}`;
  if (s === "instagram") return c ? `Instagram · ${c}` : "Instagram (sin detalle)";
  return [s, c].filter(Boolean).join(" · ");
}

// Links cortos (pedido de Rodrigo, 2026-12-10): lakomu.org/rodrigo es lo mismo que el link largo con sus UTM.
// El servidor redirige al link largo, así el panel los cuenta igual que siempre. Los links largos siguen funcionando.
const UTM_BASE = "utm_campaign=bootcamp-dic-2026";
export const LINKS_CORTOS = {
  rodrigo: `${UTM_BASE}&utm_source=instagram&utm_medium=organico&utm_content=bio-rodrigo`,
  komu: `${UTM_BASE}&utm_source=instagram&utm_medium=organico&utm_content=bio-lakomu`,
  historias: `${UTM_BASE}&utm_source=instagram&utm_medium=organico&utm_content=historias`,
  correo: `${UTM_BASE}&utm_source=email&utm_medium=correo&utm_content=invitacion-1`,
  dario: `${UTM_BASE}&utm_source=dario&utm_medium=dm`,
};

/** Si la ruta es un link corto (/rodrigo, /Rodrigo/, …), a dónde redirige; si no, null. Lo que traiga el link (fbclid…) se conserva. */
export function destinoCorto(ruta, search = "") {
  const k = String(ruta || "").toLowerCase().replace(/^\/+|\/+$/g, "");
  if (!Object.hasOwn(LINKS_CORTOS, k)) return null;
  const extra = String(search || "").replace(/^\?/, "");
  return `/bootcamp/?${LINKS_CORTOS[k]}${extra ? "&" + extra : ""}`;
}
