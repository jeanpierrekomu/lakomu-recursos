// La oferta de La Komu (reunión con Rodrigo del 2026-12-09): 50 cupos a US$ 300 por un año, del 15 al 21 de diciembre.
// - /unete/: la página de venta. El botón pide a /api/oferta/pago el pago de Whop.
// - /api/oferta: cuántos cupos quedan (un número, sin datos de nadie).
// - /unete/listo/: a donde vuelve la persona después de pagar.
// El alta en la zona de miembros la hace el aviso de Whop (/api/whop, MEMBRESIA_WHOP), nunca la página de vuelta.

const RE_PLAN = /^plan_[A-Za-z0-9]+$/;
const RE_LINK = /^https:\/\/(?:[a-z0-9-]+\.)?whop\.com\/[^\s]*$/i;

const cobroDe = (v) => {
  v = String(v || "").trim();
  if (RE_PLAN.test(v)) return { plan: v, link: `https://whop.com/checkout/${v}/` };
  if (RE_LINK.test(v)) return { plan: (v.match(/plan_[A-Za-z0-9]+/) || [""])[0], link: v };
  return null;
};

/** A dónde se va a pagar cada plan. El primero (1 pago): MEMBRESIA_LINK (plan_… o el link de Whop) o, si no está, el primer plan_… de MEMBRESIA_WHOP.
 *  Los demás (cuotas): MEMBRESIA_LINK_<id>, por ejemplo MEMBRESIA_LINK_2 y MEMBRESIA_LINK_3. null = ese plan todavía no tiene cobro. */
export function cobroOferta(env, id = "") {
  id = String(id || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (id && id !== "1") return cobroDe(env["MEMBRESIA_LINK_" + id]);
  const c = cobroDe(env.MEMBRESIA_LINK);
  if (c) return c;
  const plan = String(env.MEMBRESIA_WHOP || "").split(",").map((x) => x.trim()).find((x) => RE_PLAN.test(x));
  return plan ? { plan, link: `https://whop.com/checkout/${plan}/` } : null;
}

/** Los planes de pago que existen (cada uno con su link de la página): los que tienen cobro. Si ninguno lo tiene (vista de prueba), todos, sin link. */
export function planesOferta(cfg, env = {}) {
  const o = cfg.oferta || {};
  const lista = (Array.isArray(o.planes) && o.planes.length ? o.planes : [{ id: "1", titulo: "1 pago", precio: o.precioTexto || "", boton: o.boton || "", valor: o.valor }])
    .map((p) => ({ id: String(p.id), titulo: p.titulo || "", precio: p.precio || "", detalle: p.detalle || "", etiqueta: p.etiqueta || "", boton: p.boton || o.boton || "Pagar", cuotas: Math.max(1, Math.floor(Number(p.cuotas) || 1)), valor: Number(p.valor) || Number(o.valor) || 0, cobro: cobroOferta(env, p.id) }));
  const conCobro = lista.filter((p) => p.cobro);
  return conCobro.length ? conCobro : lista;
}

/** Cuándo abre y cuándo cierra, en milisegundos. OFERTA_ABRE y OFERTA_CIERRA (en Dokploy) mandan sobre el archivo: sirven para mover la hora sin tocar el código. */
export function horasOferta(cfg, env = {}) {
  const o = cfg.oferta || {};
  const abre = Date.parse(env.OFERTA_ABRE || o.abre || "");
  const cierra = Date.parse(env.OFERTA_CIERRA || o.cierra || "");
  return { abre: Number.isFinite(abre) ? abre : 0, cierra: Number.isFinite(cierra) ? cierra : 0 };
}

/** "antes" (todavía no se anuncia), "abierta" o "cerrada". */
export function estadoOferta(horas, ahoraMs) {
  if (horas.cierra && ahoraMs >= horas.cierra) return "cerrada";
  if (horas.abre && ahoraMs < horas.abre) return "antes";
  return "abierta";
}

/** OFERTA_CUPOS_PROGRAMADOS (16-dic, Rodrigo): ventas de fuera de la web (Plin) que ya están pagadas pero se van restando del contador
 *  de a una, a la hora que diga cada entrada, en vez de todas de golpe. Fechas separadas por coma (2026-12-16T20:07:00-05:00);
 *  cada una que ya pasó cuenta como un cupo tomado más. Las que no se entienden se ignoran. */
export function cuposProgramados(env = {}, ahoraMs = Date.now()) {
  let n = 0;
  for (const x of String(env.OFERTA_CUPOS_PROGRAMADOS ?? "").split(",")) { const t = Date.parse(x.trim()); if (Number.isFinite(t) && t <= ahoraMs) n++; }
  return n;
}

/** Cupos tomados: quien pagó por Whop y quien fue dado de alta a mano como venta (cuotas por WhatsApp), mientras siga activo.
 *  Se suman las ventas que todavía no están cargadas (por ejemplo, pagos por Plin o cerradas por llamada antes de darlas de alta):
 *  OFERTA_CUPOS_EXTRA (Dokploy) si está puesto; si no, oferta.cuposFuera del archivo de config. */
export function cuposTomados(lista, env = {}, fuera = 0, ahoraMs = Date.now()) {
  const crudo = String(env.OFERTA_CUPOS_EXTRA ?? "").trim() !== "" ? env.OFERTA_CUPOS_EXTRA : fuera;
  const extra = Math.max(0, Math.floor(Number(crudo) || 0)) + cuposProgramados(env, ahoraMs);
  let n = 0;
  for (const m of lista || []) {
    if (!m.activo) continue;
    const o = String(m.origen || "").split("+");
    if ((o.includes("whop") && (m.pagos || []).length) || o.includes("venta")) n++;
  }
  return n + extra;
}

/** El número de WhatsApp para dudas antes de pagar, solo dígitos con el código del país (51…). "" = no se muestra. */
export function whatsappOferta(env) {
  const n = String(env.OFERTA_WHATSAPP || "").replace(/\D/g, "");
  return n.length >= 9 && n.length <= 15 ? n : "";
}

/** Lo que la página necesita. null = la oferta no se muestra. Nada de aquí es secreto: va dentro del HTML. */
export function ofertaPublica(cfg, env = {}) {
  const o = cfg.oferta;
  if (!o || !o.mostrar) return null;
  const planes = planesOferta(cfg, env);
  const horas = horasOferta(cfg, env);
  const wa = whatsappOferta(env);
  return {
    nombre: o.nombre || "La Komu",
    precio: o.precioTexto || "", antes: o.antesTexto || "", valor: Number(o.valor) || 0, moneda: o.moneda || "USD",
    cupos: Math.max(1, Math.floor(Number(o.cupos) || 50)),
    abre: horas.abre, cierra: horas.cierra,
    boton: o.boton || "Quiero entrar", pago: o.pago || "",
    // cada plan tiene su link (15-dic, pedido de Rodrigo): /unete/ muestra solo el primero y /unete/?plan=<id> solo ese
    planes: planes.map((p) => ({ id: p.id, titulo: p.titulo, precio: p.precio, detalle: p.detalle, boton: p.boton, cuotas: p.cuotas, valor: p.valor, link: p.cobro ? p.cobro.link : "" })),
    llenos: o.llenos || "",
    cuotas: wa && o.cuotas ? { texto: o.cuotas.texto || "", boton: o.cuotas.boton || "Escribir por WhatsApp", url: `https://wa.me/${wa}?text=${encodeURIComponent(o.cuotas.mensaje || "")}` } : null,
  };
}
