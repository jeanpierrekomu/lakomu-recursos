/* Reto del emprendedor como misiones: «vende antes de construir». En cada paso la persona arma algo suyo
   (su servicio, su frase, su lista, su precio, su mensaje) y el reto lee lo que marcó para proponerle el siguiente paso.
   Los textos de cada paso salen del reto de Rodrigo en config › miembros.retoKasa.emprendedor.
   Los nombres de la lista se quedan solo en este aparato. */
retoKasa("emprendedor", (T) => {
  "use strict";
  const { $, esc, sol, num, mdl, D, S, F, ico, chip, cu, cun, soles, item, alterna, avisar, copiar, DIAS, DIAS_PL, pinta } = T;

  // Lo que la persona puede marcar: [texto, ícono]
  const SABE = {
    redes: ["Manejar redes sociales", "megafono"], diseno: ["Diseñar en Canva", "paleta"], video: ["Grabar o editar videos", "camara"], escribir: ["Escribir bien", "libreta"],
    excel: ["Excel y números", "grafico"], ensenar: ["Explicar y enseñar", "birrete"], programar: ["Programar o hacer webs", "laptop"], ordenar: ["Ordenar y organizar", "portapapeles"],
    atender: ["Atender gente y vender", "dialogo"], cuentas: ["Contabilidad e impuestos", "abaco"], fotos: ["Tomar buenas fotos", "foto"], tecnica: ["Arreglar compus y celulares", "llave"],
  };
  const DUELE = {
    "p-redes": ["Su negocio casi no publica en redes", "megafono"], "p-whats": ["No se dan abasto con el WhatsApp", "dialogo"], "p-excel": ["Sus cuentas o su Excel son un caos", "grafico"],
    "p-cv": ["Buscan chamba y su CV no pasa", "portapapeles"], "p-cursos": ["Van mal en un curso (ellos o sus hijos)", "libros"], "p-web": ["No tienen web o está abandonada", "globo"],
    "p-imagen": ["Sus fotos y diseños se ven caseros", "paleta"], "p-impuestos": ["No saben qué declarar a SUNAT", "recibo"], "p-tiempo": ["No les alcanza el tiempo", "alarma"], "p-compu": ["Su compu o su sistema les falla", "llave"],
  };
  const RUB_SABE = { marketing: ["redes", "diseno", "video", "fotos", "escribir"], ingenieria: ["excel", "ensenar", "programar", "tecnica"], finanzas: ["cuentas", "excel", "ordenar"], educacion: ["ensenar", "escribir"], administracion: ["ordenar", "atender", "excel"], sistemas: ["programar", "tecnica", "excel", "ensenar"], logistica: ["ordenar", "atender"], otro: [] };
  const RUB_ICO = { marketing: "megafono", ingenieria: "regla", finanzas: "abaco", educacion: "birrete", administracion: "maletin", sistemas: "laptop", logistica: "camion", otro: "foco" };
  // Servicios que se pueden vender sin capital. sabe/duele: con qué cruza. La frase se arma con quien + que + para.
  const SERV = [
    { id: "redes", n: "Manejar las redes de un negocio", i: "megafono", sabe: ["redes", "escribir", "diseno"], duele: ["p-redes"], tema: "tus redes", que: "publicar todas las semanas sin que les quite tiempo", hago: "Me encargo de planificar y publicar el contenido de tus redes",
      ia: "La IA te arma el calendario del mes y el borrador de cada texto. Tú lo ajustas a la voz del negocio y eliges las fotos.", quien: ["restaurantes y cafeterías de mi zona", "tiendas que venden por Instagram", "profesionales independientes"], para: ["les lleguen más pedidos", "sus clientes no se olviden de ellos", "puedan dedicarse a atender"] },
    { id: "posts", n: "Posts y diseños para negocios", i: "paleta", sabe: ["diseno", "fotos"], duele: ["p-imagen", "p-redes"], tema: "los diseños de tu negocio", que: "tener diseños que se vean profesionales", hago: "Diseño los posts y las piezas de tu negocio",
      ia: "La IA te da ideas y textos para cada pieza, y Canva te da la base. Personaliza la plantilla: si la usas tal cual, tu trabajo se ve igual al de todos.", quien: ["negocios de mi barrio", "emprendedores que venden por redes", "academias y talleres"], para: ["su marca se vea seria", "vendan más por redes", "dejen de improvisar cada publicación"] },
    { id: "videos", n: "Editar videos cortos", i: "camara", sabe: ["video"], duele: ["p-redes", "p-imagen"], tema: "hacer videos para tus redes", que: "publicar videos cortos bien editados", hago: "Edito tus videos cortos, con subtítulos y listos para publicar",
      ia: "La IA te saca los subtítulos, te propone el gancho y te ayuda con el guion. El corte y el ritmo los pones tú.", quien: ["emprendedores que ya graban pero no editan", "restaurantes y cafeterías", "profesionales que quieren mostrarse en redes"], para: ["más gente conozca lo que hacen", "no pierdan horas editando", "sus videos se vean profesionales"] },
    { id: "whatsapp", n: "Atender el WhatsApp de un negocio", i: "dialogo", sabe: ["atender", "escribir", "ordenar"], duele: ["p-whats"], tema: "responder a tus clientes por WhatsApp", que: "responder a sus clientes a tiempo", hago: "Atiendo el WhatsApp de tu negocio y te dejo ordenados los pedidos",
      ia: "La IA te ayuda a redactar las respuestas rápidas y el mensaje de bienvenida. Con WhatsApp Business ordenas a los clientes con etiquetas.", quien: ["negocios que venden por WhatsApp", "consultorios y centros de estética", "tiendas con muchos mensajes sin responder"], para: ["no pierdan ventas por demorarse", "puedan atender sin estar pegados al cel", "sus clientes vuelvan a comprar"] },
    { id: "cv", n: "CVs y cartas de presentación", i: "portapapeles", sabe: ["escribir"], duele: ["p-cv"], tema: "buscar chamba", que: "tener un CV que pase los filtros", hago: "Rehago tu CV y tu carta de presentación para el puesto que buscas",
      ia: "La IA te ayuda a ordenar la experiencia y a adaptar el CV a cada puesto. Tú revisas que todo sea verdad y que suene a la persona.", quien: ["recién egresados", "personas que están buscando chamba", "gente que quiere cambiar de rubro"], para: ["los llamen a más entrevistas", "postulen con seguridad", "consigan una mejor chamba"] },
    { id: "clases", n: "Clases o tutorías", i: "birrete", sabe: ["ensenar"], duele: ["p-cursos"], tema: "ese curso", que: "entender el curso que más les cuesta", hago: "Doy clases particulares, a tu ritmo",
      ia: "La IA te prepara ejercicios y explicaciones a la medida de cada alumno. La clase y la paciencia las pones tú.", quien: ["escolares de mi zona", "universitarios de primeros ciclos", "adultos que quieren aprender desde cero"], para: ["aprueben sin sufrir", "lleguen seguros al examen", "dejen de arrastrar el curso"] },
    { id: "excel", n: "Ordenar el Excel o los reportes de una pyme", i: "grafico", sabe: ["excel", "ordenar"], duele: ["p-excel"], tema: "llevar tus números", que: "tener sus números ordenados en un solo Excel", hago: "Ordeno tu Excel y te dejo un reporte fácil de actualizar",
      ia: "La IA te escribe las fórmulas y te ayuda a armar el reporte. Tú revisas que los números cuadren.", quien: ["bodegas y tiendas", "emprendedores que llevan todo en un cuaderno", "pymes con reportes hechos a mano"], para: ["sepan cuánto ganan de verdad", "dejen de perder horas cada semana", "decidan con datos y no al ojo"] },
    { id: "web", n: "Hacer o arreglar la web de un negocio", i: "globo", sabe: ["programar"], duele: ["p-web"], tema: "tu página web", que: "tener una web que funcione y se vea bien", hago: "Hago o arreglo la web de tu negocio",
      ia: "La IA te ayuda con el código y con los textos. Tú decides qué necesita el negocio y revisas que todo funcione.", quien: ["negocios de mi zona sin web", "profesionales independientes", "tiendas que solo venden por redes"], para: ["los encuentren en Google", "se vean serios ante sus clientes", "reciban pedidos sin depender de las redes"] },
    { id: "cuentas", n: "Llevar las cuentas de un emprendedor", i: "abaco", sabe: ["cuentas", "excel"], duele: ["p-excel", "p-impuestos"], tema: "llevar las cuentas de tu negocio", que: "tener sus cuentas al día", hago: "Llevo las cuentas de tu negocio y te entrego un resumen cada mes",
      ia: "La IA te ayuda a clasificar movimientos y a armar el resumen del mes. Los números finales los revisas tú.", quien: ["emprendedores que recién empiezan", "independientes con recibos por honorarios", "negocios familiares"], para: ["sepan cuánto les queda", "no mezclen su plata con la del negocio", "no se lleven sorpresas a fin de mes"] },
    { id: "impuestos", n: "Declaraciones para independientes", i: "recibo", sabe: ["cuentas"], duele: ["p-impuestos"], tema: "declarar a SUNAT", que: "declarar a tiempo y sin errores", hago: "Preparo tu declaración mensual",
      ia: "La IA te ayuda a explicar cada trámite en simple. Lo que se declara lo verificas tú con las reglas vigentes de SUNAT.", quien: ["independientes", "emprendedores con RUC nuevo", "profesionales con recibos por honorarios"], para: ["no les caigan multas", "estén tranquilos con SUNAT", "se dediquen a su negocio"] },
    { id: "asistente", n: "Asistente virtual por horas", i: "calendario", sabe: ["ordenar", "atender"], duele: ["p-tiempo", "p-whats"], tema: "organizar tu semana", que: "tener su agenda y sus pendientes al día", hago: "Te llevo la agenda, los correos y los pendientes, por horas",
      ia: "La IA te ayuda a redactar correos, resumir pendientes y armar la agenda. El seguimiento lo haces tú.", quien: ["emprendedores que no se dan abasto", "profesionales con muchos clientes", "dueños de negocio que hacen todo solos"], para: ["recuperen horas de su semana", "no se les pase ningún cliente", "puedan enfocarse en vender"] },
    { id: "soporte", n: "Soporte técnico por horas", i: "llave", sabe: ["tecnica", "programar"], duele: ["p-compu"], tema: "tus equipos y tus sistemas", que: "tener sus equipos funcionando y con respaldo", hago: "Reviso tus equipos, respaldos y accesos, y te dejo todo funcionando",
      ia: "La IA te ayuda a diagnosticar más rápido y a escribir instrucciones claras. El arreglo lo haces tú.", quien: ["oficinas pequeñas", "negocios de mi zona", "familias y adultos mayores"], para: ["no paren de trabajar por una falla", "no pierdan su información", "tengan a quién llamar cuando algo falla"] },
    { id: "automatizar", n: "Automatizar una tarea que se repite", i: "cohete", sabe: ["programar", "excel"], duele: ["p-tiempo", "p-excel"], tema: "esa tarea que repites cada semana", que: "dejar de hacer a mano la tarea que más repiten", hago: "Automatizo ese reporte o esa tarea que repites cada semana",
      ia: "La IA te escribe buena parte de la automatización. Tú entiendes el proceso y la pruebas hasta que no falle.", quien: ["pymes con reportes manuales", "áreas administrativas", "emprendedores que copian y pegan datos"], para: ["recuperen horas cada semana", "cometan menos errores", "tengan la información al instante"] },
    { id: "fotos", n: "Fotos de producto para catálogo", i: "foto", sabe: ["fotos", "diseno"], duele: ["p-imagen"], tema: "las fotos de tus productos", que: "tener fotos de producto que vendan", hago: "Tomo y edito las fotos de tus productos para tu catálogo",
      ia: "La IA te ayuda a limpiar fondos y a escribir la descripción de cada producto. La luz y el encuadre son tuyos.", quien: ["tiendas que venden por Instagram", "emprendedores de comida", "marcas de ropa y accesorios"], para: ["sus productos se antojen", "su catálogo se vea profesional", "vendan más por WhatsApp"] },
  ];
  // De dónde sale la lista de 20: [texto, ícono, pista para destrabar]
  const FUENTES = {
    familia: ["Familia", "casa", "tíos o primos con negocio, o que conocen a alguien"], amigos: ["Amigos", "dialogo", "amigos que emprenden o que siempre te piden ayuda"], chamba: ["Chamba o estudios", "maletin", "tu jefe, tus compañeros, tu profe"],
    zona: ["Negocios de mi zona", "tienda", "la bodega, la peluquería, el menú de la esquina"], redes: ["Mis contactos y redes", "celular", "revisa tus últimos 30 chats de WhatsApp y a quién sigues en Instagram"], antes: ["Ex jefes o clientes", "portapapeles", "alguien para quien ya hiciste un trabajo"],
  };
  const HOY = { trabajo: "Trabajo", estudio: "Estudio", dos: "Las dos cosas", busco: "Estoy buscando chamba" };
  const UNI = { trabajo: ["Por trabajo", "trabajos", "trabajo"], hora: ["Por hora", "horas", "hora"], mes: ["Por mes", "clientes", "cliente"] };
  const ENTREGA = ["24 horas", "3 días", "1 semana"];
  const GARANTIA = ["Si no te gusta, lo corrijo sin costo", "Si no te sirve, no me pagas", "Incluye una ronda de cambios"];
  const PAGO = ["Yape", "Plin", "Transferencia"];
  const EST = { env: "Enviado", resp: "Respondió", venta: "Venta", no: "Dijo que no" };

  const base = { paso: 0, hoy: "", rubro: "", horas: null, dias: [], meta: "", colchon: "", sabe: [], duele: [], serv: "", quien: "", quienOtro: "", para: "", lista: [], palabras: "", refs: ["", "", ""], unidad: "trabajo", precio: "", hTrab: null, entrega: "", garantia: "", pago: "", diaEnvio: null, hechos: [], fuera: {}, fin: null };
  Object.assign(F, { fuente: "zona", nombre: "", lerr: "", todo: false });

  /* ── cuentas ── */
  const sv = () => SERV.find((x) => x.id === S.serv);
  const quien = () => (S.quienOtro.trim() || S.quien);
  const frase = () => { const x = sv(); return x ? `Ayudo a ${quien() || "____"} a ${x.que} para que ${S.para || "____"}.` : ""; };
  // primero las habilidades de su rubro; después las demás
  const ordenSabe = () => { const p = RUB_SABE[S.rubro] || []; return [...p, ...Object.keys(SABE).filter((k) => !p.includes(k))]; };
  function cruces() { // servicios que cruzan con lo que marcó: lo sabe hacer y resuelve un problema que ya vio
    return SERV.map((x) => { const a = x.sabe.filter((k) => S.sabe.includes(k)).length, b = x.duele.filter((k) => S.duele.includes(k)).length; return { x, a, b, p: (a ? 10 : 0) + (b ? 10 : 0) + a + b }; })
      .filter((c) => c.p > 0).sort((u, v) => v.p - u.p).slice(0, 5);
  }
  const refs = () => S.refs.map(num).filter((n) => n > 0);
  const prom = () => { const r = refs(); return r.length ? r.reduce((a, n) => a + n, 0) / r.length : 0; };
  const sugerido = () => Math.max(5, Math.round((prom() * 0.85) / 5) * 5); // un poco debajo del promedio
  const hT = () => (S.unidad === "hora" ? 1 : S.hTrab);
  const cap = () => (hT() && S.horas ? Math.floor((S.horas * 4) / hT()) : 0); // cuántos le alcanza el tiempo al mes
  const necesita = () => { const p = num(S.precio), m = num(S.meta); return p > 0 && m > 0 ? Math.ceil(m / p) : 0; };
  const cuenta = (e) => S.lista.filter((p) => e.includes(p.e)).length;
  const enviados = () => cuenta(["env", "resp", "venta", "no"]), respondieron = () => cuenta(["resp", "venta", "no"]), ventas = () => cuenta(["venta"]);
  const fuenteFalta = () => Object.keys(FUENTES).find((k) => !S.lista.some((p) => p.f === k));
  function mensaje(nombre) { // la oferta en 1 mensaje: qué haces, en cuánto tiempo, cuánto cuesta y qué pasa si no queda contento
    const x = sv(), p = sol(num(S.precio));
    if (!x) return "";
    const tiempo = S.unidad === "mes" ? `Empiezo en ${S.entrega || "____"} y cuesta ${p} al mes` : S.unidad === "hora" ? `Empiezo en ${S.entrega || "____"} y cuesta ${p} la hora` : `Lo entrego en ${S.entrega || "____"} y cuesta ${p}`;
    return `Hola${nombre ? ", " + nombre : ""}. Ayudo a ${quien()} a ${x.que}. ${x.hago}. ${tiempo}. ${S.garantia || "____"}.${S.pago ? ` El pago es por ${S.pago}.` : ""} ¿Te cuento cómo sería para ti?`;
  }
  const post = () => { const x = sv(); return x ? `Desde este mes ayudo a ${quien()} a ${x.que}. ${x.hago}. Si conoces a alguien a quien le sirva, pásale mi contacto o escríbeme por interno.` : ""; };
  const diasTxt = () => { const d = [...S.dias].sort((a, b) => a - b).map((i) => DIAS_PL[i]); return d.length > 1 ? d.slice(0, -1).join(", ") + " y " + d[d.length - 1] : d.join(""); };

  /* ── piezas ── */
  const multi = (campo, obj, orden) => orden.map((k) => chip("multi", campo + ":" + k, obj[k][0], S[campo].includes(k), obj[k][1])).join("");
  const embudo = () => `<div class="e-emb"><div>${ico("portapapeles")}<span>En tu lista</span><b>${cun("e-l", S.lista.length)}</b></div><div>${ico("megafono")}<span>Enviados</span><b>${cun("e-e", enviados())}</b></div><div>${ico("dialogo")}<span>Respondieron</span><b>${cun("e-r", respondieron())}</b></div><div class="e-v">${ico("billete")}<span>Ventas</span><b>${cun("e-v", ventas())}</b><small>${ventas() ? sol(ventas() * num(S.precio)) : ""}</small></div></div>`;
  function seguimiento() { // la lista con el mensaje de cada uno y en qué va
    const ver = F.todo ? S.lista : S.lista.slice(0, 6);
    return `<ul class="e-seg">${ver.map((p) => `<li><div class="e-quien">${ico(FUENTES[p.f][1])}<b>${esc(p.n)}</b><button type="button" class="btn linea sm" data-a="copiarm" data-v="${p.id}">Copiar su mensaje</button></div>
      <div class="e-est" role="group" aria-label="En qué va ${esc(p.n)}">${Object.entries(EST).map(([k, t]) => `<button type="button" data-a="est" data-v="${p.id}:${k}" aria-pressed="${p.e === k ? "true" : "false"}">${t}</button>`).join("")}</div></li>`).join("")}</ul>
      ${S.lista.length > 6 ? `<p class="e-mas"><button type="button" class="btn linea sm" data-a="todo">${F.todo ? "Ver menos" : `Ver los ${S.lista.length}`}</button></p>` : ""}`;
  }

  /* ── las 5 misiones ── */
  const M = [
    { // Antes de empezar: asegura tu base
      pts: 20,
      baj: "Antes de vender, mira con qué cuentas: tu tiempo, tu colchón y una meta chica para empezar.",
      falta: () => (!S.hoy ? "Cuéntanos qué haces hoy" : !S.rubro ? "Elige tu rubro" : !S.horas ? "Elige cuántas horas a la semana le das" : !S.dias.length ? "Elige al menos un día" : num(S.meta) <= 0 ? "Pon tu meta de arranque" : !S.colchon ? "Responde lo del colchón" : ""),
      html: () => `<div class="campo r-pregunta">${ico("maletin", "p-ico")}<span id="l-hoy">¿Qué haces hoy?</span><div class="r-chips" role="group" aria-labelledby="l-hoy">${Object.entries(HOY).map(([k, v]) => chip("pon", "hoy:" + k, v, S.hoy === k)).join("")}</div></div>
        <div class="campo"><span id="l-rub">${ico("lupa")}¿En qué rubro trabajas o estudias?</span><div class="r-chips" role="group" aria-labelledby="l-rub">${D.rubros.map(([k, v]) => chip("pon", "rubro:" + k, v, S.rubro === k, RUB_ICO[k] || "foco")).join("")}</div></div>
        <div class="campo"><span id="l-hor">${ico("alarma")}¿Cuántas horas a la semana le puedes dar? Con 5 ya empiezas</span><div class="r-chips" role="group" aria-labelledby="l-hor">${[3, 5, 8, 10].map((n) => chip("horas", n, n + " horas", S.horas === n)).join("")}</div></div>
        <div class="campo"><span id="l-dias">${ico("calendario")}¿Qué días? Que sean fijos</span><div class="r-chips" role="group" aria-labelledby="l-dias">${DIAS.map((d, i) => chip("dia", i, d[0].toUpperCase() + d.slice(1), S.dias.includes(i))).join("")}</div></div>
        <div class="campo"><span id="l-meta">${ico("meta")}Tu meta de arranque: ¿cuánto extra quieres que te entre al mes?</span><div class="r-chips" role="group" aria-labelledby="l-meta">${[200, 300, 500, 1000].map((n) => chip("pon", "meta:" + n, sol(n), num(S.meta) === n)).join("")}</div>
          <label class="e-otro"><span>Otro monto</span>${soles("meta", "data-k", [200, 300, 500, 1000].includes(num(S.meta)) ? "" : S.meta)}</label></div>
        <div class="campo"><span id="l-col">${ico("colchon")}¿Tienes un colchón de emergencia?</span><div class="r-chips" role="group" aria-labelledby="l-col">${chip("pon", "colchon:si", "Sí, tengo", S.colchon === "si")}${chip("pon", "colchon:poco", "Uno chiquito", S.colchon === "poco")}${chip("pon", "colchon:no", "Todavía no", S.colchon === "no")}</div></div>`,
      voz: () => {
        if (!S.hoy) return "No necesitas una idea genial ni capital. Necesitas horas fijas y a alguien que te pague.";
        let t = S.hoy === "busco" ? "Mientras buscas chamba, esto te da ingresos y algo real que mostrar." : `<b>No renuncies a ${S.hoy === "estudio" ? "tus estudios" : "tu chamba"}:</b> empieza en tus ratos libres y deja que tu negocio te demuestre que funciona.`;
        if (S.horas) t += ` ${S.horas} horas a la semana son <b>${S.horas * 4} horas al mes</b>${S.dias.length ? `, los ${esc(diasTxt())}` : ""}.`;
        if (num(S.meta) > 0) t += ` Tu meta: ${sol(num(S.meta))} extra al mes. En el paso 3 vemos cuántos clientes son.`;
        if (S.colchon === "no") t += " Sin colchón, tu primera venta se vuelve urgencia, y apurado se vende mal: ármalo en paralelo con el reto de la Kasa del Ahorrador.";
        else if (S.colchon === "poco") t += " Un colchón chiquito ya te deja vender sin desesperarte. Sigue engordándolo.";
        return t;
      },
      fuera: [],
      cierre: () => `<p class="r-cita">${mdl(item("emp-base-experimento"))}</p>`,
    },
    { // Paso 1: ¿qué vendo?
      pts: 20,
      baj: "No busques la idea genial. Marca lo que sabes hacer y de qué se queja la gente que conoces: nosotros lo cruzamos.",
      falta: () => (!S.sabe.length ? "Marca al menos una cosa que sabes hacer" : !S.duele.length ? "Marca al menos un problema que ya viste" : !sv() ? "Elige UNA cosa para vender" : ""),
      html: () => {
        const c = cruces(), x = sv();
        return `<h3 class="r-h3">${ico("estrella", "h-ico")}Lo que sabes hacer</h3><p class="r-chico">Elige hasta 3. Primero salen las de tu rubro. Vale lo que tus amigos y tu familia siempre te piden.</p>
        <div class="r-chips e-multi" role="group" aria-label="Lo que sabes hacer">${multi("sabe", SABE, ordenSabe())}</div>
        <h3 class="r-h3">${ico("alerta", "h-ico")}De qué se queja la gente que conoces</h3><p class="r-chico">Elige hasta 3 problemas por los que ya pagan, o pagarían.</p>
        <div class="r-chips e-multi" role="group" aria-label="Problemas que ya viste">${multi("duele", DUELE, Object.keys(DUELE))}</div>
        ${S.sabe.length && S.duele.length ? `<h3 class="r-h3">${ico("meta", "h-ico")}Donde se cruzan</h3><p class="r-chico">Salen de lo que marcaste. Elige <b>una sola</b>: es tu primer experimento, no tu negocio para siempre.</p>
        <div class="r-ideas" role="group" aria-label="Servicios que cruzan con lo que marcaste">${c.map(({ x: s, a, b }) => `<button type="button" class="r-idea" data-a="pon" data-v="serv:${s.id}" aria-pressed="${S.serv === s.id ? "true" : "false"}">${ico(s.i)}<div><b>${esc(s.n)}</b><span class="${a && b ? "e-doble" : ""}">${a && b ? "Lo sabes hacer y resuelve un problema que ya viste" : a ? "Lo sabes hacer" : "Resuelve un problema que ya viste"}</span></div></button>`).join("")}</div>` : ""}
        ${x ? `<div class="r-arma e-ia"><p class="ceja">${ico("cohete")}Súmale IA</p><p>${esc(x.ia)}</p><p class="r-chico">Revisa todo lo que te da: la IA se equivoca y tu cliente te paga a ti, no a la IA.</p></div>` : ""}`;
      },
      voz: () => {
        const c = cruces(), x = sv();
        if (!S.sabe.length) return "Empieza por lo fácil: ¿en qué te piden ayuda siempre?";
        if (!S.duele.length) return "Ahora los problemas. Un negocio empieza con alguien que te paga, y la gente paga por quitarse un dolor.";
        if (x) return `Listo: <b>${esc(x.n.toLowerCase())}</b>. Es un servicio: no necesitas capital, cobras antes de gastar y aprendes qué quiere tu cliente de verdad.`;
        const top = c[0];
        return top && top.a && top.b ? `Leí lo que marcaste. Lo más directo para ti es <b>${esc(top.x.n.toLowerCase())}</b>: lo sabes hacer y ya conoces a gente con ese problema.` : `Nada cruza perfecto todavía, y no pasa nada. Lo más cercano es <b>${esc(top.x.n.toLowerCase())}</b>: ${top.a ? "lo sabes hacer; te falta ubicar a quién le duele" : "hay gente con ese problema; mira si puedes aprenderlo rápido con IA"}.`;
      },
      fuera: [],
    },
    { // Paso 2: ¿a quién se lo vendo?
      pts: 20,
      baj: "Si le hablas a todo el mundo, no le hablas a nadie. Arma tu frase y tu lista. Los nombres se quedan solo en este aparato.",
      falta: () => { const n = S.lista.length, h = S.lista.filter((p) => p.h).length; return !sv() ? "Primero elige qué vendes en el paso anterior" : !quien() ? "Elige a quién ayudas" : !S.para ? "Elige para qué" : n < 5 ? `Agrega ${5 - n} más a tu lista (la meta es 20)` : h < 5 ? `Marca a ${5 - h} más para preguntarles` : ""; },
      html: () => {
        const x = sv();
        if (!x) return `<p class="r-vacio">Aquí vas a armar tu frase y tu lista.</p>`;
        const n = S.lista.length;
        return `<p class="e-frase" id="frase"></p>
        <div class="campo"><span id="l-q">${ico("meta")}¿A quién ayudas?</span><div class="r-chips" role="group" aria-labelledby="l-q">${x.quien.map((q) => chip("pon", "quien:" + q, q[0].toUpperCase() + q.slice(1), !S.quienOtro.trim() && S.quien === q)).join("")}</div>
          <label class="e-otro"><span>Otro</span><input data-k="quienOtro" maxlength="60" autocomplete="off" placeholder="dueños de gimnasios de mi distrito" value="${esc(S.quienOtro)}"></label></div>
        <div class="campo"><span id="l-p">${ico("trofeo")}¿Para que logren qué?</span><div class="r-chips" role="group" aria-labelledby="l-p">${x.para.map((q) => chip("pon", "para:" + q, q[0].toUpperCase() + q.slice(1), S.para === q)).join("")}</div></div>
        <h3 class="r-h3">${ico("portapapeles", "h-ico")}Tu lista de 20</h3><p class="r-chico">Personas o negocios que conoces y que podrían necesitarlo. Elige de dónde lo conoces y escribe su nombre.</p>
        <div class="r-nuevo">
          <div class="r-cats e-fuentes" role="group" aria-label="De dónde lo conoces">${Object.entries(FUENTES).map(([k, [t, i]]) => `<button type="button" class="r-cat" data-a="fuente" data-v="${k}" aria-pressed="${F.fuente === k ? "true" : "false"}">${ico(i)}<span>${esc(t)}</span></button>`).join("")}</div>
          <p class="r-chico e-pista">Piensa en: ${esc(FUENTES[F.fuente][2])}.</p>
          <div class="r-fila e-f2"><label class="campo"><span>Nombre o negocio</span><input data-f="nombre" data-en="agregar" maxlength="40" autocomplete="off" value="${esc(F.nombre)}"></label><button type="button" class="btn oro" data-a="agregar">Agregar</button></div>
          <p class="r-err" role="alert"${F.lerr ? "" : " hidden"}>${esc(F.lerr)}</p>
        </div>
        <div class="e-prog" role="img" aria-label="${n} de 20 en tu lista"><i><u style="width:${Math.min(100, (n / 20) * 100)}%"></u></i><b>${cun("lista", n)} de 20</b></div>
        ${n ? `<ul class="r-gastos e-lista">${S.lista.map((p) => `<li>${ico(FUENTES[p.f][1], "g-ico")}<span class="g-cat">${esc(FUENTES[p.f][0])}</span><b>${esc(p.n)}</b><button type="button" class="e-hab" data-a="hablar" data-v="${p.id}" aria-pressed="${p.h ? "true" : "false"}">${p.h ? "Le voy a preguntar" : "Preguntarle"}</button><button type="button" class="g-x" data-a="quitar" data-v="${p.id}" aria-label="Quitar ${esc(p.n)}">×</button></li>`).join("")}</ul>` : ""}
        <h3 class="r-h3">${ico("dialogo", "h-ico")}Habla con 5 antes de crear nada</h3><p class="r-chico">Marca a 5 de tu lista. No les vendas: solo pregunta y escucha.</p>
        <div class="e-burbuja"><p id="t-preg">¿Qué es lo que más te cuesta de ${esc(x.tema)}?</p><button type="button" class="btn linea sm" data-a="copiar" data-v="t-preg">Copiar la pregunta</button></div>
        <label class="campo"><span>Las palabras exactas que usaron (opcional: llénalo cuando hables con ellos)</span><textarea data-k="palabras" rows="2" maxlength="300">${esc(S.palabras)}</textarea></label>`;
      },
      vivo: () => { const f = $("#frase"); if (f) f.innerHTML = `«${esc(frase()).replace(/____/g, "<i>____</i>")}»`; },
      voz: () => {
        if (!sv()) return "";
        const n = S.lista.length, h = S.lista.filter((p) => p.h).length, ff = fuenteFalta();
        if (!quien() || !S.para) return "Tu frase tiene tres huecos: a quién, a qué y para qué. El «a qué» ya lo pusimos con tu servicio.";
        if (n < 5) return `Buena frase. Ahora nombres: llevas ${n}. ${ff ? `Empieza por «${esc(FUENTES[ff][0].toLowerCase())}»: ${esc(FUENTES[ff][2])}.` : ""}`;
        if (h < 5) return `Llevas ${n} de 20. Marca a 5 para preguntarles primero: los que más confianza te den.`;
        if (n < 20) return `Llevas <b>${n} de 20</b> y ya tienes a tus 5 para preguntar. ${ff ? `Todavía no pusiste a nadie de «${esc(FUENTES[ff][0].toLowerCase())}»: ${esc(FUENTES[ff][2])}.` : "Sigue sumando: con 20 las cuentas salen."}`;
        return "<b>20 en tu lista.</b> Si de 20 mensajes sale 1 cliente, ya tienes algo que ninguna idea en un cuaderno te da: prueba de que alguien te paga.";
      },
      fuera: ["emp-quien-habla", "emp-quien-palabras"],
    },
    { // Paso 3: ¿cuánto cobro y con qué lo hago?
      pts: 20,
      baj: "Tu precio no se inventa: se mira cuánto cobran otros y se prueba contra tu meta y tu tiempo.",
      falta: () => (!sv() ? "Primero elige qué vendes" : num(S.precio) <= 0 ? "Pon tu precio: nunca gratis" : !hT() ? "Elige cuántas horas te toma" : !S.entrega ? "Elige en cuánto tiempo entregas" : !S.garantia ? "Elige qué pasa si no queda contento" : !S.pago ? "Elige cómo te pagan" : ""),
      html: () => {
        if (!sv()) return `<p class="r-vacio">Aquí vas a poner tu precio y armar tu oferta.</p>`;
        const u = UNI[S.unidad];
        return `<h3 class="r-h3">${ico("lupa", "h-ico")}Cuánto cobran otros</h3><p class="r-chico">Busca a 3 personas que ya hagan lo mismo: en Instagram, Marketplace o TikTok, o pregúntale a un conocido que lo haya contratado.</p>
        <div class="campo"><span id="l-uni">¿Cómo se cobra?</span><div class="r-chips" role="group" aria-labelledby="l-uni">${Object.entries(UNI).map(([k, v]) => chip("pon", "unidad:" + k, v[0], S.unidad === k)).join("")}</div></div>
        <div class="e-refs">${[0, 1, 2].map((i) => `<label class="campo"><span>Persona ${i + 1}</span><div class="soles"><i>S/</i><input data-ref="${i}" inputmode="decimal" autocomplete="off" value="${esc(S.refs[i])}"></div></label>`).join("")}</div>
        <h3 class="r-h3">${ico("billete", "h-ico")}Tu precio</h3><p class="r-chico">Empieza un poco debajo del promedio, pero nunca gratis.</p>
        <div class="e-precio"><label class="campo"><span>Cobro por ${u[2]}</span>${soles("precio", "data-k", S.precio)}</label><div id="sug"></div></div>
        <div class="e-escala" id="escala"></div>
        ${S.unidad === "hora" ? "" : `<div class="campo"><span id="l-ht">${ico("alarma")}${S.unidad === "mes" ? "¿Cuántas horas al mes te toma cada cliente?" : "¿Cuántas horas te toma cada trabajo?"}</span><div class="r-chips" role="group" aria-labelledby="l-ht">${(S.unidad === "mes" ? [4, 8, 12, 16] : [1, 2, 4, 8]).map((n) => chip("htrab", n, n + (n === 1 ? " hora" : " horas"), S.hTrab === n)).join("")}</div></div>`}
        <div class="r-total" id="tot3"></div>
        <h3 class="r-h3">${ico("dialogo", "h-ico")}Tu oferta en 1 mensaje</h3><p class="r-chico">Qué haces, en cuánto tiempo, cuánto cuesta y qué pasa si no queda contento.</p>
        <div class="campo"><span id="l-ent">${S.unidad === "trabajo" ? "¿En cuánto lo entregas?" : "¿En cuánto empiezas?"}</span><div class="r-chips" role="group" aria-labelledby="l-ent">${ENTREGA.map((t) => chip("pon", "entrega:" + t, t, S.entrega === t)).join("")}</div></div>
        <div class="campo"><span id="l-gar">¿Y si no queda contento?</span><div class="r-chips" role="group" aria-labelledby="l-gar">${GARANTIA.map((t) => chip("pon", "garantia:" + t, t, S.garantia === t)).join("")}</div></div>
        <div class="campo"><span id="l-pag">¿Cómo te pagan?</span><div class="r-chips" role="group" aria-labelledby="l-pag">${PAGO.map((t) => chip("pon", "pago:" + t, t, S.pago === t)).join("")}</div></div>
        <div class="e-burbuja"><p id="t-msj"></p><button type="button" class="btn linea sm" data-a="copiar" data-v="t-msj">Copiar mi oferta</button></div>`;
      },
      vivo: () => {
        if (!sv()) return;
        const r = refs(), pr = prom(), p = num(S.precio), u = UNI[S.unidad], h = hT(), nec = necesita(), c = cap();
        $("#sug").innerHTML = r.length >= 2 ? `<p class="r-chico">El promedio es ${sol(pr)}.</p><button type="button" class="btn linea sm" data-a="usar">Usar ${sol(sugerido())}</button>` : `<p class="r-chico">Anota al menos 2 precios y te proponemos uno.</p>`;
        const tope = Math.max(...r, p, 1) * 1.15, punto = (v, cl, t) => `<i class="${cl}" style="left:${((v / tope) * 100).toFixed(1)}%"><span>${t}</span></i>`;
        $("#escala").innerHTML = r.length || p > 0 ? `<div class="e-linea">${r.map((v) => punto(v, "otro", sol(v))).join("")}${p > 0 ? punto(p, "yo", "Tú: " + sol(p)) : ""}</div>` : "";
        $("#tot3").innerHTML = p > 0 ? `<div>${ico("meta")}<span>Para tu meta de ${sol(num(S.meta))}</span><b>${cun("nec", nec)} ${nec === 1 ? u[2] : u[1]}</b></div><div>${ico("alarma")}<span>Tu tiempo alcanza para</span><b>${h ? `${cun("cap", c)} ${c === 1 ? u[2] : u[1]} al mes` : "—"}</b></div><div>${ico("billete")}<span>Te pagas por hora</span>${h ? cu("xh", p / h) : "<b>—</b>"}</div>` : "";
        $("#t-msj").textContent = mensaje("");
      },
      voz: () => {
        if (!sv()) return "";
        const r = refs(), pr = prom(), p = num(S.precio), u = UNI[S.unidad], h = hT(), nec = necesita(), c = cap(), meta = num(S.meta);
        if (p <= 0) return r.length >= 2 ? `El promedio es ${sol(pr)}. Para empezar, un poco debajo: <b>${sol(sugerido())}</b>. Nunca gratis: lo gratis no prueba que alguien te paga.` : "Antes de inventar un precio, mira cuánto cobran 3 personas por lo mismo. Si todavía no los tienes, pon el tuyo y lo ajustas después.";
        if (r.length >= 2 && p < pr * 0.5) return `${sol(p)} es menos de la mitad del promedio (${sol(pr)}). Barato cansa, y además genera desconfianza. Súbelo.`;
        if (!h) return "Ahora dime cuántas horas te toma, para ver si tu tiempo alcanza.";
        if (h && nec > c) { const pn = Math.ceil(meta / Math.max(c, 1) / 5) * 5; return `Para ${sol(meta)} necesitas <b>${nec} ${u[1]} al mes</b>, y con tus ${S.horas} horas a la semana te alcanza para ${c}. O subes tu precio a ${sol(pn)}, o le das más horas, o tu meta de arranque es ${sol(c * p)}.`; }
        let t = `Con <b>${nec} ${nec === 1 ? u[2] : u[1]} al mes</b> llegas a tu meta, y te pagas ${sol(p / h)} la hora.`;
        if (r.length >= 2 && p > pr * 1.1) t += ` Estás arriba del promedio (${sol(pr)}): se puede, pero sin testimonios cuesta más. Dilo en tu oferta: ¿qué das de más?`;
        else if (!S.entrega || !S.garantia || !S.pago) t += " Ahora arma tu oferta con las tres opciones de abajo.";
        else t += " Tu oferta ya cabe en un mensaje. Léela en voz alta: si suena a ti, está lista.";
        return t;
      },
      fuera: ["emp-cuanto-referencia"],
    },
    { // Paso 4: ¿cómo consigo mi primera venta?
      pts: 25,
      baj: "Tu misión no es vender hoy: es mandar tu oferta. La mayoría te va a decir que no o no va a responder, y eso es normal.",
      falta: () => (!S.lista.length ? "Primero arma tu lista en el paso 2" : S.diaEnvio === null ? "Elige qué día mandas tus mensajes" : ""),
      html: () => {
        if (!S.lista.length) return `<p class="r-vacio">Aquí vas a mandar tu oferta a tu lista.</p>`;
        return `<div class="campo"><span id="l-env">${ico("calendario")}¿Qué día mandas tus mensajes?</span><div class="r-chips" role="group" aria-labelledby="l-env">${DIAS.map((d, i) => chip("envio", i, d[0].toUpperCase() + d.slice(1), S.diaEnvio === i)).join("")}</div></div>
        <h3 class="r-h3">${ico("megafono", "h-ico")}Un mensaje personal para cada uno</h3><p class="r-chico">Copia el de cada persona y agrégale una línea solo para ella. Nada de copiar y pegar el mismo a todos: eso es spam, y se nota. Después marca en qué va.</p>
        ${seguimiento()}
        ${embudo()}
        <h3 class="r-h3">${ico("celular", "h-ico")}Tu publicación</h3><p class="r-chico">Una sola, en tus redes, contando qué ofreces y a quién ayudas.</p>
        <div class="e-burbuja"><p id="t-post">${esc(post())}</p><button type="button" class="btn linea sm" data-a="copiar" data-v="t-post">Copiar mi publicación</button></div>`;
      },
      voz: () => {
        if (!S.lista.length) return "";
        const n = S.lista.length, e = enviados(), r = respondieron(), v = ventas();
        if (v) return `<b>${v === 1 ? "Tu primera venta" : v + " ventas"}: ${sol(v * num(S.precio))}.</b> Ahora entrega más de lo prometido y pídele un testimonio (una captura vale) y 1 recomendado.`;
        if (S.diaEnvio === null) return `Tienes ${n} en tu lista${n < 20 ? ` (la meta es 20: si de 20 mensajes sale 1 cliente, vas bien)` : ""}. Elige el día: con fecha se manda; sin fecha se posterga.`;
        const seg = DIAS[(S.diaEnvio + 2) % 7];
        if (!e) return `El ${DIAS[S.diaEnvio]} mandas tus mensajes y el <b>${seg}</b> haces seguimiento a quien no respondió: la mayoría de ventas sale del segundo mensaje.`;
        if (!r) return `Van ${e} enviados de ${n}. Que no respondan al primero es lo normal: el ${seg} les escribes de nuevo.`;
        return `${e} enviados, ${r} ${r === 1 ? "respuesta" : "respuestas"}. Anota qué te dicen: con eso mejoras tu mensaje de la próxima semana.`;
      },
      fuera: ["emp-venta-20", "emp-venta-post", "emp-venta-seguimiento"],
    },
  ];

  function plan() {
    const x = sv(), p = num(S.precio), u = UNI[S.unidad], nec = necesita(), pr = prom(), cinco = S.lista.filter((q) => q.h).map((q) => esc(q.n)).join(", ");
    return {
      sub: "Esto lo armaste tú. Ahora toca mandarlo: aquí llevas la cuenta de cada semana.",
      filas: [
        ["Mi servicio", x ? esc(x.n) : ""],
        ["Mi frase", esc(frase())],
        ["Mis horas", `${S.horas} horas a la semana: ${esc(diasTxt())}`],
        ["Mi meta de arranque", `${sol(num(S.meta))} extra al mes`],
        ["Mi precio", `${sol(p)} por ${u[2]}${pr ? `<small>El promedio que encontré: ${sol(pr)}</small>` : ""}`],
        ["Para mi meta necesito", `${nec} ${nec === 1 ? u[2] : u[1]} al mes`],
        ["Primero les pregunto a", cinco],
        ["Mando mis mensajes", S.diaEnvio === null ? "" : `Los ${DIAS_PL[S.diaEnvio]}; seguimiento los ${DIAS_PL[(S.diaEnvio + 2) % 7]}`],
        ["Me pagan por", esc(S.pago)],
        ["Mi oferta", `<span class="e-cita">${esc(mensaje(""))}</span>`],
      ],
      fuera: ["emp-quien-habla", "emp-cuanto-referencia", "emp-venta-20", "emp-venta-post", "emp-venta-seguimiento", "emp-venta-entrega", "emp-venta-testimonio", "emp-venta-repite"],
      despues: `<section class="caja r-cheq no-imp"><p class="ceja">Tu semana</p><h2>${ico("grafico", "t-ico")}¿Cómo va tu lista?</h2><p class="sub">Lo que cuenta es lo que mandaste, no lo que marcaste aquí. Actualízalo cada semana y mejora tu mensaje según lo que te respondan.</p>${embudo()}${seguimiento()}<p class="r-resp" id="e-lee"></p></section>`,
    };
  }
  function vivoPlan() {
    const o = $("#e-lee"); if (!o) return;
    const n = S.lista.length, e = enviados(), r = respondieron(), v = ventas();
    o.textContent = v ? `${v === 1 ? "Tu primera venta" : v + " ventas"}: ${sol(v * num(S.precio))}. Entrega más de lo prometido y pide un testimonio y 1 recomendado.` : !e ? "Todavía no mandas ninguno. Empieza por los 5 que marcaste." : e < n ? `Van ${e} de ${n}. Termina tu lista antes de cambiar el mensaje.` : r ? `Mandaste los ${n} y respondieron ${r}. Haz seguimiento y suma 20 nombres más para la próxima semana.` : `Mandaste los ${n} y nadie respondió todavía. Haz seguimiento a los 2 días y prueba otro primer renglón.`;
  }

  return {
    clave: "lk_reto_emprendedor_muestra_v1", base, M, plan, vivoPlan, ptsReto: 50,
    ceja: "El reto de la Kasa del Emprendedor",
    intro: "Un negocio no empieza con una idea genial: empieza con <b>alguien que te paga</b>. La regla de este reto es una sola: vende antes de construir. Tu local se va levantando contigo.",
    cortos: ["Tu base", "¿Qué vendo?", "¿A quién?", "¿Cuánto cobro?", "Primera venta", "Mi plan"],
    iconos: ["escudo", "foco", "meta", "billete", "megafono", "cohete"],
    partes: ["los cimientos", "las paredes", "el toldo", "la puerta y la vitrina", "el letrero y la luz"],
    dibujo(n, r, g) { // un local: cimientos, paredes, toldo, puerta y vitrina, letrero y luz
      const toldo = r(5, 7, 18, 1, "#b8322b") + [...Array(9)].map((_, i) => r(5 + i * 2, 8, 2, 2, i % 2 ? "#FFF7E6" : "#FF6257") + (i % 2 ? "" : r(5 + i * 2, 10, 2, 1, "#FF6257"))).join("");
      return `${g(5, r(9, 2, 10, 4, "#b9730b") + r(10, 3, 8, 2, "#FBA920") + r(11, 4, 1, 1, "#191A3E") + r(13, 4, 2, 1, "#191A3E") + r(16, 4, 1, 1, "#191A3E") + r(11, 6, 1, 1, "#8a8cc0") + r(16, 6, 1, 1, "#8a8cc0"))}
        ${g(1, r(5, 18, 18, 2, "#6b6da3") + r(5, 19, 18, 1, "#55578c") + r(9, 18, 1, 1, "#55578c") + r(15, 18, 1, 1, "#55578c") + r(20, 18, 1, 1, "#55578c"))}
        ${g(2, r(6, 10, 16, 8, "#F5E6C8") + r(20, 10, 2, 8, "#E3D0A6"))}
        ${g(3, toldo)}
        ${g(4, r(8, 13, 4, 5, "#191A3E") + r(11, 15, 1, 1, "#FBA920") + r(14, 12, 6, 4, "#25275a") + r(14, 16, 6, 1, "#b9730b"))}
        ${g(5, r(14, 12, 6, 4, "#FFE08A") + r(16, 12, 1, 4, "#F5C451") + r(8, 13, 4, 1, "#FFE08A"))}`;
    },
    A: {
      pon(v) { // «campo:valor» para todo lo que se elige una sola vez
        const i = v.indexOf(":"), k = v.slice(0, i), val = v.slice(i + 1);
        if (k === "quien") S.quienOtro = "";
        if (k === "unidad") { S.hTrab = null; S.refs = ["", "", ""]; S.precio = ""; }
        if (k === "serv" && S.serv !== val) { S.quien = ""; S.quienOtro = ""; S.para = ""; }
        S[k] = val; pinta();
      },
      multi(v) { const [campo, k] = v.split(":"); if (!alterna(S[campo], k, 3)) avisar("Máximo 3: quita una para elegir otra"); if (campo !== "serv" && !cruces().some((c) => c.x.id === S.serv)) S.serv = ""; pinta(); },
      horas(v) { S.horas = Number(v); pinta(); },
      dia(v) { alterna(S.dias, Number(v)); pinta(); },
      htrab(v) { S.hTrab = Number(v); pinta(); },
      envio(v) { S.diaEnvio = Number(v); pinta(); },
      fuente(v) { F.fuente = v; pinta(); $('[data-f="nombre"]')?.focus(); },
      agregar() {
        const n = F.nombre.trim().slice(0, 40);
        F.lerr = !n ? "Escribe un nombre o un negocio" : S.lista.length >= 40 ? "Con 40 ya tienes para dos semanas" : "";
        if (!F.lerr) { S.lista.push({ id: Date.now().toString(36) + S.lista.length, n, f: F.fuente, h: false, e: "" }); F.nombre = ""; }
        pinta(); $('[data-f="nombre"]')?.focus();
      },
      quitar(id) { S.lista = S.lista.filter((p) => p.id !== id); pinta(); },
      hablar(id) { const p = S.lista.find((q) => q.id === id); if (!p) return; if (!p.h && S.lista.filter((q) => q.h).length >= 5) return avisar("Ya marcaste a 5: con ellos empiezas"); p.h = !p.h; pinta(); },
      usar() { S.precio = String(sugerido()); pinta(); },
      est(v) { const [id, e] = v.split(":"), p = S.lista.find((q) => q.id === id); if (!p) return; const antes = ventas(); p.e = p.e === e ? "" : e; pinta(); if (!antes && ventas()) avisar("Tu primera venta. Eso ya es un negocio"); },
      todo() { F.todo = !F.todo; pinta(); },
      copiar(id) { copiar($("#" + id)?.textContent || ""); },
      copiarm(id) { const p = S.lista.find((q) => q.id === id); if (p) copiar(mensaje(p.n), `Copiado el mensaje para ${p.n}`); },
    },
    alEscribir(t) { if (t.dataset.ref !== undefined) { S.refs[Number(t.dataset.ref)] = t.value; return true; } return false; },
  };
});
