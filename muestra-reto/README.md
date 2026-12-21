# Muestra: los retos de las 3 kasas como misiones

Propuesta de Jean para el reto de cada kasa. **No es la zona de miembros**: es una muestra aparte para verla, probarla y decidir qué pasa a la zona real. No entra en producción (el `Dockerfile` no copia esta carpeta) y no toca nada de `server/`, `src/` ni `public/`.

## Verla

```bash
node muestra-reto/servir.mjs
```

Abre `http://127.0.0.1:3400/`. No necesita variables de entorno ni instalar nada.

| Ruta | Qué es |
|---|---|
| `/` | Portada: las 3 kasas, con el avance de cada reto |
| `/ahorrador` | Ahorrador en 7 minutos |
| `/emprendedor` | Emprendedor en 7 minutos |
| `/inversionista` | Inversionista en 7 minutos |

## La idea

Hoy el reto es un checklist de 21 a 23 casillas en una página. Aquí cada sección del reto es una **misión**: la persona mueve algo suyo (sus gastos, su oferta, su monto) y ve qué pasa, en vez de marcar casillas.

- **Ahorrador:** anota sus gastos, el reto le propone qué bajar y cómo sumar ingresos según su rubro, y sale con su monto, su meta y dónde guardarlo.
- **Emprendedor:** cruza lo que sabe hacer con lo que le duele a la gente y elige un servicio, arma su frase y su lista de 20, saca su precio de lo que cobran otros y manda su oferta.
- **Inversionista:** distingue invertir de apostar y de estafa, simula su monto a 5, 10 y 20 años, compara las apps, prueba una empresa contra un ETF y juega 6 meses de noticias.

Cada reto termina en «Mi plan en una página», que se puede imprimir, y un registro semanal o mensual.

## De dónde sale el contenido

- Título, bajada, nota, secciones y «Cómo lo explica Rodrigo» salen de `config/evento.json › miembros.retoKasa`, sin copiarlos. Si cambia el texto ahí, cambia aquí.
- Estilos e imágenes salen de `src/styles` y `public/assets` (escudos, portada de la villa).
- Los pasos que se hacen **fuera de la pantalla** (abrir la cuenta, hablar con 5 personas, hacer el primer aporte) usan el mismo `id` que el punto del checklist en `evento.json`. Los demás puntos los reemplaza lo que la persona hace dentro de la misión.

## Archivos

| Archivo | Qué hace |
|---|---|
| `servir.mjs` | Servidor estático local. Solo escucha en `127.0.0.1` |
| `motor.js` | Lo común a los retos: pasos, puntos, guardado, celebración, plan |
| `emprendedor.js`, `inversionista.js` | Las misiones de cada kasa, sobre `motor.js` |
| `reto.js` | El del ahorrador. Fue el primero y todavía no usa `motor.js` |
| `reto.css` | Estilos propios, encima de `tokens.css` y `miembros.css` |
| `kasas.html` | La portada |
| `iconos/` | Fluent Emoji 3D de Microsoft, licencia MIT (ver `iconos/LICENCIA.txt`) |
| `marcas/` | Logos de bancos y apps, bajados de la web de cada entidad |

## Qué faltaría para llevarlo a la zona real

- **Guardado.** Aquí todo queda en `localStorage` del aparato. Montos y nombres de contactos son datos personales: si pasan al servidor, van en `DATA_DIR`, nunca al repo.
- **Puntos.** La muestra da 20 a 25 por misión y 50 por terminar, solo en pantalla. No suma al ranking ni a la racha. Habría que decidir cómo calza con los 5 por paso de hoy.
- **Rubro y kasa.** Aquí se eligen a mano. En la zona real ya vienen del registro.
- **Ahorrador sobre `motor.js`.** Pasarlo al motor común antes de integrar, para mantener un solo código.

## Para revisar con Rodrigo antes de publicarlo

- **Contenido que propuse yo:** el catálogo de habilidades, problemas y servicios del emprendedor; las opciones de entrega y garantía; los casos y los verdadero o falso del inversionista; las ideas de recorte y de ingreso del ahorrador.
- **Supuestos del inversionista:** rendimientos de 4, 7 y 10 % al año, una empresa que cae 60 % y los precios inventados del juego de 6 meses. Están rotulados como supuestos; no prometen nada. Las apps, sus cobros y la caída de 2008 salen del texto de Rodrigo.
- **Logos:** no hay acuerdo con esos bancos ni apps. Se usan solo para identificarlos; Rodrigo decide si se muestran.

## Probado

Los tres retos completos, de la primera misión al plan, en computadora y celular, sin errores en consola. No se probó la impresión del plan.
