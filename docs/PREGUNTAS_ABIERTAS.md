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
- **Línea vacía en «Habilidades»:** esa portada no tenía texto en la propuesta; falta uno (`membresia.portadas`).
