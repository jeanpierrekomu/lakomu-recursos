# Landing Camino al Millón · especificación para armar en Figma

Base: propuesta A «el club». Este documento describe exactamente lo que está construido en código (`src/`), para que el archivo de Figma y la web coincidan. Medidas en px.

> **6-dic:** el diseño que salió de Figma («Bootstrap Import Setup») ya está unido al código. Agregó la cuenta regresiva en la portada, la galería de La Komu, la membresía (16 portadas) y «así se ve una semana»; sus estilos están al final de `src/styles/landing.css` y su contenido en `config/evento.json`.

---

## 1. Archivo y páginas de Figma

```
📄 00 · Fundamentos     (colores, tipografía, espaciado, grilla)
📄 01 · Componentes     (botones, campos, casillas, acordeón, barra, cuenta regresiva)
📄 02 · Celular 390     (landing completa + gracias + estados del formulario)
📄 03 · Escritorio 1440 (landing completa + gracias)
📄 04 · Compartir       (imagen Open Graph 1200 × 630)
```

Frames: **Celular 390 × alto libre** (diseñar primero acá; revisar también a 360) y **Escritorio 1440 × alto libre**.

---

## 2. Fundamentos

### 2.1 Colores (crear como Variables → colección «komu»)

| Variable | Hex | Uso |
|---|---|---|
| `noche` | `#101130` | Fondo oscuro, tarjeta del formulario, texto sobre beige |
| `noche-2` | `#191A3E` | Fondo detrás de imágenes |
| `beige` | `#F5E6C8` | Fondo claro |
| `crema` | `#FFF7E6` | Texto principal sobre noche; hover de botones |
| `oro` | `#FBA920` | **Solo** botones primarios, «+», punto de la etiqueta, números de estado |
| `lavanda` | `#B9BBDD` | Texto secundario sobre noche |
| `linea-oscura` | `#FFF7E6` al 20 % | Líneas de 1 px sobre noche |
| `linea-clara` | `#101130` al 20 % | Líneas de 1 px sobre beige |
| `error` | `#FFAE9E` | Errores sobre noche |
| `hero-degradado` | `#0A0C33` 0 % → `#0F134C` 38 % → `#121760` 62 % → `#0E1145` 100 % (vertical) | Fondo de la portada |

Contrastes medidos: crema/noche 17,2 · lavanda/noche 9,8 · noche/beige 14,9 · noche/oro 9,4.

### 2.2 Tipografía (crear como Text Styles)

Fuentes: **Special Elite** (titulares) y **Outfit** variable (todo lo demás). Las dos están en Google Fonts para instalar en Figma.

| Estilo | Fuente | Escritorio | Celular | Interlineado | Espaciado |
|---|---|---|---|---|---|
| `H1 portada` | Special Elite 400 | 60 | 30 | 112 % | −1 % |
| `H2 sección` | Special Elite 400 | 48 | 32 | 112 % | −1 % |
| `H2 registro` | Special Elite 400 | 40 | 28 | 112 % | −1 % |
| `Hora gigante` | Special Elite 400 | 148 | 64 | 100 % | −2 % |
| `Cuenta número` | Special Elite 400 | 56 | 36 | 100 % | 0, números tabulares |
| `H3` | Special Elite 400 | 26 | 24 | 112 % | 0 |
| `Marca` | Special Elite 400 | 24 | 20 | 100 % | +16 % · «LA KOMU» en mayúsculas |
| `Bajada` | Outfit 300 | 21 | 18 | 150 % | 0 |
| `Cuerpo` | Outfit 300 | 18 | 16 | 160 % | 0 |
| `Fila lista` | Outfit 300 | 19 | 17 | 145 % | 0 |
| `Pregunta` | Outfit 400 | 19 | 17 | 135 % | 0 |
| `Botón` | Outfit 500 | 15 | 15 | 110 % | +5 % |
| `Botón grande` | Outfit 500 | 17 | 17 | 110 % | +5 % |
| `Etiqueta (ceja)` | Outfit 500 | 12 | 11 | 140 % | +22 % · MAYÚSCULAS |
| `Label campo` | Outfit 400 | 15 | 15 | 140 % | 0 |
| `Input` | Outfit 300 | 18 | 18 | 130 % | 0 |
| `Ayuda / legal` | Outfit 400 | 13 | 13 | 155 % | 0 |

Todo el texto en **minúsculas** salvo nombres propios (Rodrigo, La Komu, Zoom, Lima) y la marca. Sin emojis.

### 2.3 Espaciado y grilla

- Contenedor: **1160** de ancho máximo, centrado (escritorio). Celular: márgenes de **16**.
- Aire vertical por sección: **136** arriba y abajo en escritorio, **84** en celular.
- Barra superior: alto **72** escritorio / **60** celular.
- Cabeceras de sección: 2 columnas, proporción **1 : 1,5**, separación **72** (celular: 1 columna, separación 20).
- Radio: **2** en botones, casillas y campos. Nada más redondeado (salvo el punto dorado).
- Líneas: siempre **1 px**. Sin sombras, sin cajas con fondo.
- Auto Layout en todo: los gaps de arriba son los valores del Auto Layout.

---

## 3. Componentes (página 01)

Crear cada uno como Component con Variants.

### Botón
| Variant | Fondo | Texto | Borde | Padding | Alto mín. |
|---|---|---|---|---|---|
| `primario` | oro | noche | — | 17 × 30 | 52 |
| `primario/hover` | crema | noche | sombra dura 4,4 en noche + 4,4 en oro (efecto retro desplazado) | 17 × 30 | 52 |
| `primario/grande` (ancho 100 %) | oro | noche | — | 22 × 32 | 60 |
| `contorno` | transparente | hereda | 1 px adentro, color del texto | 17 × 30 | 52 |
| `chico` | igual que primario o contorno | — | — | 12 × 18, texto 13 | 44 |
| `deshabilitado` | oro al 50 % | noche | — | — | — |
| `cargando` | oro | «registrando…» | — | — | — |

### Enlace subrayado
Outfit 400 15, línea inferior 1 px en el color del texto, 5 de separación. Hover: línea en oro.

### Etiqueta (ceja)
Texto `Etiqueta`. Variant `con punto`: círculo oro de 6 × 6 a la izquierda, gap 12 (solo en la portada de escritorio).

### Campo de texto
- Label arriba (`Label campo`, crema), gap 8.
- Input sin caja: solo línea inferior 1 px `linea-oscura`; padding 10 arriba, 12 abajo; placeholder en lavanda al 62 %.
- Ayuda debajo (`Ayuda`, lavanda), gap 8.
- Variants: `vacío` · `foco` (línea oro + segunda línea oro de 1 px debajo) · `con error` (línea `error` + texto de error 14 en `error` debajo) · `lleno`.

### Teléfono
Fila con 2 campos: selector de país **112** de ancho («+51 Perú» con flecha ▾ lavanda) + número; gap 16.

### Selector (ocupación)
Igual que campo de texto con flecha a la derecha. Opciones: trabajo en una empresa · trabajo por mi cuenta · tengo mi negocio · estudio · estudio y trabajo · ahora mismo no estoy trabajando · otra cosa.

### Área de texto («qué esperas obtener»)
Caja con borde 1 px `linea-oscura` (la única caja del formulario), padding 12 × 14, alto 88. Debajo, en una fila: ayuda a la izquierda y contador «0 / 280» a la derecha.

### Casilla
Cuadro 22 × 22, borde 1 px lavanda, radio 2; marcada: relleno oro con check noche. Texto a la derecha (15, interlineado 150 %), gap 14. Variants: `vacía` · `marcada` · `con error`.

### Fila de acordeón (preguntas)
Línea superior 1 px; padding 26 vertical; pregunta a la izquierda, «+» oro de 18 × 18 (dos líneas de 1 px) a la derecha. Variant `abierta`: el «+» pasa a «−» y aparece la respuesta en lavanda, 17, padding inferior 28.

### Fila de noche
Línea superior 1 px `linea-clara`; padding 26 vertical; 2 columnas (150 | resto), gap 16. Izquierda: «NOCHE 1» (Outfit 500 12, +18 %, 70 % opacidad) sobre «martes 15» (Special Elite 15). Derecha: tema (`Fila lista`). Celular: 1 columna, gap 4.

### Cuenta regresiva
4 celdas iguales con líneas de 1 px arriba, abajo y entre celdas; ancho total 720. Cada celda: número (`Cuenta número`, crema) + etiqueta «DÍAS / HORAS / MINUTOS / SEGUNDOS» (Outfit 500 11, +22 %, lavanda), gap 12, padding 28 / 24. Variants de estado: `antes` · `en vivo` (sin celdas; texto «en vivo ahora · noche 1» con «en vivo ahora» en oro) · `entre noches` («la noche 1 ya pasó · todavía llegas a las siguientes») · `terminó`.

### Barra superior
- Escritorio: 3 columnas: enlaces a la izquierda (el webinar · la komu · preguntas, Outfit 14 lavanda, gap 32), «LA KOMU» al centro, botón `contorno chico` «regístrame gratis» a la derecha. Transparente sobre la portada; variant `sólida` (al bajar): noche al 95 % + línea inferior 1 px.
- Celular: marca a la izquierda, botón a la derecha.

### Barra fija del celular
Abajo de la pantalla, noche al 97 % con línea superior 1 px, padding 12 × 16. Izquierda: «webinar gratis / 15, 16 y 17 de diciembre · 8:00 p. m. Lima» (12, lavanda). Derecha: botón primario 14. Se ve solo cuando no se ve la portada ni el registro.

---

## 4. Pantallas (páginas 02 y 03), de arriba hacia abajo

Las secciones alternan **noche → beige → noche → beige → noche → beige**.

### 4.1 Portada · noche (degradado `hero-degradado`)
- Texto centrado, arriba: padding superior = barra + 80 (celular: barra + 40).
- Etiqueta con punto: «WEBINAR GRATIS Y EN VIVO · 3 NOCHES CON RODRIGO» (crema).
- H1 (máx. 22 caracteres de ancho por línea): «¿y si empiezas tu camino al millón antes de que termine el 2026?», gap 26.
- Línea de fecha (18 / 16, lavanda): «**martes 15, miércoles 16 y jueves 17 de diciembre** · 8:00 p. m. (hora Lima)» (la parte en negrita, en crema), gap 18.
- Botones (gap 28, gap superior 30): primario «regístrame gratis» + enlace «qué te llevas». Celular: en columna, botón de ancho completo (máx. 360).
- Mini cuenta: «empieza en **9 d 07 h 56 min**» (14 lavanda, números en Special Elite 16 crema), gap 22.
- Ilustración: `hero-1536.webp` (pixel art del pueblo de noche). Escritorio: 1024 de ancho, centrada, sube 200 por debajo del texto, bordes fundidos con degradado (arriba 16 %, abajo 10 %, lados 12 %). Celular: ancho completo, 440 de alto, recortada desde abajo, borde superior fundido.

### 4.2 Qué te llevas · beige
- Cabecera 2 columnas. Izquierda: etiqueta «EL WEBINAR» + H2 «qué te llevas».
- Derecha: bajada «3 noches en vivo conmigo, con papel y lápiz, para que sepas por dónde empezar con tu plata aunque hoy sientas que no te alcanza».
- 3 filas de noche (gap superior 44):
  1. martes 15 · por dónde empezar si nunca has invertido, con un experimento que hacemos juntos en vivo
  2. miércoles 16 · las 4 cosas que conviene tener listas antes de invertir tu primer sol (y cuántas ya tienes)
  3. jueves 17 · cómo seguir después del webinar, y algo nuevo que venimos armando en La Komu *(por confirmar)*
- Datos en fila (14, +6 %, separados por puntos de 4 × 4): gratis · en vivo por Zoom · con Rodrigo · solo mayores de 18.

### 4.3 Fecha y cuenta regresiva · noche, todo centrado
- Etiqueta «MARTES 15, MIÉRCOLES 16 Y JUEVES 17 DE DICIEMBRE».
- «8:00 p. m.» en `Hora gigante`, gap 22.
- «hora Lima · las 3 noches» (17, lavanda).
- (Solo si la persona está en otra zona) «en tu hora (Mexico City): 7:00 p. m.» (15, lavanda).
- Cuenta regresiva, gap superior 56.
- Texto (17, lavanda), gap 40: «el link de cada noche te llega al grupo de WhatsApp y a tu correo / la sala es Zoom; si se llena, lo ves en vivo por YouTube».
- Botón primario «regístrame gratis», gap 22.

### 4.4 Rodrigo y La Komu · beige
- 2 columnas (1 : 1,5). Izquierda: etiqueta «QUIÉN TE LO CUENTA» + H2 «Rodrigo y La Komu».
- Derecha, 2 bloques separados por línea de 1 px (gap 40 / 36):
  - H3 «¿quién es Rodrigo?» + «soy Rodrigo y fundé La Komu. en estas 3 noches te cuento, con papel y lápiz, lo que haría si hoy empezara desde cero con mi plata» *(por aprobar)*.
  - H3 «¿qué es La Komu?» + «una comunidad de jóvenes ambiciosos que están construyendo su carrera, su negocio o su patrimonio. nos juntamos en vivo cada semana, nos vemos en persona y nos ayudamos entre nosotros».
- Espacio reservado (oculto hasta tener permisos): fila de fotos reales del mismo tamaño, gap 28, pie de 13 debajo; y bloque de testimonios.

### 4.5 Preguntas · noche
- 2 columnas (1 : 1,6, gap 80). Izquierda: etiqueta «PREGUNTAS» + H2 «antes de registrarte».
- Derecha: 6 filas de acordeón (la última con línea inferior):
  1. ¿es gratis? → sí. las 3 noches son gratis y en vivo. solo te pedimos tus datos para mandarte el link y los avisos
  2. ¿cómo entro? → te registras acá y entras al grupo de WhatsApp del webinar. por ahí, y por correo, te llega el link de Zoom de cada noche. si la sala se llena, lo ves en vivo por YouTube
  3. ¿queda grabado? → sí. si no llegas a alguna noche, después del webinar te mandamos la repetición por correo
  4. ¿necesito saber de finanzas? → no. está pensado para que sepas por dónde empezar con tu plata aunque nunca hayas invertido y aunque hoy sientas que no te alcanza
  5. ¿para qué me piden el WhatsApp? → para el grupo de WhatsApp del webinar: por ahí salen los avisos y el link de cada noche. solo lo usamos para este webinar, salvo que marques la casilla de novedades
  6. ¿puedo registrarme si soy menor de edad? → no. este webinar es solo para mayores de 18

### 4.6 Registro · fondo beige con tarjeta noche
- Tarjeta noche, padding 88 × 80, 2 columnas (1 : 1,05, gap 80). Celular: 1 columna, padding 52 × 20, a sangre (sin margen lateral).
- Izquierda: etiqueta lavanda «WEBINAR GRATIS Y EN VIVO» + H2 registro (repite el titular) + bajada (18, crema 88 %): «martes 15, miércoles 16 y jueves 17 de diciembre · 8:00 p. m. (hora Lima) · en vivo con Rodrigo · trae papel y lápiz» + mini cuenta con línea superior 1 px (gap 34).
- Derecha, el formulario (gap entre campos 40):
  1. ¿cómo te llamas? · placeholder «tu nombre» · ayuda «tu nombre, como quieres que te diga»
  2. tu correo · «nombre@correo.com» · «acá te llega la confirmación y el link»
  3. tu WhatsApp · teléfono +51 Perú / «999 999 999» · «solo para el grupo y los avisos de este webinar»
  4. ¿a qué te dedicas? · «elige una opción»
  5. ¿qué esperas obtener de este webinar? (opcional) · área de texto · «opcional · no pongas montos ni datos de tus cuentas, con una idea basta» · «0 / 280»
  6. Casilla: confirmo que tengo 18 años o más
  7. Casilla (vacía): quiero recibir novedades y ofertas de La Komu y Pablo por correo y WhatsApp · «opcional»
  8. Aviso corto (13, lavanda, interlineado 160 %): texto completo en `config/evento.json → formulario.avisoCorto`, termina en «Detalle en el aviso de privacidad.» (enlace subrayado)
  9. Botón primario grande, ancho completo: «regístrame gratis»
  10. Pie (13, lavanda): «organiza KOMU AI E.I.R.L. · RUC 20616368185 · solo mayores de 18 · dudas a rodrigo@usapablo.com»
- Estados a dibujar: vacío · con errores (caja de resumen arriba: borde 1 px `error`, «revisa 2 datos antes de seguir») · enviando («registrando…»).

### 4.7 Pie · noche
Línea superior 1 px, padding 72 / 44. Izquierda: «LA KOMU» + «la comunidad de futuros millonarios del Perú» (15, lavanda). Derecha: enlaces en fila (gap 24): qué te llevas · preguntas · aviso de privacidad · rodrigo@usapablo.com. Abajo, con línea de 1 px: «organiza KOMU AI E.I.R.L. · RUC 20616368185 · solo mayores de 18 · dudas a rodrigo@usapablo.com» (13).

### 4.8 Página de gracias · noche, columna de 640 centrada
Orden de importancia (no cambiar):
1. H1 «listo, {nombre}» (52 / 34) + «nos vemos el martes 15 a las 8:00 p. m. (hora Lima), y las 3 noches: 15, 16 y 17 de diciembre» (19, lavanda).
2. **Botón primario grande** «únete al grupo de WhatsApp del webinar» (ancho completo) + «por ahí salen los avisos y el link de Zoom de cada noche. sin el grupo te puedes perder el link» (15, lavanda).
3. Línea 1 px · etiqueta «AGRÉGALO A TU CALENDARIO» + «son 3 noches seguidas, mejor déjalas anotadas de una vez (te avisa 30 minutos antes)» + botones chicos: primario «Google Calendar» y contorno «Apple / Outlook (.ics)».
4. Línea 1 px · etiqueta «COMPÁRTELO» + «¿conoces a alguien que siempre dice «en enero empiezo»? pásale el link, es gratis» + botón contorno chico «mandárselo por WhatsApp».
5. Línea 1 px · «te acabo de mandar un correo con todo…» (15, lavanda) + pie legal.

---

## 5. Imagen para compartir (página 04)
Frame 1200 × 630. Fondo: la ilustración recortada desde abajo, con degradado noche 96 % sólido hasta y = 250 que se desvanece hasta y = 420. Centrado:
- «WEBINAR GRATIS Y EN VIVO · 3 NOCHES» Outfit 400 28, lavanda, y = 56
- «Camino al Millón» Special Elite 80, crema, y = 106
- «15, 16 y 17 de diciembre · 8:00 p. m. hora Lima» Outfit 500 32, oro, y = 210

Exportar JPG calidad 84 → `public/assets/img/og-1200x630.jpg` (o generarla con `scripts/generar_og.py`).

---

## 6. Reglas que no se rompen en el diseño
- Una sola idea y un solo botón principal por pantalla.
- El dorado solo en botones, «+», punto de la etiqueta y números.
- Sin precio, sin oferta, sin «últimos lugares», sin urgencia inventada.
- Personas solo en fotos reales con permiso escrito. Nada generado con IA.
- El pixel art es el escenario, nunca la interfaz: sin letra pixel ni marcos pixelados.
- Pablo (el personaje) nunca en la pose 3D saludando visto desde arriba.
- El botón de enviar nunca queda tapado por el teclado del celular: dejar 140 de aire bajo el último campo.

## 7. Referencias por sección (patrón, nunca marca ni imagen)
Barra: Aman · Soho House — Portada: Rolex · Stardew Valley — Cabeceras: Linear — Filas con línea: Notion (precios) — Fecha gigante: Apple Events — Registro en tarjeta oscura: Soho House («Ready to apply?») — Pie: Notion — Barra fija en celular: Apple. Detalle en `REFERENCIAS_UI.md`.
