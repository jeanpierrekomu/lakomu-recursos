# lakomu-recursos · landing del webinar Camino al Millón

Landing de registro al webinar gratis **Camino al Millón**: martes 15, miércoles 16 y jueves 17 de diciembre de 2026, 20:00 hora Lima, en Zoom (respaldo YouTube). Un solo trabajo: que la gente se registre.

Base de diseño: propuesta A «el club». Fuentes: brief del 4-dic (manda), guía del 3-dic y paquete de registro v1.6 de Legal.

## Cómo correrla

```bash
npm start            # http://localhost:3000 (modo prueba: no manda nada a Brevo, guarda en ./data)
npm test             # 13 pruebas: FUENTE, validación, Brevo simulado, cola, páginas, producción
npm run check        # lo que falta decidir y configurar antes de publicar
```

No tiene dependencias npm. Node 20 o más.

Para ver los estados de la cuenta regresiva: `/?ahora=2026-12-16T01:30:00Z` (en vivo, noche 1) o `/?ahora=2026-12-18T03:00:00Z` (ya pasó). Para probar la fuente: `/?utm_source=manychat&utm_content=kw-webinar-ram`.

## Qué hay

| Ruta | Qué es |
|---|---|
| `/` | La landing: portada con cuenta regresiva, qué te llevas (3 noches), La Komu (galería de fotos + ¿quién es Rodrigo? / ¿qué es La Komu?), la membresía (16 portadas con filtros y detalle), así se ve una semana, fecha, preguntas, registro, pie legal |
| `/gracias/` | Grupo de WhatsApp (botón grande) → calendario (Google y .ics con las 3 noches y aviso 30 min antes) → compartir por WhatsApp con UTM |
| `/privacidad/` | Aviso de privacidad v2, **borrador para Legal** (sale con aviso rojo hasta `PRIVACIDAD_APROBADA=1`) |
| `/calendario.ics` | Las 3 noches en un evento con repetición diaria |
| `POST /api/registro` | Recibe el formulario (JSON o formulario normal sin JavaScript) |
| `/healthz` | Estado: registros en cola, fallidos, enviados |
| `/api/admin/respuestas.csv` | Respuestas a «qué esperas obtener», sin nombre ni correo. Con `Authorization: Bearer $ADMIN_TOKEN` |

## Cómo está armada

```
config/evento.json     todo el contenido que puede cambiar (hora, temas, cupo, textos legales, pendientes)
src/styles/tokens.css  colores, letras y medidas del sistema A → se lleva tal cual a la web completa
src/styles/landing.css componentes (botones, barra, secciones, formulario, gracias)
src/pages/*.html       plantillas: {{x}}, {{{x}}} sin escapar, {{#if x}}, {{@/ruta}} con versión
public/                fuentes (woff2 recortadas), imágenes (webp 640/1024/1536, OG 1200×630), JS
server/                servidor sin dependencias: páginas en memoria con brotli/gzip, API, cola, Brevo
scripts/               check, brevo-setup (crea lista y atributos; simula por defecto), generar_og.py
test/                  node:test
docs/                  despliegue, prueba final, UTM, Legal, preguntas abiertas, Figma, PR
```

**Por qué una cola en disco.** El registro se escribe primero en `DATA_DIR/cola/` (escritura atómica) y se le responde «listo» a la persona; un proceso aparte lo manda a Brevo con 4 envíos a la vez, respetando los 429 y reintentando si Brevo se cae. Si llegan 3.000 registros en un minuto cuando arranca un anuncio o el 15 a las 20:00, nadie ve un error y no se pierde ninguno. Cuando Brevo confirma, el archivo se borra.

**Por qué las páginas en memoria.** Se arman una vez al arrancar desde la config y se sirven comprimidas con ETag y caché. El HTML de la landing pesa unos 8 KB con brotli, con el CSS adentro. Si se pone Cloudflare delante, el HTML se cachea 60 s y los archivos con `?v=` un año.

**Reglas de Legal que el código cumple solas.**
- `MARKETING_OK` solo se manda a Brevo cuando la persona marca la casilla: nunca pasa de sí a no.
- La respuesta abierta no va al contacto: se guarda aparte, sin nombre ni correo, y se borra sola el 16-ene-2027 (`borradoDatos`).
- Sin la casilla de 18 no se registra (también en el servidor).
- Sin píxeles, sin Google Fonts, sin nada de terceros en la página: ningún proveedor nuevo toca datos.
- `MODO=produccion` no arranca si falta una variable, si el aviso no está aprobado o si queda una marca `[PENDIENTE…]` visible.

## Para la web completa de Rayyan

Ver `docs/INTEGRACION_WEB_COMPLETA.md`. En corto: `tokens.css` + `landing.css` son el sistema de diseño; cada sección es HTML plano que pasa a componente sin cambios; `server/validar.mjs`, `fuente.mjs`, `brevo.mjs` y `cola.mjs` no dependen del servidor y se importan desde una ruta de API de cualquier framework.
