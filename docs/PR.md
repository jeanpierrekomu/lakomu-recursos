# PR · Landing del webinar Camino al Millón (15–17 dic)

## Qué hace
- Landing de registro (propuesta A «el club»), celular primero: portada con cuenta regresiva y un solo botón, las 3 noches, La Komu (galería + quién es Rodrigo / qué es La Komu), la membresía (16 portadas con filtros y detalle), así se ve una semana, fecha, preguntas, formulario y pie legal.
- Cambios de la revisión con Rodrigo (7-dic):
  - Calendario interactivo de las 3 noches.
  - Las fotos se abren y cuentan qué pasó.
  - Sección de Rodrigo con foto y trayectoria.
  - Membresía con las clases en vivo primero y el resto plegado.
  - Registro como onboarding por pasos, con las preguntas de ahorro mensual e intención de invertir.
  - Animaciones al hacer scroll.
- Une el diseño hecho en Figma («Bootstrap Import Setup») con este backend: mismo servidor, misma API y mismas reglas legales.
- Formulario propio → API → cola en disco → Brevo, con UTM, `FUENTE`, `OCUPACION`, `MAYOR_18`, `MARKETING_OK` (nunca baja de sí a no) y la respuesta abierta guardada aparte, sin nombre.
- Página de gracias: grupo de WhatsApp primero, después calendario (3 noches, aviso 30 min antes) y compartir con UTM.
- Open Graph con imagen 1200×630 para WhatsApp.
- Dockerfile para Dokploy, `/healthz`, script de Brevo que simula por defecto.

## Cómo probarlo en 10 minutos
```bash
npm test
npm start   # http://localhost:3000/?utm_source=manychat&utm_content=kw-webinar-ram
```
Registrarse con datos de prueba → mirar `data/cola/*.json` (sin `BREVO_API_KEY` no se manda nada). Estados: `?ahora=2026-12-16T01:30:00Z`.

## Cosas a saber
- Producción **no arranca** a propósito mientras falte algo: llave de Brevo, link del grupo, ok de Legal, textos sin aprobar o marcas `[PENDIENTE]`. `npm run check` lista qué falta.
- Las fotos de personas no están en el repo (no tienen permiso escrito todavía). En otra máquina, la galería simplemente no aparece.

## Qué se puede romper y cómo se revierte
- Si Brevo rechaza un atributo, el registro va a `/data/fallidos/` y se ve en `/healthz`; no se pierde. Se corrige el atributo y se vuelven a mover a `/data/cola/`.
- Revertir: redeploy del despliegue anterior en Dokploy. La cola sobrevive en el volumen.

## Antes del merge
- [ ] Capturas a 360 px y 1280 px
- [ ] Lighthouse celular ≥ 90 (rendimiento y accesibilidad)
- [ ] `npm run check` sin BLOQUEA
- [ ] Ok de Legal al aviso v2
- [ ] Prueba final (`docs/PRUEBA_FINAL.md`)
- [ ] Ok de Rodrigo a los textos de la membresía, la semana y los de Figma (`aprobado: true` en `config/evento.json`)
- [ ] Ok de Legal a las preguntas de ahorro e inversión del onboarding (o `mostrarPerfil: false`)
- [ ] Foto y trayectoria de Rodrigo
- [ ] Permiso escrito de las fotos de personas (si no, la galería no sale en producción)
- [ ] Ok de Rodrigo

🤖 Generated with [Claude Code](https://claude.com/claude-code)
