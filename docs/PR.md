# PR · Landing del webinar Camino al Millón (15–17 dic)

## Qué hace
- Landing de registro (propuesta A «el club»), celular primero: portada con un solo botón, las 3 noches, fecha y cuenta regresiva que sigue noche por noche, Rodrigo y La Komu, preguntas, formulario y pie legal.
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

## Qué se puede romper y cómo se revierte
- Si Brevo rechaza un atributo, el registro va a `/data/fallidos/` y se ve en `/healthz`; no se pierde. Se corrige el atributo y se vuelven a mover a `/data/cola/`.
- Revertir: redeploy del despliegue anterior en Dokploy. La cola sobrevive en el volumen.

## Antes del merge
- [ ] Capturas a 360 px y 1280 px
- [ ] Lighthouse celular ≥ 90 (rendimiento y accesibilidad)
- [ ] `npm run check` sin BLOQUEA
- [ ] Ok de Legal al aviso v2
- [ ] Prueba final (`docs/PRUEBA_FINAL.md`)
- [ ] Ok de Rodrigo

🤖 Generated with [Claude Code](https://claude.com/claude-code)
