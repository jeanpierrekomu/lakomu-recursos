import { calcularFuente, limpiarUtm } from "./fuente.mjs";

/**
 * Preguntas del onboarding (config: formulario.onboarding.preguntas). En la página son obligatorias; acá se
 * aceptan vacías para no perder un registro que llegue sin JavaScript.
 * Se guarda una respuesta solo si es una de sus opciones y si su condición «si» se cumple
 * con lo que la persona contestó antes (así una rama que no le tocaba no se cuela).
 */
export function validarPerfil(perfil, ocupacion, preguntas) {
  const p = perfil && typeof perfil === "object" ? perfil : {};
  const ok = {};
  const valor = (campo) => (campo === "ocupacion" ? ocupacion : ok[campo]);
  for (const q of preguntas) {
    const v = txt(p[q.id]);
    if (!v || !q.opciones.some(([o]) => o === v)) continue;
    if (q.si && !Object.entries(q.si).every(([campo, vals]) => vals.includes(valor(campo)))) continue;
    ok[q.id] = v;
  }
  return ok;
}

/** Reunión 9-dic: la kasa la asigna el algoritmo con las respuestas (reglas en config). Empate: gana la que va primero. */
export function asignarKasa(ocupacion, perfil, kasaCfg) {
  const kasas = kasaCfg?.opciones || [];
  if (!kasas.length) return "";
  const puntos = Object.fromEntries(kasas.map(([v]) => [v, 0]));
  const r = { ocupacion, ...(perfil || {}) };
  for (const [campo, valores] of Object.entries(kasaCfg.reglas || {})) {
    const suma = valores[r[campo]];
    if (suma) for (const [kasa, n] of Object.entries(suma)) if (kasa in puntos) puntos[kasa] += n;
  }
  return kasas.reduce((mejor, [v]) => (puntos[v] > puntos[mejor] ? v : mejor), kasas[0][0]);
}

/** Texto seguro: solo cadenas y números. Un objeto con un toString raro (llega por JSON) o una lista no deben poder romper nada. */
const txt = (v) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");

export const OCUPACIONES = ["dependiente", "independiente", "negocio", "estudiante", "estudia_trabaja", "sin_trabajo"];

const si = (v) => v === true || v === "si" || v === "on" || v === "true" || v === "1";

export function normalizarWhatsapp(raw, pais = "51") {
  if (raw !== undefined && raw !== null && typeof raw !== "string" && typeof raw !== "number") return null;
  let v = txt(raw).replace(/[\s().-]/g, "");
  if (!v) return "";
  if (v.startsWith("00")) v = "+" + v.slice(2); // 0051987654321 = +51987654321
  const cod = (txt(pais) || "51").replace(/^\+/, "");
  if (!v.startsWith("+")) {
    if (!/^\d+$/.test(v) || !/^\d{1,3}$/.test(cod)) return null;
    // Peruano que escribe el 51 delante sin el +: 51 987 654 321 (un celular peruano son 9 dígitos que empiezan en 9: no hay ambigüedad)
    if (cod === "51" && /^519\d{8}$/.test(v)) v = "+" + v;
    else v = "+" + cod + v.replace(/^0+/, "");
  }
  if (!/^\+[1-9]\d{7,14}$/.test(v)) return null;
  if (v.startsWith("+51") && !/^\+519\d{8}$/.test(v)) return null;
  return v;
}

// Correo: solo ASCII, sin puntos seguidos ni al borde, dominio con etiquetas válidas. Lo que Brevo rechazaría con 400
// se rechaza acá, con aviso a la persona, en vez de aceptarlo y perderlo después en silencio.
const CORREO = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+(xn--[a-z0-9-]{2,}|[a-z]{2,})$/;

/** Valida lo que llega del formulario. Devuelve { ok, errores, datos, bot }. */
export function validarRegistro(body, { waObligatorio = true, preguntas = [], kasaCfg = null } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {}; // null, número, texto o lista: se trata como formulario vacío (422), nunca como error del servidor
  const errores = {};
  const nombre = txt(body.nombre).trim().replace(/\s+/g, " ");
  const correo = txt(body.correo).trim().toLowerCase();
  const ocupacion = txt(body.ocupacion);
  const espera = txt(body.espera).trim().slice(0, 280);
  const whatsapp = normalizarWhatsapp(body.whatsapp, body.pais || "51");

  if (nombre.length < 2 || nombre.length > 60 || !/^[\p{L}][\p{L}\p{M} '’.-]*$/u.test(nombre)) errores.nombre = "escribe tu nombre para saber cómo decirte";
  if (correo.length > 120 || correo.indexOf("@") > 64 || !CORREO.test(correo)) errores.correo = "revisa tu correo, parece que le falta algo";
  if (whatsapp === null || (waObligatorio && !whatsapp)) errores.whatsapp = "ponlo con el código de tu país, por ejemplo +51 999 999 999";
  if (!OCUPACIONES.includes(ocupacion)) errores.ocupacion = "elige la opción que más se parezca a lo que haces";
  if (!si(body.mayor18)) errores.mayor18 = "marca la casilla para confirmar que tienes 18 años o más";

  // Bots: campo trampa lleno o formulario enviado en menos de 1,5 s.
  const ms = typeof body.ms === "number" || typeof body.ms === "string" ? Number(body.ms) : NaN;
  const bot = Boolean(body.web) || (Number.isFinite(ms) && ms > 0 && ms < 1500);

  const utm = {
    utm_source: limpiarUtm(body.utm_source),
    utm_medium: limpiarUtm(body.utm_medium),
    utm_campaign: limpiarUtm(body.utm_campaign),
    utm_content: limpiarUtm(body.utm_content),
  };

  const perfil = validarPerfil(body.perfil ?? Object.fromEntries(Object.entries(body).filter(([k]) => k.startsWith("p_")).map(([k, v]) => [k.slice(2), v])), ocupacion, preguntas);
  const kasa = kasaCfg?.mostrar ? asignarKasa(ocupacion, perfil, kasaCfg) : "";

  return {
    ok: Object.keys(errores).length === 0,
    errores,
    bot,
    datos: { nombre, correo, whatsapp: whatsapp || "", ocupacion, perfil, kasa, espera, marketing: si(body.marketing), utm, fuente: calcularFuente(utm) },
  };
}
