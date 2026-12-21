// Casas de La Komu: según lo que contesta en el registro, cada persona cae en una casa
// (ahorrador, emprendedor o inversionista) y entra al grupo de WhatsApp de esa casa.
// La regla vive en config/evento.json (formulario.casas): se revisan en orden y gana la primera que coincide.

/** Una condición es {campo: [valores]}; todas sus claves tienen que coincidir. */
function coincide(cond, r) {
  return Object.entries(cond).every(([campo, valores]) => valores.includes(r[campo]));
}

/** Casa de una persona a partir de su ocupación y sus respuestas del onboarding. */
export function casaDe(cfgCasas, ocupacion, perfil = {}) {
  if (!cfgCasas?.lista?.length) return "";
  const r = { ocupacion, ...perfil };
  const casa = cfgCasas.lista.find((c) => (c.cuando || []).some((cond) => coincide(cond, r)));
  return casa ? casa.id : cfgCasas.porDefecto || cfgCasas.lista[0].id;
}

const separar = (v) => String(v || "").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

/** Links generales: WHATSAPP_GRUPOS (o WHATSAPP_GRUPO_URL). Sirven para las casas que no tienen links propios. */
export function gruposWhatsapp(env) {
  return separar(env.WHATSAPP_GRUPOS || env.WHATSAPP_GRUPO_URL);
}

/**
 * Grupos de cada casa: WHATSAPP_GRUPOS_<CASA> (por ejemplo WHATSAPP_GRUPOS_INVERSIONISTA), separados por coma.
 * Se pueden poner los que hagan falta: cuando uno se llene (WhatsApp corta en 1.024), se suma otro link.
 * Una casa sin links propios usa los generales. Devuelve { casa: { grupos, propios } }.
 */
export function gruposPorCasa(cfgCasas, env) {
  const generales = gruposWhatsapp(env);
  const out = {};
  for (const c of cfgCasas?.lista || []) {
    const propios = separar(env["WHATSAPP_GRUPOS_" + c.id.toUpperCase()]);
    out[c.id] = { grupos: propios.length ? propios : generales, propios: propios.length > 0 };
  }
  return out;
}

/** Todos los links configurados, sin repetir (para revisar que sean de WhatsApp). */
export function todosLosGrupos(cfgCasas, env) {
  const s = new Set(gruposWhatsapp(env));
  for (const v of Object.values(gruposPorCasa(cfgCasas, env))) v.grupos.forEach((g) => s.add(g));
  return [...s];
}

/** El píxel de Meta solo se enciende con META_PIXEL_ID (un número). Así la vista de prueba no ensucia los datos de los ads. */
export function pixelMeta(env) {
  const id = String(env.META_PIXEL_ID || "").trim();
  return /^\d{10,20}$/.test(id) ? id : "";
}
