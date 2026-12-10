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
- **Legal y las preguntas nuevas:** el ahorro mensual y la intención de invertir son datos financieros y van a Brevo (`AHORRO_MES`, `INVERTIR_AHORA`). El aviso v2 todavía no los menciona: producción no arranca hasta que Legal los sume (`formulario.onboarding.aprobadoLegal`). Para salir sin esas preguntas, se pone `mostrarPerfil: false`.
- **Preguntas del Notion:** Rodrigo dijo que en el Notion están todas las preguntas que se le hacen a cada persona. Con esa lista se ajusta el onboarding.
- **Línea vacía en «Habilidades»:** esa portada no tenía texto en la propuesta; falta uno (`membresia.portadas`).
- **Pedidos de Rodrigo (8-dic):**
  - «Webinar» pasa a «bootcamp» en todo lo que se ve. Los nombres internos (lista y atributos de Brevo, UTM) no cambian.
  - «Camino al millón» sale en amarillo en el titular.
  - Las noches son «controla tus gastos», «aumenta tus ingresos» y «multiplica tu capital». Cada una tiene su portada hecha en código, con el mismo cielo de la página. Se quitaron «empiezas / te preparas / sigues». **Las frases debajo de cada título las escribí yo: que Rodrigo las confirme** (`noches[].tema`).
  - Se quitó el «solo mayores de 18» de la portada. La casilla del formulario y el pie legal se quedan.
  - El correo de contacto era rodrigo@lakomu.org; desde la ronda 3 es team@lakomu.org, también en el aviso de privacidad. **Avisar a Legal**: cambian el correo y el nombre del evento en el aviso.
  - En el pie hay un link a lakomu.org (`komu.web`).
  - Logos: Pablo (`public/assets/img/logo-pablo.webp`) y el emblema de La Komu (`logo-komu.png`, sin fondo) ya están.
  - La foto de Rodrigo es la del escenario del retiro, solo él con los brazos abiertos frente al cartel «libertad financiera» (`public/assets/img/rodrigo-libertad.webp`). En computadora va recortada en vertical; en celular se ve completa y a todo el ancho.
- **Ronda 3 (8-dic):**
  - Ya no se pueden saltar preguntas. Si alguien toca «seguir» sin elegir, le sale «elige una opción para seguir». Solo la pregunta abierta del final es opcional.
  - Ayuda del WhatsApp: «solo para unirte al grupo privado del bootcamp».
  - Se quitaron estas opciones:
    - «otra cosa» en a qué te dedicas; queda «ahora mismo no estoy trabajando».
    - «prefiero no decirlo».
    - «no estoy seguro».
  - Ahorro al mes: menos de S/ 300 · 300 a 800 · 800 a 2.000 · más de 2.000.
  - Se agregó «sí, en mi propio proyecto» a «¿ya invertiste alguna vez?».
  - Cambiaron dos preguntas: «¿quieres empezar ya?» y «¿qué te gustaría lograr en los próximos 3 meses?».
  - **Cuándo se registra:** el registro se manda al pasar al último paso, para que «¡felicitaciones, ya estás registrado!» sea verdad. El último paso manda de nuevo la respuesta abierta y la casilla, y eso actualiza el mismo contacto en Brevo. Si la persona cierra la ventana en ese paso, igual la llevamos a gracias.
  - La casilla «confirmo que tengo 18 años» y la línea «tus datos los trata KOMU AI según el aviso de privacidad» pasaron al paso del correo y WhatsApp. Esto es porque el registro ahora sale antes del último paso.
  - Casilla de novedades: el texto es «quiero recibir novedades y ofertas de La Komu y Pablo», con el aviso debajo de un «leer más». La versión de la casilla pasa a v2.
  - **Avisar a Legal:**
    - La casilla ya no dice «por correo y WhatsApp»; eso queda solo en el aviso.
    - El aviso ahora va plegado.
    - Cambió el correo de contacto.
    - La casilla de 18 años se movió de paso.
  - El botón final dice «empieza mi camino».
  - Página de gracias:
    - Rediseñada con «¡felicitaciones, nombre!» y la misma imagen del último paso.
    - El grupo de WhatsApp va primero, con un temporizador de 10 segundos que lleva solo al grupo. Se puede parar con «espera, primero quiero ver lo demás», y entonces sale un check.
    - Debajo van las 3 noches, el calendario y compartir.
  - **Grupos:** los 6 links van en la variable de entorno `WHATSAPP_GRUPOS`, separados por coma. No van en el repo porque es público. El servidor reparte a la gente entre los 6 por turno, así se llenan parejo. **Falta que Rodrigo diga si cada kasa tiene que recibir gente distinta** (por ejemplo, según a qué se dedica); hoy no se reparte por kasa.
  - Lo que Rodrigo dejó para confirmar: «ahora mismo no estoy trabajando» se queda, el nombre sigue como «bootcamp» con c y el botón dice «empieza mi camino».
- **Ronda 2 con el ajuste de la ronda 4 (9-dic):**
  - «cupos limitados» va debajo de los dos contadores, sin número (`sala.cuposTexto`). Es cierto porque la sala de Zoom tiene tope; la pregunta frecuente sigue diciendo que, si se llena, se ve por YouTube.
  - Ronda 4: «sobre La Komu» (emblema, qué es y fotos de eventos) y la membresía («lo que encuentras») pasan a la página oficial de La Komu. Acá quedan apagadas con `mostrar: false` (`komu.galeria`, `komu.mostrarQueEs`, `membresia`), por si vuelven.
  - El bloque de la comunidad queda así: Rodrigo y, debajo, los links de Instagram. **Faltan las cuentas** (`komu.instagram.cuentas`); sin ellas el bloque no sale en producción.
  - «Tu foto pasa a ser la foto 2»: con la ronda 4, Rodrigo queda primero en el bloque porque «sobre La Komu» salió. **Si «foto 2» era otra foto de Rodrigo, falta mandarla.**
  - Último llamado: titular propio, «tu camino al millón empieza el martes 15». **Lo tiene que aprobar Rodrigo** (`registroFinal.aprobado`; sin eso, producción no arranca).
  - Formulario:
    - El correo y el WhatsApp van en pasos separados. La casilla de 18 años y la línea del aviso van en el paso del WhatsApp.
    - Nuevo paso obligatorio «¿a qué kasa quieres entrar?», justo antes del final. Va a Brevo como `KASA` y decide el grupo: los 2 primeros links de `WHATSAPP_GRUPOS` son de la kasa 1, los 2 siguientes de la kasa 2 y los 2 últimos de la kasa 3. Dentro de cada kasa se reparte por turno. **Faltan los nombres reales de las 3 kasas** (`formulario.kasa.opciones`; sin `aprobado`, producción no arranca).
    - El contador ya no cambia el total: cuenta el camino más largo (12). Si a alguien le toca una rama más corta, se salta un número.
    - Al tocar una opción, la siguiente pregunta aparece a los 0,75 s (antes 0,26 s), con una entrada un poco más lenta.
  - Ronda 3: «solo mayores de 18» se queda; volvió al pie del formulario y al pie de página.
- **Solo bootcamp (9-dic):** el jefe pidió que esta landing sea solo del bootcamp. Se apagó el bloque de Instagram (`komu.instagram.mostrar: false`) y el menú dice «con Rodrigo» en vez de «la comunidad». Queda: portada, qué te llevas (las 3 noches), Rodrigo, fecha, preguntas y registro. La comunidad, la membresía, los eventos y el Instagram van en otra landing de La Komu, con las secciones homepage, la comunidad, la membresía y los eventos.
- **Reunión con Rodrigo (9-dic, noche):**
  - **El dolor antes de las 3 noches:** nueva sección después de la portada, armada como un pitch:
    1. «¿llegas a fin de mes sin saber a dónde se fue tu plata?» y 3 situaciones.
    2. «y no es que no lo hayas intentado», con el excel abandonado, el negocio que no llevó a nada y los miles de soles en algo que nadie explicó.
    3. «si sigues igual, el próximo diciembre te vas a estar haciendo la misma pregunta».
    4. El paso a las 3 noches.
    
    Cada noche abre con «el problema» (`noches[].dolor`). **Los textos son míos: Rodrigo los aprueba** (`dolor.aprobado`; sin eso, producción no arranca).
  - **La kasa ya no se elige: la asigna «el algoritmo».**
    - Al terminar la última pregunta sale Pablo «analizando tus respuestas» con 3 checks durante 3,6 s. Mientras tanto se manda el registro.
    - Después viene «¡felicitaciones, ya estás registrado! un paso más», con el botón «descubre tu kasa».
    - En la página de gracias aparece la kasa, su noche y el grupo de WhatsApp de esa kasa.
    - Las reglas de puntos están en `formulario.kasa.reglas` y se cambian sin tocar código.
    - **Falta confirmar los nombres** (puse Ahorrador → noche 1, Emprendedor → noche 2, Inversionista → noche 3; la segunda se escuchó como «laborador») y la insignia de cada kasa.
  - **Carrito abandonado:**
    - Apenas la persona deja nombre, correo y WhatsApp, se guarda en Brevo con `REGISTRO_COMPLETO = no`, en la lista `BREVO_LIST_ID_INCOMPLETOS`.
    - Si termina, pasa a `REGISTRO_COMPLETO = sí` y entra a la lista del bootcamp. Así se puede armar el correo de «te falta un paso».
    - **Avisar a Legal:** ahora se guardan datos antes de terminar el registro, aunque el aviso y la casilla de 18 años ya están en ese paso.
    - **Ojo:** si alguien ya registrado vuelve a empezar el formulario, queda otra vez como incompleto hasta que termine.
  - **Barra de progreso:** avanza rápido al principio (las 3 primeras preguntas llenan casi la mitad) y más lento después. Al final tiene una moneda que se prende en el último paso.
  - Se mantienen las preguntas, porque se decidió filtrar.
  - La foto del jardín (evento de noche) quedó solo en la compu (`pendientes/fotos/`), fuera de GitHub, hasta tener el permiso del otro expositor que sale en el escenario.
- **Reunión 9-dic, 2ª parte (después de ver la landing):**
  - **Después de Pablo no se dice la kasa.**
    1. Sale «¡felicitaciones, ya estás registrado! Pablo ya eligió tu kasa», con el video horizontal (16:9) de Rodrigo y el botón «descubre tu kasa».
    2. En la página de gracias hay una animación («Pablo está abriendo tu kasa…» y luego «eres de la Kasa del …»), con su dibujo, su noche y el mensaje de su grupo.
    3. Recién ahí corre el contador, ahora de **5 s**, al grupo de esa kasa.
    
    **Falta el video de Rodrigo** (~1 min, horizontal 16:9). Va en `public/assets/video/` y su ruta en `formulario.kasa.elegida.video`. Mientras no esté, en producción no sale nada en su lugar.
  - **El dolor más gráfico:**
    - Tiene dibujitos propios: billetera, tienda y gráfico, también en el problema de cada noche.
    - Tiene dos ángulos, el de «no sé a dónde se fue mi plata» y el de «no sé dónde invertirla», porque Rodrigo dijo que al que sí le sobra no le habla.
    - El título nuevo es «¿llegas a fin de mes sin saber a dónde se fue tu plata… o sin saber dónde invertirla?». **Rodrigo lo aprueba.**
  - **«que todo sea verde en vez de azul»:** no queda claro a qué parte se refería. No lo cambié hasta saberlo.
  - **Lo que no es de la landing** (para Hugo o Darío):
    - El WhatsApp automático de confirmación al registrarse necesita un proveedor de WhatsApp, así que **antes hay que avisarle a Legal**.
    - Los mensajes por kasa antes, durante y después del bootcamp.
    - Ver en el admin en qué pregunta se cae la gente.
