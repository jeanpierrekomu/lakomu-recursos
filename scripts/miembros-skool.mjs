// Convierte lo copiado de Skool (skool-cursos.json) al catálogo de la zona de miembros (cursos.json).
// Uso: node scripts/miembros-skool.mjs <skool-cursos.json> <carpeta-de-archivos> <salida-cursos.json>
// En <carpeta-de-archivos> van los videos como <id-de-la-lección>.mp4 y las portadas como <id-del-curso>.jpg|png|webp:
// solo se ponen en el catálogo los que existen. El contenido nunca va al repo (es público): todo queda fuera, en contenido-miembros/.
import fs from "node:fs";
import path from "node:path";
import { validarCatalogo } from "../server/miembros.mjs";

const [entrada, carpeta, salida] = process.argv.slice(2);
if (!entrada || !carpeta || !salida) { console.error("uso: node scripts/miembros-skool.mjs <skool-cursos.json> <carpeta-de-archivos> <salida-cursos.json>"); process.exit(1); }
const skool = JSON.parse(fs.readFileSync(entrada, "utf8"));
const hay = new Set(fs.existsSync(carpeta) ? fs.readdirSync(carpeta) : []);
const slug = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "curso";
const primero = (base, exts) => exts.map((e) => base + e).find((n) => hay.has(n)) || null;

/** Cuánto dura un .mp4 (segundos), leído de su cabecera (moov › mvhd): Skool no da la duración de casi ningún video. */
function duracionMp4(ruta) {
  let fd;
  try {
    fd = fs.openSync(ruta, "r");
    const tam = fs.fstatSync(fd).size, cab = Buffer.alloc(16);
    for (let pos = 0; pos + 8 <= tam; ) {
      fs.readSync(fd, cab, 0, 16, pos);
      let n = cab.readUInt32BE(0), ini = 8;
      if (n === 1) { n = Number(cab.readBigUInt64BE(8)); ini = 16; } else if (n === 0) n = tam - pos;
      if (cab.toString("latin1", 4, 8) === "moov") {
        const m = Buffer.alloc(Math.min(n - ini, 64 * 1024 * 1024));
        fs.readSync(fd, m, 0, m.length, pos + ini);
        const i = m.indexOf("mvhd", 0, "latin1");
        if (i < 0) return null;
        const v1 = m[i + 4] === 1, escala = m.readUInt32BE(i + (v1 ? 24 : 16)), dur = v1 ? Number(m.readBigUInt64BE(i + 28)) : m.readUInt32BE(i + 20);
        return escala ? Math.round(dur / escala) : null;
      }
      if (n < 8) return null;
      pos += n;
    }
  } catch { /* archivo raro: sin duración */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  return null;
}

let videos = 0, pronto = 0, externos = 0, adjuntosSkool = 0;
const leccion = (n) => {
  // un video de Skool queda como <id>.mp4 aunque todavía no esté subido: el servidor lo muestra «pronto» hasta que llegue
  const video = primero(n.id, [".mp4", ".m4v", ".webm"]) || (n.skoolVideo ? n.id + ".mp4" : null);
  const ext = n.videoLink && /^https:\/\//.test(n.videoLink) && !/skool\.com/.test(n.videoLink) ? n.videoLink : null;
  if (video && hay.has(video)) videos++; else if (video) pronto++; else if (ext) externos++;
  const recursos = [];
  for (const r of n.recursos || []) {
    if (r.url && /^https?:\/\//.test(r.url)) recursos.push({ titulo: r.titulo || r.url, url: r.url });
    else if (r.archivo) {
      const f = [...hay].find((x) => x.startsWith(r.archivo + "."));
      if (f) recursos.push({ titulo: r.titulo || f, archivo: f }); else adjuntosSkool++;
    }
  }
  return { id: n.id, titulo: n.titulo, texto: n.texto || "", video, videoExterno: video ? null : ext, pendiente: !video && !ext && Boolean(n.skoolVideo), seg: (video && hay.has(video) && /\.(mp4|m4v)$/.test(video) ? duracionMp4(path.join(carpeta, video)) : null) || n.seg || null, recursos }; // manda lo que dura el archivo: la duración que daba Skool no siempre coincide
};
const usados = new Set();
const cursos = skool.cursos.map((c) => {
  let id = slug(c.titulo); while (usados.has(id)) id += "-2"; usados.add(id);
  const secciones = [];
  let suelta = null;
  for (const h of c.arbol.hijos) {
    if (h.tipo === "set") { suelta = null; secciones.push({ titulo: h.titulo, lecciones: h.hijos.map(leccion) }); }
    else { if (!suelta) { suelta = { titulo: null, lecciones: [] }; secciones.push(suelta); } suelta.lecciones.push(leccion(h)); }
  }
  return { id, skool: c.slug, titulo: c.titulo, texto: c.texto || "", portada: primero(id, [".webp", ".jpg", ".jpeg", ".png"]), nivel: c.premium ? "premium" : "basico", secciones };
});
const cat = validarCatalogo({ cursos });
fs.writeFileSync(salida, JSON.stringify(cat, null, 1));
console.log(`${cat.cursos.length} cursos · ${cat.cursos.reduce((a, c) => a + c.secciones.reduce((b, s) => b + s.lecciones.length, 0), 0)} lecciones · videos en el servidor ${videos} · externos ${externos} · por subir ${pronto} · adjuntos de Skool sin bajar ${adjuntosSkool}`);
console.log("portadas que faltan: " + cat.cursos.filter((c) => !c.portada).map((c) => c.id + " (" + c.titulo + ")").join(", "));
