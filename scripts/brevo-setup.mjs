import fs from "node:fs";
// Crea en Brevo la lista del webinar y los atributos del contacto (paquete v1.6 §5.2).
// Por defecto SOLO muestra lo que haría. Para crear de verdad: --aplicar (con el ok de Rodrigo).
//   BREVO_API_KEY=... node scripts/brevo-setup.mjs            → simulación
//   BREVO_API_KEY=... node scripts/brevo-setup.mjs --aplicar  → crea lo que falte
// La llave nunca se escribe en un archivo del repo.
const API = process.env.BREVO_API_URL || "https://api.brevo.com/v3";
const KEY = process.env.BREVO_API_KEY;
const APLICAR = process.argv.includes("--aplicar");
const LISTA = process.env.BREVO_LIST_NAME || "webinar-dic-2026";
let CARPETA = Number(process.env.BREVO_FOLDER_ID) || null;

const ATRIBUTOS = [
  ["NOMBRE", "text"],
  ["WHATSAPP", "text"],
  ["FUENTE", "text"], // valores: correo · manychat · anuncio · dario · organico
  ["UTM_SOURCE", "text"], ["UTM_MEDIUM", "text"], ["UTM_CAMPAIGN", "text"], ["UTM_CONTENT", "text"],
  ["OCUPACION", "text"], // valores: dependiente · independiente · negocio · estudiante · estudia_trabaja · sin_trabajo · otro
  ["MAYOR_18", "boolean"],
  ["MARKETING_OK", "boolean"],
  ["CASILLA_MARKETING_VERSION", "text"],
  ["WEBINAR_DIC_FECHA_REGISTRO", "date"],
  ["CASA", "text"], // valores: ahorrador · emprendedor · inversionista (formulario.casas)
  ["GRUPO", "text"], // grupo de WhatsApp que le tocó: «ahorrador 1», «emprendedor 2»… (para el panel /admin)
  ["REGISTRO_COMPLETO", "boolean"], // registro a medias (9-dic): no = dejó nombre, correo y WhatsApp pero no terminó
  ["PASE_VIP", "boolean"], ["PASE_VIP_FECHA", "date"], ["PASE_VIP_KASA", "text"], // pase VIP pagado en Whop (10-dic)
];
// Las preguntas del onboarding salen de config/evento.json: cada una es un atributo de texto.
{
  const cfgEvento = JSON.parse(fs.readFileSync(new URL("../config/evento.json", import.meta.url), "utf8"));
  for (const q of cfgEvento.formulario.onboarding?.preguntas || []) ATRIBUTOS.push([q.atributo, "text"]);
}

if (!KEY) { console.error("falta BREVO_API_KEY en el entorno"); process.exit(1); }
const h = { "api-key": KEY, "content-type": "application/json", accept: "application/json" };
const pedir = async (m, p, b) => { const r = await fetch(API + p, { method: m, headers: h, body: b && JSON.stringify(b) }); const t = await r.text(); return { s: r.status, j: t ? JSON.parse(t) : {} }; };

// Si la cuenta ya guarda el nombre o el WhatsApp en otro atributo (FIRSTNAME, SMS), no se crea el nuestro.
for (const [nuestro, env] of [["NOMBRE", "BREVO_ATTR_NOMBRE"], ["WHATSAPP", "BREVO_ATTR_WHATSAPP"]]) {
  if (process.env[env] && process.env[env] !== nuestro) { const i = ATRIBUTOS.findIndex((a) => a[0] === nuestro); if (i >= 0) ATRIBUTOS.splice(i, 1); }
}
const existentes = new Set(((await pedir("GET", "/contacts/attributes")).j.attributes || []).filter((a) => a.category === "normal").map((a) => a.name));
console.log(APLICAR ? "== creando ==" : "== simulación (usa --aplicar para crear) ==");
for (const [nombre, tipo, valores] of ATRIBUTOS) {
  if (existentes.has(nombre)) { console.log(`ya existe  ${nombre}`); continue; }
  const cuerpo = tipo === "category" ? { type: "category", enumeration: valores.map((v, i) => ({ value: i + 1, label: v })) } : { type: tipo };
  if (!APLICAR) { console.log(`crearía    ${nombre} (${tipo})`); continue; }
  const r = await pedir("POST", `/contacts/attributes/normal/${nombre}`, cuerpo);
  console.log(r.s < 300 ? `creado     ${nombre}` : `ERROR ${r.s} ${nombre}: ${JSON.stringify(r.j)}`);
}
// FUENTE y OCUPACION van como texto: un atributo «category» de Brevo espera el número de la opción y rechazaría el valor.
// Si ya existen como «category» en la cuenta, avisar: hay que mapear el valor al número o recrearlos como texto.

const listas = (await pedir("GET", "/contacts/lists?limit=50")).j.lists || [];
// Sin BREVO_FOLDER_ID: la carpeta donde ya están las otras listas de la cuenta.
if (!CARPETA && listas.length) { const n = {}; for (const l of listas) n[l.folderId] = (n[l.folderId] || 0) + 1; CARPETA = Number(Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]) || null; if (CARPETA) console.log(`carpeta: ${CARPETA} (la de las otras listas)`); }
const ya = listas.find((l) => l.name === LISTA);
if (ya) console.log(`lista ya existe: ${LISTA} → BREVO_LIST_ID=${ya.id}`);
else if (!APLICAR) console.log(`crearía la lista ${LISTA}${CARPETA ? "" : " (falta BREVO_FOLDER_ID)"}`);
else if (!CARPETA) console.log("para crear la lista falta BREVO_FOLDER_ID (la carpeta que ya usa La Komu)");
else { const r = await pedir("POST", "/contacts/lists", { name: LISTA, folderId: CARPETA }); console.log(r.s < 300 ? `lista creada → BREVO_LIST_ID=${r.j.id}` : `ERROR ${r.s}: ${JSON.stringify(r.j)}`); }
