// Servidor local para ver y editar la landing de La Komu: node servir.mjs  →  http://localhost:3200
// Solo escucha en esta compu. Lo que cambias con el botón «Editar página» se guarda en ediciones.json
// (y las fotos en subidas/) y la página se vuelve a armar con construir.mjs.
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { readFile, writeFile, mkdir, open, rename, unlink, stat } from "node:fs/promises";
import { createWriteStream, existsSync, createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { homedir } from "node:os";
import { extname, join, normalize, basename } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL(".", import.meta.url));
const tipos = { ".html": "text/html; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".css": "text/css", ".woff2": "font/woff2", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".js": "text/javascript" };
const puerto = Number(process.env.PORT) || 3200;
const archivoEd = join(raiz, "ediciones.json");
const CLAVE = /^[kc]:[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;
const PROHIBIDO = /(^|[.:])(__proto__|constructor|prototype)(\.|$)/;
const PIEZA = /^[a-z]+(\.[A-Za-z0-9_-]+){1,3}$/;
const plano = (t, tope) => String(t).replace(/[\u0000-\u001f\u007f\uE000-\uF8FF]/g, " ").replace(/\s+/g, " ").trim().slice(0, tope);
const escribirEd = (ed) => writeFile(archivoEd, JSON.stringify(ed, null, 2) + "\n");

const responder = (res, codigo, datos) => res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(datos));
const leerEd = async () => { try { return JSON.parse(await readFile(archivoEd, "utf8")); } catch { return {}; } };
const cuerpo = (req, tope) => new Promise((ok, mal) => {
  const partes = []; let n = 0;
  req.on("data", (p) => { n += p.length; if (n > tope) { mal(new Error("demasiado grande")); req.destroy(); } else partes.push(p); });
  req.on("end", () => ok(Buffer.concat(partes))); req.on("error", mal);
});
const armar = () => new Promise((ok, mal) => execFile(process.execPath, ["construir.mjs"], { cwd: raiz, timeout: 60000 }, (err, salida, errores) => (err ? mal(new Error((errores || err.message).trim().split("\n").pop())) : ok(salida.trim()))));
// solo pedidos hechos desde la propia página local
const esLocal = (req) => {
  const host = (req.headers.host || "").replace(/:\d+$/, ""), origen = req.headers.origin;
  if (!["localhost", "127.0.0.1"].includes(host)) return false;
  if (origen && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origen)) return false;
  return req.headers["sec-fetch-site"] ? req.headers["sec-fetch-site"] === "same-origin" : true;
};
// videos: se reciben directo a disco, se pasan a MP4 liviano (si hay ffmpeg) y se les saca una portada
const programa = (n) => [join(homedir(), ".local/bin", n), "/opt/homebrew/bin/" + n, "/usr/local/bin/" + n].find((p) => existsSync(p)) || n;
const correr = (bin, args, ms) => new Promise((ok, mal) => execFile(programa(bin), args, { timeout: ms, maxBuffer: 8 * 1024 * 1024 }, (err, salida) => (err ? mal(err) : ok(String(salida)))));
const recibir = async (req, destino, tope) => {
  let n = 0;
  await pipeline(req, async function* (trozos) { for await (const t of trozos) { n += t.length; if (n > tope) throw new Error("el video pesa demasiado"); yield t; } }, createWriteStream(destino));
  return n;
};
const medidas = async (archivo) => {
  const j = JSON.parse(await correr("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", archivo], 20000)).streams?.[0] || {};
  return { w: Number(j.width) || 0, h: Number(j.height) || 0 };
};
async function guardarVideo(req, url) {
  await mkdir(join(raiz, "subidas"), { recursive: true });
  const id = "v" + Date.now(), crudo = join(raiz, "subidas", id + "-original");
  try {
    await recibir(req, crudo, 700 * 1024 * 1024);
    const f = await open(crudo, "r"), cab = Buffer.alloc(12); await f.read(cab, 0, 12, 0); await f.close();
    const esWebm = cab.subarray(0, 4).toString("hex") === "1a45dfa3";
    if (cab.subarray(4, 8).toString() !== "ftyp" && !esWebm) throw new Error("tiene que ser un video MP4, MOV o WebM");
    let archivo = `subidas/${id}.mp4`, poster = "", w = 0, h = 0;
    try { // a MP4 que cualquier navegador reproduce, lado largo de 1280 como máximo
      await correr("ffmpeg", ["-y", "-v", "error", "-i", crudo, "-vf", "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", join(raiz, archivo)], 15 * 60000);
      await unlink(crudo);
    } catch { // sin ffmpeg (o si falla): se queda el archivo tal cual
      await unlink(join(raiz, archivo)).catch(() => {});
      archivo = `subidas/${id}${esWebm ? ".webm" : /\.mov$/i.test(url.searchParams.get("nombre") || "") ? ".mov" : ".mp4"}`;
      await rename(crudo, join(raiz, archivo));
    }
    try { ({ w, h } = await medidas(join(raiz, archivo))); } catch {}
    try { await correr("ffmpeg", ["-y", "-v", "error", "-ss", "0.6", "-i", join(raiz, archivo), "-frames:v", "1", "-vf", "scale='if(gt(iw,ih),960,-2)':'if(gt(iw,ih),-2,960)'", "-q:v", "4", join(raiz, `subidas/${id}.jpg`)], 60000); poster = `subidas/${id}.jpg`; } catch {}
    const ed = await leerEd();
    ed._videos = { ...(ed._videos || {}), [id]: { archivo, poster, w: w || 0, h: h || 0, nombre: "", frase: "" } };
    await escribirEd(ed);
  } catch (err) { await unlink(crudo).catch(() => {}); throw err; }
}
const tipoFoto = (b) => (b[0] === 0xff && b[1] === 0xd8 ? ".jpg" : b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? ".png" : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? ".webp" : "");

let cola = Promise.resolve();
const enFila = (tarea) => (cola = cola.then(tarea, tarea));

async function editor(req, res, url) {
  if (req.method !== "POST" || !esLocal(req)) return responder(res, 403, { ok: false, error: "solo desde la página local" });
  try {
    if (url.pathname === "/_editor/guardar") {
      const { cambios = {}, quitados = {}, orden = [] } = JSON.parse((await cuerpo(req, 200 * 1024)).toString("utf8"));
      if (typeof cambios !== "object" || typeof quitados !== "object" || !Array.isArray(orden)) throw new Error("no llegaron cambios");
      const ed = await leerEd();
      for (const [clave, valor] of Object.entries(cambios)) {
        if (!CLAVE.test(clave) || PROHIBIDO.test(clave) || clave === "k:portada.archivo" || typeof valor !== "string") throw new Error("cambio no válido: " + clave);
        const texto = plano(valor, 800);
        if (!texto && !clave.startsWith("k:diarios.videos.")) throw new Error("un texto quedó vacío; escribe algo o elimina esa pieza");
        ed[clave] = texto;
      }
      // piezas eliminadas: { pieza: etiqueta para poder recuperarla }
      const q = { ...(ed._quitados || {}) };
      for (const [id, etiqueta] of Object.entries(quitados)) { if (!PIEZA.test(id) || PROHIBIDO.test(id)) throw new Error("pieza no válida: " + id); q[id] = plano(etiqueta, 90) || id; }
      if (Object.keys(q).length) ed._quitados = q;
      // piezas movidas: cada lista es el orden nuevo de un grupo de hermanas; reemplaza a las listas viejas de ese grupo
      let o = Array.isArray(ed._orden) ? ed._orden : [];
      for (const lista of orden) {
        if (!Array.isArray(lista) || lista.length > 60 || lista.some((id) => typeof id !== "string" || !PIEZA.test(id) || PROHIBIDO.test(id))) throw new Error("orden no válido");
        o = o.filter((vieja) => !vieja.some((id) => lista.includes(id))); o.push(lista);
      }
      if (o.length) ed._orden = o;
      await escribirEd(ed);
    } else if (url.pathname === "/_editor/recuperar") {
      const { id } = JSON.parse((await cuerpo(req, 2048)).toString("utf8"));
      const ed = await leerEd();
      if (!ed._quitados || !(id in ed._quitados)) throw new Error("esa pieza no está eliminada");
      delete ed._quitados[id]; if (!Object.keys(ed._quitados).length) delete ed._quitados;
      await escribirEd(ed);
    } else if (url.pathname === "/_editor/subir") {
      const clave = url.searchParams.get("clave");
      if (clave !== "k:portada.archivo") throw new Error("esa foto no se puede cambiar desde acá");
      const datos = await cuerpo(req, 15 * 1024 * 1024), ext = tipoFoto(datos);
      if (!ext) throw new Error("tiene que ser una foto JPG, PNG o WebP");
      const nombre = basename(url.searchParams.get("nombre") || "foto").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "foto";
      await mkdir(join(raiz, "subidas"), { recursive: true });
      const archivo = `subidas/${Date.now()}-${nombre}${ext}`;
      await writeFile(join(raiz, archivo), datos);
      const ed = await leerEd(); ed[clave] = archivo;
      await writeFile(archivoEd, JSON.stringify(ed, null, 2) + "\n");
    } else if (url.pathname === "/_editor/video") {
      await guardarVideo(req, url);
    } else if (url.pathname === "/_editor/restaurar") {
      const ed = await leerEd(); // los videos subidos se conservan (se quitan con Eliminar)
      await escribirEd(ed._videos ? { _videos: Object.fromEntries(Object.entries(ed._videos).map(([id, v]) => [id, { ...v, nombre: "", frase: "" }])) } : {});
    } else return responder(res, 404, { ok: false, error: "no existe" });
    responder(res, 200, { ok: true, salida: await armar() });
  } catch (err) {
    responder(res, 400, { ok: false, error: err.message });
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/_editor/")) return enFila(() => editor(req, res, url));
  const ruta = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  const archivo = join(raiz, ruta.endsWith("/") ? ruta + "index.html" : ruta);
  if (!archivo.startsWith(raiz)) return res.writeHead(403).end();
  try {
    const tipo = tipos[extname(archivo).toLowerCase()] || "application/octet-stream";
    if (tipo.startsWith("video/")) { // por partes, para poder adelantar y que cargue rápido
      const total = (await stat(archivo)).size, r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
      const ini = r && r[1] ? Number(r[1]) : 0, fin = Math.min(r && r[2] ? Number(r[2]) : total - 1, total - 1);
      if (ini > fin) return res.writeHead(416, { "Content-Range": `bytes */${total}` }).end();
      res.writeHead(r ? 206 : 200, { "Content-Type": tipo, "Accept-Ranges": "bytes", "Content-Length": fin - ini + 1, ...(r ? { "Content-Range": `bytes ${ini}-${fin}/${total}` } : {}) });
      return createReadStream(archivo, { start: ini, end: fin }).pipe(res);
    }
    const datos = await readFile(archivo);
    res.writeHead(200, { "Content-Type": tipo, "Cache-Control": "no-store" }).end(datos);
  } catch {
    res.writeHead(404).end("No existe");
  }
}).listen(puerto, "127.0.0.1", () => console.log("Landing de La Komu en http://localhost:" + puerto + "  ·  botón «Editar página» abajo a la derecha"));
