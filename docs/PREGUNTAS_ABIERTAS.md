# Preguntas abiertas para Rodrigo (con lo que se hizo mientras tanto)

La landing no se frenó por ninguna: cada una tiene un valor por defecto que se cambia en `config/evento.json` o en una variable de entorno, sin tocar código.

| # | Pregunta | Qué quedó por ahora | Dónde se cambia |
|---|---|---|---|
| 1 | ¿Propuesta A como base? | Sí, A «el club»: azul noche, beige y dorado, Special Elite + Outfit | — |
| 2 | Grupo de WhatsApp: ¿grupo, comunidad o bot? ¿Quién pasa el link? ¿WhatsApp obligatorio? | Botón grande al link que se configure. WhatsApp **obligatorio** (lo dice el brief). Recomiendo comunidad con anuncios: en un grupo de 5.000 todos ven el número de todos y WhatsApp limita los grupos a 1.024 personas | `WHATSAPP_GRUPO_URL`, `formulario.whatsappObligatorio` |
| 3 | ¿20:00 o 19:30? | 20:00 | `hora`, `horaTexto` (y volver a generar la imagen para WhatsApp con `scripts/generar_og.py`) |
| 4 | Tema de cada noche | Salen del guion aprobado del 19-nov repartido en 3: (1) por dónde empezar si nunca has invertido, con un experimento en vivo; (2) las 4 cosas antes de invertir tu primer sol; (3) cómo seguir después y algo nuevo que venimos armando en La Komu. **La 3 es mía, hay que confirmarla** | `noches[].tema` |
| 5 | ¿«1.000 lugares en Zoom» en la página? | No se muestra. Se dice Zoom con YouTube de respaldo | `sala.mostrarCupo: true` |
| 6 | ¿lakomu.org o subdominio? | Subdominio, por ejemplo `webinar.lakomu.org`, para no tumbar la calculadora | `SITE_URL` |
| 7 | ¿Qué fotos tienen permiso? | Ninguna sale en producción. Las 3 fotos del diseño de Figma (jardín, terraza, local) se ven solo en la vista de revisión, con un aviso; viven en `pendientes/fotos/`, fuera de git. Con el permiso escrito: copiar la foto a `public/assets/fotos/` y poner `permiso: true` | `komu.galeria.fotos[].permiso` |
| 8 | ¿Formulario nativo de Brevo o propio? | **Propio que escribe a Brevo por API.** El nativo no garantiza guardar los UTM ni la regla de `MARKETING_OK`, y no aguanta reintentos en picos | — |

## Otras cosas que necesitan un sí
- **Duración de cada noche:** puse 90 minutos para el calendario (`duracionMin`).
- **Línea de Rodrigo:** «soy Rodrigo y fundé La Komu. en estas 3 noches te cuento, con papel y lápiz, lo que haría si hoy empezara desde cero con mi plata». La escribí yo; Rodrigo la aprueba o la cambia (`komu.rodrigo`).
- **Aviso de privacidad v2:** va a Legal con `docs/LEGAL_cambios_aviso_v2.md`. Sin su ok, producción no arranca.
- **El MVP iba el sábado 5 y hoy es domingo 6:** lo que bloquea es el link del grupo, el dominio, la llave de Brevo y el ok de Legal. Lo demás está listo.
- **Diseño de Figma unido (6-dic):** entran la cuenta regresiva en la portada, la galería de La Komu, la membresía (16 portadas, se cargan en diferido: ~40 KB cada una en la rejilla) y «así se ve una semana». Sus textos vienen de la propuesta A y de Figma, **no están aprobados**: se ven en revisión, pero producción no arranca hasta que Rodrigo los apruebe y se ponga `aprobado: true` en `membresia`, `semana` y `textosFigma` (o `mostrar: false` para quitar la sección).
- **Cambios de la llamada con Rodrigo (7-dic):**
  - «Qué te llevas» ahora es un calendario de diciembre: se toca una noche y se ve qué pasa, qué te llevas y cuántos días faltan.
  - Las fotos se abren y cuentan qué pasó. Falta el texto real de cada una y más fotos de la comunidad.
  - Rodrigo tiene su sección con foto y trayectoria. Falta la foto y que dicte su historia: hoy solo dice que creó Pablo y fundó La Komu.
  - En la membresía van primero 4 destacados: clases de finanzas en vivo, clases de inversiones en vivo, el camino al millón e IA Pablo. Las otras 12 portadas quedan plegadas en «ver todo lo demás».
  - Se quitó «así se ve una semana» porque repetía lo de arriba.
  - El registro ahora es un onboarding por pasos en una ventana. Pregunta nombre, contacto, a qué te dedicas, cuánto podrías ahorrar o invertir al mes y si quieres empezar a invertir.
- **Segunda ronda con Rodrigo (7-dic):**
  - Las 3 noches pasan a ser finanzas, emprendimiento (startups, negocios, automatización con IA) e inversiones, cada una con su banner. Los temas exactos los escribí yo a partir de lo que dijo: hay que confirmarlos.
  - Nueva sección de dolor con las 3 situaciones: no le alcanza para ahorrar, tiene plata y no sabe dónde invertir, o las dos.
  - Debajo de las 3 noches va la oferta de la cohort de diciembre, como tabla y sin precio: un año en La Komu, un año de Pablo, asesoría 1 a 1, marketplace komunitario y la cohort.
  - En la membresía, las inversiones van primero y las finanzas pasan abajo.
- **Tercera ronda (7-dic):**
  - La oferta es la comunidad («un año en La Komu», un club privado). Pablo, las clases semanales, la asesoría y el marketplace pasan a ser bonos.
  - La línea de condiciones dice «50% de descuento y 3 cuotas sin intereses». El 50% tiene que ser sobre el precio que de verdad se cobra.
  - Hay un botón «¿prefieres pagar en cuotas? escríbele a Darío» que abre WhatsApp. Su número va en `VENTAS_WHATSAPP` en Dokploy, no en el repo, que es público. Como la persona escribe primero, no hace falta la casilla de novedades.
  - Gancho de diciembre: es la gratificación, no la CTS. La CTS se deposita en mayo y noviembre; la gratificación se paga hasta el 15 de diciembre, el mismo día de la noche 1.
  - El pie dice que La Komu y Pablo son del mismo equipo, con link a usapablo.com.
- **Cupos de la oferta:** se muestran 50 solo si son un tope real (`oferta.cupos`). Darío prefería no poner límite. Decir «solo los primeros 20» y después dejar entrar a 100 con la misma oferta es publicidad engañosa (Código del Consumidor); no se hace.
- **Darío cerrando ventas:** el aviso solo permite escribir sobre el webinar a quien no marcó la casilla de novedades. Antes de que Darío contacte a todos los registrados, Legal tiene que confirmar a quién se puede contactar.
- **Promesa de «hacerte millonario»:** va como aspiración (tu camino al millón), nunca como resultado garantizado.
- **Copy de Skool («acerca de»):** Rodrigo lo escribió a mano y quiere que su información vaya en la página. Hay que pegarlo acá para usarlo en la oferta.
- **Legal y las preguntas nuevas:** el ahorro mensual y la intención de invertir son datos financieros y van a Brevo (`AHORRO_MES`, `INVERTIR_AHORA`). El aviso v2 todavía no los menciona: producción no arranca hasta que Legal los sume (`formulario.onboarding.aprobadoLegal`). Para salir sin esas preguntas, se pone `mostrarPerfil: false`.
- **Preguntas del Notion:** Rodrigo dijo que en el Notion están todas las preguntas que se le hacen a cada persona. Con esa lista se ajusta el onboarding.
- **Línea vacía en «Habilidades»:** esa portada no tenía texto en la propuesta; falta uno (`membresia.portadas`).
