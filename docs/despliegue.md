# Despliegue de dentro

Plan paso a paso para publicar la app. Está escrito para que **cualquier sesión** (o una persona) lo siga sin depender de una conversación anterior. Cada paso dice qué hacer, cómo comprobarlo y cómo volver atrás. Al terminar un paso se anota en `estado.md` (sección «Publicación»).

> **Reglas.** Nada se compra, contrata ni configura en servicios externos sin aprobación de Diego. Las claves y contraseñas **nunca** se escriben en este documento, en el código, en commits ni en el chat: las captura Diego directamente en el panel de cada servicio.

## Decisiones (2026-11-30, Diego)

| Tema | Decisión |
|---|---|
| Entornos | **Sin staging por ahora:** LOCAL → PRODUCCIÓN. La prueba previa es la que ya hacemos: verificación completa + pruebas guiadas de Diego en `localhost:5173` antes de integrar y publicar. |
| Supabase | **Plan gratuito** hasta que haga falta cambiar. Se publica con el proyecto actual `dentro-dentistas-app`. |
| Hosting | **Hostinger (hosting web)**, que ya tiene Diego. |
| Dominio | **`dentro.mx`**, comprado en **Neubox** (2026-12-07). La app en **`app.dentro.mx`**; `dentro.mx` queda para la página pública y los perfiles de clínica (M13). |
| DNS | **En Hostinger:** en Neubox solo se cambian los servidores de nombres (nameservers) por los de Hostinger; subdominio, SSL y registros de Resend se manejan en Hostinger. |
| Primera publicación | Lo que hay en `main` (hasta HC-A). El odontograma (HC-C1) entra en la siguiente publicación, cuando Diego lo apruebe. |
| Correo (B4) | **Resend, plan gratuito**, conectado a Supabase como SMTP con el dominio. |
| Registro | **Abierto desde M15-B1 (Diego, 2026-12-16)** (`VITE_SIGNUP_MODE=open`): cualquiera registra su clínica en `app.dentro.mx/registro` (enlace «Registra tu clínica» en Ingresar) y en la futura página de inicio (M14); empieza con 30 días de prueba y la plataforma lo ve en dentro - Admin. Antes estaba cerrado mientras la app tenía solo datos ficticios. Diego asume el riesgo de pacientes reales antes de P5 (decisión de M14). |

### Línea de tiempo (recomendación aprobada por Diego, 2026-11-30)
| Momento | Qué se publica | Quién la usa |
|---|---|---|
| **Ahora** | `app.dentro.mx` con el proyecto actual (datos ficticios), registro cerrado | Diego, su cuñada y demos |
| **Antes de la primera clínica con pacientes reales** (después de P5) | Proyecto de **producción** nuevo, limpio y de pago (respaldos); `app.dentro.mx` pasa a usarlo. El proyecto actual se vuelve **staging** en `staging.dentro.mx` | Producción: la clínica piloto. Staging: el equipo, para probar cada cambio antes de publicarlo |
| **Lanzamiento (C1)** | Registro abierto y página pública en `dentro.mx` | Cualquier clínica |

El desarrollo no se detiene por el despliegue: mientras Diego hace el Paso 0, se sigue con la historia clínica.

### Lo que implica (riesgos aceptados y pendientes)
- **El proyecto actual tiene datos ficticios** (pacientes, pagos, historias de prueba). Antes de la primera clínica con pacientes reales hay que decidir: limpiar esos datos o crear un proyecto nuevo y vacío. Las historias clínicas no se pueden borrar desde la app (regla de la NOM), así que lo más limpio es un proyecto nuevo.
- **Supabase gratis:** el proyecto se **pausa** después de varios días sin uso (se reactiva desde el panel) y **no tiene respaldos descargables**. Sirve para mostrar y probar; **antes de pacientes reales** hay que pasar al plan de pago (respaldos diarios) — ya estaba decidido en `docs/arquitectura.md`.
- **Pacientes reales solo después de la revisión legal (P5)** del aviso de privacidad.
- La protección de contraseñas filtradas de Supabase Auth es de plan de pago: queda pendiente hasta cambiar de plan.
- Sin staging, **lo que se publica lo ven todos**: solo se publica `main` ya verificado y probado por Diego.

## Inventario (qué existe hoy)

| Pieza | Dónde | Estado |
|---|---|---|
| Código | GitHub `diegocxst/app-dentro`, rama `main` | Al día |
| Base de datos | Supabase `dentro-dentistas-app` | 33 migraciones aplicadas (0001–0033) |
| Edge Functions | `invite-member`, `document-url` | Desplegadas; usan el secreto `SITE_URL` |
| Edge Function del chat | `visitor-chat` (M14-B2) | Desplegada (2026-12-17); pública, sin secretos propios. Sus sitios permitidos están en `handler.ts` |
| Storage | Bucket privado de documentos | URLs firmadas por `document-url` |
| App web | `https://app.dentro.mx` (Hostinger) | Última publicación 2026-12-08 (`75c8910`, HC-B2a) |
| Correo | Resend (SMTP) con `no-reply@dentro.mx` | Dominio verificado 2026-12-07 |

### Variables de la app (solo nombres)
Se ponen en `.env.production.local` (fuera de git) **en la computadora que hace el build**:
- `VITE_SUPABASE_URL` — URL del proyecto.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — clave **pública** (publishable/anon). Nunca la `service_role` ni `sb_secret_`.
- `VITE_SITE_URL` — `https://app.dentro.mx` (para los enlaces de los correos).
- `VITE_SIGNUP_MODE` — **`open`** desde M15-B1 (2026-12-16). Con `closed` se oculta el registro de dueños.

### Secretos de las Edge Functions (solo nombres)
- `SITE_URL` — lista de direcciones de la app separadas por comas; la primera es la pública. **Desde 2026-12-07 vale `https://app.dentro.mx,http://localhost:5173`** (Paso 4).

## Pasos

### Paso 0 · Lo que hace Diego (fuera de la app)
1. ~~Comprar `dentro.mx`~~ ✅ comprado en Neubox (2026-12-07).
2. **Hostinger:** agregar `dentro.mx` al hosting web como dominio existente («Agregar sitio web» o «Dominios › Agregar dominio»). Hostinger muestra sus **dos servidores de nombres** (nameservers): copiarlos.
3. **Neubox:** en el dominio `dentro.mx`, cambiar los servidores de nombres por los dos de Hostinger y guardar. El cambio tarda de unos minutos a 24-48 horas en propagarse.
4. **Hostinger:** cuando el dominio aparezca activo, crear el **subdominio `app`** (queda `app.dentro.mx` con su propia carpeta) y activar el **SSL gratuito** para `dentro.mx` y `app.dentro.mx`.
5. Crear la cuenta de **Resend** (plan gratuito); se usa en el Paso 5.
- **Comprobar:** `https://app.dentro.mx` abre la página por omisión de Hostinger con candado.
- **Volver atrás:** en Neubox se pueden regresar los servidores de nombres anteriores.

### Paso 1 · Build de producción (local)
1. Estar en `main` al día: `git checkout main && git pull`.
2. Verificación completa: `npx tsc -b --noEmit`, `npx eslint .`, `npx vitest run`, `npm run test:db`.
3. Crear `.env.production.local` con las variables de arriba (Diego pega la clave pública; nunca en el chat).
4. `npm run build` → carpeta `dist/` (incluye `.htaccess`).
5. Guardar `dist/` como `publicaciones/dentro-<commit>.zip` (carpeta fuera de git) para poder volver atrás.
- **Comprobar:** `dist/index.html`, `dist/assets/` y `dist/.htaccess` existen; `npx vite preview` abre la app y entra con una cuenta de prueba.

### Paso 2 · Subir a Hostinger
1. Administrador de archivos (o FTP) → carpeta del subdominio `app.dentro.mx`: **`domains/dentro.mx/public_html/app`**. Cuidado al extraer: la carpeta `app` no debe quedar dentro de otra (p. ej. `assets/app` da 403).
2. Borrar lo anterior de esa carpeta y subir **el contenido** de `dist/` (no la carpeta), **incluido `.htaccess`** (los archivos que empiezan con punto a veces vienen ocultos).
- **Comprobar:** abrir `https://app.dentro.mx`, entrar, ir a `/pacientes`, **recargar** (debe seguir en Pacientes, no dar 404) y revisar que la consola del navegador no tenga errores.
- **Volver atrás:** subir el zip anterior.

### Paso 3 · Supabase Auth (panel de Supabase → Authentication → URL Configuration)
1. **Site URL:** `https://app.dentro.mx`.
2. **Redirect URLs:** agregar `https://app.dentro.mx/**` y conservar `http://localhost:5173/**` (para seguir probando en local).
- **Comprobar:** «Olvidé mi contraseña» desde `app.dentro.mx` manda un enlace que regresa a `app.dentro.mx`.

### Paso 4 · Edge Functions con la dirección pública
1. ✅ (2026-12-07, `supabase/functions/_shared/origins.ts`) Que `invite-member` y `document-url` acepten **una lista** en `SITE_URL` (`https://app.dentro.mx,http://localhost:5173`) y respondan con el origen de la llamada si está en la lista.
2. Poner el secreto: `npx supabase secrets set SITE_URL=...` (no es clave; es la lista de direcciones).
3. Redesplegar: `npx supabase functions deploy invite-member` y `document-url`.
- **Comprobar:** desde `app.dentro.mx`, abrir un documento de un paciente ficticio e invitar a un correo del equipo.

### Paso 5 · Correo con Resend (B4)
1. En Resend: agregar el dominio `dentro.mx` y copiar los registros DNS (SPF, DKIM y el de retorno) a la zona DNS de Hostinger. Agregar también un registro **DMARC** básico.
2. Esperar a que Resend marque el dominio como verificado.
3. En Supabase → Authentication → SMTP: activar SMTP propio con el servidor de Resend, remitente `no-reply@dentro.mx` y nombre «dentro». **La contraseña (API key de Resend) la pega Diego en el panel.**
4. Cargar las plantillas de `supabase/templates/` (`invite_user.html` e `reset_password.html`; el asunto está en el comentario de cada una) en Authentication → Emails. Dejar apagado el tracking de clics y aperturas de Resend.
- **Comprobar:** invitar a un correo de fuera del equipo; llega desde `no-reply@dentro.mx`, no cae en spam y el enlace abre la plantilla de dentro.

### Paso 6 · Revisión final
- `npx supabase db advisors --remote` sin avisos nuevos.
- Recorrido rápido en celular y escritorio: entrar, agenda, ficha, historia clínica, presupuesto con PDF, cobro con comprobante, documentos.
- Anotar en `estado.md` → «Publicación»: fecha, commit publicado y resultado.

## Cada publicación después de la primera
Después de cada «Sí, integra y sube» **no** se publica solo. Con «Sí, publica»:
1. Paso 1 (build desde `main` al día) y Paso 2 (subir), guardando el zip anterior.
2. Si el incremento trae migración, ya se aplicó antes en el proyecto (ciclo de E3); si trae cambios en funciones, redesplegarlas.
3. Comprobar con el Paso 2 y anotar en «Publicación».
- **Con la app instalable (M16-A):** además de `assets` e `index.html`, subir `manifest.webmanifest`, los 4 PNG de `brand/` y el `.htaccess` nuevo (antes que `index.html`). Comprobar que `/manifest.webmanifest` responde como `application/manifest+json` y que `/brand/app-192.png` es una imagen.

- **Con notificaciones en el celular (M16-B):** subir también `sw.js` y el `.htaccess` nuevo, antes que `index.html`. Comprobar que `/sw.js` responde como JavaScript con `Cache-Control: no-cache`.

## Notificaciones en el celular (M16-B), una sola vez
Cada paso espera el «Sí, apruébalo y aplica» de Diego. Mientras falte alguno no se envía nada y la app no ofrece activarlas.
1. Aplicar 0058. Activa `pg_net` y programa `dentro-notificaciones` (cada minuto).
2. Crear el par de llaves VAPID (P-256, base64url) en un archivo temporal fuera del repositorio. Guardarlo como secretos con `npx supabase secrets set --env-file <archivo>` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) y borrar el archivo. La privada nunca va en código, documentos ni chat.
3. `npx supabase functions deploy send-push`.
4. En la base: `update private.push_config set function_url = 'https://<ref>.supabase.co/functions/v1/send-push', vapid_public = '<pública>'`. La clave entre la base y la función la genera la migración.
- **Para apagarlas:** `update private.push_config set function_url = null`.
- **Si se cambian las llaves,** todos deben volver a activarlas: borrar `private.push_subscriptions`.

## Página de inicio en `dentro.mx` (M14-B1)
Va aparte de la app: se compila de `site/` y se sube a `public_html` (la app está en `public_html/app`). También espera el «Sí, publica» de Diego.
1. `npm run build:site` desde `main` al día → `dist-site/`. Guardar `publicaciones/sitio-<commit>.zip`.
2. Mirar qué hay en `public_html` y guardar una copia de lo que se reemplace (`index.*`, `.htaccess`). **No tocar la carpeta `app`.**
3. Subir `assets` y `brand`, luego `index.html` y al final `.htaccess`.
- **Con el chat (M14-B2):** antes de subir la página deben estar aplicada 0057, desplegada `visitor-chat` (`npx supabase functions deploy visitor-chat`) y publicada la app, que es donde se contesta. El build toma `VITE_SUPABASE_URL` de `.env.production.local`.
- **Con los perfiles de clínica (E6-A):** antes, en este orden: aplicar 0062 y 0063, desplegar `public-profile` y `send-push` (`npx supabase functions deploy <nombre>`) y publicar la app. Luego subir `perfil.php` y, al final, `.htaccess`. Comprobar primero que el hosting ejecute PHP: `https://dentro.mx/perfil.php` debe decir «Esta página no está disponible» con 404; si muestra el código o da 500, no subir `.htaccess`.
- **Comprobar los perfiles:** uno publicado abre en `https://dentro.mx/<clínica>`, uno apagado da 404, y `dentro.mx` y `app.dentro.mx` siguen igual.
- **Comprobar:** `https://dentro.mx` muestra la página con el encabezado `X-Robots-Tag: noindex`; los botones de cada plan abren `app.dentro.mx/registro?plan=…`; **`app.dentro.mx` sigue abriendo** y `/pacientes` responde 200 (hereda los encabezados de `public_html`).
- **Volver atrás:** regresar la copia del paso 2.
- **En el lanzamiento:** quitar `noindex` de `site/index.html`, de `site/public/.htaccess` y de `supabase/functions/_shared/profilePage.ts` (y desplegar `public-profile`).

## Cuando lleguen los pacientes reales (pendiente)
1. Revisión legal (P5) del aviso y del contrato.
2. Supabase de pago (respaldos diarios) y protección de contraseñas filtradas.
3. Proyecto limpio (nuevo, sin datos ficticios): aplicar `supabase/migrations/` en orden con `npx supabase db push`, desplegar funciones, cargar secretos y plantillas, apuntar la app al proyecto nuevo y repetir los pasos 3 a 6.
4. Monitoreo de errores (Sentry o equivalente, pendiente en `docs/arquitectura.md`).
