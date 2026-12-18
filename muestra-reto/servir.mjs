// Muestra de los retos de las 3 kasas como misiones (no es la zona de miembros real: esa la lleva Hugo).
//   node muestra-reto/servir.mjs  →  http://127.0.0.1:3400
// Solo escucha en esta compu y no entra en la imagen de producción (el Dockerfile no copia esta carpeta).
// Toma los estilos, las imágenes y el texto de cada reto directo del repo (src/styles, public/assets y
// config/evento.json › miembros.retoKasa), sin copiarlos, para que se vea igual que la zona de miembros
// y use el contenido de Rodrigo tal cual está hoy.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const repo = join(aqui, "..");
const puerto = Number(process.env.PORT) || 3400;
const tipos = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2" };

// cada ruta pública sale de una carpeta fija; nada fuera de ella
const dentro = (base, pedido) => { const p = normalize(join(base, pedido)); return p === base || p.startsWith(base.endsWith(sep) ? base : base + sep) ? p : null; };
const propios = { "/": "kasas.html", "/ahorrador": "index.html", "/emprendedor": "emprendedor.html", "/inversionista": "inversionista.html", "/reto.css": "reto.css", "/reto.js": "reto.js", "/motor.js": "motor.js", "/emprendedor.js": "emprendedor.js", "/inversionista.js": "inversionista.js" };
const KASAS = ["ahorrador", "emprendedor", "inversionista"];

async function datos(k) {
  const cfg = JSON.parse(await readFile(join(repo, "config", "evento.json"), "utf8"));
  if (k === "todas") return KASAS.map((id) => ({ id, titulo: cfg.miembros.retoKasa[id].titulo, bajada: cfg.miembros.retoKasa[id].bajada }));
  const r = cfg.miembros.retoKasa[KASAS.includes(k) ? k : "ahorrador"];
  const rubros = (cfg.formulario.onboarding.preguntas.find((q) => q.id === "rubro") || {}).opciones || [["otro", "Otro"]];
  return { rubros, titulo: r.titulo, bajada: r.bajada, nota: r.nota, secciones: r.secciones.map((s) => ({ titulo: s.titulo, texto: s.texto || "", items: s.items })) };
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x"), ruta = decodeURIComponent(url.pathname);
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
    if (ruta === "/datos.json") return res.writeHead(200, { "content-type": tipos[".json"], "cache-control": "no-store" }).end(JSON.stringify(await datos(url.searchParams.get("k") || "ahorrador")));
    let archivo = null;
    if (propios[ruta]) archivo = join(aqui, propios[ruta]);
    else if (ruta.startsWith("/iconos/")) archivo = dentro(join(aqui, "iconos"), ruta.slice(8));
    else if (ruta.startsWith("/marcas/")) archivo = dentro(join(aqui, "marcas"), ruta.slice(8));
    else if (ruta.startsWith("/estilos/")) archivo = dentro(join(repo, "src", "styles"), ruta.slice(9));
    else if (ruta.startsWith("/assets/")) archivo = dentro(join(repo, "public", "assets"), ruta.slice(8));
    if (!archivo || !tipos[extname(archivo)]) return res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("No está");
    const cuerpo = await readFile(archivo);
    res.writeHead(200, { "content-type": tipos[extname(archivo)], "cache-control": /\.(png|webp|svg|ico|woff2)$/.test(archivo) ? "max-age=3600" : "no-store" }).end(req.method === "HEAD" ? undefined : cuerpo);
  } catch (e) {
    res.writeHead(e.code === "ENOENT" ? 404 : 500, { "content-type": "text/plain; charset=utf-8" }).end(e.code === "ENOENT" ? "No está" : "Error");
  }
}).listen(puerto, "127.0.0.1", () => console.log(`muestra del reto en http://127.0.0.1:${puerto}/`));
