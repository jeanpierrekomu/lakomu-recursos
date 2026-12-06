import { calcularFuente, limpiarUtm } from "./fuente.mjs";

// Preguntas del onboarding (7-dic). Opcionales: vacío = no contestó.
export const AHORRO_MES = ["menos_100", "100_300", "300_800", "800_2000", "mas_2000", "prefiero_no"];
export const INVERTIR = ["ya", "pronto", "primero_ordenarme", "prefiero_no"];

export const OCUPACIONES = ["dependiente", "independiente", "negocio", "estudiante", "estudia_trabaja", "sin_trabajo", "otro"];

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
export function validarRegistro(body, { waObligatorio = true } = {}) {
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
  const ahorroMes = String(body.ahorroMes ?? "");
  const invertir = String(body.invertir ?? "");
  if (ahorroMes && !AHORRO_MES.includes(ahorroMes)) errores.ahorroMes = "elige una de las opciones";
  if (invertir && !INVERTIR.includes(invertir)) errores.invertir = "elige una de las opciones";
  if (!si(body.mayor18)) errores.mayor18 = "este webinar es solo para mayores de 18";

  // Bots: campo trampa lleno o formulario enviado en menos de 1,5 s.
  const ms = Number(body.ms);
  const bot = Boolean(body.web) || (Number.isFinite(ms) && ms > 0 && ms < 1500);

  const utm = {
    utm_source: limpiarUtm(body.utm_source),
    utm_medium: limpiarUtm(body.utm_medium),
    utm_campaign: limpiarUtm(body.utm_campaign),
    utm_content: limpiarUtm(body.utm_content),
  };

  return {
    ok: Object.keys(errores).length === 0,
    errores,
    bot,
    datos: { nombre, correo, whatsapp: whatsapp || "", ocupacion, ahorroMes, invertir, espera, marketing: si(body.marketing), utm, fuente: calcularFuente(utm) },
  };
}
