// Cliente mínimo de Brevo (API v3) y armado del contacto según el paquete v1.6 §5.2.
import { diaLima as dia } from "./metricas.mjs";
const diaLima = (f) => (Number.isFinite(Date.parse(f)) ? dia(f) : f);

/** Arma el cuerpo para POST /v3/contacts. */
export function contactoBrevo(reg, cfg) {
  const a = {
    [cfg.attrNombre]: reg.nombre,
    OCUPACION: reg.ocupacion,
    MAYOR_18: true,
    FUENTE: reg.fuente,
    UTM_SOURCE: reg.utm.utm_source,
    UTM_MEDIUM: reg.utm.utm_medium,
    UTM_CAMPAIGN: reg.utm.utm_campaign,
    UTM_CONTENT: reg.utm.utm_content,
    // El día del registro en Lima (Brevo guarda solo la fecha; con la hora UTC, quien se registra después de las 7 p. m. caía al día siguiente).
    [cfg.attrFechaRegistro]: diaLima(reg.fecha),
  };
  if (reg.whatsapp) a[cfg.attrWhatsapp] = reg.whatsapp;
  // La casa va en perfilAtributos como CASA (con GRUPO): eso es lo que cuenta el panel.
  // Reunión 9-dic: los que abandonan en las preguntas quedan como incompletos (para escribirles después).
  // Solo si existe la lista de incompletos: sin ella Brevo no tiene el atributo REGISTRO_COMPLETO.
  if (cfg.listIdIncompletos) a.REGISTRO_COMPLETO = !reg.incompleto;
  if (reg.incompleto) {
    for (const k of ["OCUPACION", "MAYOR_18", cfg.attrFechaRegistro]) delete a[k];
    return { email: reg.correo, attributes: a, listIds: cfg.listIdIncompletos ? [cfg.listIdIncompletos] : [], updateEnabled: true };
  }
  // Preguntas del onboarding: solo las que contestó (ya validadas y con su atributo de Brevo).
  Object.assign(a, reg.perfilAtributos || {});
  // Regla de Legal: el registro nunca baja MARKETING_OK de sí a no. Solo se manda cuando la persona marca la casilla.
  if (reg.marketing) {
    a.MARKETING_OK = true;
    a.CASILLA_MARKETING_VERSION = reg.casillaVersion;
  }
  // La respuesta abierta NO va al contacto (Legal, punto 5): se guarda aparte, sin nombre.
  return { email: reg.correo, attributes: a, listIds: [cfg.listId], updateEnabled: true };
}

/** Manda un contacto. Devuelve { ok, reintentar, status, detalle, esperaMs }. */
export async function enviarContacto(cuerpo, cfg, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(cfg.apiUrl.replace(/\/$/, "") + "/contacts", {
      method: "POST",
      headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    return { ok: false, reintentar: true, status: 0, detalle: String(e.message || e) };
  }
  if (r.status === 201 || r.status === 204 || r.status === 200) return { ok: true, status: r.status };
  const texto = await r.text().catch(() => "");
  if (r.status === 429) {
    const reset = Number(r.headers.get("x-sib-ratelimit-reset"));
    return { ok: false, reintentar: true, status: 429, detalle: texto, esperaMs: Number.isFinite(reset) && reset > 0 ? reset * 1000 : 5000 };
  }
  if (r.status >= 500 || r.status === 401 || r.status === 403) {
    // 401/403: llave mal puesta. Se reintenta para no perder el registro mientras se corrige.
    return { ok: false, reintentar: true, status: r.status, detalle: texto };
  }
  return { ok: false, reintentar: false, status: r.status, detalle: texto };
}
