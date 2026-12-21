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
  // 18-dic (Rodrigo): quien deja sus datos después del bootcamp pide su llamada 1 a 1. Va a su propia lista (no a la del bootcamp, que
  // dispara el correo de bienvenida con el grupo), con LLAMADA y el día; si ya estaba registrado, su día de registro no se toca.
  if (reg.llamada) {
    delete a[cfg.attrFechaRegistro];
    a.LLAMADA = true;
    a.LLAMADA_FECHA = diaLima(reg.fecha);
    return { email: reg.correo, attributes: a, listIds: cfg.listIdLlamadas ? [cfg.listIdLlamadas] : [], updateEnabled: true };
  }
  return { email: reg.correo, attributes: a, listIds: [cfg.listId], updateEnabled: true };
}

/**
 * Si Brevo rechaza el contacto con 400, antes de darlo por perdido se prueba con menos datos:
 * 1) sin el WhatsApp (el caso típico: «SMS is already associated with another Contact», porque otro contacto ya tiene ese número);
 * 2) solo con el nombre. El correo y la lista (lo que importa) viajan siempre.
 * El registro completo original se anota aparte (degradados.jsonl) para completarlo a mano.
 */
export function variantesContacto(cuerpo, cfg) {
  const sinWa = { ...cuerpo, attributes: { ...cuerpo.attributes } };
  delete sinWa.attributes[cfg.attrWhatsapp];
  delete sinWa.attributes.WHATSAPP;
  delete sinWa.attributes.SMS;
  const minimo = { ...cuerpo, attributes: cuerpo.attributes[cfg.attrNombre] ? { [cfg.attrNombre]: cuerpo.attributes[cfg.attrNombre] } : {} };
  const v = [];
  if (Object.keys(sinWa.attributes).length !== Object.keys(cuerpo.attributes).length) v.push(["sin_whatsapp", sinWa]);
  if (Object.keys(minimo.attributes).length < Object.keys(sinWa.attributes).length) v.push(["minimo", minimo]);
  return v;
}

const conTiempo = (cfg) => AbortSignal.timeout(cfg.timeoutMs || 10000);

/**
 * Manda un contacto. Devuelve { ok, reintentar, status, detalle, esperaMs, datos }.
 * - reintentar: no es culpa del dato (Brevo caído, límite, llave, plan, red): el registro se queda en la cola.
 * - datos: Brevo rechazó el contacto mismo (400/422).
 * - limitado: respuesta rara (404, 3xx, 409…): se reintenta unas veces y después se aparta, sin frenar a los demás.
 */
export async function enviarContacto(cuerpo, cfg, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(cfg.apiUrl.replace(/\/$/, "") + "/contacts", {
      method: "POST",
      headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(cuerpo),
      signal: conTiempo(cfg),
    });
  } catch (e) {
    return { ok: false, reintentar: true, status: 0, detalle: String(e.message || e) };
  }
  if (r.status === 201 || r.status === 204 || r.status === 200) return { ok: true, status: r.status };
  const texto = await r.text().catch(() => "");
  if (r.status === 429) {
    const reset = Number(r.headers.get("x-sib-ratelimit-reset"));
    return { ok: false, reintentar: true, status: 429, detalle: texto, esperaMs: Number.isFinite(reset) && reset > 0 ? Math.min(reset * 1000, 120000) : 5000 };
  }
  // 401/403: llave mal puesta. 402: plan o límite de contactos. 408: tiempo. Se reintenta para no perder el registro mientras se corrige.
  if (r.status >= 500 || [401, 402, 403, 408].includes(r.status)) return { ok: false, reintentar: true, status: r.status, detalle: texto };
  if (r.status === 400 || r.status === 422) return { ok: false, reintentar: false, datos: true, status: r.status, detalle: texto };
  return { ok: false, reintentar: true, limitado: true, status: r.status, detalle: texto };
}

/** Saca al contacto de una lista (best effort, para el que terminó el registro y antes había quedado en incompletos). */
export async function desvincularLista(correo, listId, cfg, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(cfg.apiUrl.replace(/\/$/, "") + "/contacts/" + encodeURIComponent(correo), {
      method: "PUT",
      headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ unlinkListIds: [listId] }),
      signal: conTiempo(cfg),
    });
    return r.status < 300;
  } catch { return false; }
}
