# Publicar en Dokploy (VPS Hostinger) · para Rayyan

Nada de esto se hace sin el QA de Rayyan y el ok de Rodrigo.

## 1. Repo y PR
1. Crear el repo `lakomu-recursos` en GitHub (privado).
2. `git remote add origin …` y subir la rama `feat/landing-webinar-dic` (nunca a `main` directo).
3. Abrir el PR con el texto de `docs/PR.md`. Rayyan revisa y hace el merge.

## 2. Aplicación en Dokploy
- **Tipo:** Application → Provider GitHub → repo `lakomu-recursos`, rama `main` (o la rama del PR para una vista previa).
- **Build type:** Dockerfile (el de la raíz).
- **Puerto:** 3000.
- **Volumen:** montar un volumen persistente en `/data` (Mounts → Volume → `lakomu-recursos-data` → `/data`). Sin esto, un registro que esté en cola se pierde si el contenedor se reinicia.
- **Health check:** el Dockerfile ya trae uno contra `/healthz`.
- **Variables de entorno:** las de `.env.example`. Las llaves solo acá.

| Variable | Valor |
|---|---|
| `MODO` | `prueba` para la vista previa, `produccion` para abrir |
| `SITE_URL` | la dirección final con https |
| `BREVO_API_KEY` | llave de Brevo (Rayyan) |
| `BREVO_LIST_ID` | id de la lista nueva (sale de `npm run brevo:setup`) |
| `WHATSAPP_GRUPO_URL` | link del grupo o comunidad |
| `ADMIN_TOKEN` | `openssl rand -hex 24` |
| `VENTAS_WHATSAPP` | número de Darío para el botón de cuotas, con código de país (ej. `51987654321`). Opcional: sin él, el botón no sale |
| `PRIVACIDAD_APROBADA` | `1` solo con el ok de Legal |
| `DATA_DIR` | `/data` |

## 3. Dominio
- Mientras no se decida lakomu.org: un subdominio, por ejemplo `webinar.lakomu.org`, con un registro A al VPS y https de Let's Encrypt desde Dokploy (Domains → Add → HTTPS).
- Si se usa lakomu.org: primero mudar la calculadora de Lovable a `calculadora.lakomu.org`. No tocar los MX ni el TXT de Google.

## 4. Picos de tráfico (anuncios y el 15 a las 20:00)
- La app sirve todo desde memoria; un contenedor aguanta miles de visitas por minuto. Los registros van a la cola en disco, así que un pico no tumba Brevo ni pierde datos.
- Recomendado: poner Cloudflare (plan gratis) delante del subdominio, modo proxy. Cachea imágenes y fuentes en el borde y absorbe el pico. Ojo: Cloudflare también es un proveedor que ve tráfico → **avisar a Legal antes**.
- Si se usa Cloudflare, dejar `CONFIAR_PROXY=1` y en Traefik confiar en sus IP para que el límite por IP use la IP real.
- Mirar `/healthz` durante el pico: `cola` debería volver a 0 en segundos. Si `fallidos` sube, revisar los archivos en `/data/fallidos/` (son errores del dato, por ejemplo un atributo que no existe en Brevo).

## 5. Brevo
```bash
BREVO_API_KEY=… node scripts/brevo-setup.mjs              # simula: dice qué crearía
BREVO_API_KEY=… BREVO_FOLDER_ID=… node scripts/brevo-setup.mjs --aplicar
```
Crea los atributos (`FUENTE`, 4 UTM, `OCUPACION`, `MAYOR_18`, `MARKETING_OK`, `CASILLA_MARKETING_VERSION`, `WEBINAR_DIC_FECHA_REGISTRO`, `NOMBRE`, `WHATSAPP`) y la lista `webinar-dic-2026`. Si la cuenta ya usa `FIRSTNAME` o `SMS`, poner `BREVO_ATTR_NOMBRE=FIRSTNAME` / `BREVO_ATTR_WHATSAPP=SMS` y no crear los otros.

La confirmación y los recordatorios los arma Sandra en Brevo, disparados por la entrada a la lista.

## 6. Revertir
Dokploy guarda los despliegues anteriores: Deployments → el anterior → Redeploy. La cola en `/data` sobrevive.

## 7. Lighthouse
Correr en celular sobre la URL publicada (Chrome DevTools → Lighthouse → Mobile). Meta: 90+ en rendimiento y accesibilidad. Peso de la primera carga: HTML ~8 KB, 2 fuentes ~85 KB, imagen de portada 65–145 KB según pantalla, JS ~5 KB.
