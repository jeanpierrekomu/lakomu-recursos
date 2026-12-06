// npm run check → lista lo que falta antes de publicar (decisiones, variables de entorno, Legal).
import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync(new URL("../config/evento.json", import.meta.url)));
const env = process.env;
let bloquea = 0;
console.log("\nDecisiones pendientes (config/evento.json → pendientes):");
for (const p of cfg.pendientes) {
  if (p.bloquea) bloquea++;
  console.log(`  ${p.bloquea ? "BLOQUEA" : "  -    "}  ${p.que}  · ${p.quien}`);
}
console.log("\nVariables de entorno de producción:");
const vars = { MODO: "produccion", SITE_URL: "https://…", BREVO_API_KEY: "(secreta)", BREVO_LIST_ID: "número", WHATSAPP_GRUPO_URL: "https://chat.whatsapp.com/…", ADMIN_TOKEN: "(secreta, 24+)", PRIVACIDAD_APROBADA: "1", DATA_DIR: "/data" };
for (const [k, ej] of Object.entries(vars)) console.log(`  ${env[k] ? "ok " : "-- "} ${k.padEnd(20)} ${env[k] ? "" : ej}`);
console.log(`\n${bloquea} decisiones bloquean la salida. Cuando estén resueltas, bórralas de «pendientes».\n`);
