// Zona de miembros de La Komu (llamada con Rodrigo del 2026-12-13): reemplaza a Skool.
// - Entra quien está en la lista de miembros: los que pagaron la membresía en Whop (alta automática por el webhook),
//   los miembros de Skool (se importan desde el panel) y los que Hugo agregue a mano.
// - Login sin contraseña: la persona escribe su correo y le llega un link (Brevo). El link deja una cookie de sesión firmada.
// - Los cursos (copiados de Skool) viven en /data/miembros/cursos.json y los videos en /data/miembros/archivos/:
//   nada del contenido pagado va en el repo, que es público. Los videos solo se sirven con sesión, y según el nivel del curso.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/** Niveles de Skool: los cursos «premium» (minTier 2) los ven premium y vip; los demás, todos. */
export const NIVELES = { basico: 1, premium: 2, vip: 3 };
export const nivelValido = (n) => (Object.hasOwn(NIVELES, n) ? n : "basico");

export function normCorreo(x) {
  const c = String(x || "").trim().toLowerCase().slice(0, 254);
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c) ? c : "";
}

const RE_ARCHIVO = /^[a-z0-9][a-z0-9._-]{0,150}$/i;
export const EXT_ARCHIVO = new Set([".mp4", ".m4v", ".webm", ".mov", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf", ".mp3", ".m4a", ".vtt"]);
/** Nombre de archivo aceptable: sin carpetas, sin «..», con una extensión conocida. */
export function archivoValido(nombre) {
  const n = String(nombre || "");
  return RE_ARCHIVO.test(n) && !n.includes("..") && EXT_ARCHIVO.has(path.extname(n).toLowerCase());
}

const sinTildes = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** En Skool los títulos venían como «💰 | Mira esto primero»: aquí va sin la barra. */
export const tituloLimpio = (t) => String(t || "").replace(/^\s*([^\s|]{1,14})\s*\|\s*/u, "$1 ").trim();
const CODIGO = /^[a-z2-9]{10}$/;
const b64 = (x) => Buffer.from(x).toString("base64url");

/** Revisa y ordena el catálogo de cursos antes de guardarlo. Lanza un Error con el motivo si algo no cuadra. */
export function validarCatalogo(obj) {
  if (!obj || !Array.isArray(obj.cursos)) throw new Error("falta «cursos» (una lista)");
  const ids = new Set();
  const texto = (x, max = 20000) => String(x ?? "").slice(0, max);
  const recurso = (r) => {
    const url = String(r?.url || "");
    const archivo = String(r?.archivo || "");
    if (archivo && !archivoValido(archivo)) throw new Error("recurso con archivo inválido: " + archivo);
    if (url && !/^https?:\/\//i.test(url)) throw new Error("recurso con link inválido: " + url.slice(0, 80));
    return { titulo: texto(r?.titulo, 300) || url || archivo, ...(url ? { url } : {}), ...(archivo ? { archivo } : {}) };
  };
  const lecIds = new Set(); // en todo el catálogo: las clases vistas se guardan por id de lección
  const cursos = obj.cursos.map((c, i) => {
    const id = String(c?.id || "");
    if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new Error(`curso ${i + 1}: id inválido («${id}»; solo minúsculas, números y guiones)`);
    if (ids.has(id)) throw new Error("curso repetido: " + id);
    ids.add(id);
    if (c.portada && !archivoValido(c.portada)) throw new Error(`curso ${id}: portada inválida`);
    const secciones = (c.secciones || []).map((s) => ({
      titulo: s?.titulo ? texto(s.titulo, 300) : null,
      lecciones: (s?.lecciones || []).map((l) => {
        const lid = String(l?.id || "");
        if (!/^[a-z0-9-]{1,80}$/i.test(lid) || lecIds.has(lid)) throw new Error(`curso ${id}: lección con id inválido o repetido («${lid}»)`);
        lecIds.add(lid);
        if (l.video && !archivoValido(l.video)) throw new Error(`curso ${id}, lección ${lid}: video inválido`);
        const ext = String(l.videoExterno || "");
        if (ext && !/^https:\/\//i.test(ext)) throw new Error(`curso ${id}, lección ${lid}: videoExterno tiene que ser https`);
        return {
          id: lid, titulo: texto(l.titulo, 300), texto: texto(l.texto),
          video: l.video || null, videoExterno: ext || null, pendiente: Boolean(l.pendiente) && !l.video && !ext,
          seg: Number.isFinite(Number(l.seg)) && Number(l.seg) > 0 ? Math.round(Number(l.seg)) : null,
          recursos: (l.recursos || []).map(recurso),
        };
      }),
    }));
    return { id, titulo: texto(c.titulo, 200), texto: texto(c.texto, 5000), portada: c.portada || null, nivel: nivelValido(c.nivel), secciones };
  });
  return { actualizado: new Date().toISOString(), cursos };
}

export class Miembros {
  /**
   * `contenidoDe`: carpeta `miembros/` de otro volumen (MIEMBROS_CONTENIDO_DE). Los videos, portadas y PDFs se sirven y se
   * suben ahí, y el catálogo se copia de ahí la primera vez. Sirve para que dos apps del mismo servidor no guarden dos copias
   * de los videos (pesan ~38 GB). Los miembros, el secreto y la actividad siguen siendo de cada app.
   */
  constructor({ dir, log = console, ahora = () => Date.now(), secreto = "", contenidoDe = "" }) {
    this.dir = path.join(dir, "miembros");
    this.archivo = path.join(this.dir, "miembros.jsonl");
    this.contenidoDe = String(contenidoDe || "").trim();
    this.carpeta = path.join(this.contenidoDe || this.dir, "archivos");
    this.rutaCursos = path.join(this.dir, "cursos.json");
    this.log = log;
    this.ahora = ahora;
    this.secretoEnv = String(secreto || "");
    this.mapa = new Map(); // correo → miembro
    this.codigos = new Map(); // código corto de entrada → { correo, t, vence }
    this.pagos = new Set(); // pagos de Whop ya dados de alta
    this.tam = 0;
    this.catalogo = { cursos: [] }; // lo que ven los miembros (sin las lecciones vacías ni las ocultas)
    this.crudo = { cursos: [] }; // el catálogo tal como se subió
    this.ocultar = []; // títulos de lecciones que no se muestran (config › miembros.ocultar), sin tildes y en minúsculas
    this.nivelArchivo = new Map(); // archivo → nivel mínimo que lo puede ver
  }

  async iniciar() {
    await fsp.mkdir(this.dir, { recursive: true });
    await fsp.mkdir(this.carpeta, { recursive: true });
    if (this.contenidoDe) {
      // el catálogo del otro volumen se copia una sola vez: después, el de esta app es el que se sube desde el panel
      try { await fsp.copyFile(path.join(this.contenidoDe, "cursos.json"), this.rutaCursos, fs.constants.COPYFILE_EXCL); this.log.info?.("miembros: catálogo copiado de " + this.contenidoDe); }
      catch (e) { if (e.code !== "EEXIST" && e.code !== "ENOENT") this.log.error?.("miembros: no se pudo copiar el catálogo de " + this.contenidoDe + ": " + e.message); }
    }
    if (this.secretoEnv.length >= 32) this.secreto = Buffer.from(this.secretoEnv);
    else {
      // Sin MIEMBROS_SECRETO, se crea uno al azar la primera vez y queda en el volumen (las sesiones sobreviven a un Deploy).
      const ruta = path.join(this.dir, "secreto");
      let s = await fsp.readFile(ruta, "utf8").catch(() => "");
      if (s.trim().length < 64) {
        s = crypto.randomBytes(48).toString("hex");
        try { await fsp.writeFile(ruta, s, { flag: "wx", mode: 0o600 }); } catch (e) { if (e.code === "EEXIST") s = await fsp.readFile(ruta, "utf8"); else throw e; }
      }
      this.secreto = Buffer.from(s.trim());
    }
    await this.leer();
    await this.leerCursos();
    // subidas que se cortaron hace más de un día: no se van a retomar y ocupan disco
    for (const n of await fsp.readdir(this.carpeta).catch(() => [])) {
      if (!/\.subiendo(-[0-9a-f]+)?$/.test(n)) continue;
      const r = path.join(this.carpeta, n);
      const st = await fsp.stat(r).catch(() => null);
      if (st && this.ahora() - st.mtimeMs > 86400000) await fsp.rm(r, { force: true }).catch(() => {});
    }
  }

  // ---- lista de miembros (una línea por hecho: alta, baja, nivel, entró) ----
  async leer() {
    let buf = Buffer.alloc(0);
    try { buf = await fsp.readFile(this.archivo); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.mapa = new Map(); this.pagos = new Set(); this.codigos = new Map();
    for (const l of buf.toString("utf8").split("\n")) {
      if (!l.trim()) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      if (x && typeof x === "object") this.aplicar(x);
    }
    this.tam = buf.length;
  }
  /** En un Deploy conviven dos contenedores sobre el mismo archivo: si creció por fuera, se vuelve a leer. */
  async refrescar() {
    try { const st = await fsp.stat(this.archivo); if (st.size !== this.tam) await this.leer(); } catch (e) { if (e.code !== "ENOENT") this.log.warn?.("miembros: no se pudo releer " + e.message); }
  }
  aplicar(x) {
    const correo = normCorreo(x.correo);
    if (x.pago) this.pagos.add(x.pago);
    if (!correo) return;
    if (x.tipo === "codigo") { if (CODIGO.test(x.codigo)) this.codigos.set(x.codigo, { correo, t: Date.parse(x.fecha) || 0, vence: Number(x.vence) || 0 }); return; }
    const m = this.mapa.get(correo);
    if (x.tipo === "alta") {
      const nivel = nivelValido(x.nivel);
      if (!m) this.mapa.set(correo, { correo, nombre: x.nombre || "", nivel, origen: x.origen || "", desde: x.fecha, activo: true, corte: 0, salio: 0, ultimoAcceso: null, pagos: x.pago ? [x.pago] : [], montos: x.pago && Number.isFinite(x.monto) ? { [x.pago]: x.monto } : {}, cuotas: x.pago ? [{ pago: x.pago, plan: x.plan || "", t: Date.parse(x.fecha) || 0 }] : [], baja: "" });
      else {
        // una segunda alta (otro pago, o el import de Skool encima de un pago) nunca baja el nivel
        // vuelve quien se fue; al que solo se le cortó por una cuota vencida no se le reinicia la fecha de miembro
        if (!m.activo) { m.activo = true; if (m.baja !== "cuota") m.desde = x.fecha; m.baja = ""; }
        if (NIVELES[nivel] > NIVELES[m.nivel]) m.nivel = nivel;
        if (x.nombre && !m.nombre) m.nombre = x.nombre;
        if (x.pago && !m.pagos.includes(x.pago)) { m.pagos.push(x.pago); m.cuotas.push({ pago: x.pago, plan: x.plan || "", t: Date.parse(x.fecha) || 0 }); }
        if (x.pago && Number.isFinite(x.monto)) m.montos[x.pago] = x.monto;
        if (x.origen && !m.origen.split("+").includes(x.origen)) m.origen = m.origen ? m.origen + "+" + x.origen : x.origen;
      }
    } else if (m && x.tipo === "nivel") m.nivel = nivelValido(x.nivel);
    else if (m && x.tipo === "nombre") m.nombre = String(x.nombre || "").slice(0, 120);
    else if (m && x.tipo === "baja") {
      // un reembolso solo da de baja si ese pago era lo único que lo hacía miembro
      if (x.pago) { m.pagos = m.pagos.filter((p) => p !== x.pago); m.cuotas = m.cuotas.filter((c) => c.pago !== x.pago); if (m.pagos.length || m.origen.split("+").some((o) => o !== "whop")) return; }
      m.activo = false; m.corte = Date.parse(x.fecha) || this.ahora(); m.baja = String(x.motivo || "");
    } else if (m && x.tipo === "salir") m.salio = Date.parse(x.fecha) || this.ahora(); // cierra las sesiones abiertas (en todos sus aparatos), no los links que todavía no vencen
    else if (m && x.tipo === "entro") m.ultimoAcceso = x.fecha;
  }
  async anotar(x) {
    const linea = JSON.stringify({ ...x, fecha: x.fecha || new Date(this.ahora()).toISOString() });
    // el tamaño se cuenta antes de escribir: si no, otra petición que llegue en medio cree que el archivo cambió por fuera y lo relee entero
    const n = Buffer.byteLength(linea) + 1;
    this.tam += n;
    this.aplicar(JSON.parse(linea));
    try { await fsp.appendFile(this.archivo, linea + "\n"); } catch (e) { this.tam -= n; throw e; }
  }
  get(correo) { const m = this.mapa.get(normCorreo(correo)); return m && m.activo ? m : null; }
  /** Cómo va quien paga en cuotas: {pagadas, total, vence}. `cuotasDe(plan)` dice en cuántas cuotas es ese plan de Whop. null = no paga en cuotas. */
  cuotas(m, cuotasDe, diasMs) {
    if (!m?.cuotas?.length) return null;
    const total = Math.max(...m.cuotas.map((c) => Number(cuotasDe(c.plan)) || 1));
    if (total < 2) return null;
    const pagadas = m.cuotas.length;
    return { pagadas: Math.min(pagadas, total), total, vence: pagadas >= total ? 0 : Math.max(...m.cuotas.map((c) => c.t)) + diasMs };
  }
  /** Miembros activos que entraron solo por Whop, pagan en cuotas y ya se les pasó la fecha (con los días de gracia) de la siguiente.
   *  Quien además viene de Skool o de una venta cerrada a mano no entra aquí: eso lo ve el equipo. */
  cuotasVencidas(cuotasDe, diasMs) {
    const ahora = this.ahora(), out = [];
    for (const m of this.mapa.values()) {
      if (!m.activo || m.origen !== "whop") continue;
      const c = this.cuotas(m, cuotasDe, diasMs);
      if (c && c.vence && ahora > c.vence) out.push({ correo: m.correo, ...c });
    }
    return out;
  }
  lista() { return [...this.mapa.values()].sort((a, b) => String(b.desde).localeCompare(String(a.desde))); }
  contar() { const c = { total: 0, basico: 0, premium: 0, vip: 0 }; for (const m of this.mapa.values()) if (m.activo) { c.total++; c[m.nivel]++; } return c; }

  // ---- firmas: link de entrada y sesión, sin guardar nada en disco ----
  firmar(datos) {
    const cuerpo = b64(JSON.stringify(datos));
    return cuerpo + "." + crypto.createHmac("sha256", this.secreto).update(cuerpo).digest("base64url");
  }
  verificar(token, clase) {
    const [cuerpo, firma] = String(token || "").split(".");
    if (!cuerpo || !firma || cuerpo.length > 600) return null;
    const esperada = Buffer.from(crypto.createHmac("sha256", this.secreto).update(cuerpo).digest("base64url"));
    const dada = Buffer.from(firma);
    if (dada.length !== esperada.length || !crypto.timingSafeEqual(dada, esperada)) return null;
    let d; try { d = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")); } catch { return null; }
    if (!d || d.k !== clase || !(d.e > this.ahora())) return null;
    const m = this.get(d.c);
    if (!m || (m.corte && d.t < m.corte)) return null; // dado de baja después de que se firmó
    if (clase === "sesion" && m.salio && d.t <= m.salio) return null; // cerró sesión: esa cookie ya no vale, aunque alguien la haya copiado
    return m;
  }
  /** Link para entrar (vale `minutos`; se puede usar más de una vez mientras dure: los filtros de correo abren los links antes que la persona). */
  enlace(correo, minutos = 30) { const t = this.ahora(); return this.firmar({ k: "enlace", c: normCorreo(correo), t, e: t + minutos * 60000 }); }
  /** Link corto para pasar por WhatsApp o dictar (lakomu.org/m/abc…): el largo se corta al copiarlo y deja a la persona en la puerta. Este sí se guarda. */
  async codigo(correo, minutos = 10080) {
    const letras = "abcdefghjkmnpqrstuvwxyz23456789"; // sin las que se confunden (0 o, 1 l i)
    let c = "";
    for (const b of crypto.randomBytes(10)) c += letras[b % letras.length];
    await this.anotar({ tipo: "codigo", correo: normCorreo(correo), codigo: c, vence: this.ahora() + minutos * 60000 });
    return c;
  }
  porCodigo(codigo) {
    const x = this.codigos.get(String(codigo || "").toLowerCase());
    if (!x || !(x.vence > this.ahora())) return null;
    const m = this.get(x.correo);
    return m && !(m.corte && x.t < m.corte) ? m : null;
  }
  sesion(correo, dias = 60) { const t = this.ahora(); return this.firmar({ k: "sesion", c: normCorreo(correo), t, e: t + dias * 86400000 }); }

  // ---- cursos ----
  async leerCursos() {
    try { this.ponerCatalogo(JSON.parse(await fsp.readFile(this.rutaCursos, "utf8"))); }
    catch (e) { if (e.code !== "ENOENT") this.log.error?.("miembros: cursos.json no se pudo leer: " + e.message); }
  }
  /** Una lección que el miembro no debe ver: sin video, sin texto y sin recursos (en Skool era solo un adjunto que falta subir), o una de la lista de ocultas. */
  oculta(l) {
    const vacia = !l.pendiente && !l.video && !l.videoExterno && !String(l.texto || "").trim() && !(l.recursos || []).length; // «pendiente» = se anunció a propósito, sale como «pronto»
    const t = sinTildes(l.titulo);
    return vacia || this.ocultar.some((x) => x && t.includes(x));
  }
  ponerOcultas(lista) {
    this.ocultar = (Array.isArray(lista) ? lista : []).map(sinTildes).filter(Boolean);
    this.ponerCatalogo(this.crudo);
  }
  ponerCatalogo(cat) {
    this.crudo = cat && Array.isArray(cat.cursos) ? cat : { cursos: [] };
    // lo que cuenta para los miembros (y para «curso terminado»): sin las lecciones ocultas ni las secciones que quedan vacías
    this.catalogo = { ...this.crudo, cursos: this.crudo.cursos.map((c) => ({ ...c, secciones: (c.secciones || []).map((s) => ({ ...s, lecciones: (s.lecciones || []).filter((l) => !this.oculta(l)) })).filter((s) => s.lecciones.length) })) };
    const n = new Map();
    const marcar = (a, nivel) => { if (a && (!n.has(a) || NIVELES[nivel] < NIVELES[n.get(a)])) n.set(a, nivel); };
    for (const c of this.crudo.cursos) {
      marcar(c.portada, "basico"); // las portadas se ven aunque el curso esté con candado
      for (const s of c.secciones || []) for (const l of s.lecciones || []) { marcar(l.video, c.nivel); for (const r of l.recursos || []) marcar(r.archivo, c.nivel); }
    }
    this.nivelArchivo = n;
  }
  async guardarCursos(obj) {
    const cat = validarCatalogo(obj);
    const tmp = this.rutaCursos + ".tmp-" + process.pid;
    await fsp.writeFile(tmp, JSON.stringify(cat));
    await fsp.rename(tmp, this.rutaCursos);
    this.ponerCatalogo(cat);
    return cat;
  }
  puedeVer(m, nivelCurso) { return NIVELES[m.nivel] >= NIVELES[nivelValido(nivelCurso)]; }
  /** Los cursos como los ve un miembro: con candado solo va el título, la portada y cuántas lecciones tiene. */
  vistaPara(m) {
    return this.catalogo.cursos.map((c) => {
      const abierto = this.puedeVer(m, c.nivel);
      const total = (c.secciones || []).reduce((a, s) => a + s.lecciones.length, 0);
      const base = { id: c.id, titulo: c.titulo, texto: c.texto, portada: c.portada ? "/miembros/archivo/" + encodeURIComponent(c.portada) : null, nivel: c.nivel, abierto, lecciones: total };
      if (!abierto) return base;
      return {
        ...base,
        secciones: c.secciones.map((s) => ({
          titulo: s.titulo,
          lecciones: s.lecciones.map((l) => ({
            ...l,
            titulo: tituloLimpio(l.titulo),
            // sin el archivo en el servidor el video sale «pronto»
            video: l.video && this.existe(l.video) ? "/miembros/archivo/" + encodeURIComponent(l.video) : null,
            pendiente: l.pendiente || Boolean(l.video && !this.existe(l.video)),
            // nada manda de vuelta a Skool (2026-12-14: quedaba un «Mejora tu plan» que llevaba allá)
            recursos: l.recursos.filter((r) => !/^https?:\/\/([\w-]+\.)*skool\.com(\/|$)/i.test(r.url || "")).map((r) => (r.archivo ? { titulo: r.titulo, url: "/miembros/archivo/" + encodeURIComponent(r.archivo) } : r)),
          })),
        })),
      };
    });
  }
  rutaArchivo(nombre) { return archivoValido(nombre) ? path.join(this.carpeta, nombre) : null; }
  existe(nombre) { const r = this.rutaArchivo(nombre); return Boolean(r && fs.existsSync(r)); }
  /** Nivel que hace falta para un archivo; null = no es de ningún curso (no se sirve). */
  nivelDe(nombre) { return this.nivelArchivo.get(nombre) || null; }
  async archivos() {
    const out = [];
    for (const n of (await fsp.readdir(this.carpeta).catch(() => [])).sort()) {
      if (!archivoValido(n)) continue;
      const st = await fsp.stat(path.join(this.carpeta, n)).catch(() => null);
      if (st?.isFile()) out.push({ nombre: n, bytes: st.size, usado: this.nivelArchivo.has(n) });
    }
    const faltan = [...this.nivelArchivo.keys()].filter((a) => !this.existe(a));
    return { archivos: out, faltan };
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Correo con el link para entrar. `bienvenida`: el primero, al pagar o al pasar de Skool. */
export function correoAcceso({ nombre, link, bienvenida, minutos }) {
  const hola = nombre ? `Hola, ${String(nombre).split(/\s+/)[0]}` : "Hola";
  const vence = minutos >= 1440 ? `${Math.round(minutos / 1440)} días` : `${minutos} minutos`;
  const asunto = bienvenida ? "Bienvenido a La Komu: este es tu acceso" : "Tu link para entrar a La Komu";
  const intro = bienvenida
    ? "Ya eres parte de La Komu. Desde hoy tus clases, los talleres y todo el contenido están en nuestra propia plataforma."
    : "Pediste entrar a la zona de miembros de La Komu.";
  const texto = `${hola}:\n\n${intro}\n\nEntra con este link (vale ${vence}):\n${link}\n\nCuando venza, entra a lakomu.org/miembros, escribe tu correo y te llega uno nuevo. No hay contraseña que recordar.\n\nSi no pediste esto, ignora este correo.\n\nLa Komu`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#F5E6C8;font-family:Arial,Helvetica,sans-serif;color:#101130">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#FFF7E6;border:1px solid rgba(16,17,48,.15)" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 28px">
<p style="margin:0 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6b6c8a">La Komu · miembros</p>
<p style="margin:0 0 16px;font-size:18px">${esc(hola)}:</p>
<p style="margin:0 0 16px;font-size:16px;line-height:1.5">${esc(intro)}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="display:inline-block;background:#101130;color:#FFF7E6;text-decoration:none;padding:14px 22px;font-weight:bold">Entrar a La Komu</a></p>
<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#3b3c5c">El botón vale ${esc(vence)}. Después entra a <a href="https://lakomu.org/miembros/" style="color:#101130">lakomu.org/miembros</a>, escribe tu correo y te llega uno nuevo. No hay contraseña que recordar.</p>
<p style="margin:0;font-size:13px;color:#6b6c8a">Si no pediste esto, ignora este correo.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { asunto, texto, html };
}

/** Manda el correo por Brevo. "ok", "reintentar" o "no". */
export async function mandarAcceso({ correo, nombre, link, bienvenida, minutos }, brevo, fetchImpl = fetch) {
  if (!brevo?.apiKey || !brevo?.remitente) return "no";
  const m = correoAcceso({ nombre, link, bienvenida, minutos });
  try {
    const r = await fetchImpl(brevo.apiUrl.replace(/\/$/, "") + "/smtp/email", {
      method: "POST",
      headers: { "api-key": brevo.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: brevo.remitente, ...(brevo.responder ? { replyTo: { email: brevo.responder } } : {}),
        to: [{ email: correo, ...(nombre ? { name: nombre } : {}) }],
        subject: m.asunto, htmlContent: m.html, textContent: m.texto, tags: ["lakomu-miembros", bienvenida ? "bienvenida" : "entrar"],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (r.status < 300) return "ok";
    return r.status >= 500 || r.status === 429 ? "reintentar" : "no";
  } catch { return "reintentar"; }
}

/** Cookie de sesión de la cabecera Cookie. */
export function cookieSesion(req, nombre = "lk_m") {
  for (const p of String(req.headers.cookie || "").split(";")) {
    const i = p.indexOf("=");
    if (i > 0 && p.slice(0, i).trim() === nombre) return p.slice(i + 1).trim();
  }
  return "";
}
