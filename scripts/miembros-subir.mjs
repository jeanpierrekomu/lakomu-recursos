// Sube a la zona de miembros el catálogo, los archivos (videos, portadas, PDFs) y la lista de miembros.
// La clave del panel va en la variable LAKOMU_ADMIN_TOKEN (nunca en el repo). Ejemplos:
//   LAKOMU_ADMIN_TOKEN=… node scripts/miembros-subir.mjs --archivos ../contenido-miembros/archivos --cursos ../contenido-miembros/cursos.json
//   LAKOMU_ADMIN_TOKEN=… node scripts/miembros-subir.mjs --miembros ../contenido-miembros/skool-miembros.json --niveles ../contenido-miembros/skool-niveles.json
// --sitio http://localhost:3000 para probar en local (por defecto https://lakomu.org). Los archivos que ya están (mismo tamaño) no se vuelven a subir.
// Importar miembros NO les manda correo: el correo de bienvenida va aparte, con el ok de Hugo.
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { archivoValido } from "../server/miembros.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]] : a), []));
const sitio = String(args.sitio || "https://lakomu.org").replace(/\/+$/, "");
const token = process.env.LAKOMU_ADMIN_TOKEN || "";
if (!token) { console.error("falta LAKOMU_ADMIN_TOKEN (la clave del panel /admin)"); process.exit(1); }
const auth = { authorization: "Bearer " + token };
const pedir = async (metodo, ruta, cuerpo, extra = {}) => {
  const r = await fetch(sitio + ruta, { method: metodo, headers: { ...auth, ...extra }, body: cuerpo, ...(typeof cuerpo?.getReader === "function" ? { duplex: "half" } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${j.error || ""}`);
  return j;
};
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
// Por partes de 32 MB (cada petición corta, para que el proxy no la corte); si una falla, pregunta dónde quedó y sigue desde ahí.
const PARTE = (Number(args.partemb) || 32) * 1048576;
async function subirPorPartes(n, abs, total) {
  const base = sitio + "/api/admin/miembros/archivo/" + encodeURIComponent(n);
  let desde = 0, fallos = 0;
  while (desde < total) {
    const hasta = Math.min(total, desde + PARTE);
    try {
      const r = await fetch(`${base}?desde=${desde}&total=${total}`, { method: "PUT", headers: { ...auth, "content-type": "application/octet-stream", "content-length": String(hasta - desde) }, body: Readable.toWeb(fs.createReadStream(abs, { start: desde, end: hasta - 1 })), duplex: "half", signal: AbortSignal.timeout(10 * 60 * 1000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 409 && j.ocupado) { await new Promise((ok) => setTimeout(ok, 5000)); continue; } // otra subida del mismo archivo: se espera
      // el servidor dice cuánto tiene; si dice «todo» sin haberlo dado por completo, ese parcial está mal: se empieza de nuevo
      if (r.status === 409 && Number.isSafeInteger(j.tiene)) { desde = j.tiene >= total ? 0 : j.tiene; continue; }
      if (!r.ok) throw new Error(`${r.status} ${j.error || ""}`);
      desde = j.completo ? total : j.tiene;
      fallos = 0;
    } catch (e) {
      if (++fallos > 8) throw new Error(`${n}: ${e.message}`);
      process.stdout.write(`(reintento ${fallos}: ${e.message}) `);
      await new Promise((ok) => setTimeout(ok, 3000 * fallos));
      // no se sabe cuánto alcanzó a guardar: se pide desde el byte 1 y el servidor contesta 409 con lo que tiene (si tiene justo 1, sigue bien desde ahí)
      if (desde > 0) desde = 1;
    }
  }
}

if (args.archivos) {
  const ya = new Map((await pedir("GET", "/api/admin/miembros/archivos")).archivos.map((a) => [a.nombre, a.bytes]));
  const lista = fs.readdirSync(args.archivos).filter(archivoValido).sort();
  let subidos = 0;
  for (const n of lista) {
    const abs = path.join(args.archivos, n), st = fs.statSync(abs);
    if (ya.get(n) === st.size) continue;
    process.stdout.write(`subiendo ${n} (${mb(st.size)})… `);
    const t = Date.now();
    await subirPorPartes(n, abs, st.size);
    console.log(`listo en ${Math.round((Date.now() - t) / 1000)} s`);
    subidos++;
  }
  console.log(`archivos: ${subidos} subidos, ${lista.length - subidos} ya estaban`);
}
if (args.cursos) {
  const j = await pedir("PUT", "/api/admin/miembros/cursos", fs.readFileSync(args.cursos), { "content-type": "application/json" });
  console.log(`catálogo: ${j.cursos} cursos; archivos que el catálogo nombra y faltan en el servidor: ${j.faltan.length}`);
}
if (args.miembros) {
  const src = JSON.parse(fs.readFileSync(args.miembros, "utf8"));
  // de Skool: los admins entran como premium (son el equipo); los demás con su nivel de Skool (premium, vip o básico)
  // --niveles skool-niveles.json: los puntos y el nivel del ranking de Skool, para que cada uno arranque donde estaba
  const niveles = new Map(args.niveles ? JSON.parse(fs.readFileSync(args.niveles, "utf8")).puntos.map((x) => [String(x.correo).toLowerCase(), x]) : []);
  const lista = (src.miembros || src).map((m) => {
    const n = niveles.get(String(m.correo || "").toLowerCase());
    return { correo: m.correo, nombre: m.nombre, nivel: m.rol === "admin" && !["premium", "vip"].includes(m.nivel) ? "premium" : ["premium", "vip"].includes(m.nivel) ? m.nivel : "basico", origen: m.origen || "skool", ...(n ? { skoolPts: n.pts, skoolNivel: n.lv } : {}) };
  });
  const j = await pedir("POST", "/api/admin/miembros", JSON.stringify({ accion: "importar", lista }), { "content-type": "application/json" });
  console.log(`miembros: ${j.nuevos} nuevos, ${j.ya} ya estaban, ${j.malos} sin correo válido · total ${j.conteo.total} (premium ${j.conteo.premium}, vip ${j.conteo.vip}, básico ${j.conteo.basico})`);
}
