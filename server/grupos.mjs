// Reparto de personas entre los grupos de WhatsApp de cada casa.
// Cada correo se queda siempre en el mismo grupo y los nuevos se reparten por turno. Para que un reinicio
// del servidor (cada despliegue) no desbalancee los grupos ni mueva a nadie, cada asignación se anota en
// DATA_DIR/grupos.jsonl (solo un hash del correo, nunca el correo) y se lee al arrancar.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const hash = (c) => crypto.createHash("sha256").update(String(c).toLowerCase()).digest("hex").slice(0, 20);
const TOPE = 300000; // por si algún día entra más gente de la prevista; más allá no se recuerda quién es quién

export class Reparto {
  constructor({ dir, log = console }) {
    this.archivo = path.join(dir, "grupos.jsonl");
    this.log = log;
    this.asignados = new Map(); // «bolsa|hash» → índice de grupo
    this.siguiente = new Map(); // bolsa → cuántos se han repartido
  }

  async iniciar() {
    let txt = "";
    try { txt = await fs.readFile(this.archivo, "utf8"); } catch { return; }
    for (const l of txt.split("\n")) {
      const [bolsa, h, i] = l.split("|");
      if (!bolsa || !h || !/^\d+$/.test(i || "")) continue; // línea a medias (corte de luz): se ignora
      if (!this.asignados.has(bolsa + "|" + h)) { this.asignados.set(bolsa + "|" + h, Number(i)); this.siguiente.set(bolsa, (this.siguiente.get(bolsa) || 0) + 1); }
    }
  }

  /** Índice (0 a n-1) del grupo de este correo en esa bolsa de grupos. */
  asignar(bolsa, correo, n) {
    if (n < 2) return 0;
    const h = hash(correo), clave = bolsa + "|" + h;
    const previo = this.asignados.get(clave);
    if (previo !== undefined) return previo % n;
    const k = this.siguiente.get(bolsa) || 0;
    this.siguiente.set(bolsa, k + 1);
    const i = k % n;
    if (this.asignados.size < TOPE) {
      this.asignados.set(clave, i);
      fs.appendFile(this.archivo, `${bolsa}|${h}|${i}\n`).catch((e) => this.log.error("reparto: no se pudo anotar:", e.message));
    }
    return i;
  }

  async purgar() {
    await fs.rm(this.archivo, { force: true });
  }
}
