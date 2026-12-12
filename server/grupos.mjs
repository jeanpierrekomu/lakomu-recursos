// Reparto de personas entre los grupos de WhatsApp de cada casa.
// Cada correo se queda siempre en el mismo grupo. Desde el 12-dic (pedido de Rodrigo) los nuevos llenan primero el
// grupo 1 de su casa y, cuando llega al cupo, pasan al 2 (antes se repartían por turno y los grupos se veían vacíos).
// Si todos están en el cupo, va al que tenga menos. Para que un reinicio
// del servidor (cada despliegue) no desbalancee los grupos ni mueva a nadie, cada asignación se anota en
// DATA_DIR/grupos.jsonl (solo un hash del correo, nunca el correo) y se lee al arrancar.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const hash = (c) => crypto.createHash("sha256").update(String(c).toLowerCase()).digest("hex").slice(0, 20);
const TOPE = 300000; // por si algún día entra más gente de la prevista; más allá no se recuerda quién es quién

export class Reparto {
  constructor({ dir, log = console, cupo = 1000 }) {
    this.cupo = cupo; // personas por grupo antes de pasar al siguiente (WhatsApp aguanta 1.024; queda margen para admins y links compartidos)
    this.cuenta = new Map(); // «bolsa|i» → cuántos van en ese grupo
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
      if (!this.asignados.has(bolsa + "|" + h)) { this.asignados.set(bolsa + "|" + h, Number(i)); this.siguiente.set(bolsa, (this.siguiente.get(bolsa) || 0) + 1); this.sumar(bolsa, Number(i)); }
    }
  }

  /** Índice (0 a n-1) del grupo de este correo en esa bolsa de grupos. */
  asignar(bolsa, correo, n) {
    if (n < 2) return 0;
    const h = hash(correo), clave = bolsa + "|" + h;
    const previo = this.asignados.get(clave);
    if (previo !== undefined) return previo % n;
    this.siguiente.set(bolsa, (this.siguiente.get(bolsa) || 0) + 1);
    const i = this.libre(bolsa, n);
    this.sumar(bolsa, i);
    if (this.asignados.size < TOPE) {
      this.asignados.set(clave, i);
      fs.appendFile(this.archivo, `${bolsa}|${h}|${i}\n`).catch((e) => this.log.error("reparto: no se pudo anotar:", e.message));
    }
    return i;
  }

  sumar(bolsa, i) { this.cuenta.set(bolsa + "|" + i, (this.cuenta.get(bolsa + "|" + i) || 0) + 1); }

  /** Cuántos van en el grupo i de esa bolsa. */
  enGrupo(bolsa, i) { return this.cuenta.get(bolsa + "|" + i) || 0; }

  /** El primer grupo que no llegó al cupo; si todos llegaron, el que tenga menos. */
  libre(bolsa, n) {
    let menor = 0;
    for (let i = 0; i < n; i++) {
      if (this.enGrupo(bolsa, i) < this.cupo) return i;
      if (this.enGrupo(bolsa, i) < this.enGrupo(bolsa, menor)) menor = i;
    }
    return menor;
  }

  async purgar() {
    await fs.rm(this.archivo, { force: true });
  }
}
