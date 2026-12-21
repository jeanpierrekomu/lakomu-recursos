// El juego de la zona de miembros (audio de Rodrigo, 2026-12-13): la gente sube de nivel según qué tan activa está.
// Puntos por ver clases, terminar cursos, entrar seguido (racha) y cumplir misiones; los niveles son los mismos de Skool,
// y quien viene de Skool arranca con el nivel que ya tenía allá. Todo queda en /data/miembros/actividad.jsonl, una línea por hecho.
import fsp from "node:fs/promises";
import path from "node:path";

/** Los 9 niveles, sin nombre (pedido de Rodrigo, 2026-12-14): «Nivel 1», «Nivel 2»… con los puntos que hacen falta para cada uno. */
export const RANGOS = [0, 30, 100, 250, 500, 900, 1500, 2400, 3600].map((desde, i) => ({ n: i + 1, titulo: "Nivel " + (i + 1), desde }));
export const PUNTOS = { leccion: 10, curso: 50, dia: 5, racha7: 25, paso: 5, reto: 50 };
/** Cuánto del video hay que ver para que cuente, y a qué velocidad como mucho (2x en el reproductor). */
export const VER = { parte: 0.7, velocidad: 2 };
/** Misiones de la primera semana. Las «auto» se cumplen solas; las demás las marca la persona al hacerlas. */
export const MISIONES = [
  { id: "perfil", titulo: "Elige tu kasa y tu meta", texto: "Para saber por dónde empezar contigo", pts: 20, auto: true },
  { id: "primera-clase", titulo: "Mira tu primera clase", texto: "Empieza por «Mira esto primero»", pts: 10, auto: true },
  { id: "whatsapp", titulo: "Entra al grupo de miembros", texto: "Ahí llegan los links de las clases en vivo", pts: 15 },
  { id: "pablo", titulo: "Activa tu año de Pablo", texto: "Tu IA financiera viene incluida", pts: 20 },
  { id: "llamada", titulo: "Agenda tu llamada 1 a 1", texto: "Con Rodrigo o alguien de su equipo", pts: 20 },
  { id: "racha-3", titulo: "Entra 3 días seguidos", texto: "Los hábitos se hacen de a poquito", pts: 15, auto: true },
  { id: "primer-curso", titulo: "Termina tu primer curso", texto: "Todas las lecciones de uno, de principio a fin", pts: 30, auto: true },
];
const MISION = new Map(MISIONES.map((m) => [m.id, m]));
export const KASAS = ["ahorrador", "emprendedor", "inversionista"];

export function rangoDe(pts) {
  let r = RANGOS[0];
  for (const x of RANGOS) if (pts >= x.desde) r = x;
  return r;
}
/** El día en Lima (UTC-5, sin horario de verano). */
export const diaLima = (ms) => new Date(ms - 5 * 3600000).toISOString().slice(0, 10);
const ayerDe = (dia) => new Date(Date.parse(dia + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);

export class Juego {
  constructor({ dir, log = console, ahora = () => Date.now() }) {
    this.archivo = path.join(dir, "miembros", "actividad.jsonl");
    this.log = log;
    this.ahora = ahora;
    this.mapa = new Map();
    this.tam = 0;
  }
  async iniciar() { await fsp.mkdir(path.dirname(this.archivo), { recursive: true }); await this.leer(); }
  async leer() {
    let buf = Buffer.alloc(0);
    try { buf = await fsp.readFile(this.archivo); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.mapa = new Map();
    for (const l of buf.toString("utf8").split("\n")) {
      if (!l.trim()) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      if (x && typeof x === "object") this.aplicar(x);
    }
    this.tam = buf.length;
  }
  async refrescar() {
    try { const st = await fsp.stat(this.archivo); if (st.size !== this.tam) await this.leer(); } catch (e) { if (e.code !== "ENOENT") this.log.warn?.("juego: no se pudo releer " + e.message); }
  }
  de(correo) {
    let s = this.mapa.get(correo);
    if (!s) {
      s = { marcas: [], pts: 0, vistas: new Set(), cursos: new Set(), misiones: new Set(), dias: new Set(), ultimoDia: "", racha: 0, mejorRacha: 0, perfil: null, mes: {}, semilla: null, historial: [], inicios: new Map(), pasos: new Set(), pasosPagados: new Set(), retos: new Set() };
      this.mapa.set(correo, s);
    }
    return s;
  }
  sumar(s, pts, fecha, motivo) {
    if (!pts) return;
    s.pts += pts;
    const mes = diaLima(Date.parse(fecha) || this.ahora()).slice(0, 7);
    s.mes[mes] = (s.mes[mes] || 0) + pts;
    s.historial.push({ fecha, pts, motivo });
    if (s.historial.length > 30) s.historial.shift();
  }
  aplicar(x) {
    const correo = String(x.correo || "");
    if (!correo) return;
    const s = this.de(correo);
    if (x.tipo === "semilla") {
      if (s.semilla) return;
      s.semilla = { pts: x.pts, nivel: x.nivel };
      s.pts += Math.max(0, Number(x.pts) || 0); // lo de Skool no cuenta para el ranking del mes
    } else if (x.tipo === "dia") {
      if (s.dias.has(x.dia)) return;
      s.dias.add(x.dia);
      s.racha = s.ultimoDia === ayerDe(x.dia) ? s.racha + 1 : 1;
      s.ultimoDia = x.dia;
      s.mejorRacha = Math.max(s.mejorRacha, s.racha);
      this.sumar(s, PUNTOS.dia, x.fecha, "Entraste hoy");
      if (s.racha % 7 === 0) this.sumar(s, PUNTOS.racha7, x.fecha, `Racha de ${s.racha} días`);
    } else if (x.tipo === "vista") {
      if (s.vistas.has(x.leccion)) return;
      s.vistas.add(x.leccion);
      s.marcas.push(Date.parse(x.fecha) || 0);
      if (s.marcas.length > 200) s.marcas.shift();
      this.sumar(s, PUNTOS.leccion, x.fecha, "Clase vista");
    } else if (x.tipo === "curso") {
      if (s.cursos.has(x.curso)) return;
      s.cursos.add(x.curso);
      this.sumar(s, PUNTOS.curso, x.fecha, "Curso terminado");
    } else if (x.tipo === "mision") {
      const m = MISION.get(x.id);
      if (!m || s.misiones.has(x.id)) return;
      s.misiones.add(x.id);
      this.sumar(s, m.pts, x.fecha, "Misión: " + m.titulo);
    } else if (x.tipo === "perfil") {
      s.perfil = { kasa: KASAS.includes(x.kasa) ? x.kasa : null, meta: String(x.meta || "").slice(0, 200) };
    } else if (x.tipo === "inicio") {
      // la primera vez que le dio play a una clase: sin eso (y sin el tiempo que dura) no se puede marcar como vista
      if (!s.inicios.has(x.leccion)) s.inicios.set(String(x.leccion), Date.parse(x.fecha) || 0);
    } else if (x.tipo === "paso") {
      // un punto del checklist de su kasa: se puede desmarcar, pero los puntos se dan una sola vez
      const id = String(x.id || "");
      if (!id) return;
      if (x.hecho === false) { s.pasos.delete(id); return; }
      s.pasos.add(id);
      if (!s.pasosPagados.has(id)) { s.pasosPagados.add(id); this.sumar(s, PUNTOS.paso, x.fecha, "Paso de tu reto"); }
    } else if (x.tipo === "reto") {
      if (s.retos.has(x.reto)) return;
      s.retos.add(String(x.reto));
      this.sumar(s, PUNTOS.reto, x.fecha, "Reto de tu kasa cumplido");
    } else if (x.tipo === "puntos") {
      this.sumar(s, Math.round(Number(x.pts) || 0), x.fecha, String(x.motivo || "Puntos del equipo").slice(0, 120));
    }
  }
  async anotar(x) {
    const linea = JSON.stringify({ ...x, fecha: x.fecha || new Date(this.ahora()).toISOString() });
    // el tamaño se cuenta antes de escribir (ver Miembros.anotar): si no, con gente entrando a la vez se relee todo el archivo cada vez
    const n = Buffer.byteLength(linea) + 1;
    this.tam += n;
    this.aplicar(JSON.parse(linea));
    try { await fsp.appendFile(this.archivo, linea + "\n"); } catch (e) { this.tam -= n; throw e; }
  }

  /** Quien viene de Skool arranca con el nivel que tenía allá (y sus puntos, si eran más). Una sola vez por persona. */
  async sembrar(correo, ptsSkool, nivelSkool) {
    const s = this.de(correo);
    if (s.semilla) return false;
    const piso = RANGOS[Math.min(9, Math.max(1, Number(nivelSkool) || 1)) - 1].desde;
    await this.anotar({ tipo: "semilla", correo, pts: Math.max(Math.round(Number(ptsSkool) || 0), piso), nivel: Number(nivelSkool) || 1 });
    return true;
  }

  /** Cada vez que la persona abre la zona de miembros: suma el día y revisa la racha. */
  async entrarHoy(correo) {
    const hoy = diaLima(this.ahora());
    const s = this.de(correo);
    if (s.dias.has(hoy)) return;
    await this.anotar({ tipo: "dia", correo, dia: hoy });
    if (s.racha >= 3) await this.mision(correo, "racha-3");
  }
  async mision(correo, id) {
    if (!MISION.has(id) || this.de(correo).misiones.has(id)) return false;
    await this.anotar({ tipo: "mision", correo, id });
    return true;
  }
  async perfil(correo, kasa, meta) {
    const k = KASAS.includes(kasa) ? kasa : null, mt = String(meta || "").slice(0, 200), ya = this.de(correo).perfil;
    if (ya && ya.kasa === k && ya.meta === mt) return; // igual que antes: no se escribe otra línea
    await this.anotar({ tipo: "perfil", correo, kasa: KASAS.includes(kasa) ? kasa : null, meta: String(meta || "").slice(0, 200) });
    await this.mision(correo, "perfil");
  }
  /** Una clase vista. `curso` es el curso entero del catálogo, para saber si con esta lo terminó. */
  async vista(correo, curso, leccionId) {
    const s = this.de(correo);
    if (!s.vistas.has(leccionId)) {
      await this.anotar({ tipo: "vista", correo, curso: curso.id, leccion: leccionId });
      await this.mision(correo, "primera-clase");
    }
    // se revisa siempre: si al curso le quitaron la clase que le faltaba, se termina con la siguiente que abra
    const ids = (curso.secciones || []).flatMap((x) => x.lecciones.map((l) => l.id));
    if (ids.length && ids.every((id) => s.vistas.has(id)) && !s.cursos.has(curso.id)) {
      await this.anotar({ tipo: "curso", correo, curso: curso.id });
      await this.mision(correo, "primer-curso");
    }
  }

  /** Le dio play a una clase (solo cuenta la primera vez). */
  async empezo(correo, leccionId) {
    if (this.de(correo).inicios.has(leccionId)) return;
    await this.anotar({ tipo: "inicio", correo, leccion: leccionId });
  }
  /** Segundos que todavía le faltan para poder marcar una clase con video de `seg` segundos: hay que ver el 70 %, como mucho a 2x. 0 = ya puede. */
  faltaVer(correo, leccionId, seg) {
    const s = this.de(correo);
    if (s.vistas.has(leccionId) || !(seg > 0)) return 0;
    const minimo = (seg * VER.parte) / VER.velocidad - 5; // 5 s de margen por el reloj del navegador
    const ini = s.inicios.get(leccionId);
    if (!ini) return Math.max(1, Math.ceil(minimo));
    return Math.max(0, Math.ceil(minimo - (this.ahora() - ini) / 1000));
  }
  /** Marca o desmarca un punto del checklist de su kasa. `todos` son los ids del checklist, para saber si lo completó. */
  async paso(correo, reto, id, hecho, todos) {
    const s = this.de(correo);
    if (hecho === s.pasos.has(id)) return;
    await this.anotar({ tipo: "paso", correo, reto, id, hecho });
    if (hecho && todos.length && todos.every((x) => s.pasos.has(x)) && !s.retos.has(reto)) await this.anotar({ tipo: "reto", correo, reto });
  }

  /** Cuántas clases marcó como vistas desde `desdeMs` (tope contra inflar puntos). */
  vistasDesde(correo, desdeMs) {
    let n = 0;
    for (const t of this.de(correo).marcas) if (t >= desdeMs) n++;
    return n;
  }

  estado(correo) {
    const s = this.de(correo);
    const r = rangoDe(s.pts);
    const sig = RANGOS[r.n] || null;
    // la racha se corta si no entró ayer ni hoy
    const hoy = diaLima(this.ahora());
    const racha = s.ultimoDia === hoy || s.ultimoDia === ayerDe(hoy) ? s.racha : 0;
    const semana = [];
    for (let i = 6, d = hoy; i >= 0; i--) { semana.unshift({ dia: d, entro: s.dias.has(d) }); d = ayerDe(d); }
    return {
      pts: s.pts, mesPts: s.mes[hoy.slice(0, 7)] || 0,
      rango: r, siguiente: sig, progreso: sig ? (s.pts - r.desde) / (sig.desde - r.desde) : 1,
      racha, mejorRacha: s.mejorRacha, semana,
      vistas: [...s.vistas], cursos: [...s.cursos], pasos: [...s.pasos], retos: [...s.retos],
      misiones: MISIONES.map((m) => ({ ...m, hecha: s.misiones.has(m.id) })),
      perfil: s.perfil, historial: s.historial.slice(-8).reverse(),
      deSkool: Boolean(s.semilla), skoolPts: s.semilla ? Math.max(0, Number(s.semilla.pts) || 0) : 0,
    };
  }
  /** Ranking: del mes (puntos ganados este mes) o de siempre. `nombreDe(correo)` da {nombre, activo}. */
  ranking(nombreDe, cual = "mes") {
    const mes = diaLima(this.ahora()).slice(0, 7);
    const filas = [];
    for (const [correo, s] of this.mapa) {
      const m = nombreDe(correo);
      if (!m) continue;
      const pts = cual === "mes" ? s.mes[mes] || 0 : s.pts;
      if (pts > 0) filas.push({ correo, nombre: m.nombre, pts, rango: rangoDe(s.pts), kasa: s.perfil?.kasa || null });
    }
    filas.sort((a, b) => b.pts - a.pts || a.nombre.localeCompare(b.nombre));
    return filas.map((f, i) => ({ ...f, pos: i + 1 }));
  }
  /** El ranking por kasas: qué kasa va primera y, dentro de cada una, su top. Quien no eligió kasa no entra. */
  porKasa(nombreDe, cual = "mes", cuantos = 10) {
    const filas = this.ranking(nombreDe, cual);
    const copa = this.copa((c) => Boolean(nombreDe(c)), cual);
    return copa.map((k) => {
      const suyas = filas.filter((f) => f.kasa === k.kasa).map((f, i) => ({ ...f, pos: i + 1 }));
      return { ...k, top: suyas.slice(0, cuantos), todas: suyas };
    }).sort((a, b) => b.pts - a.pts || KASAS.indexOf(a.kasa) - KASAS.indexOf(b.kasa)).map((k, i) => ({ ...k, puesto: i + 1 }));
  }
  /** La copa de las kasas: los puntos (del mes o de siempre) de todos los miembros de cada kasa. */
  copa(esMiembro, cual = "mes") {
    const mes = diaLima(this.ahora()).slice(0, 7);
    const t = Object.fromEntries(KASAS.map((k) => [k, { kasa: k, pts: 0, miembros: 0 }]));
    for (const [correo, s] of this.mapa) {
      const k = s.perfil?.kasa;
      if (!k || !t[k] || !esMiembro(correo)) continue;
      t[k].miembros++;
      t[k].pts += cual === "mes" ? s.mes[mes] || 0 : s.pts;
    }
    return KASAS.map((k) => t[k]);
  }
}

/** Nombre corto para el ranking: «Rodrigo M.». */
export function nombreCorto(nombre, correo) {
  const p = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "Komunitario"; // sin nombre no se muestra nada del correo
  return p[0] + (p[1] ? " " + p[1][0].toUpperCase() + "." : "");
}
