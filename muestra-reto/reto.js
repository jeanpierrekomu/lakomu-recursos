/* Reto del ahorrador como misiones: en cada paso la persona mueve SU plata y ve la consecuencia.
   El contenido (títulos, explicaciones, cuentas, nota) sale del reto de Rodrigo en config › miembros.retoKasa.ahorrador.
   Lo que la persona escribe se guarda solo en este aparato (localStorage): no viaja a ningún servidor. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sol = (n) => "S/ " + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  // «1500», «1.500», «1 500,50» y «12.5» se leen como la persona los quiso decir
  const num = (v) => {
    let s = String(v ?? "").replace(/[^\d.,]/g, ""), dec = "";
    const m = s.match(/[.,](\d{1,2})$/);
    if (m) { dec = "." + m[1]; s = s.slice(0, m.index); }
    const n = Number(s.replace(/[.,]/g, "") + dec);
    return Number.isFinite(n) ? n : 0;
  };
  const mdl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const md = (t) => String(t || "").split(/\n{2,}/).map((b) => {
    const l = b.split("\n");
    return l.every((x) => x.startsWith("- ")) ? "<ul>" + l.map((x) => "<li>" + mdl(x.slice(2)) + "</li>").join("") + "</ul>" : "<p>" + mdl(l.join(" ")) + "</p>";
  }).join("");
  const veces = (n) => n + (n === 1 ? " vez" : " veces");
  const mesesTxt = (n) => n + (n === 1 ? " mes" : " meses");

  const CLAVE = "lk_reto_ahorrador_muestra_v4";
  const CATS = { comida: "Comida fuera", delivery: "Delivery", transporte: "Transporte", suscripciones: "Suscripciones", antojos: "Antojos", otros: "Otros" };
  const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  const DIAS_PL = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"];
  const CORTOS = ["Tu realidad", "¿En qué se va?", "Cortar o sumar", "¿Cuánto ahorro?", "¿Dónde lo guardo?", "Mi plan"];
  const PARTES = ["los cimientos", "las paredes", "el techo", "la puerta y las ventanas", "la chimenea y la luz"];
  const PTS_RETO = 50;
  // Alternativas para bajar cada gasto: [qué hacer, qué parte del gasto se va]. Son un punto de partida: la persona ajusta su límite.
  const ALT = {
    comida: [["Llevar táper 3 días a la semana", 0.5], ["Menú del día en vez de carta", 0.3], ["Comer fuera solo con plan, no por apuro", 0.25]],
    delivery: [["Cocinar doble el domingo y guardar para la semana", 0.6], ["Pedir solo el fin de semana", 0.5], ["Recoger yo el pedido: sin envío ni propina", 0.2]],
    transporte: [["Taxi solo de noche; de día, bus o a pie", 0.4], ["Compartir el taxi con alguien de mi ruta", 0.3], ["Juntar mis salidas en un solo viaje", 0.25]],
    suscripciones: [["Rotar: una sola plataforma por mes", 0.6], ["Cancelar la que no abrí este mes", 0.5], ["Pasarme al plan compartido o con anuncios", 0.3]],
    antojos: [["Comprar en el súper para la semana, no en la tienda cada día", 0.35], ["Salir con un monto fijo en efectivo para antojos", 0.3], ["Hacerme las 3 preguntas antes de pagar", 0.25]],
    otros: [["Esperar 24 horas antes de comprarlo", 0.3], ["Ponerle un tope fijo por semana", 0.25]],
  };
  // Ideas de ingreso extra según el rubro (los mismos rubros del registro): [qué podrías hacer, primer paso de esta semana]
  const INGRESOS = {
    marketing: [["Manejar las redes de un negocio de tu zona", "elige 3 negocios que publican poco y mándales una propuesta de 1 mes", "celular"], ["Diseñar piezas o anuncios por encargo", "arma 3 muestras y enséñalas a 5 conocidos con negocio", "paleta"], ["Grabar y editar videos cortos para emprendedores", "ofrece el primero a precio de prueba a alguien que ya vende por Instagram", "camara"]],
    ingenieria: [["Clases particulares de matemática, física o Excel", "avisa en tu grupo de la universidad o del trabajo que das clases", "birrete"], ["Planos, metrados o cálculos por encargo", "pregunta a 3 colegas o maestros de obra si tercerizan ese trabajo", "regla"], ["Revisiones o inspecciones técnicas por horas", "haz una lista de 5 negocios que necesiten esa revisión", "lupa"]],
    finanzas: [["Llevar las cuentas de un emprendedor", "pregunta a 5 conocidos con negocio quién les ve los números", "abaco"], ["Declaraciones de impuestos para independientes", "ofrécelo antes del cierre de mes a 5 independientes que conozcas", "recibo"], ["Ordenarle las cuentas a un negocio en Excel", "arma una plantilla de ejemplo y muéstrasela a un negocio", "grafico"]],
    educacion: [["Clases particulares o reforzamiento escolar", "avisa a 5 familias de tu entorno qué cursos y horarios ofreces", "libros"], ["Preparación para exámenes de admisión", "arma un plan de 4 semanas y compártelo en tus redes", "birrete"], ["Talleres cortos en línea de lo que dominas", "elige un tema y haz una clase de prueba gratis", "laptop"]],
    administracion: [["Ordenar los procesos o el inventario de un negocio pequeño", "ofrece un diagnóstico de 1 hora a un negocio que conozcas", "portapapeles"], ["Ser asistente virtual por horas", "lista 5 emprendedores que no se dan abasto con su agenda y sus cobros", "calendario"], ["Armar planes de negocio o presentaciones", "muéstrale a 3 personas uno que ya hiciste", "grafico"]],
    sistemas: [["Clases particulares de programación o Excel", "avisa en tus grupos que das clases y pon dos horarios", "birrete"], ["Hacer o arreglar la web de un negocio", "busca 3 negocios de tu zona sin web o con la web caída y escríbeles", "globo"], ["Auditoría o soporte técnico para negocios, por horas", "ofrece una revisión de 1 hora de sus equipos, respaldos y accesos", "escudo"], ["Automatizar un reporte o un Excel", "pregunta a conocidos qué tarea repiten cada semana", "cohete"]],
    logistica: [["Repartos o mudanzas pequeñas los fines de semana", "avisa en tu barrio y a 3 tiendas que haces entregas", "camion"], ["Coordinar envíos para emprendedores", "escríbeles a 5 que venden por redes y pregunta cómo despachan hoy", "caja"], ["Compras o trámites por encargo", "ofrécelo a 5 personas mayores u ocupadas de tu entorno", "recibo"]],
    otro: [["Un servicio con lo que ya te piden ayuda", "escribe 3 cosas en las que siempre te piden ayuda y elige una", "foco"], ["Clases de algo que dominas", "avisa a 5 conocidos qué enseñas y en qué horario", "birrete"], ["Un cachuelo los fines de semana", "pregunta en 3 negocios de tu zona si necesitan apoyo esos días", "maletin"]],
  };
  const RUB_ICO = { marketing: "megafono", ingenieria: "regla", finanzas: "abaco", educacion: "birrete", administracion: "maletin", sistemas: "laptop", logistica: "camion", otro: "foco" };
  const PASO_ICO = ["lupa", "recibo", "tijera", "dinero", "banco", "meta"];
  // logos tomados de la web de cada entidad, solo para reconocerlas en la lista
  const MARCAS = { "Pibank": "pibank.webp", "Santander Consumer": "santander.png", "Alfin Banco": "alfin.png", "Compartamos Banco": "compartamos.svg" };
  const VENDER = ["Vender lo que ya no usas", "junta 5 cosas, tómales foto y publícalas hoy"];
  const HORAS = [2, 4, 6, 8], PRECIOS = [20, 30, 50], UNICOS = [50, 100, 200, 300];
  const BASE = { paso: 0, conoce: "", apuesta: "", ingreso: "", saldo: "", dia: null, modo: "", inicio: null, gastos: [], lim: {}, alts: {}, rubro: "", extras: [], pct: 10, basicos: "", meta: "", cuenta: "", diaPago: "", hechos: [], fuera: {}, fin: null, chequeo: {} };

  const app = $("#app");
  let D = null, S = null, nueva = 0, reinicio = false;
  const F = { cat: "antojos", que: "", monto: "", d: null, err: "", idea: null, horas: 4, precio: 30, unico: 100, potro: "", eerr: "" };

  const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } };
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(S)); } catch {} };

  /* ── cuentas ── */
  const N = (k) => num(S[k]);
  // ¿día a día (7 días, con Pablo) o la semana completa de una vez? Quien ya conoce sus gastos empieza por la semana completa.
  const modo = () => S.modo || (S.conoce === "si" ? "semana" : "dia");
  const hoyIdx = () => Math.max(0, Math.min(6, Math.floor((Date.now() - new Date(S.inicio || Date.now()).setHours(0, 0, 0, 0)) / 864e5)));
  const diasCon = () => new Set(S.gastos.filter((g) => g.d !== null).map((g) => g.d)).size;
  const parcial = () => modo() === "dia" && diasCon() >= 1 && diasCon() < 7;
  // con menos de 7 días anotados la semana se estima «a este ritmo»; una suscripción es un pago del mes
  const enSem = (g) => (g.cat === "suscripciones" ? g.monto / 4 : g.monto * (parcial() ? 7 / diasCon() : 1));
  const totalSem = () => S.gastos.reduce((a, g) => a + enSem(g), 0);
  const porCat = () => { const m = {}; for (const g of S.gastos) m[g.cat] = (m[g.cat] || 0) + enSem(g); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const limite = (k, t) => Math.min(S.lim[k] ?? t, t);
  const quedaSem = () => porCat().reduce((a, [k, t]) => a + limite(k, t), 0);
  const liberaMes = () => (totalSem() - quedaSem()) * 4;
  const extraMes = () => S.extras.reduce((a, x) => a + (x.unico ? 0 : x.monto), 0);
  const unicoTotal = () => S.extras.reduce((a, x) => a + (x.unico ? x.monto : 0), 0);
  // las ideas que se le proponen: las de su rubro y una que sirve a cualquiera
  const ideasDe = () => (INGRESOS[S.rubro] || INGRESOS.otro).map(([q, p, i]) => ({ q, p, i })).concat({ q: VENDER[0], p: VENDER[1], i: "caja", unico: true });
  const ideaValor = (x) => (F.potro !== "" ? num(F.potro) : x.unico ? F.unico : F.precio);
  const ideaTotal = (x) => (x.unico ? ideaValor(x) : F.horas * 4 * ideaValor(x));
  const paraAhorro = () => liberaMes() + extraMes();
  const ahorroMes = () => (N("ingreso") * S.pct) / 100;
  const colchon = () => N("basicos") * 3;
  const nombreG = (g) => g.que || CATS[g.cat];
  const linkPablo = () => (D.secciones[1].texto.match(/\[Pablo\]\((https?:\/\/[^)\s]+)\)/) || [])[1];
  const enMeses = (n) => { const f = new Date(); f.setMonth(f.getMonth() + n); return f.toLocaleDateString("es-PE", { month: "long", year: "numeric" }); };
  const puntos = () => S.hechos.reduce((a, i) => a + M[i].pts, 0) + (S.hechos.length === 5 ? PTS_RETO : 0);
  const item = (id) => { for (const s of D.secciones) for (const it of s.items) if (it.id === id) return it.texto; return ""; };
  const cuentas = () => D.secciones[4].texto.split("\n").filter((l) => l.startsWith("- **")).map((l) => { const m = l.match(/^- \*\*(.+?)\*\*\s*(.*)$/); return { n: m[1], d: m[2] }; });
  function revision() { // primer día de revisión elegido, al menos 7 días después de armar el plan
    const f = new Date(S.fin || Date.now()); f.setHours(0, 0, 0, 0); f.setDate(f.getDate() + 7);
    while ((f.getDay() + 6) % 7 !== S.dia) f.setDate(f.getDate() + 1);
    return f;
  }
  const chequeoAbierto = () => new URLSearchParams(location.search).get("dia") === "7" || Date.now() >= revision().getTime();

  /* ── piezas ── */
  const soles = (k, attr, v) => `<div class="soles"><i>S/</i><input ${attr}="${k}" inputmode="decimal" autocomplete="off" value="${esc(v)}"></div>`;
  const ico = (n, c = "") => `<img class="ico${c ? " " + c : ""}" src="/iconos/${n}.png" alt="" width="64" height="64">`;
  const chip = (a, v, txt, on, ic) => `<button type="button" class="r-chip${ic ? " con-ico" : ""}" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on ? "true" : "false"}">${ic ? ico(ic) : ""}${esc(txt)}</button>`;
  const cu = (k, v) => `<b data-cu="${k}" data-v="${Math.round(v)}">${sol(v)}</b>`; // número que cuenta hasta su valor
  const pablo = (html) => (html ? `<img src="/assets/img/pablo-pensando.webp" alt="" width="52" height="52"><p>${html}</p>` : "");
  const fuera = (ids) => `<div class="r-fuera"><p class="ceja">Fuera de la pantalla</p>${ids.map((id) => `<button type="button" class="r-tarea${S.fuera[id] ? " si" : ""}" data-a="fuera" data-v="${id}" aria-pressed="${S.fuera[id] ? "true" : "false"}"><span class="r-ck" aria-hidden="true"></span><span>${mdl(item(id))}</span></button>`).join("")}</div>`;

  function kasa(n) {
    const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
    const g = (p, s) => (n >= p ? `<g class="${nueva === p ? "k-nueva" : ""}">${s}</g>` : "");
    const techo = [[4, 9, 20], [5, 8, 18], [6, 7, 16], [8, 6, 12], [10, 5, 8], [12, 4, 4]].map(([x, y, w], i) => r(x, y, w, 1, i === 0 ? "#b9730b" : "#FBA920")).join("");
    return `<svg viewBox="0 -1 28 23" shape-rendering="crispEdges" role="img" aria-label="Tu kasa: ${n} de 5 partes construidas">
      ${r(0, 20, 28, 2, "#2f3168")}${r(2, 20, 3, 1, "#3d4080")}${r(22, 20, 4, 1, "#3d4080")}${r(9, 21, 5, 1, "#25275a")}
      ${n < 2 ? `<rect x="6.5" y="10.5" width="15" height="9" fill="none" stroke="rgba(251,169,32,.45)" stroke-width=".3" stroke-dasharray="1 1"/>` : ""}
      ${g(5, r(18, 2, 2, 5, "#8a8cc0") + r(18, 2, 2, 1, "#B9BBDD") + `<g class="k-humo">${r(19, 0, 1, 1, "#B9BBDD")}${r(20, -1, 1, 1, "#B9BBDD")}</g>`)}
      ${g(1, r(5, 18, 18, 2, "#6b6da3") + r(5, 19, 18, 1, "#55578c") + r(9, 18, 1, 1, "#55578c") + r(15, 18, 1, 1, "#55578c") + r(20, 18, 1, 1, "#55578c"))}
      ${g(2, r(6, 10, 16, 8, "#F5E6C8") + r(20, 10, 2, 8, "#E3D0A6"))}
      ${g(3, techo)}
      ${g(4, r(12, 13, 4, 5, "#191A3E") + r(15, 15, 1, 1, "#FBA920") + r(8, 12, 3, 3, "#25275a") + r(17, 12, 3, 3, "#25275a"))}
      ${g(5, r(8, 12, 3, 3, "#FFE08A") + r(17, 12, 3, 3, "#FFE08A") + r(9, 12, 1, 3, "#F5C451") + r(18, 12, 1, 3, "#F5C451"))}
    </svg>`;
  }

  /* ── las 5 misiones ── */
  const M = [
    { // Antes de empezar: mira tu realidad
      pts: 20,
      baj: "El reto empieza con una pregunta, no con una cuenta. Lo que escribas se queda guardado solo en este aparato.",
      falta: () => (!S.conoce ? "Responde si sabes en qué se te va tu plata" : N("ingreso") <= 0 ? "Escribe cuánto te entra al mes" : S.saldo === "" ? "Escribe tu saldo de hoy (si es cero, pon 0)" : S.apuesta === "" ? "Haz tu apuesta, aunque sea al ojo" : S.dia === null ? "Elige tu día de revisión" : ""),
      html: () => `<div class="campo r-pregunta">${ico("lupa", "p-ico")}<span id="l-con">¿Sabes en qué se te va tu plata?</span><div class="r-chips" role="group" aria-labelledby="l-con">${chip("conoce", "si", "Sí, lo tengo claro", S.conoce === "si")}${chip("conoce", "medio", "Más o menos", S.conoce === "medio")}${chip("conoce", "no", "No tengo idea", S.conoce === "no")}</div></div>
        <div class="r-dos">
          <label class="campo"><span>${ico("dinero")}¿Cuánto te entra al mes?</span>${soles("ingreso", "data-k", S.ingreso)}</label>
          <label class="campo"><span>${ico("banco")}Tu saldo de hoy (míralo en la app de tu banco)</span>${soles("saldo", "data-k", S.saldo)}</label>
        </div>
        <label class="campo"><span>${ico("meta")}Tu apuesta: ¿cuánto crees que se te va a la semana en gastos chiquitos? (antojos, delivery, taxis, suscripciones)</span>${soles("apuesta", "data-k", S.apuesta)}</label>
        <div class="campo"><span id="l-dia">${ico("calendario")}¿Qué día vas a revisar tu plata? 10 minutos, no más</span><div class="r-chips" role="group" aria-labelledby="l-dia">${DIAS.map((d, i) => chip("dia", i, d[0].toUpperCase() + d.slice(1), S.dia === i)).join("")}</div></div>`,
      voz: () => {
        const ing = N("ingreso"), ap = N("apuesta");
        if (!S.conoce) return "Contesta sin pensarlo mucho. No hay respuesta mala: es tu punto de partida.";
        let t = S.conoce === "no" ? "Normal: casi nadie lo sabe hasta que lo anota. Para eso son los próximos 7 días." : S.conoce === "medio" ? "Ese «más o menos» es donde se esconden los gastos hormiga. En 7 días lo vas a ver con números." : "Bien. Igual haz tu apuesta: después la comparamos con lo que anotes.";
        if (ing > 0) t += ` <b>${sol(ing)} al mes son ${sol(ing / 30)} al día.</b>`;
        if (S.apuesta !== "" && ap > 0) t += ` Apostaste ${sol(ap)} a la semana: serían ${sol(ap * 4)} al mes${ing > 0 ? `, el ${Math.round(((ap * 4) / ing) * 100)} % de lo que te entra` : ""}. Guárdate ese número.`;
        return t;
      },
      fuera: ["aho-base-estado"],
      cierre: () => `<p class="r-cita">${mdl(item("aho-base-gustitos"))}</p>`,
    },
    { // Paso 1: ¿en qué se me va?
      pts: 20,
      baj: "Ahora sí lo vas a saber. Anota cada gasto, por chiquito que sea, y al final comparamos con tu apuesta.",
      falta: () => (S.gastos.length < 3 ? `Anota ${3 - S.gastos.length} ${3 - S.gastos.length === 1 ? "gasto" : "gastos"} más para ver en qué se te va` : ""),
      html: () => {
        const mo = modo(), cat = porCat(), tope = cat.length ? cat[0][1] : 1, ts = totalSem(), sel = F.d ?? hoyIdx(), link = linkPablo(), ap = N("apuesta");
        const lista = mo === "dia" ? S.gastos.filter((g) => g.d === sel) : S.gastos;
        const ini = new Date(S.inicio || Date.now());
        const dias = [...Array(7)].map((_, i) => {
          const f = new Date(ini); f.setDate(f.getDate() + i);
          const t = S.gastos.filter((g) => g.d === i).reduce((a, g) => a + g.monto, 0);
          return `<button type="button" class="r-diab${t ? " con" : ""}" data-a="eldia" data-v="${i}" aria-pressed="${sel === i ? "true" : "false"}"><span>${esc(f.toLocaleDateString("es-PE", { weekday: "short" }).replace(".", ""))}</span><b>Día ${i + 1}</b><em>${t ? sol(t) : i === hoyIdx() ? "hoy" : "·"}</em></button>`;
        }).join("");
        const mayorB = Math.max(ap, ts, 1);
        return `<div class="campo"><span id="l-modo">¿Cómo lo vas a anotar?</span><div class="r-chips" role="group" aria-labelledby="l-modo">${chip("modo", "dia", "Día a día, por 7 días", mo === "dia")}${chip("modo", "semana", "Ya tengo mi semana completa", mo === "semana")}</div></div>
        <div class="r-pablo"><img src="/assets/img/pablo-anotando.webp" alt="" width="64" height="64"><p><b>Pablo viene con tu membresía.</b> ${mo === "dia" ? "Mándale cada gasto por WhatsApp (un audio, la foto del voucher o un mensaje) y él lo registra. En la noche le pides tu resumen del día y lo pasas aquí." : "Pídele tu resumen de la semana, o saca los totales de tu estado de cuenta y de tu Yape, y pásalos aquí por categoría."}</p>${link ? `<a class="btn linea sm" href="${esc(link)}" target="_blank" rel="noopener">Abrir Pablo</a>` : ""}</div>
        ${mo === "dia" ? `<div class="r-dias" role="group" aria-label="Los 7 días del reto">${dias}</div>` : ""}
        <div class="r-nuevo">
          <div class="r-cats" role="group" aria-label="Categoría del gasto">${Object.entries(CATS).map(([k, v]) => `<button type="button" class="r-cat" data-a="cat" data-v="${k}" aria-pressed="${F.cat === k ? "true" : "false"}">${ico(k)}<span>${esc(v)}</span></button>`).join("")}</div>
          <div class="r-fila f3">
            <label class="campo c-que"><span>¿Qué fue? (opcional)</span><input data-f="que" data-en="agregar" maxlength="40" autocomplete="off" placeholder="Pan con pollo, taxi, Netflix…" value="${esc(F.que)}"></label>
            <label class="campo c-monto"><span>${F.cat === "suscripciones" ? "Cuánto pagas al mes" : "Cuánto fue"}</span><div class="soles"><i>S/</i><input data-f="monto" data-en="agregar" inputmode="decimal" autocomplete="off" value="${esc(F.monto)}"></div></label>
            <button type="button" class="btn oro" data-a="agregar">Anotar</button>
          </div>
          <p class="r-err" id="f-err" role="alert"${F.err ? "" : " hidden"}>${esc(F.err)}</p>
        </div>
        ${lista.length ? `<ul class="r-gastos">${lista.map((g) => `<li>${ico(g.cat, "g-ico")}<span class="g-cat">${esc(CATS[g.cat])}</span><b>${esc(nombreG(g))}</b><span class="g-det">${g.cat === "suscripciones" ? "pago del mes" : ""}</span><em>${sol(g.monto)}</em><button type="button" class="g-x" data-a="quitar" data-v="${g.id}" aria-label="Quitar ${esc(nombreG(g))}">×</button></li>`).join("")}</ul>` : mo === "dia" ? `<p class="r-vacio">Todavía no anotaste nada el día ${sel + 1}.</p>` : ""}
        ${S.gastos.length ? `<p class="r-chico r-sobre">A dónde se va, al mes${parcial() ? " (a este ritmo)" : ""}</p><div class="r-graf">${cat.map(([k, v]) => `<div class="b"><span>${ico(k)}${esc(CATS[k])}</span><i><u style="width:${Math.max(4, (v / tope) * 100).toFixed(1)}%"></u></i><b>${sol(v * 4)}</b></div>`).join("")}</div>
        <div class="r-total"><div><span>${parcial() ? "A este ritmo, por semana" : "Esta semana"}</span>${cu("sem", ts)}</div><div><span>Al mes (× 4)</span>${cu("mes", ts * 4)}</div><div><span>Al año (× 12)</span>${cu("anio", ts * 48)}</div></div>` : ""}
        ${S.gastos.length >= 3 && ap > 0 ? `<div class="r-apuesta"><div><span>Tu apuesta</span><i><u style="width:${((ap / mayorB) * 100).toFixed(1)}%"></u></i><b>${sol(ap)}</b></div><div class="real"><span>${parcial() ? "A este ritmo" : "La realidad"}</span><i><u style="width:${((ts / mayorB) * 100).toFixed(1)}%"></u></i><b>${sol(ts)}</b></div></div>` : ""}`;
      },
      voz: () => {
        const n = S.gastos.length, ing = N("ingreso"), ap = N("apuesta"), mo = modo(), ts = totalSem(), dc = diasCon();
        if (!n) return mo === "dia" ? "Empieza por hoy: el pasaje, el pan con pollo, lo que sea. Lo chiquito también cuenta." : "Pasa aquí tus totales de la semana, categoría por categoría.";
        if (n < 3) return `Van ${n}. Sigue: el yape de la tienda, el taxi, la suscripción que ya no usas.`;
        const fue = parcial() ? "a este ritmo serían" : "fueron";
        let t = "";
        if (ap > 0) {
          if (ts > ap * 1.15) t = `Apostaste ${sol(ap)} a la semana y ${fue} <b>${sol(ts)}</b>: ${ts / ap >= 1.5 ? `${(ts / ap).toFixed(1).replace(".", ",")} veces lo que creías` : `${sol(ts - ap)} más de lo que creías`}. `;
          else if (ts < ap * 0.85) t = `Apostaste ${sol(ap)} a la semana y ${fue} <b>${sol(ts)}</b>: menos de lo que creías. Revisa que no falte nada: Yape, Plin, efectivo. `;
          else t = `Casi exacto: apostaste ${sol(ap)} y ${fue} <b>${sol(ts)}</b>. Conoces bien tu plata. `;
        }
        const [k, v] = porCat()[0];
        t += `Lo que más se te va es en <b>${esc(CATS[k].toLowerCase())}: ${sol(v * 4)} al mes</b>${ing > 0 ? `, el ${Math.round(((v * 4) / ing) * 100)} % de lo que te entra` : ""}.`;
        if (mo === "dia" && dc < 7) t += ` Llevas ${dc} de 7 días anotados: mientras más días, más real tu número.`;
        return t;
      },
      fuera: ["aho-va-7dias"],
    },
    { // Paso 2: ¿qué corto? (y qué sumo)
      pts: 20,
      titulo: "Paso 2: ¿qué corto y qué sumo?",
      baj: "Ya sabes a dónde se va. Con lo que anotaste te proponemos por dónde bajar y, según a qué te dedicas, por dónde podría entrar más.",
      falta: () => (!S.gastos.length ? "Primero anota tus gastos en el paso anterior" : paraAhorro() <= 0 && unicoTotal() <= 0 ? "Elige una alternativa o suma un ingreso extra" : ""),
      html: () => {
        if (!S.gastos.length) return `<p class="r-vacio">Aquí van a salir tus gastos, con opciones para bajar cada uno.</p>`;
        const cat = porCat(), ideas = ideasDe(), x = F.idea !== null ? ideas[F.idea] : null;
        return `<h3 class="r-h3">Bajar tus gastos hormiga</h3><p class="r-chico">Salen de lo que anotaste, del más grande al más chico. Elige una opción por gasto o ajusta tú el límite. Sin dejar de vivir.</p>
        <ul class="r-lims">${cat.map(([k, t]) => `<li>
          <div class="l-cab">${ico(k)}<b>${esc(CATS[k])}</b><span>Hoy: ${sol(t)} a la semana · ${sol(t * 4)} al mes</span><output id="o-lim-${k}" for="lim-${k}"></output></div>
          <div class="l-alts" role="group" aria-label="Opciones para bajar ${esc(CATS[k].toLowerCase())}">${ALT[k].map(([txt, f], i) => `<button type="button" class="r-alt" data-a="alt" data-v="${k}:${i}" aria-pressed="${S.alts[k] === i ? "true" : "false"}"><span>${esc(txt)}</span><em>Liberas ${sol(t * f * 4)} al mes</em></button>`).join("")}</div>
          <label class="l-aj" for="lim-${k}">O ajusta tú el límite de la semana</label><input type="range" id="lim-${k}" data-lim="${k}" min="0" max="${Math.ceil(t)}" step="1" value="${Math.round(limite(k, t))}">
        </li>`).join("")}</ul>
        <h3 class="r-h3">Sumar otra fuente de ingreso</h3><p class="r-chico">Partimos de lo que ya sabes hacer. Dinos tu rubro y te mostramos por dónde podría entrarte plata extra.</p>
        <div class="campo"><span id="l-rub">¿En qué rubro trabajas o estudias?</span><div class="r-chips" role="group" aria-labelledby="l-rub">${D.rubros.map(([k, v]) => chip("rubro", k, v, S.rubro === k, RUB_ICO[k] || "foco")).join("")}</div></div>
        ${S.rubro ? `<div class="r-ideas" role="group" aria-label="Ideas de ingreso extra para tu rubro">${ideas.map((d, i) => `<button type="button" class="r-idea" data-a="idea" data-v="${i}" aria-pressed="${F.idea === i ? "true" : "false"}">${ico(d.i)}<div><b>${esc(d.q)}</b><span>Primer paso: ${esc(d.p)}</span></div></button>`).join("")}</div>` : ""}
        ${x ? `<div class="r-arma" id="arma"><p class="ceja">${ico(x.i)}${esc(x.q)}</p>
          ${x.unico ? `<div class="campo"><span id="l-uni">¿Cuánto crees que sacas?</span><div class="r-chips" role="group" aria-labelledby="l-uni">${UNICOS.map((n) => chip("unico", n, sol(n), F.potro === "" && F.unico === n)).join("")}</div></div>`
            : `<div class="campo"><span id="l-hor">¿Cuántas horas a la semana le darías?</span><div class="r-chips" role="group" aria-labelledby="l-hor">${HORAS.map((n) => chip("horas", n, n + " horas", F.horas === n)).join("")}</div></div>
          <div class="campo"><span id="l-pre">Precio de partida por hora</span><div class="r-chips" role="group" aria-labelledby="l-pre">${PRECIOS.map((n) => chip("precio", n, sol(n), F.potro === "" && F.precio === n)).join("")}</div></div>`}
          <label class="campo c-otro"><span>Otro monto</span><div class="soles"><i>S/</i><input data-f="potro" data-en="sumar" inputmode="decimal" autocomplete="off" value="${esc(F.potro)}"></div></label>
          <p class="r-cuenta-i" id="o-idea"></p>
          ${x.unico ? "" : `<p class="r-chico">Antes de cobrar, mira cuánto piden 3 personas que hacen lo mismo y ajusta tu precio.</p>`}
          <p class="r-err" role="alert"${F.eerr ? "" : " hidden"}>${esc(F.eerr)}</p>
          <button type="button" class="btn oro" data-a="sumar">Sumar a mi plan</button></div>` : ""}
        ${S.extras.length ? `<ul class="r-gastos">${S.extras.map((e) => `<li>${ico(e.ico || "dinero", "g-ico")}<span class="g-cat">Ingreso extra</span><b>${esc(e.que)}</b><span class="g-det">${e.unico ? "" : `${e.horas} h a la semana`}</span><em>${sol(e.monto)} ${e.unico ? "una vez" : "al mes"}</em><button type="button" class="g-x" data-a="quitarx" data-v="${e.id}" aria-label="Quitar ${esc(e.que)}">×</button></li>`).join("")}</ul>` : ""}
        <p class="r-chico">Es una meta, no plata segura. El reto de la Kasa del Emprendedor te lleva paso a paso a tu primer cliente.</p>
        <div class="r-total" id="tot2"></div>
        <p class="r-cita">${mdl(item("aho-corto-preguntas"))}</p>`;
      },
      vivo: () => {
        if (!S.gastos.length) return;
        for (const [k, t] of porCat()) { const l = limite(k, t), o = $("#o-lim-" + k); if (o) { o.textContent = t - l >= 0.5 ? `Límite ${sol(l)} · liberas ${sol((t - l) * 4)} al mes` : "Igual que hoy"; o.classList.toggle("si", t - l >= 0.5); } }
        $("#tot2").innerHTML = `<div><span>Para tu ahorro, al mes</span>${cu("para", paraAhorro())}</div><div><span>Liberas bajando gastos</span>${cu("lib", liberaMes())}</div><div><span>Sumas con ingreso extra</span>${cu("ext", extraMes())}</div>`;
        const o = $("#o-idea"), x = F.idea !== null ? ideasDe()[F.idea] : null;
        if (o && x) o.innerHTML = x.unico ? `<b>${sol(ideaTotal(x))}</b> una sola vez: va directo a tu colchón.` : `${F.horas} horas a la semana × ${sol(ideaValor(x))} la hora = <b>${sol(ideaTotal(x))} al mes</b>`;
      },
      voz: () => {
        if (!S.gastos.length) return "";
        const lm = liberaMes(), ex = extraMes(), un = unicoTotal(), q = quedaSem(), [k, t] = porCat()[0];
        if (lm <= 0 && ex <= 0 && un <= 0) {
          const [txt, f] = [...ALT[k]].sort((a, b) => b[1] - a[1])[0];
          return `Leí lo que anotaste: lo que más pesa es <b>${esc(CATS[k].toLowerCase())}, ${sol(t * 4)} al mes</b>. Con «${esc(txt.toLowerCase())}» liberarías ${sol(t * f * 4)} al mes. Empieza por ahí.`;
        }
        if (q < 0.5) return `Te dejaste en cero todos tus gustitos. Ojo: un plan así dura una semana. Deja al menos uno: esto es para que tus gustitos no te dejen misio, no para quitártelos.`;
        if (lm > 0 && ex > 0) return `Bajando gastos liberas ${sol(lm)} y con tu ingreso extra sumarías ${sol(ex)}: <b>${sol(lm + ex)} al mes</b> para tu ahorro. El corte funciona desde esta semana; el ingreso extra cuenta cuando ya te lo pagaron.`;
        if (lm > 0) return `Con eso liberas <b>${sol(lm)} al mes</b>, ${sol(lm * 12)} al año, y te quedan ${sol(q)} a la semana para tus gustitos. ${S.rubro ? "Ahora elige una idea de ingreso y mira cuánto sumaría." : "Ahora dime tu rubro, aquí abajo, y te propongo por dónde podría entrar plata extra."}`;
        if (ex > 0) return `Sumarías <b>${sol(ex)} al mes</b>. Ojo: un ingreso extra tarda en llegar, y bajar un gasto funciona desde esta semana. Elige también una opción de arriba.`;
        return `Vender lo que no usas te daría ${sol(un)} una sola vez: buen arranque para tu colchón. Para que te quede plata cada mes, elige también una opción de arriba.`;
      },
      fuera: ["aho-corto-suscripciones"],
    },
    { // Paso 3: ¿cuánto ahorro?
      pts: 20,
      baj: "Elige cuánto separas cada mes y mira en qué fecha completas tu colchón de emergencia.",
      falta: () => (N("basicos") <= 0 ? "Escribe cuánto necesitas al mes para lo básico" : ""),
      html: () => `<div class="r-pct"><label for="pct">${ico("dinero")}Separo el <output id="o-pct">${S.pct}</output> % de lo que me entra</label>
          <input type="range" id="pct" data-k="pct" min="1" max="40" step="1" value="${S.pct}">
          <p><b id="o-aho"></b> cada mes. El mismo monto, pase lo que pase.</p><div id="cubre"></div></div>
        <label class="campo"><span>¿Cuánto necesitas al mes para lo básico? (casa, comida, pasajes, servicios)</span>${soles("basicos", "data-k", S.basicos)}</label>
        <div class="r-colchon" id="colchon"></div>
        <label class="campo"><span>Después del colchón, ¿para qué quieres ahorrar? (opcional)</span><input data-k="meta" maxlength="80" autocomplete="off" value="${esc(S.meta)}"></label>`,
      vivo: () => {
        const a = ahorroMes(), lm = paraAhorro(), c = colchon();
        $("#o-pct").textContent = S.pct; $("#o-aho").textContent = sol(a);
        $("#cubre").innerHTML = lm > 0 && a > 0 ? `<div class="r-barra"><u style="width:${Math.min(100, (lm / a) * 100).toFixed(1)}%"></u></div><small>${lm >= a ? `Lo que liberas y sumas (${sol(lm)}) ya paga todo este ahorro${lm - a >= 1 ? ` y te sobran ${sol(lm - a)}` : ""}.` : `Lo que liberas y sumas (${sol(lm)}) cubre el ${Math.round((lm / a) * 100)} % de este ahorro. Los otros ${sol(a - lm)} salen del resto de lo que te entra.`}</small>` : "";
        const m = a > 0 ? Math.ceil(c / a) : 0;
        $("#colchon").innerHTML = c > 0 && m > 0 ? `<div>${ico("colchon")}<span>Tu colchón: 3 meses de básicos</span>${cu("col", c)}</div><div>${ico("calendario")}<span>Lo completas en ${mesesTxt(m)}</span><b>${esc(enMeses(m))}</b></div>` : "";
      },
      voz: () => {
        const a = ahorroMes(), b = N("basicos"), c = colchon(), ing = N("ingreso");
        if (b <= 0) return "Escribe tus gastos básicos y te digo en qué fecha llegas a tu colchón.";
        if (a + b > ing) return `Tus básicos (${sol(b)}) más este ahorro (${sol(a)}) pasan lo que te entra por ${sol(a + b - ing)}. Baja el porcentaje: mejor poco y fijo que mucho y un solo mes.`;
        const m = Math.ceil(c / a);
        if (m > 36) return `A este ritmo son más de ${Math.floor(m / 12)} años. Primera parada: 1 mes de básicos (${sol(b)}), que completas en ${mesesTxt(Math.ceil(b / a))}. O sube el porcentaje y mira cómo se acerca la fecha.`;
        return `Separando ${sol(a)} al mes completas tu colchón de ${sol(c)} en ${mesesTxt(m)}: <b>${esc(enMeses(m))}</b>. Es lo que hace que un mal mes no se convierta en una deuda.`;
      },
      fuera: ["aho-cuanto-alarma"],
    },
    { // Paso 4: ¿dónde lo guardo?
      pts: 25,
      baj: "Tu ahorro va en una cuenta aparte, que no sea la de tu tarjeta. Elige una y ponle fecha.",
      falta: () => (!S.cuenta ? "Elige dónde vas a guardar tu ahorro" : !(N("diaPago") >= 1 && N("diaPago") <= 31) ? "Escribe qué día del mes te pagan (del 1 al 31)" : ""),
      html: () => {
        const aviso = (D.secciones[4].texto.match(/\((tasas[^)]*)\)/i) || [])[1];
        return `<div class="r-cuentas" role="group" aria-label="Cuentas para tu ahorro">${cuentas().map((c) => `<button type="button" class="r-cuenta" data-a="cuenta" data-v="${esc(c.n)}" aria-pressed="${S.cuenta === c.n ? "true" : "false"}">${MARCAS[c.n] ? `<img class="marca" src="/marcas/${MARCAS[c.n]}" alt="" width="48" height="48">` : ico("banco", "marca")}<div><b>${esc(c.n)}</b><span>${mdl(c.d)}</span></div></button>`).join("")}
          <button type="button" class="r-cuenta" data-a="cuenta" data-v="Otra cuenta aparte" aria-pressed="${S.cuenta === "Otra cuenta aparte" ? "true" : "false"}">${ico("banco", "marca")}<div><b>Otra cuenta aparte</b><span>Ya tengo una que no es la de mi tarjeta de débito, o prefiero otra entidad</span></div></button></div>
        ${aviso ? `<p class="r-chico">${esc(aviso[0].toUpperCase() + aviso.slice(1))}.</p>` : ""}
        <label class="campo c-dia"><span>¿Qué día del mes te pagan?</span><input data-k="diaPago" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="30" value="${esc(S.diaPago)}"></label>`;
      },
      voz: () => {
        const a = ahorroMes(), d = N("diaPago");
        if (!S.cuenta) return "Ahorro que ves todos los días, se gasta. Elige una cuenta que no sea la de tu tarjeta.";
        if (!(d >= 1 && d <= 31)) return `Bien: ${esc(S.cuenta)}. Ahora dime qué día te pagan, para que tu ahorro salga primero.`;
        return `Listo: cada día ${d} mueves <b>${sol(a)}</b> a ${esc(S.cuenta)}. En un año son ${sol(a * 12)} guardados, sin contar intereses. Lo que sobra se gasta, no al revés.`;
      },
      fuera: ["aho-donde-fsd", "aho-donde-abre"],
    },
  ];

  /* ── pantallas ── */
  function cabecera() {
    const n = S.hechos.length;
    return `<section class="r-cab"><img class="r-fondo" src="/assets/img/hero-1024.webp" alt="">
      <img class="escudo" src="/assets/img/escudo-ahorrador.webp" alt="" width="84">
      <div><p class="ceja">El reto de la Kasa del Ahorrador</p><h1>${esc(D.titulo)}</h1>
        <p class="r-baj">${esc(D.bajada.replace(/^Tu checklist/i, "Tu plan"))}</p>
        <p class="r-intro">La plata no se controla con fuerza de voluntad: se controla con un <b>sistema</b>. Primero ves a dónde se va tu plata; después decides qué bajar y cómo sumar. Tu kasa se va construyendo contigo.</p></div>
      <figure class="r-kasa">${kasa(n)}<figcaption>${n === 5 ? "Tu kasa está completa" : `Tu kasa: ${n} de 5 partes`}</figcaption></figure>
    </section>
    <nav class="r-pasos" aria-label="Pasos del reto"><ol>${CORTOS.map((t, i) => {
      const hecho = i < 5 ? S.hechos.includes(i) : n === 5, abre = i <= n;
      return `<li><button type="button" data-a="ir" data-v="${i}" class="${hecho ? "hecho" : ""}${S.paso === i ? " actual" : ""}"${abre ? "" : " disabled"}${S.paso === i ? ' aria-current="step"' : ""}><i>${ico(PASO_ICO[i])}${hecho ? '<em aria-hidden="true">✓</em>' : ""}</i><span>${t}</span></button></li>`;
    }).join("")}</ol></nav>`;
  }

  function mision(i) {
    const m = M[i], s = D.secciones[i], ya = S.hechos.includes(i);
    return `<section class="caja r-mis" id="mis">
      <p class="ceja">Misión ${i + 1} de 5</p><h2>${ico(PASO_ICO[i], "t-ico")}${esc(m.titulo || s.titulo)}</h2><p class="sub">${m.baj}</p>
      ${m.html()}
      <div class="r-voz" id="voz" aria-live="polite"></div>
      ${m.cierre ? m.cierre() : ""}
      ${fuera(m.fuera)}
      ${s.texto ? `<details class="r-explica"><summary>Cómo lo explica Rodrigo</summary>${md(s.texto)}</details>` : ""}
      <div class="r-acc">${i ? `<button type="button" class="btn linea" data-a="ir" data-v="${i - 1}">Atrás</button>` : "<span></span>"}
        <span class="r-falta" id="falta"></span>
        <button type="button" class="btn oro grande" data-a="listo" id="b-listo">${i === 4 ? "Ver mi plan" : ya ? "Seguir" : "Listo, siguiente"}</button></div>
    </section>`;
  }

  function plan() {
    const a = ahorroMes(), c = colchon(), m = a > 0 ? Math.ceil(c / a) : 0, cat = porCat()[0], lm = liberaMes(), ts = totalSem(), ap = N("apuesta");
    const cortes = porCat().filter(([k, t]) => t - limite(k, t) >= 0.5).map(([k, t]) => `${esc(CATS[k])}: ${sol(limite(k, t))} a la semana (antes ${sol(t)})${S.alts[k] !== undefined && ALT[k][S.alts[k]] ? `<small>Cómo: ${esc(ALT[k][S.alts[k]][0].toLowerCase())}</small>` : ""}`);
    const fila = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "");
    const ids = M.flatMap((x) => x.fuera);
    return `<section class="caja r-plan" id="mis">
      <p class="ceja">Reto completo</p><h2>${ico("meta", "t-ico")}Mi plan en una página</h2><p class="sub">Esto lo armaste tú, con tus números. Guárdalo donde lo veas.</p>
      <dl class="r-dl">
        ${fila("Me entra al mes", sol(N("ingreso")))}
        ${fila("Reviso mi plata", `Los ${DIAS_PL[S.dia]}, 10 minutos`)}
        ${fila("Creía que se me iba", ap > 0 ? `${sol(ap)} a la semana` : "")}
        ${fila("En realidad se me va", `${sol(ts)} a la semana · ${sol(ts * 4)} al mes`)}
        ${fila("Lo que más se me va", cat ? `${esc(CATS[cat[0]])}: ${sol(cat[1] * 4)} al mes` : "")}
        ${fila("Mis límites nuevos", cortes.join(""))}
        ${fila("Libero bajando gastos", lm > 0 ? `${sol(lm)} al mes · ${sol(lm * 12)} al año` : "")}
        ${fila("Mi ingreso extra (meta)", S.extras.map((x) => `${esc(x.que)}: ${sol(x.monto)} ${x.unico ? "una sola vez" : `al mes (${x.horas} horas a la semana a ${sol(x.precio)})`}<small>Primer paso: ${esc(x.paso)}</small>`).join(""))}
        ${fila("Mi límite semanal de gastos hormiga", sol(quedaSem()))}
        ${fila("Separo cada mes", `${sol(a)} (${S.pct} % de lo que me entra)`)}
        ${fila("Mi colchón de emergencia", m ? `${sol(c)}, completo en ${esc(enMeses(m))}` : "")}
        ${fila("Después del colchón", esc(S.meta))}
        ${fila("Lo guardo en", esc(S.cuenta))}
        ${fila("Día de mover mi ahorro", `El ${N("diaPago")} de cada mes, apenas me pagan`)}
      </dl>
      <div class="r-fuera"><p class="ceja">Fuera de la pantalla</p>${ids.map((id) => `<button type="button" class="r-tarea${S.fuera[id] ? " si" : ""}" data-a="fuera" data-v="${id}" aria-pressed="${S.fuera[id] ? "true" : "false"}"><span class="r-ck" aria-hidden="true"></span><span>${mdl(item(id))}</span></button>`).join("")}</div>
      <div class="r-acc no-imp"><button type="button" class="btn linea" data-a="ir" data-v="4">Ajustar mi plan</button><span></span><button type="button" class="btn oro" data-a="imprimir">Imprimir o guardar en PDF</button></div>
    </section>
    ${chequeo()}
    <p class="reto-nota">${esc(D.nota)}</p>
    <p class="r-reinicio no-imp"><button type="button" data-a="reiniciar">${reinicio ? "¿Seguro? Toca otra vez y se borran tus datos de este aparato" : "Empezar de nuevo"}</button></p>`;
  }

  function chequeo() {
    const f = revision(), cuando = f.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" }), q = S.chequeo;
    if (!chequeoAbierto()) return `<section class="caja r-cheq"><p class="ceja">Tu primera revisión</p><h2>Vuelve el ${esc(cuando)}</h2><p class="sub">Te vamos a hacer 3 preguntas para ver cómo te fue con tu plan. 10 minutos, no más.</p></section>`;
    const sino = (k) => `<div class="r-chips" role="group">${chip("cheq", k + ":si", "Sí", q[k] === "si")}${chip("cheq", k + ":no", "Todavía no", q[k] === "no")}</div>`;
    return `<section class="caja r-cheq"><p class="ceja">Tu revisión de la semana</p><h2>¿Cómo te fue con tu plan?</h2><p class="sub">Tres preguntas. Lo que cuenta es lo que hiciste con tu plata, no lo que marcaste aquí.</p>
      <label class="campo"><span>1. ¿Cuánto se te fue en gastos hormiga esta semana?</span>${soles("gasto", "data-c", q.gasto ?? "")}</label><p class="r-resp" id="c-gasto"></p>
      <div class="campo"><span>2. ¿Ya separaste tu ahorro de este mes?</span>${sino("movio")}</div><p class="r-resp" id="c-movio"></p>
      <div class="campo"><span>3. ¿Abriste tu cuenta aparte?</span>${sino("abrio")}</div><p class="r-resp" id="c-abrio"></p>
    </section>`;
  }
  function vivoChequeo() {
    if (!$("#c-gasto")) return;
    const q = S.chequeo, lim = quedaSem(), g = num(q.gasto), a = ahorroMes(), d = N("diaPago");
    $("#c-gasto").textContent = q.gasto ? (g <= lim ? `Cumpliste tu límite de ${sol(lim)}${lim - g >= 1 ? ` y te sobraron ${sol(lim - g)}` : ""}. Si te fue fácil, bájalo un poco.` : `Te pasaste por ${sol(g - lim)} de tu límite de ${sol(lim)}. No pasa nada: súbelo un poquito o cambia tu alternativa, y vuelve a intentar esta semana.`) : "";
    $("#c-movio").textContent = q.movio === "si" ? `${sol(a)} guardados. Ver ese número es lo que te hace seguir.` : q.movio === "no" ? `Hazlo el día ${d}, apenas te paguen: primero tu ahorro, después lo demás.` : "";
    $("#c-abrio").textContent = q.abrio === "si" ? `Tu ahorro ya tiene dónde vivir: ${S.cuenta}.` : q.abrio === "no" ? "Son 10 minutos desde el cel, con tu DNI y tu correo. Ponle fecha: ¿hoy en la noche?" : "";
  }

  function vivo() {
    const i = S.paso;
    $("#pts").innerHTML = `${ico("moneda")}<b data-cu="pts" data-v="${puntos()}" data-t="n">${puntos()}</b><span> puntos</span>`;
    if (i > 4) { vivoChequeo(); return animar(); }
    const m = M[i], falta = m.falta();
    if (m.vivo) m.vivo();
    $("#voz").innerHTML = pablo(m.voz());
    $("#falta").textContent = falta;
    $("#b-listo").disabled = !!falta;
    animar();
  }
  const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const antes = new Map();
  function animar() { // cada número marcado con data-cu sube o baja desde el valor que tenía
    for (const el of document.querySelectorAll("[data-cu]")) {
      const k = el.dataset.cu, a = Number(el.dataset.v), de = antes.get(k) ?? 0, txt = (n) => (el.dataset.t === "n" ? String(Math.round(n)) : sol(n));
      antes.set(k, a);
      if (de === a || quieto()) continue;
      const t0 = performance.now();
      el.textContent = txt(de);
      const paso = (t) => { if (!el.isConnected) return; const x = Math.min(1, (t - t0) / 450), e = 1 - (1 - x) ** 3; el.textContent = txt(de + (a - de) * e); if (x < 1) requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
    }
  }
  let ultimo = -1;
  function celebrar(i, pts) { // al completar una misión: la kasa gana su parte, en grande
    cerrarFiesta();
    const n = S.hechos.length, fin = n === 5, col = ["#FBA920", "#FFF7E6", "#FF6257", "#8fe0a0", "#B9BBDD"];
    nueva = n;
    const d = document.createElement("div");
    d.className = "r-fest"; d.id = "fest"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "fest-t");
    d.innerHTML = `<div class="f-conf" aria-hidden="true">${quieto() ? "" : [...Array(34)].map((_, j) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${col[j % col.length]};animation-delay:${(Math.random() * 0.9).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.6).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join("")}</div>
      <div class="f-caja"><div class="f-kasa">${kasa(n)}</div>
        <p class="ceja">${fin ? "Reto completo" : `Misión ${i + 1} de 5 completa`}</p>
        <h2 id="fest-t">${fin ? "Tu kasa está completa" : `Tu kasa ya tiene ${PARTES[n - 1]}`}</h2>
        <p class="f-pts">${ico("moneda")}<b>+${pts}</b> puntos${fin ? ` · incluye +${PTS_RETO} por terminar el reto` : ""}</p>
        <button type="button" class="btn oro grande" id="fest-b">${fin ? "Ver mi plan" : `Seguir: ${CORTOS[i + 1]}`}</button></div>`;
    nueva = 0;
    document.body.appendChild(d);
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("#fest-b")) cerrarFiesta(); });
    $("#fest-b").focus();
  }
  function cerrarFiesta() { const f = $("#fest"); if (f) { f.remove(); $("#mis h2")?.setAttribute("tabindex", "-1"); $("#mis h2")?.focus({ preventScroll: true }); } }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarFiesta(); });
  function pinta() {
    app.innerHTML = cabecera() + (S.paso < 5 ? mision(S.paso) : plan());
    app.removeAttribute("aria-busy");
    if (S.paso !== ultimo) $("#mis")?.classList.add("entra");
    ultimo = S.paso;
    vivo(); guardar(); nueva = 0;
  }
  const subir = () => $("#mis")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  let reloj = 0;
  function avisar(t) { const a = $("#aviso"); a.textContent = t; a.hidden = false; clearTimeout(reloj); reloj = setTimeout(() => { a.hidden = true; }, 4200); }

  /* ── acciones ── */
  const gasto = (id) => S.gastos.find((g) => g.id === id);
  const A = {
    ir(v) { const n = Math.max(0, Math.min(Number(v), S.hechos.length === 5 ? 5 : S.hechos.length)); S.paso = n; pinta(); subir(); },
    dia(v) { S.dia = Number(v); pinta(); },
    conoce(v) { S.conoce = v; pinta(); },
    modo(v) { S.modo = v; pinta(); },
    eldia(v) { F.d = Number(v); pinta(); },
    cat(v) { F.cat = v; pinta(); },
    agregar() {
      const monto = num(F.monto);
      F.err = monto <= 0 ? "Escribe cuánto fue" : "";
      if (!F.err) { S.gastos.push({ id: Date.now().toString(36) + S.gastos.length, cat: F.cat, que: F.que.trim().slice(0, 40), monto, d: modo() === "dia" ? F.d ?? hoyIdx() : null }); F.que = F.monto = ""; }
      pinta(); $(F.err ? '[data-f="monto"]' : '[data-f="que"]')?.focus();
    },
    quitar(id) { S.gastos = S.gastos.filter((g) => g.id !== id); pinta(); },
    alt(v) { // elegir una opción propone el límite; tocarla otra vez lo deja como estaba
      const [k, i] = v.split(":"), n = Number(i), t = (porCat().find(([c]) => c === k) || [])[1] || 0;
      if (S.alts[k] === n) { delete S.alts[k]; delete S.lim[k]; } else { S.alts[k] = n; S.lim[k] = Math.round(t * (1 - ALT[k][n][1])); }
      pinta();
    },
    rubro(v) { S.rubro = v; F.idea = null; F.eerr = ""; pinta(); },
    idea(v) { const n = Number(v); F.idea = F.idea === n ? null : n; F.potro = ""; F.eerr = ""; pinta(); $("#arma")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); },
    horas(v) { F.horas = Number(v); pinta(); },
    precio(v) { F.precio = Number(v); F.potro = ""; pinta(); },
    unico(v) { F.unico = Number(v); F.potro = ""; pinta(); },
    sumar() {
      const x = F.idea !== null ? ideasDe()[F.idea] : null;
      if (!x) return;
      const monto = ideaTotal(x);
      F.eerr = monto <= 0 ? "Elige un monto" : "";
      if (!F.eerr) { S.extras.push({ id: Date.now().toString(36) + S.extras.length, que: x.q, paso: x.p, ico: x.i, monto, unico: !!x.unico, horas: F.horas, precio: ideaValor(x) }); F.idea = null; F.potro = ""; }
      pinta();
    },
    quitarx(id) { S.extras = S.extras.filter((x) => x.id !== id); pinta(); },
    fuera(id) { S.fuera[id] = !S.fuera[id]; pinta(); },
    cuenta(v) { S.cuenta = v; pinta(); },
    cheq(v) { const [k, r] = v.split(":"); S.chequeo[k] = r; pinta(); },
    listo() {
      const i = S.paso;
      if (M[i].falta()) return;
      if (i === 0 && !S.inicio) S.inicio = new Date().toISOString();
      let gano = 0;
      if (!S.hechos.includes(i)) {
        S.hechos.push(i); nueva = S.hechos.length;
        const fin = S.hechos.length === 5;
        if (fin) S.fin = new Date().toISOString();
        gano = M[i].pts + (fin ? PTS_RETO : 0);
      }
      S.paso = Math.min(i + 1, S.hechos.length === 5 ? 5 : S.hechos.length); pinta(); subir();
      if (gano) celebrar(i, gano);
    },
    imprimir() { window.print(); },
    reiniciar() { if (!reinicio) { reinicio = true; return pinta(); } reinicio = false; try { localStorage.removeItem(CLAVE); } catch {} S = structuredClone(BASE); pinta(); scrollTo(0, 0); },
  };

  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || b.disabled) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (a !== "reiniciar") reinicio = false;
    A[a]?.(v);
    // el mismo botón sigue con el foco después de repintar (para quien usa teclado)
    if (document.activeElement === document.body && v !== undefined) $(`[data-a="${a}"][data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
  });
  app.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.lim) { S.lim[t.dataset.lim] = Number(t.value); guardar(); vivo(); }
    else if (t.dataset.k) { S[t.dataset.k] = t.type === "range" ? Number(t.value) : t.value; guardar(); vivo(); }
    else if (t.dataset.f) { F[t.dataset.f] = t.value; vivo(); }
    else if (t.dataset.c) { S.chequeo[t.dataset.c] = t.value; guardar(); vivoChequeo(); }
  });
  app.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.en) { e.preventDefault(); A[e.target.dataset.en](); } });

  fetch("/datos.json", { cache: "no-store" }).then((r) => r.json()).then((d) => {
    D = d; S = Object.assign(structuredClone(BASE), leer());
    S.hechos = S.hechos.filter((i) => i >= 0 && i < 5);
    S.paso = Math.max(0, Math.min(S.paso, S.hechos.length === 5 ? 5 : S.hechos.length));
    pinta();
  }).catch(() => { app.innerHTML = `<p class="r-vacio">No se pudo abrir el reto. Recarga la página.</p>`; app.removeAttribute("aria-busy"); });
})();
