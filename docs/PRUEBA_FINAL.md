# Prueba final antes de abrir · Rayyan

Las 19 comprobaciones de la guía del 3-dic, con las fechas nuevas (15, 16 y 17 de diciembre) y la página de gracias nueva. Con un correo de prueba que no esté en Brevo y otro que ya exista. Al terminar: borrar los contactos de prueba, anotar fecha, quién probó y capturas.

Antes: `npm test` en verde y `npm run check` sin nada que diga BLOQUEA.

| # | Comprobación | ✓ |
|---|---|---|
| 1 | Abrir el enlace de cada fila de `docs/UTM_ENLACES.md`, en celular (360–390 px) y en computadora | |
| 2 | Se ven: portada, las 3 noches con su tema, fecha y cuenta regresiva, preguntas, formulario con nombre, correo, WhatsApp, ocupación, «qué esperas obtener», casilla de 18, casilla de novedades **sin marcar**, aviso corto y un solo botón | |
| 3 | Sin la casilla de 18 no se registra y sale «este webinar es solo para mayores de 18» | |
| 4 | WhatsApp vacío (si es obligatorio) o mal escrito: avisa. Con `+51 987 654 321`: pasa | |
| 5 | El enlace «aviso de privacidad» abre `/privacidad/` (la versión aprobada por Legal, sin el aviso rojo de borrador) | |
| 6 | Tras enviar, carga `/gracias/` con «listo, {nombre}» | |
| 7 | El botón grande abre el grupo de WhatsApp correcto | |
| 8 | Google Calendar y .ics crean **3 eventos**: martes 15, miércoles 16 y jueves 17 a las 8:00 p. m. Lima, con aviso 30 min antes. Probar también con el celular en otra zona horaria | |
| 9 | Compartir abre WhatsApp con el mensaje y el enlace con `utm_content=gracias-compartir` | |
| 10 | El contacto aparece en la lista con `FUENTE`, los 4 UTM, `OCUPACION`, `MAYOR_18` y la fecha de registro correctos para el enlace usado. Sin UTM: `organico` | |
| 11 | Casilla de novedades sin marcar: `MARKETING_OK` no cambia (vacío o el que ya tenía). Marcada: sí, con `CASILLA_MARKETING_VERSION` | |
| 12 | La respuesta a «qué esperas obtener» **no** aparece en el contacto; sí en `/api/admin/respuestas.csv`, sin nombre ni correo | |
| 13 | La confirmación llega en menos de 2 minutos, a principal, con el nombre, sin corchetes y con links que funcionan (Gmail y Outlook, en celular) | |
| 14 | Una prueba de cada recordatorio a un correo interno | |
| 15 | El correo que ya existía no se duplica y su marketing anterior no cambia si no marcó la casilla | |
| 16 | Un correo dado de baja que se registra sin marcar recibe la confirmación y sigue dado de baja | |
| 17 | Todos los pies llevan «La Komu y Pablo son marcas de KOMU AI E.I.R.L., RUC 20616368185» y una sola dirección de contacto | |
| 18 | Al pegar el link en WhatsApp se ve la imagen, el título y la descripción | |
| 19 | Un correo enviado desde fuera a rodrigo@usapablo.com llega y alguien lo lee | |

Extra de esta versión:
- Lighthouse en celular ≥ 90 en rendimiento y accesibilidad (captura en el PR).
- `/healthz` muestra `cola: 0` después de la prueba y `brevoConfigurado: true`.
- Con `?ahora=2026-12-16T01:30:00Z` se ve «en vivo ahora · noche 1»; con `?ahora=2026-12-17T00:00:00Z`, la cuenta a la noche 2.
- El botón nunca queda tapado por el teclado del celular al escribir en el último campo.
