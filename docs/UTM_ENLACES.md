# Enlaces con UTM · webinar de diciembre

Base: `{SITE_URL}/` · todos con `utm_campaign=webinar_dic_2026` (cambia respecto del paquete v1.6, que decía `webinar_10dic_2026`).

| Canal | FUENTE | Enlace (después del dominio) |
|---|---|---|
| Correo a la lista (Brevo) | correo | `/?utm_source=email&utm_medium=brevo&utm_campaign=webinar_dic_2026&utm_content=inv-lista` |
| ManyChat «WEBINAR», IG de Rodrigo | manychat | `/?utm_source=manychat&utm_medium=dm&utm_campaign=webinar_dic_2026&utm_content=kw-webinar-ram` |
| ManyChat «WEBINAR», IG de La Komu | manychat | `/?utm_source=manychat&utm_medium=dm&utm_campaign=webinar_dic_2026&utm_content=kw-webinar-lakomu` |
| Anuncio, versión 1 | anuncio | `/?utm_source=meta&utm_medium=paid&utm_campaign=webinar_dic_2026&utm_content=ad-v1` |
| Anuncio, versión 2 | anuncio | `/?utm_source=meta&utm_medium=paid&utm_campaign=webinar_dic_2026&utm_content=ad-v2` |
| Darío, WhatsApp uno a uno | dario | `/?utm_source=dario&utm_medium=dm&utm_campaign=webinar_dic_2026&utm_content=dm-dario` |
| Link en bio | organico | `/?utm_source=instagram&utm_medium=organic&utm_campaign=webinar_dic_2026&utm_content=bio` |
| Historias con cuenta regresiva | organico | `/?utm_source=instagram&utm_medium=organic&utm_campaign=webinar_dic_2026&utm_content=historia` |
| Compartido desde la página de gracias | organico | `/?utm_source=referido&utm_medium=whatsapp&utm_campaign=webinar_dic_2026&utm_content=gracias-compartir` (lo arma la página sola) |

Regla de FUENTE (en `server/fuente.mjs`, con pruebas): `utm_content` que empieza con `kw-webinar` → manychat; si no, `utm_source` manychat/email/meta/dario → manychat/correo/anuncio/dario; todo lo demás → organico.

Los UTM se guardan en la sesión del navegador al entrar, así que no se pierden si la persona baja por la página antes de registrarse.
