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
    const v = String(p[q.id] ?? "");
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

export const OCUPACIONES = ["dependiente", "independiente", "negocio", "estudiante", "estudia_trabaja", "sin_trabajo"];

const si = (v) => v === true || v === "si" || v === "on" || v === "true" || v === "1";

export function normalizarWhatsapp(raw, pais = "51") {
  let v = String(raw ?? "").replace(/[\s().-]/g, "");
  if (!v) return "";
  if (!v.startsWith("+")) {
    if (!/^\d+$/.test(v) || !/^\d{1,3}$/.test(String(pais))) return null;
    v = "+" + pais + v.replace(/^0+/, "");
  }
  if (!/^\+\d{8,15}$/.test(v)) return null;
  if (v.startsWith("+51") && !/^\+519\d{8}$/.test(v)) return null;
  return v;
}

/** Valida lo que llega del formulario. Devuelve { ok, errores, datos, bot }. */
export function validarRegistro(body, { waObligatorio = true, preguntas = [], kasaCfg = null } = {}) {
  const errores = {};
  const nombre = String(body.nombre ?? "").trim().replace(/\s+/g, " ");
  const correo = String(body.correo ?? "").trim().toLowerCase();
  const ocupacion = String(body.ocupacion ?? "");
  const espera = String(body.espera ?? "").trim().slice(0, 280);
  const whatsapp = normalizarWhatsapp(body.whatsapp, body.pais || "51");

  if (nombre.length < 2 || nombre.length > 60 || !/^[\p{L}][\p{L}\p{M} '’.-]*$/u.test(nombre)) errores.nombre = "escribe tu nombre para saber cómo decirte";
  if (correo.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) errores.correo = "revisa tu correo, parece que le falta algo";
  if (whatsapp === null || (waObligatorio && !whatsapp)) errores.whatsapp = "ponlo con el código de tu país, por ejemplo +51 999 999 999";
  if (!OCUPACIONES.includes(ocupacion)) errores.ocupacion = "elige la opción que más se parezca a lo que haces";
  if (!si(body.mayor18)) errores.mayor18 = "este bootcamp es solo para mayores de 18";

  // Bots: campo trampa lleno o formulario enviado en menos de 1,5 s.
  const ms = Number(body.ms);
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
