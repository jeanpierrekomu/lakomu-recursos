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
| 7 | ¿Qué fotos tienen permiso? | Ninguna sale. La sección de Rodrigo y La Komu va solo con texto; testimonios ocultos | `komu.fotosPublicas`, `komu.fotos` |
| 8 | ¿Formulario nativo de Brevo o propio? | **Propio que escribe a Brevo por API.** El nativo no garantiza guardar los UTM ni la regla de `MARKETING_OK`, y no aguanta reintentos en picos | — |

## Otras cosas que necesitan un sí
- **Duración de cada noche:** puse 90 minutos para el calendario (`duracionMin`).
- **Línea de Rodrigo:** «soy Rodrigo y fundé La Komu. en estas 3 noches te cuento, con papel y lápiz, lo que haría si hoy empezara desde cero con mi plata». La escribí yo; Rodrigo la aprueba o la cambia (`komu.rodrigo`).
- **Aviso de privacidad v2:** va a Legal con `docs/LEGAL_cambios_aviso_v2.md`. Sin su ok, producción no arranca.
- **El MVP iba el sábado 5 y hoy es domingo 6:** lo que bloquea es el link del grupo, el dominio, la llave de Brevo y el ok de Legal. Lo demás está listo.
- **Sin «portadas» de la membresía:** la propuesta A traía la rejilla de 16 portadas, pero su copy no está aprobado y pesa ~3 MB. La dejé fuera del MVP; el brief no la pide.
