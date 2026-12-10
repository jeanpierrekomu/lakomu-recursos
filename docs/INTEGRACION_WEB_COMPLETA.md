# Cómo pasa la landing a la web completa (cuentas, pago y onboarding · Rayyan, 12-dic)

La landing está hecha para mudarse sin rehacer nada.

| Pieza | Archivo | Cómo se lleva |
|---|---|---|
| Sistema de diseño | `src/styles/tokens.css` | Tal cual. Si la web usa Tailwind: los valores van en `theme.extend` (colores `noche`, `noche2`, `beige`, `crema`, `oro`, `lav`; fuentes `T` = Special Elite, `X` = Outfit). |
| Componentes | `src/styles/landing.css` | Clases sin dependencias (`.btn`, `.btn.linea`, `.ceja`, `.wrap`, `.osc`/`.cla`, `.ctrl`, `.check`, `.acord`, `.tarj`). Se importan como CSS global o se pasan a CSS Modules. |
| Fuentes | `public/assets/fonts/*.woff2` | Recortadas a latín, servidas desde el sitio (regla: nada desde Google). |
| Secciones | `src/pages/index.html` | Cada `<section>` es HTML plano → un componente por sección (Hero, QueTeLlevas, Fecha, Komu, Preguntas, Registro). Los textos vienen de `config/evento.json`. |
| Lógica de registro | `server/validar.mjs`, `fuente.mjs`, `brevo.mjs`, `cola.mjs` | ES modules sin dependencias. Una ruta de API de Next.js, Remix, Astro o Express hace lo mismo que `registro()` en `server/server.mjs`: validar → `cola.encolar()` → responder. |
| Cuenta regresiva y formulario | `public/assets/js/landing.js` | JS sin framework; en React se parte en un hook `useCuenta(noches)` y un componente de formulario con las mismas reglas. |
| Pruebas | `test/landing.test.mjs` | Siguen sirviendo para la lógica de `server/`. |

**Ruta sugerida en la web completa:** `/webinar` (o la portada mientras dure la campaña), y `/webinar/gracias`. Mantener `/` → `/webinar` con un 301 para que los enlaces con UTM ya repartidos sigan funcionando.

**Lista de espera:** el registro ya es la lista de espera (lista de Brevo + `MARKETING_OK`). Cuando se abra La Komu, la web completa puede leer esa lista para avisar a quienes marcaron novedades.

**Dos servicios mientras tanto:** si la web completa sale el 12 y la landing sigue en su contenedor, se puede dejar la landing en `webinar.lakomu.org` hasta el 17 y mudarla después, sin riesgo para la campaña.
