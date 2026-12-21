/* Reto del inversionista como misiones: la persona prueba con su propio monto qué pasa con el tiempo, con una caída
   y con la constancia, antes de poner un sol. Las apps, las tarifas, las cifras históricas y la nota salen del reto
   de Rodrigo en config › miembros.retoKasa.inversionista. Las simulaciones son ejemplos para entender, no predicciones.
   Lo que la persona escribe se guarda solo en este aparato. */
retoKasa("inversionista", (T) => {
  "use strict";
  const { $, esc, sol, num, mdl, D, S, F, ico, chip, cu, cun, soles, item, avisar, pinta } = T;

  const CASOS = [ // ¿invertir, apostar o estafa? Se puede fallar: cada respuesta explica por qué
    { t: "Un grupo de WhatsApp te promete 5 % fijo cada semana si depositas hoy.", r: "estafa", pista: "Fíjate en la promesa: ¿fija, rápida y por WhatsApp?", por: "Nadie serio te promete ganancias fijas ni rápidas, ni te pide plata por WhatsApp." },
    { t: "Compras el mismo monto de un fondo con cientos de empresas, todos los meses, pensando en 10 años.", r: "invertir", pista: "Mira el plazo, la constancia y en cuántas empresas está la plata.", por: "Monto fijo, muchas empresas y largo plazo: eso es invertir con estrategia." },
    { t: "Metes todos tus ahorros en la acción de moda porque ayer subió 20 %.", r: "apostar", pista: "¿En cuántas empresas está la plata, y por qué la eligió?", por: "Todo en una sola empresa y por una corazonada: eso es apostar, aunque sea en la bolsa." },
  ];
  const RESP = { invertir: ["Invertir", "sube"], apostar: ["Apostar", "dado"], estafa: ["Estafa", "alerta"] };
  const VF = [
    { t: "Con un ETF compro muchas empresas en una sola compra.", r: "v", por: "Un ETF agrupa muchas inversiones y se compra como si fuera una sola acción." },
    { t: "Un ETF del S&P 500 no puede bajar.", r: "f", por: "Diversificar reduce la exposición a una sola empresa, pero no elimina el riesgo." },
    { t: "Si voy a necesitar la plata en 6 meses, la bolsa es buen lugar para guardarla.", r: "f", por: "En el corto plazo puede subir o bajar. Esta plata es para largo plazo." },
  ];
  const PLAZO = { corto: "Menos de 1 año", medio: "De 1 a 5 años", largo: "Más de 5 años" };
  const TASAS = [4, 7, 10], ANIOS = [5, 10, 20];
  // «En simple», como lo explica Rodrigo: qué prefieres → qué apps calzan
  const PREF = { yo: ["Comprar yo, con poquito", "celular", ["Hapi", "XTB"]], ellos: ["Que alguien invierta por mí", "maletin", ["Flip"]], grande: ["Montos grandes y todo en soles", "banco", ["Trii"]] };
  const MARCAS = { Trii: "trii.png", Hapi: "hapi.png", XTB: "xtb.png", Flip: "flip.ico" };
  const OBJ = ["Mi jubilación", "La cuota inicial de un depa", "Estudios, míos o de mis hijos", "No depender solo de un sueldo"];
  // El juego de los 6 meses: precios inventados para practicar la constancia
  const PRECIOS = [100, 88, 80, 92, 105, 110];
  const TITULAR = ["Empiezas. El fondo está en 100.", "«La bolsa cae 12 %». El fondo baja a 88.", "«Sigue la caída». El fondo baja a 80.", "«Rebote». El fondo sube a 92.", "«Nuevo máximo». El fondo sube a 105.", "«La bolsa sigue subiendo». El fondo llega a 110."];

  const base = { paso: 0, colchon: "", ingreso: "", plazo: "", quiz: {}, perfil: "", pct: 10, anios: 10, tasa: 7, pref: "", app: "", simA: false, simB: false, vf: {}, objetivo: "", objOtro: "", diaPago: "", juego: [], aportes: [], hechos: [], fuera: {}, fin: null };
  Object.assign(F, { sim: "" });

  /* ── cuentas ── */
  const ing = () => num(S.ingreso);
  const monto = () => Math.round((ing() * S.pct) / 100);
  // aporte fijo cada mes, con un rendimiento supuesto y constante (la bolsa real sube y baja)
  const fv = (m, anios, tasa) => { const r = tasa / 100 / 12, n = anios * 12; return r ? (m * ((1 + r) ** n - 1)) / r : m * n; };
  const caida = () => { const m = D.secciones[3].texto.match(/cayó\s+(\d+)\s*%/); return m ? Number(m[1]) : 0; }; // la caída de 2008 que cita Rodrigo
  const apps = () => D.secciones[2].texto.split("\n").filter((l) => l.startsWith("- **[")).map((l) => { const m = l.match(/^- \*\*\[(.+?)\]\((.+?)\):\*\*\s*(.*)$/); return m ? { n: m[1], url: m[2], d: m[3][0].toUpperCase() + m[3].slice(1) } : null; }).filter(Boolean);
  const calza = (n) => !!S.pref && PREF[S.pref][2].includes(n);
  const quizOk = () => CASOS.every((c, i) => S.quiz[i] === c.r);
  const vfOk = () => VF.every((c, i) => S.vf[i] === c.r);
  const objetivo = () => (S.objOtro.trim() || S.objetivo);
  function juego() { // lo que juntó la persona y lo que juntó quien compró igual los 6 meses
    const m = monto() || 100, fin = PRECIOS[5];
    let u = 0, guardado = 0, uc = 0;
    PRECIOS.forEach((p, i) => { uc += m / p; if (S.juego[i] === "c") u += m / p; else if (S.juego[i] === "n") guardado += m; });
    return { m, u, guardado, yo: u * fin + guardado, const: uc * fin, puesto: m * S.juego.length };
  }
  const aportado = () => S.aportes.reduce((a, x) => a + x.m, 0);

  /* ── las 5 misiones ── */
  const M = [
    { // Antes de empezar: asegura tu base
      pts: 20,
      baj: "A la bolsa no se entra con suerte: se entra con estrategia. Primero mira si esta plata puede esperar.",
      falta: () => (!S.colchon ? "Responde lo del colchón" : ing() <= 0 ? "Escribe cuánto te entra al mes" : !S.plazo ? "Elige para cuándo necesitas esta plata" : !quizOk() ? "Resuelve los 3 casos" : ""),
      html: () => `<div class="campo r-pregunta">${ico("colchon", "p-ico")}<span id="l-col">¿Tienes un colchón de emergencia en una cuenta aparte?</span><div class="r-chips" role="group" aria-labelledby="l-col">${chip("pon", "colchon:si", "Sí, completo", S.colchon === "si")}${chip("pon", "colchon:medio", "A medias", S.colchon === "medio")}${chip("pon", "colchon:no", "Todavía no", S.colchon === "no")}</div></div>
        <div class="r-dos">
          <label class="campo"><span>${ico("dinero")}¿Cuánto te entra al mes?</span>${soles("ingreso", "data-k", S.ingreso)}</label>
          <div class="campo"><span id="l-pla">${ico("reloj-arena")}¿Para cuándo vas a necesitar esta plata?</span><div class="r-chips" role="group" aria-labelledby="l-pla">${Object.entries(PLAZO).map(([k, v]) => chip("pon", "plazo:" + k, v, S.plazo === k)).join("")}</div></div>
        </div>
        <h3 class="r-h3">${ico("balanza", "h-ico")}¿Invertir, apostar o estafa?</h3><p class="r-chico">Tres casos. Si fallas, lo intentas de nuevo: aquí equivocarse no cuesta nada.</p>
        <ol class="i-casos">${CASOS.map((c, i) => { const r = S.quiz[i], ok = r === c.r; return `<li class="${ok ? "ok" : r ? "mal" : ""}"><p>${esc(c.t)}</p><div class="r-chips" role="group" aria-label="Caso ${i + 1}">${Object.entries(RESP).map(([k, [t, ic]]) => chip("quiz", i + ":" + k, t, r === k, ic)).join("")}</div>${r ? `<p class="i-por">${ok ? "<b>Eso es.</b> " + esc(c.por) : "<b>Mira otra vez.</b> " + esc(c.pista)}</p>` : ""}</li>`; }).join("")}</ol>
        <label class="campo"><span>${ico("brujula")}Tu perfil de riesgo, como te salió en el test (opcional)</span><input data-k="perfil" maxlength="40" autocomplete="off" value="${esc(S.perfil)}"></label>`,
      voz: () => {
        if (!S.colchon) return "Invertir no es apostar. Y lo primero no es elegir una app: es saber si esta plata puede quedarse quieta varios años.";
        let t = S.colchon === "no" ? "<b>Primero el colchón.</b> Sin él, la primera emergencia te obliga a vender, y puede tocarte vender en una caída. Ármalo con el reto de la Kasa del Ahorrador; aquí puedes seguir para aprender." : S.colchon === "medio" ? "Termina tu colchón en paralelo: es lo que evita que tengas que vender en un mal momento." : "Bien: con colchón, una emergencia no te obliga a tocar tu inversión.";
        if (S.plazo === "corto") t += " Ojo: plata que necesitas en menos de un año no va a la bolsa. En el corto plazo puede subir o bajar.";
        else if (S.plazo === "medio") t += " De 1 a 5 años todavía es poco: mientras más tiempo la dejes, mejor absorbes una caída.";
        else if (S.plazo === "largo") t += " Más de 5 años: ese es el plazo para el que sirve esto.";
        const n = CASOS.filter((c, i) => S.quiz[i] === c.r).length;
        if (S.plazo && n < 3) t += ` Te ${3 - n === 1 ? "falta 1 caso" : "faltan " + (3 - n) + " casos"}.`;
        return t;
      },
      fuera: ["inv-base-100", "inv-base-perfil"],
      cierre: () => `<p class="r-cita">${mdl(item("inv-base-largo"))}</p>`,
    },
    { // Paso I: ¿cuánto invierto?
      pts: 20,
      baj: "Constancia > cantidad. Mueve tu porcentaje y mira qué hace el tiempo con un monto fijo.",
      falta: () => (monto() <= 0 ? "Escribe cuánto te entra al mes en el paso anterior" : ""),
      html: () => `<div class="r-pct"><label for="pct">${ico("dinero")}Invierto el <output id="o-pct">${S.pct}</output> % de lo que me entra</label>
          <input type="range" id="pct" data-k="pct" min="1" max="30" step="1" value="${S.pct}">
          <p class="i-frase">«Voy a invertir <b id="o-monto"></b> cada mes». El mismo monto, todos los meses, pase lo que pase.</p></div>
        <div class="r-dos">
          <div class="campo"><span id="l-an">${ico("reloj-arena")}¿Cuántos años lo dejas?</span><div class="r-chips" role="group" aria-labelledby="l-an">${ANIOS.map((n) => chip("anios", n, n + " años", S.anios === n)).join("")}</div></div>
          <div class="campo"><span id="l-ta">${ico("sube")}Rendimiento supuesto al año</span><div class="r-chips" role="group" aria-labelledby="l-ta">${TASAS.map((n) => chip("tasa", n, n + " %", S.tasa === n)).join("")}</div></div>
        </div>
        <div class="i-barras" id="barras"></div>
        <div class="r-total" id="tot1"></div>
        <p class="r-chico" id="tarde"></p>
        <p class="r-chico">Es una simulación con un rendimiento supuesto y parejo. La bolsa real sube y baja, y nadie te garantiza estos números.</p>`,
      vivo: () => {
        const m = monto(), cae = caida(), tope = fv(m, 20, S.tasa) || 1;
        $("#o-pct").textContent = S.pct; $("#o-monto").textContent = sol(m);
        $("#barras").innerHTML = ANIOS.map((n) => { const v = fv(m, n, S.tasa), ap = m * n * 12; return `<button type="button" class="i-barra" data-a="anios" data-v="${n}" aria-pressed="${S.anios === n ? "true" : "false"}"><div class="col"><i class="gana" style="height:${(((v - ap) / tope) * 100).toFixed(1)}%"></i><i class="pone" style="height:${((ap / tope) * 100).toFixed(1)}%"></i></div><b>${sol(v)}</b><span>${n} años</span></button>`; }).join("") + `<p class="i-ley"><i class="pone"></i>Lo que pones<i class="gana"></i>Lo que crecería</p>`;
        const v = fv(m, S.anios, S.tasa), ap = m * S.anios * 12;
        $("#tot1").innerHTML = `<div><span>Con ${S.tasa} % supuesto, en ${S.anios} años</span>${cu("fv", v)}</div><div><span>De eso, lo que tú pones</span>${cu("ap", ap)}</div><div><span>${cae ? `En un año como 2008 (−${cae} %)` : "En un mal año"}</span>${cae ? cu("cae", v * (1 - cae / 100)) : "<b>puede bajar</b>"}</div>`;
        $("#tarde").textContent = S.anios > 5 ? `Si empiezas 5 años después y llegas al mismo año, serían ${sol(fv(m, S.anios - 5, S.tasa))}: ${sol(v - fv(m, S.anios - 5, S.tasa))} menos. Cuanto antes empiezas, más trabaja el tiempo.` : "";
      },
      voz: () => {
        const m = monto(), v = fv(m, S.anios, S.tasa), ap = m * S.anios * 12;
        if (m <= 0) return "";
        let t = S.pct < 10 ? `${S.pct} % es menos del 10 % a 20 % que propone el reto, y está bien si es lo que puedes hoy: lo que cuenta es que sea todos los meses. ` : S.pct > 20 ? `${S.pct} % es más del 20 %: revisa que no toque tus básicos ni tu colchón. ` : "";
        t += `<b>${sol(m)} al mes</b> son ${sol(ap)} puestos en ${S.anios} años. Con ${S.tasa} % supuesto llegarían a ${sol(v)}; la diferencia la hace el interés compuesto, no tú.`;
        if (m < 100) t += " Mira en el siguiente paso el mínimo de cada app.";
        return t + " Lo que sí controlas es el monto y la constancia.";
      },
      fuera: [],
    },
    { // Paso II: ¿dónde invierto?
      pts: 20,
      baj: "Un broker es la app donde compras y vendes desde tu cel. Dinos cómo prefieres hacerlo y mira cuáles calzan.",
      falta: () => (!S.pref ? "Elige cómo prefieres hacerlo" : !S.app ? "Elige tu app" : ""),
      html: () => {
        const aviso = (D.secciones[2].texto.match(/\((tarifas[^)]*)\)/i) || [])[1];
        return `<div class="campo r-pregunta">${ico("brujula", "p-ico")}<span id="l-pref">¿Cómo prefieres hacerlo?</span><div class="r-chips" role="group" aria-labelledby="l-pref">${Object.entries(PREF).map(([k, [t, ic]]) => chip("pon", "pref:" + k, t, S.pref === k, ic)).join("")}</div></div>
        <div class="r-cuentas" role="group" aria-label="Apps para invertir">${apps().map((a) => `<button type="button" class="r-cuenta${calza(a.n) ? " calza" : ""}" data-a="pon" data-v="app:${esc(a.n)}" aria-pressed="${S.app === a.n ? "true" : "false"}">${MARCAS[a.n] ? `<img class="marca" src="/marcas/${MARCAS[a.n]}" alt="" width="48" height="48">` : ico("banco", "marca")}<div><b>${esc(a.n)}${calza(a.n) ? "<em>Calza con lo que marcaste</em>" : ""}</b><span>${mdl(a.d)}</span></div></button>`).join("")}</div>
        ${aviso ? `<p class="r-chico">${esc(aviso[0].toUpperCase() + aviso.slice(1))}. El «calza» sigue la explicación de Rodrigo; la decisión es tuya.</p>` : ""}
        <p class="r-cita i-ojo">${ico("alerta")}${mdl(item("inv-donde-estafas"))}</p>`;
      },
      voz: () => {
        const m = monto(), a = apps().find((x) => x.n === S.app);
        if (!S.pref) return "No hay una app mejor para todos: depende de si quieres comprar tú o que lo hagan por ti, y de cuánto pones cada vez.";
        if (!a) return `Para eso, en la explicación de Rodrigo calzan: <b>${PREF[S.pref][2].join(" o ")}</b>. Lee lo bueno y lo malo de cada una antes de elegir.`;
        let t = `Elegiste <b>${esc(a.n)}</b>.`;
        const fija = a.d.match(/S\/\s*([\d.,]+)\s+por compra/);
        if (fija && m > 0) { const c = num(fija[1]); t += ` Con tu monto de ${sol(m)}, la comisión de S/ ${fija[1]} por compra es el <b>${((c / m) * 100).toFixed(1).replace(".", ",")} %</b> de cada aporte${c / m > 0.02 ? ": pesa bastante con montos chicos" : ""}.`; }
        const min = a.d.match(/[Mm]ínimo\s+(US\$\s*[\d.,]+)/);
        if (min) t += ` Pide un mínimo de ${min[1]} por aporte: revisa si tu monto de ${sol(m)} llega.`;
        if (!calza(a.n)) t += " No es la que calza con lo que marcaste arriba; si igual la prefieres, revisa bien sus cobros.";
        return t + " Abrir la cuenta no te obliga a invertir hoy.";
      },
      fuera: ["inv-donde-papeles"],
    },
    { // Paso III: ¿en qué invierto?
      pts: 20,
      baj: "Si recién empiezas, olvídate de adivinar qué empresa «va a explotar». Prueba aquí qué pasa cuando algo sale mal.",
      falta: () => (!S.simA || !S.simB ? "Prueba los dos escenarios" : !vfOk() ? "Resuelve los 3 verdadero o falso" : !objetivo() ? "Elige tu objetivo" : ""),
      html: () => {
        const cae = caida(), b = (monto() || 100) * 12, s = F.sim;
        const una = s === "a" ? 0.4 : 1, etf = s === "a" ? 1 - 0.6 / 500 : s === "b" ? 1 - cae / 100 : 1;
        return `<h3 class="r-h3">${ico("canasta", "h-ico")}Una empresa o quinientas</h3><p class="r-chico">Supón que ya pusiste un año de aportes: ${sol(b)}. Toca un escenario y mira los dos lados.</p>
        <div class="i-sim${s ? " s-" + s : ""}">
          <div class="i-lado"><p class="ceja">Todo en 1 empresa</p><div class="i-una"></div><b>${s === "b" ? "También cae" : sol(b * una)}</b><small>${s === "a" ? "A esa empresa le fue mal: −60 %" : s === "b" ? "Puede caer más o menos que el promedio: depende de una sola" : "Depende de que a esa empresa le vaya bien"}</small></div>
          <div class="i-lado"><p class="ceja">Un ETF del S&amp;P 500</p><div class="i-grid">${"<i></i>".repeat(500)}</div><b>${sol(b * etf)}</b><small>${s === "a" ? "Una de 500 cayó: casi no se nota" : s === "b" ? `Cayeron casi todas: −${cae} %` : "Las 500 empresas más grandes de EE. UU. en una sola compra"}</small></div>
        </div>
        <div class="r-chips i-botones" role="group" aria-label="Escenarios">${chip("sim", "a", "A una empresa le va mal", s === "a", "baja")}${chip("sim", "b", `Un año como 2008${cae ? ` (−${cae} %)` : ""}`, s === "b", "alerta")}${chip("sim", "", "Año normal", s === "", "sube")}</div>
        <p class="r-chico">Ejemplo simplificado para entender la idea: supone que cada empresa pesa lo mismo y que esa empresa cae 60 %.</p>
        <h3 class="r-h3">${ico("foco", "h-ico")}¿Verdadero o falso?</h3>
        <ol class="i-casos">${VF.map((c, i) => { const r = S.vf[i], ok = r === c.r; return `<li class="${ok ? "ok" : r ? "mal" : ""}"><p>${esc(c.t)}</p><div class="r-chips" role="group" aria-label="Afirmación ${i + 1}">${chip("vf", i + ":v", "Verdadero", r === "v")}${chip("vf", i + ":f", "Falso", r === "f")}</div>${r ? `<p class="i-por">${ok ? "<b>Eso es.</b> " : "<b>Al revés.</b> "}${esc(c.por)}</p>` : ""}</li>`; }).join("")}</ol>
        <div class="campo"><span id="l-obj">${ico("meta")}¿Para qué es esta inversión?</span><div class="r-chips" role="group" aria-labelledby="l-obj">${OBJ.map((o) => chip("pon", "objetivo:" + o, o, !S.objOtro.trim() && S.objetivo === o)).join("")}</div>
          <label class="e-otro"><span>Otro</span><input data-k="objOtro" maxlength="60" autocomplete="off" value="${esc(S.objOtro)}"></label></div>`;
      },
      voz: () => {
        const cae = caida();
        if (!S.simA && !S.simB) return "Toca «A una empresa le va mal» y mira qué le pasa a cada lado.";
        if (!S.simB) return "Eso es diversificar: si una cae, las otras 499 la sostienen. Ahora prueba un año malo para todas.";
        if (!S.simA) return "Ahora prueba qué pasa si solo le va mal a una empresa.";
        if (!vfOk()) return `Ya viste los dos lados: el ETF te protege de una empresa, pero no de un mal año para todas${cae ? ` (en 2008 cayó ${cae} %)` : ""}. Por eso el secreto no es cuánto pones, es cuánto tiempo lo dejas.`;
        if (!objetivo()) return "Ponle nombre a esta plata: cuando la bolsa caiga, tu objetivo es lo que te va a recordar por qué no vendes.";
        return `Tu objetivo: <b>${esc(objetivo().toLowerCase())}</b>. Escríbelo donde lo veas el día que te den ganas de vender.`;
      },
      fuera: ["inv-que-sp500"],
    },
    { // Paso IV: ¿cómo invierto?
      pts: 25,
      baj: "Invertir es un proceso, no un evento. Practica aquí 6 meses de noticias antes de vivirlos con tu plata.",
      falta: () => (S.juego.length < 6 ? `Juega ${6 - S.juego.length === 1 ? "el mes que falta" : "los " + (6 - S.juego.length) + " meses que faltan"}` : !(num(S.diaPago) >= 1 && num(S.diaPago) <= 31) ? "Escribe qué día del mes te pagan (del 1 al 31)" : ""),
      html: () => {
        const i = S.juego.length, j = juego(), fin = i >= 6, tope = Math.max(...PRECIOS);
        return `<h3 class="r-h3">${ico("calendario", "h-ico")}6 meses, ${sol(j.m)} cada mes</h3><p class="r-chico">Precios inventados para practicar: no son una predicción.</p>
        <div class="i-meses">${PRECIOS.map((p, k) => `<div class="i-mes${k === i ? " hoy" : ""}${S.juego[k] ? " " + S.juego[k] : ""}"><div class="col">${k <= i - (fin ? 0 : 0) && k <= Math.min(i, 5) ? `<i style="height:${((p / tope) * 100).toFixed(0)}%"></i>` : ""}</div><b>${k <= Math.min(i, 5) ? p : "?"}</b><span>Mes ${k + 1}</span><em>${S.juego[k] === "c" ? "Compraste" : S.juego[k] === "n" ? "No compraste" : ""}</em></div>`).join("")}</div>
        ${fin ? `<div class="r-total"><div><span>Tú terminaste con</span>${cu("j-yo", j.yo)}</div><div><span>Quien compró igual los 6 meses</span>${cu("j-co", j.const)}</div><div><span>Lo que pusieron los dos</span>${cu("j-pu", j.m * 6)}</div></div><p class="e-mas"><button type="button" class="btn linea sm" data-a="otra">Jugar otra vez</button></p>`
          : `<div class="r-arma i-ronda"><p class="ceja">${ico(i && PRECIOS[i] < PRECIOS[i - 1] ? "baja" : "sube")}Mes ${i + 1} de 6</p><p class="i-tit">${esc(TITULAR[i])}</p><div class="r-chips" role="group" aria-label="Qué haces este mes"><button type="button" class="btn oro" data-a="juega" data-v="c">Compro igual</button><button type="button" class="btn linea" data-a="juega" data-v="n">Este mes no compro</button></div></div>`}
        <label class="campo c-dia"><span>${ico("alarma")}¿Qué día del mes te pagan? Ese día se invierte</span><input data-k="diaPago" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="30" value="${esc(S.diaPago)}"></label>`;
      },
      voz: () => {
        const i = S.juego.length, j = juego(), d = num(S.diaPago);
        if (!i) return "Regla del juego: cada mes llega una noticia y tú decides. Al final comparamos con alguien que compró igual todos los meses.";
        if (i < 6) {
          const k = i - 1, p = PRECIOS[k], baja = k > 0 && p < PRECIOS[k - 1];
          if (S.juego[k] === "c") return baja ? `Cayó y compraste igual: con los mismos ${sol(j.m)} te llevaste <b>${(j.m / p).toFixed(2).replace(".", ",")} partes</b> en vez de ${(j.m / PRECIOS[0]).toFixed(2).replace(".", ",")}. Así funciona comprar siempre el mismo monto.` : "Compraste sin mirar la noticia. Eso es constancia.";
          return baja ? "Te saltaste un mes barato. Da miedo comprar cuando cae, y justo ahí el mismo monto compra más." : "No compraste esperando a que baje. Nadie sabe cuándo baja: por eso el monto fijo.";
        }
        const dif = j.const - j.yo, saltos = S.juego.filter((x) => x === "n").length;
        let t = !saltos ? `Compraste los 6 meses: pusiste ${sol(j.m * 6)} y terminaste con <b>${sol(j.yo)}</b>, aunque a mitad de camino iba en rojo. Eso se llama DCA.` : dif >= 1 ? `Te saltaste ${saltos === 1 ? "1 mes" : saltos + " meses"} y terminaste con <b>${sol(dif)} menos</b> que quien compró igual. ¿La bolsa cayó? Compra igual. ¿Subió? Compra igual.` : `Te saltaste ${saltos === 1 ? "1 mes" : saltos + " meses"} y esta vez saliste igual, pero adivinando. Con monto fijo no hay que adivinar.`;
        if (d >= 1 && d <= 31) t += ` Tu día: el <b>${d}</b> de cada mes, apenas te pagan. Y revisas tu inversión máximo 1 vez al mes.`;
        else t += " Ahora dime qué día te pagan.";
        return t;
      },
      fuera: ["inv-como-cuenta", "inv-como-deposito", "inv-como-compra", "inv-como-alarma"],
    },
  ];

  function plan() {
    const m = monto(), v = fv(m, S.anios, S.tasa), cae = caida();
    const hoy = new Date().toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" });
    return {
      sub: "Esto lo armaste tú. Lo que sigue es repetirlo cada mes y anotarlo.",
      filas: [
        ["Mi colchón de emergencia", { si: "Completo", medio: "A medias: lo termino en paralelo", no: "Todavía no: es lo primero" }[S.colchon]],
        ["Mi perfil de riesgo", esc(S.perfil)],
        ["Invierto cada mes", `${sol(m)} (${S.pct} % de lo que me entra)`],
        ["El día", `${num(S.diaPago)} de cada mes, apenas me pagan`],
        ["En la app", esc(S.app)],
        ["En qué", "Un ETF del S&P 500, como explica el reto"],
        ["Mi objetivo", esc(objetivo())],
        ["Lo dejo", `${S.anios} años o más`],
        ["Simulación a " + S.anios + " años", `${sol(v)} con ${S.tasa} % supuesto<small>Pongo ${sol(m * S.anios * 12)}. No es una promesa${cae ? `: en un año como 2008 se vería como ${sol(v * (1 - cae / 100))}` : ""}.</small>`],
        ["Mis reglas", `${mdl(item("inv-como-igual"))}<small>${mdl(item("inv-como-revisa"))}</small>`],
      ],
      fuera: ["inv-base-100", "inv-base-perfil", "inv-donde-papeles", "inv-que-sp500", "inv-como-cuenta", "inv-como-deposito", "inv-como-compra", "inv-como-alarma"],
      despues: `<section class="caja r-cheq no-imp"><p class="ceja">Tu bitácora</p><h2>${ico("libreta", "t-ico")}Anota cada aporte</h2><p class="sub">Fecha, monto y en qué. Lo que cuenta es lo que invertiste de verdad, no lo que marcaste aquí.</p>
        <div class="r-total"><div><span>Llevas aportado</span>${cu("b-ap", aportado())}</div><div><span>Meses anotados</span><b>${cun("b-n", S.aportes.length)}</b></div><div><span>Tu monto fijo</span>${cu("b-m", m)}</div></div>
        ${S.aportes.length ? `<ul class="r-gastos i-bit">${S.aportes.map((a) => `<li>${ico("planta", "g-ico")}<span class="g-cat">Aporte</span><b>${esc(a.f)}</b><span class="g-det">${esc(S.app)}</span><em>${sol(a.m)}</em><button type="button" class="g-x" data-a="quitarap" data-v="${a.id}" aria-label="Quitar el aporte del ${esc(a.f)}">×</button></li>`).join("")}</ul>` : ""}
        <p class="e-mas"><button type="button" class="btn oro" data-a="aporte">Anotar mi aporte de hoy (${esc(hoy)})</button></p></section>`,
    };
  }

  return {
    clave: "lk_reto_inversionista_muestra_v1", base, M, plan, ptsReto: 50,
    ceja: "El reto de la Kasa del Inversionista",
    intro: "A la bolsa no se entra con suerte: se entra con <b>estrategia</b>. Aquí pruebas con tu propio monto qué hacen el tiempo, una caída y la constancia, antes de poner un sol. Tu kasa crece piso por piso.",
    cortos: ["Tu base", "¿Cuánto?", "¿Dónde?", "¿En qué?", "¿Cómo?", "Mi plan"],
    iconos: ["escudo", "dinero", "celular", "canasta", "calendario", "planta"],
    partes: ["los cimientos", "el primer piso", "el segundo piso", "el techo", "la bandera y la luz"],
    dibujo(n, r, g) { // una casa de dos pisos: cimientos, primer piso, segundo piso, techo, bandera y luz
      return `${g(5, r(13, -1, 1, 4, "#8a8cc0") + r(14, -1, 3, 2, "#8fe0a0") + r(14, 0, 2, 1, "#5fb874"))}
        ${g(1, r(5, 18, 18, 2, "#6b6da3") + r(5, 19, 18, 1, "#55578c") + r(9, 18, 1, 1, "#55578c") + r(15, 18, 1, 1, "#55578c") + r(20, 18, 1, 1, "#55578c"))}
        ${g(2, r(6, 12, 16, 6, "#F5E6C8") + r(20, 12, 2, 6, "#E3D0A6") + r(12, 14, 4, 4, "#191A3E") + r(15, 16, 1, 1, "#FBA920") + r(8, 14, 2, 2, "#25275a") + r(18, 14, 2, 2, "#25275a"))}
        ${g(3, r(6, 11, 16, 1, "#b9730b") + r(7, 6, 14, 5, "#F5E6C8") + r(19, 6, 2, 5, "#E3D0A6") + r(9, 7, 2, 3, "#25275a") + r(13, 7, 2, 3, "#25275a") + r(17, 7, 2, 3, "#25275a"))}
        ${g(4, r(6, 5, 16, 1, "#3d7a52") + r(7, 4, 14, 1, "#5fb874") + r(9, 3, 10, 1, "#5fb874"))}
        ${g(5, r(9, 7, 2, 3, "#FFE08A") + r(13, 7, 2, 3, "#FFE08A") + r(17, 7, 2, 3, "#FFE08A") + r(8, 14, 2, 2, "#FFE08A") + r(18, 14, 2, 2, "#FFE08A"))}`;
    },
    A: {
      pon(v) { const i = v.indexOf(":"), k = v.slice(0, i); if (k === "objetivo") S.objOtro = ""; S[k] = v.slice(i + 1); pinta(); },
      quiz(v) { const [i, r] = v.split(":"); S.quiz[i] = r; pinta(); },
      vf(v) { const [i, r] = v.split(":"); S.vf[i] = r; pinta(); },
      anios(v) { S.anios = Number(v); pinta(); },
      tasa(v) { S.tasa = Number(v); pinta(); },
      sim(v) { F.sim = v; if (v === "a") S.simA = true; if (v === "b") S.simB = true; pinta(); },
      juega(v) { if (S.juego.length < 6) S.juego.push(v); pinta(); },
      otra() { S.juego = []; pinta(); },
      aporte() { const m = monto(); S.aportes.push({ id: Date.now().toString(36), f: new Date().toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" }), m }); pinta(); avisar(`Anotado: ${sol(m)}`); },
      quitarap(id) { S.aportes = S.aportes.filter((a) => a.id !== id); pinta(); },
    },
  };
});
