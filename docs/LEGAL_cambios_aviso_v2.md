# Para Legal · cambios al aviso de privacidad del webinar (v2, borrador del 6-dic-2026)

El aviso aprobado el 28-nov (paquete v1.6) hablaba del webinar de una hora del jueves 10-dic. Cambió el evento y la página. Nada de esto se publica sin su ok.

## Qué cambió en el evento
| Antes (28-nov) | Ahora |
|---|---|
| «Empieza tu camino al millón», jueves 10-dic, 1 hora | «Camino al Millón», 15, 16 y 17 de diciembre, 20:00 Lima, 3 noches |
| Meet o YouTube | Zoom (1.000 lugares), con YouTube de respaldo |
| Link por correo | Grupo de WhatsApp del webinar: por ahí salen los avisos y el link |
| WhatsApp opcional | WhatsApp obligatorio (por confirmar con Rodrigo) |
| Pregunta abierta en la página de gracias | Pregunta «¿qué esperas obtener de este webinar?» en el formulario (opcional, 280 caracteres) |
| Solo registro | El mismo registro sirve de lista de espera para cuando abra La Komu |
| Borrado 9-ene-2027 | Borrado 16-ene-2027 (30 días después del jueves 17) |

## Aviso corto propuesto (va en el formulario, antes del botón)
> Tus datos (nombre, correo, WhatsApp, a qué te dedicas y, si la contestas, tu respuesta a «qué esperas obtener») los trata KOMU AI E.I.R.L., RUC 20616368185, para registrarte en el webinar «Camino al Millón» del 15, 16 y 17 de diciembre de 2026, mandarte la confirmación, el link, los recordatorios y la repetición, invitarte al grupo de WhatsApp del webinar, preparar las clases y atenderte. Los procesan Brevo (Francia), Google (Estados Unidos), Zoom (Estados Unidos), Meta por el grupo de WhatsApp (Estados Unidos) y Hostinger, que aloja esta página; eso implica enviarlos fuera del Perú. Si no marcas la casilla de novedades, los borramos 30 días después del webinar. Solo si la marcas los usamos también para escribirte sobre La Komu y Pablo, incluido avisarte cuando abramos La Komu, y puedes darte de baja cuando quieras. Para pedir acceso, corrección o eliminación, escribe a rodrigo@usapablo.com. Detalle en el aviso de privacidad.

Está en `config/evento.json → formulario.avisoCorto`: si Legal lo corrige, se cambia ahí sin tocar código.

## Preguntas para Legal
1. **Proveedores nuevos:** Zoom, Meta/WhatsApp (grupo), YouTube (Google) y Hostinger (servidor). ¿Alcanza con nombrarlos así? Falta confirmar el país del centro de datos del VPS de Hostinger (Rayyan). Si se pone Cloudflare delante para los picos, es otro proveedor.
2. **Grupo de WhatsApp:** en un grupo los participantes ven el número de los demás. Si es «comunidad» con anuncios, no. ¿Hace falta decirlo en el aviso o elegir comunidad?
3. **Lista de espera:** la puse dentro de la casilla de novedades («incluido avisarte cuando abramos La Komu»), sin tocar el texto de la casilla aprobada. ¿Está bien así o hace falta una casilla aparte?
4. **Pregunta abierta en el formulario:** se guarda separada del contacto, sin nombre ni correo (solo fecha, ocupación y fuente) y se borra sola el 16-ene-2027. El brief pedía usarla para «saber quién es la persona y desde dónde parte»; con la regla del 28-nov (punto 5) no se puede ligar a la persona. ¿Se mantiene la regla?
5. **WhatsApp obligatorio:** ¿hay problema en pedirlo como obligatorio si el registro lleva al grupo?
6. **Aviso completo:** el borrador está en `/privacidad/` (archivo `src/pages/privacidad.html`). Hace falta su versión final o el enlace a la de Legal.

Cuando Legal apruebe: actualizar los textos, subir `formulario.avisoVersion` y poner `PRIVACIDAD_APROBADA=1` en el hosting. Archivar una captura del formulario publicado con su fecha (punto 1 de Legal).
