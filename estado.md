# estado.md — dentro
Última actualización: 2026-12-31 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E4 · Procesos.** E3 cerrada y publicada (M8-B2, `90dce4d`). **E4-A · Actividad del paciente** cerrada y publicada (`ec8b2d2`). E4-B1 · pendientes de M8 publicada (`9b32f70`). **E4-B2 · recorrido F1–F4** integrada, subida y **publicada** (2026-12-15).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta E6-A3 · Aviso de privacidad del perfil (2026-12-31).
- **En línea** (`app.dentro.mx`): publicado **`7513d6d`** (E6-A · Perfil público, 2026-12-29).
- **Página de inicio y perfiles** (`dentro.mx`): publicado **`7513d6d`** (2026-12-29), con `noindex`.
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0065 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 65 migraciones aplicadas, 916 pruebas de la app, Edge Functions `invite-member`, `document-url`, `visitor-chat`, `public-profile` y `send-push` desplegadas.

## E6-A3 · Aviso de privacidad del perfil — INTEGRADO en `main` (2026-12-31), falta publicar la app
- **Aviso:** simplificado en el formulario y completo al final de la página: domicilio, dato sensible, derechos y plazos, huella de la conexión y cambios. Sigue siendo **borrador** (P5). La Edge Function rechaza una versión anterior del aviso y pide recargar.
- **«Eliminar lead»** en la ficha (gerencia, con motivo): migración **0065 `delete_lead` aplicada** (2026-12-31) y tipos regenerados. El botón llega a `app.dentro.mx` al publicar la app.
- **Verificación:** 916 pruebas ×3, base TODO OK, 3 mutaciones detectadas, tipos, lint y los dos builds OK. Aviso revisado en celular y computadora con una clínica ficticia; «Eliminar lead» revisado en pantalla con datos ficticios y servidor simulado; recepción no lo ve.
- **En el proyecto real (2026-12-31):** las 62 suites sin error; advisors sin avisos de otro tipo; `public-profile` desplegada. El perfil publicado en `dentro.mx` ya muestra el aviso nuevo y un envío con la versión anterior recibe 409, sin guardar nada.
- **Hallazgo:** el aviso usa la dirección tal como la captura la clínica; si solo trae calle y número, el domicilio sale incompleto (sin ciudad).
- **Pruebas guiadas de Diego: «Todo bien» (2026-12-31).**
- **Falta:** publicar la app y revisión legal (preguntas en `docs/decisiones.md`, 2026-12-30).

## E6-A · Perfil público (M13) — PUBLICADA (2026-12-29, `7513d6d`)
- **Qué hace:** cada clínica arma y publica su página en `dentro.mx/<clínica>` desde el menú «Mi perfil», con redes, compartir y estadísticas; quien deja sus datos entra a Leads. Migraciones 0062 y 0063 aplicadas; `public-profile` v2 y `send-push` v4 desplegadas. Pruebas guiadas de Diego terminadas. Detalle en `docs/historial.md`.
- **Comprobado en línea:** Hostinger ejecuta PHP; un perfil publicado abre en `dentro.mx/<clínica>`, uno inexistente da 404, y la página de inicio y la app siguen bien. Archivos comparados con los del build.
- **Falla en línea (Diego, 2026-12-29):** un segundo envío con el mismo contacto en 24 horas se descartaba sin lead ni aviso. **Corregido y aplicado** (integrado en `main`): migración 0064 `profile_repeat_leads`; las 61 suites sin error en el proyecto real. Falta publicar un texto en la ficha del lead. 911 pruebas ×3, base TODO OK, 3 mutaciones. Un envío de prueba de las 19:16 (hora de México) no se puede recuperar.
- **Prueba en línea de Diego: «Todo bien» (2026-12-29)**, con el lead y la notificación después de 0064.
- **Sigue:** Diego elige el siguiente módulo. El texto de la ficha del lead sale con la próxima publicación.
- **Antes de encender perfiles de clínicas reales:** el aviso de privacidad es un borrador y falta revisar las reglas de publicidad en salud (cédulas, COFEPRIS).

## M15-B3 · Anuncios — CERRADA y publicada (2026-12-17, `df2b2e6`)
- Anuncios de la clínica y de dentro con imagen de portada (0054 y 0055, aplicadas), Inicio nuevo («Tu negocio, por dentro», Mi día con cobrado o comisiones de hoy, carrusel de anuncios, columnas, «Cómo va tu clínica») y submenú CRM. Pruebas guiadas de Diego OK. Detalle en `docs/historial.md`.

## M14-A · Registro con plan y referido — CERRADA y publicada (2026-12-17, `410232f`)
- `/registro?plan=clinica|consultorio` y «¿Quién te recomendó?» (0056, aplicada), switch «Modo nocturno», colores de «dentro» en Inicio, guía de inicio que sigue con la siguiente tarea e imagen de anuncios estándar de 1600 × 900 px. Pruebas guiadas de Diego OK. Detalle en `docs/historial.md`.

## M14-B1 · Página de inicio de `dentro.mx` — CERRADA y publicada (2026-12-17, `5f4e0c1`)
- Página estática en `site/` (`npm run dev:site` en `localhost:5174`, `npm run build:site` → `dist-site/`), con `noindex`. Pruebas guiadas de Diego OK. Hasta M14-B2 no tiene forma de contacto. Detalle en `docs/historial.md`.

## Ajustes · Registro en modo día y «Mi resumen» — CERRADOS y publicados (2026-12-17, `b42b5cb`)
- `/registro` siempre en modo día; «Mi resumen» de los doctores vuelve a cargar y suma «Comisiones este mes». Sin migraciones. Detalle en `docs/historial.md`.

## M14-B2 · Chat para visitantes — CERRADA y publicada (2026-12-18, `f5a0e91`)
- Construido, verificado, con **0057 aplicada** y `visitor-chat` **desplegada** (2026-12-17): chat «Escríbenos» en `dentro.mx`, Edge Function `visitor-chat` y «Mensajes de visitantes» en dentro - Admin. 720 pruebas ×3, base TODO OK, los dos builds OK. Probado de punta a punta en `localhost` con Supabase real. Detalle en `docs/historial.md`.
- **Pruebas guiadas de Diego: «Todo bien» (2026-12-17).** La app (ahí se contesta) está publicada desde `a26c802` y el chat en `dentro.mx` desde `f5a0e91`. Falta que Diego mande un mensaje de prueba en el sitio en línea.
- **Orden al publicar:** primero la app (ahí se contesta) y después la página.

## M16-A · App en la pantalla de inicio — CERRADA y publicada (2026-12-18, `9dc4eb0`)
- Construida y verificada (2026-12-17): ficha de la app e iconos, botón «Instalar» en la guía de inicio, aviso en Inicio (solo celular) y opción en Configuración para todo el equipo. Sin migraciones. 727 pruebas ×3, base TODO OK, build OK. Detalle en `docs/historial.md`.
- **Prueba de Diego en iPhone (2026-12-17):** al tocar un campo la página se acercaba y quedaba moviéndose a los lados. **Corregido y publicado (2026-12-18, `902a8d4`):** campos a 16 px en pantallas táctiles y sin zoom con los dedos en la app instalada. 729 pruebas ×3, base TODO OK.
- **Aviso «Descarga dentro como app» (publicado 2026-12-18, `23cd5a4`):** arriba de la cabecera de Inicio, con los pasos del video de Diego; desaparece al abrir dentro como app. Sin migraciones.
- **Barra superior y menú (publicado 2026-12-18, `9dc4eb0`):** logotipo de dentro en la barra, buscador antes de las sucursales, barra lila en celular con selector de sucursales, y menú con la clínica y la ayuda fijas y brillos lilas en el fondo. 731 pruebas ×3, base TODO OK. Sin migraciones.
- **Pruebas guiadas de Diego: «Todo bien» (2026-12-18):** zoom, aviso de descarga, barra y menú.
- **Saludo de Inicio (publicado 2026-12-18, `55939f9`):** «Terminemos de armar tu clínica.» enlaza a la siguiente tarea de la guía. 732 pruebas ×3, base TODO OK. Sin migraciones. Prueba de Diego: «Todo bien».

## Ajuste · Mensajes y menú con avisos — publicado (2026-12-18, `1d03410`)
- Icono de mensajes en dentro - Admin (visitantes de `dentro.mx`), páginas del menú en negritas con número y «Enviar mensaje» en Ayuda y soporte. Sin migraciones. 740 pruebas ×3, base TODO OK, build OK. Detalle en `docs/historial.md`.
- Sin confirmar por Diego: la prueba guiada y la ida y vuelta del chat en línea (llegó la conversación #207).

## Ajuste · Buscador en dentro - Admin — publicado (2026-12-18, `1d02093`)
- Sin la línea bajo la barra; buscador de clínicas, tickets, mensajes y anuncios (`/plataforma/buscar`). Sin migraciones. 745 pruebas ×3, base TODO OK, build OK. Detalle en `docs/historial.md`.

## Ajuste · Movimiento lateral en el celular (usuarios) — publicado (2026-12-18, `ef18bb5`)
- El selector de sucursal de la barra ensanchaba la página en Safari según el largo del nombre. Corregido, junto con los correos largos en pantallas angostas. Sin migraciones. Detalle en `docs/historial.md`. 745 pruebas ×3, base TODO OK, build OK. Prueba de Diego en su iPhone: «Todo bien».

## M16-B · Notificaciones en el celular — PUBLICADA, esperando las pruebas de Diego (2026-12-19, `32f1bd7`)
- 0058 aplicada, `send-push` desplegada y el envío activado (2026-12-18). Integrada, subida y publicada (2026-12-19). 795 pruebas, base TODO OK, build OK. Detalle en `docs/historial.md`.
- Activar y recibir en un iPhone real: **confirmado por Diego (2026-12-19)**. Tocar el aviso: confirmado (2026-12-20). Sin confirmar: apagarlas.

## M16-B2 · Notificaciones al entrar — PUBLICADA, esperando las pruebas de Diego (2026-12-19, `84ba913`)
- Sin migraciones. Ventana «Activa tus notificaciones» al abrir dentro como app (Inicio y dentro - Admin) en lugar de la tarjeta, y reactivación sola al volver a iniciar sesión, por persona y dispositivo. 801 pruebas ×3, base TODO OK, 3 mutaciones, build OK. Ventana revisada en celular y tableta. **Sin probar:** en un iPhone real.

## M8-C · Recordatorio en citas y eventos — CERRADA (2026-12-20, `5ea6aeb`; prueba de Diego en su iPhone: «Todo bien»)
- Campo «Recordatorio» (con «Personalizado») al crear o editar una cita o un evento; aviso en la campana y en el celular. **0059 aplicada** y `send-push` v2 desplegada (2026-12-19); tipos definitivos. También se puede elegir cualquier minuto en citas («Otra hora») y eventos. 825 pruebas, base TODO OK, suites en el proyecto real OK, 3 mutaciones, build OK. Detalle en `docs/historial.md`.
- **Prueba de Diego (2026-12-20):** recordatorio de evento y de cita recibidos en su iPhone; al tocar el de la cita, la abre.

## M8-D · Aviso al doctor cuando le agendan una cita — CERRADA (2026-12-21, `e290ae9`; prueba de Diego en su iPhone: «Todo bien»)
- **0060 aplicada** y `send-push` v3 desplegada (2026-12-20). 830 pruebas ×3, las 57 suites en el proyecto real OK, base TODO OK, 3 mutaciones, build OK. Detalle en `docs/historial.md`.

## Correo del equipo — PUBLICADO (2026-12-21, `e290ae9`; rama `feature/e3-correo-equipo`, sale de la de M8-D)
- Correo de cada persona en «Tu equipo» y en la ficha del doctor («Sin correo» si no tiene acceso); lo ve todo el equipo, como el teléfono. **0061 aplicada** (`list_team_emails`); tipos definitivos. 836 pruebas ×3, base TODO OK, 3 mutaciones, build OK, las 58 suites en el proyecto real OK. Revisado en pantalla con la sesión de Diego, en computadora y a 375 px.

## Cantidad en el presupuesto — CERRADO (2026-12-21, `62dac6b`; Diego: «Todo bien»)
- La cantidad se puede borrar para escribir otra; vacía, vuelve a 1. Detalle en `docs/historial.md`.

## Alta de paciente desde el presupuesto — CERRADO (2026-12-21, `e54b251`; Diego: «Todo bien»)
- «Volver» y el gesto de atrás durante el alta regresan al presupuesto sin perder lo capturado. Detalle en `docs/historial.md`.

## Ajuste del logo (M10) — CERRADO (2026-12-21, `0dafefc`; Diego en `localhost` y en su iPhone: «Todo bien»)
- Al subir el logo se acerca, se mueve y llena el recuadro; «Ajustar» también con el guardado. Detalle en `docs/historial.md`.

## Lo próximo, en orden
1. **Pruebas de Diego de M16-B y M16-B2** en su celular.
2. **E6:** E6-A perfil público (M13, en pruebas), Google Calendar; Meta (B5) y link de pago (B6) cuando estén listos. Referidos con premio, finanzas ligeras y portal del paciente quedan en Fase 2+ (`docs/roadmap.md`).
3. **Al final (decisión de Diego):** guía de pruebas por módulo para Diego y su cuñada.

## Pendientes de Diego (no bloquean E3)
- **P5** revisión legal (aviso de privacidad, contrato, **firmas en pantalla antes de usarlas con pacientes reales**). Pacientes reales solo después de P5 y con un proyecto de Supabase de producción de pago (ver `docs/despliegue.md`).
- **Protección de contraseñas filtradas** en Supabase Auth (plan de pago).
- **B6** cuentas de Mercado Pago/Stripe (E6) · **B5** revisión de la app de Meta (Lalo, M11) · **P6** pricing · **P7** validar con dentistas.
- Revisar con su contador el **precio sin desglose de IVA** (CFDI en Fase 2).
- Limpiar la copia suelta de la app en `public_html/assets` de `dentro.mx` (7 archivos del 7 dic). **No borrar `index-DjBRGCZH.css`**: es de la página de inicio.
- Preguntas abiertas de HC-D1: sugerir la cita más reciente cuando no hay una hoy; ventana para editar después de firmar (recomendado: no).
- Propuestas sin decidir: agendar **fuera de horario** con motivo (gerencia); vista de **solicitudes ARCO de toda la clínica**; arrastrar tarjetas en los Kanban; horario por doctor.
- Observaciones de Diego y su etapa: `docs/observaciones.md` (límites por plan, landing con 30 días gratis, anuncios: decididas, falta etapa).

## Datos ficticios en dev (no son reales; no borrar sin permiso)
- Clínica de Diego «Dientitos». Sucursal principal, sillones No.1 y No.2, horario 09:00–20:00.
- Pacientes ficticios: «Paciente Ficticio Prueba» (`ce3d88e9-aac9-4ae1-8950-3e3b3059cddf`, con documento, ARCO atendida, cita, presupuesto P-0001 aceptado y pago R-0001), «Lead Ficticio Prueba» convertido (`9f76352f-4001-44cc-b7e0-57aae75550df`), y otras fichas de prueba (Ana Díaz, Ficticio, Firma Ficticia Uno, Juanito perez, Ramer Ficticio).
- Ticket de soporte ficticio **#4 «Prueba ficticia de soporte»** (Dientitos, abierto por `hola.grater`, «En proceso») y el que Diego abrió en sus pruebas guiadas.
- Mensaje de visitante ficticio **#206 «Visitante Ficticio Prueba»** (contestado). Los números anteriores los gastaron las suites.
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-21: **publicado `0dafefc`** en `app.dentro.mx` (ajuste del logo, sin migraciones). Paquete `publicaciones/dentro-0dafefc.zip`; 7 `assets` nuevos (también el CSS) y luego `index.html`. Comprobado: 10 archivos idénticos al build (SHA-256), rutas 200, `.htaccess` 403, `dentro.mx` 200. Para volver atrás: `index.html` de `dentro-e54b251.zip`.
- 2026-12-21: **publicado `e54b251`** en `app.dentro.mx` (alta de paciente desde el presupuesto, sin migraciones). Paquete `publicaciones/dentro-e54b251.zip`; 6 `assets` nuevos y luego `index.html`. Comprobado: 10 archivos idénticos al build (SHA-256), rutas 200, `.htaccess` 403. Para volver atrás: `index.html` de `dentro-62dac6b.zip`.
- 2026-12-21: **publicado `62dac6b`** en `app.dentro.mx` (cantidad en el presupuesto, sin migraciones). Paquete `publicaciones/dentro-62dac6b.zip`; 6 `assets` nuevos y luego `index.html`. Comprobado: 10 archivos idénticos al build (SHA-256), rutas 200, `.htaccess` 403. Para volver atrás: `index.html` de `dentro-e290ae9.zip`.
- 2026-12-21: **publicado `e290ae9`** en `app.dentro.mx` (M8-D y correo del equipo; 0060, 0061 y `send-push` v3 ya aplicadas). Paquete `publicaciones/dentro-e290ae9.zip`. Claude subió los 6 `assets` nuevos (el CSS no cambió) y luego `index.html` (reemplazo) desde hPanel; `sw.js` y `.htaccess` no cambiaron. Comprobado: `index.html`, `sw.js`, manifiesto y `assets` idénticos al build (SHA-256), `/`, `/pacientes`, `/abrir` y `/registro?plan=clinica` 200, `.htaccess` 403, `dentro.mx` 200. Para volver atrás: `index.html` de `dentro-5ea6aeb.zip`.
- 2026-12-20: **publicado `5ea6aeb`** en `app.dentro.mx` (M8-C: recordatorio en citas y eventos; 0059 y `send-push` v2 ya aplicadas). Paquete `publicaciones/dentro-5ea6aeb.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel; `sw.js` y `.htaccess` no cambiaron. Comprobado: `index.html`, `sw.js`, manifiesto y `assets` idénticos al build (SHA-256), `/`, `/pacientes`, `/abrir` y `/registro?plan=clinica` 200, `.htaccess` 403, `dentro.mx` 200. Para volver atrás: `index.html` de `dentro-84ba913.zip`.
- 2026-12-19: **publicado `84ba913`** en `app.dentro.mx` (M16-B2: notificaciones al entrar; sin migraciones). Paquete `publicaciones/dentro-84ba913.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador); `sw.js` y `.htaccess` no cambiaron. Comprobado: los 10 archivos idénticos al build (SHA-256), `/`, `/pacientes`, `/abrir` y `/registro?plan=clinica` 200, `.htaccess` 403, `dentro.mx` 200. Para volver atrás: `index.html` de `dentro-32f1bd7.zip`.
- 2026-12-19: **publicado `32f1bd7`** en `app.dentro.mx` (M16-B: notificaciones en el celular; 0058 ya aplicada). Paquete `publicaciones/dentro-32f1bd7.zip`. Claude subió los 6 `assets` nuevos (el CSS no cambió), `sw.js`, `.htaccess` (reemplazo) y al final `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 10 archivos idénticos al build (SHA-256), `sw.js` como JavaScript con `no-cache`, `/`, `/pacientes`, `/abrir` y `/registro?plan=clinica` 200, `.htaccess` 403, `dentro.mx` 200. Para volver atrás: `.htaccess` e `index.html` de `dentro-ef18bb5.zip`.
- 2026-12-18: **publicado `ef18bb5`** en `app.dentro.mx` (movimiento lateral en el celular; sin migraciones). Paquete `publicaciones/dentro-ef18bb5.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel, sin aviso de administrador. Comprobado: los 8 archivos idénticos al build (SHA-256).
- 2026-12-18: **publicado `f5a0e91` en `dentro.mx`** (M14-B2: chat «Escríbenos»; la app no cambió). Paquete `publicaciones/sitio-f5a0e91.zip`. Claude subió los 2 `assets` nuevos y luego `index.html` (reemplazo) a `public_html` desde hPanel (cuenta de Diego); `brand` y `.htaccess` no cambiaron. Comprobado: los 3 archivos idénticos al build (SHA-256), `noindex`, `.htaccess` 403, el chat abre en celular y computadora sin errores de consola, `visitor-chat` acepta `https://dentro.mx`; `app.dentro.mx` idéntica y `/pacientes` 200. Sin enviar mensajes. Para volver atrás: `index.html` de `sitio-5f4e0c1.zip`.
- 2026-12-18: **publicado `55939f9`** en `app.dentro.mx` (enlace en el saludo de Inicio; sin migraciones). Paquete `publicaciones/dentro-55939f9.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego). Comprobado: los 8 archivos idénticos al build (SHA-256), `/`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403, Ingresar sin errores de consola.
- 2026-12-18: **publicado `9dc4eb0`** en `app.dentro.mx` (barra superior y menú; sin migraciones). Paquete `publicaciones/dentro-9dc4eb0.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego). Comprobado: los 8 archivos idénticos al build (SHA-256), `/`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403, Ingresar sin errores de consola.
- 2026-12-18: **publicado `23cd5a4`** en `app.dentro.mx` (aviso «Descarga dentro como app»; sin migraciones). Paquete `publicaciones/dentro-23cd5a4.zip`. Claude subió los 6 `assets` nuevos (el CSS no cambió) y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego). Comprobado: los 8 archivos idénticos al build (SHA-256), `/`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403, Ingresar sin errores de consola.
- 2026-12-18: **publicado `902a8d4`** en `app.dentro.mx` (corrección del zoom en el celular; sin migraciones). Paquete `publicaciones/dentro-902a8d4.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego). Comprobado: los 8 archivos idénticos al build (SHA-256), `/`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403.
- 2026-12-17: **publicado `a26c802`** en `app.dentro.mx` (M16-A: instalar en el celular; y «Mensajes de visitantes» de M14-B2; 0057 ya aplicada). Paquete `publicaciones/dentro-a26c802.zip`. Claude subió desde hPanel (cuenta de Diego) los 7 `assets`, los 4 PNG de `brand/`, `manifest.webmanifest`, `.htaccess` (reemplazo) y al final `index.html` (reemplazo). Comprobado: `assets`, ficha e `index.html` idénticos al build (SHA-256); los PNG los recomprime Hostinger (misma medida, se ven bien); ficha con `application/manifest+json`; `/`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403, Ingresar sin errores de consola y `dentro.mx` 200. Para volver atrás: `.htaccess` e `index.html` de `dentro-b42b5cb.zip`.
- 2026-12-17: **publicado `b42b5cb`** en `app.dentro.mx` (registro en modo día, «Mi resumen» corregido y con comisiones del mes; sin migraciones). Paquete `publicaciones/dentro-b42b5cb.zip`. Claude salió del acceso de administrador de Inver360 en hPanel (con permiso de Diego, sin cambiar nada ahí), subió los 7 `assets` nuevos y luego `index.html` (reemplazo). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-ClZnrOQr.js`, `/pacientes` y `/registro?plan=clinica` 200, `.htaccess` 403, el registro se ve claro con el sistema en modo nocturno y `dentro.mx` sin cambios. «Mi resumen» no se abrió en línea con una cuenta de doctor.
- 2026-12-17: **publicado `5f4e0c1` en `dentro.mx`** (M14-B1: página de inicio; la app no cambió). Paquete `publicaciones/sitio-5f4e0c1.zip`. Claude subió `assets`, `brand`, `index.html` y `.htaccess` a `public_html` desde hPanel (cuenta de Diego); no se reemplazó nada y `default.php` de Hostinger sigue ahí sin usarse. Comprobado: 5 archivos idénticos al build (SHA-256) y `compartir.png` recomprimida por el servidor de Hostinger (misma medida, se ve bien); `X-Robots-Tag: noindex`, HTTP → HTTPS, `.htaccess` 403; `app.dentro.mx` sin cambios (`index.html` idéntico, `/pacientes` y `/registro?plan=…` 200). Para volver atrás: quitar `index.html` y `.htaccess` de `public_html`.
- 2026-12-17: **publicado `410232f`** (M14-A: registro con plan y referido, modo nocturno, guía que sigue sola y portada de anuncios de 1600 × 900; 0056 ya aplicada). Paquete `publicaciones/dentro-410232f.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-BtU9gbT_.js`, `/pacientes`, `/anuncios` y `/registro?plan=clinica` 200, `.htaccess` 403.
- 2026-12-17: **publicado `df2b2e6`** (M15-B3: anuncios con imagen de portada, Inicio nuevo y submenú CRM; 0054 y 0055 ya aplicadas). Paquete `publicaciones/dentro-df2b2e6.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-C7a4Mr5W.js`, `/pacientes` y `/anuncios` 200, `.htaccess` 403, Ingresar carga sin errores de red.
- 2026-12-17: **publicado `aed7aa4`** (M15-B2-B: guía por sección, «?» en cada pantalla, Ayuda y soporte con pestañas; sin migraciones). Paquete `publicaciones/dentro-aed7aa4.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-C-nkajuR.js`, `/pacientes`, `/ayuda` y `/ayuda/guia/agenda` 200, `.htaccess` 403.
- 2026-12-16: **publicado `2577311`** (M15-B2-A: «Ayuda y soporte» y «Tickets de soporte»; 0053 ya aplicada). Paquete `publicaciones/dentro-2577311.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-SyygIdqP.js`, `/pacientes` y `/ayuda` 200, `.htaccess` 403.
- 2026-12-16: **publicado `a082fa7`** (M15-B1: avisos en dos campanas, dentro - Admin en otros colores y **registro abierto**; 0052 ya aplicada). Paquete `publicaciones/dentro-a082fa7.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-6WJOumDY.js`, `/pacientes` 200, `.htaccess` 403 y `/registro` muestra «Registra tu clínica».
- 2026-12-16: **publicado `9ab886b`** (M15-A: dentro - Admin, límites del plan y prueba de 30 días; migración 0051 ya aplicada, `invite-member` ya desplegada). Paquete `publicaciones/dentro-9ab886b.zip`. Claude salió del acceso de administrador de Inver360 en hPanel (con permiso de Diego), subió los 7 `assets` nuevos y luego `index.html` (reemplazo). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-m_wJxSPZ.js`, `/pacientes` 200.
- 2026-12-15: **publicado `3b1b661`** (E4-B2: recorrido F1–F4; sin migraciones). Paquete `publicaciones/dentro-3b1b661.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Se **vació la caché del CDN** de app.dentro.mx: guardaba la página de respaldo de `pdfBase` porque se consultó antes de subirlo. Comprobado: los 8 archivos idénticos al build (SHA-256, 3 rondas), `/pacientes` 200, `.htaccess` 403, Inicio con el orden nuevo y `/buscar?q=P-0012` encuentra el presupuesto.
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-31: **E6-A3 · Aviso de privacidad del perfil y «Eliminar lead»** (0065, ya aplicada; `public-profile` desplegada) integrada en `main` y subida con «Sí, integra y sube». 916 pruebas ×3, base TODO OK, los dos builds OK. Falta publicar la app.
- 2026-12-29: **Solicitudes repetidas del perfil** (0064, ya aplicada) integrada en `main` y subida con «Sí, integra y sube». 911 pruebas ×3, base TODO OK, los dos builds OK.
- 2026-12-29: **E6-A · Perfil público** (M13: página de la clínica, menú «Mi perfil», redes, compartir y estadísticas; 0062 y 0063) integrada en `main` y subida con «Sí, integra y sube». 911 pruebas ×3, base TODO OK, los dos builds OK. Publicada el 2026-12-29.
- 2026-12-21: **Ajuste del logo** (M10, sin migraciones) integrado en `main` y subido con «Sí, integra y sube». 849 pruebas, base TODO OK.
- 2026-12-21: **Alta de paciente desde el presupuesto** integrada en `main` con «Sí, integra y publica». 838 pruebas, base TODO OK.
- 2026-12-21: **Cantidad en el presupuesto** integrada en `main` con «Sí, integra y publica». 837 pruebas, base TODO OK.
- 2026-12-21: M8-D · **Aviso al doctor de una cita nueva** (0060) y **correo del equipo** (0061) integrados en `main` y subidos con «Sí, integra y publica». 836 pruebas, base TODO OK.
- 2026-12-20: M8-C · **Recordatorio en citas y eventos** (0059 `agenda_reminders`, `send-push` v2, cualquier minuto en la agenda) integrada en `main` y subida con «Sí, integra y publica». 825 pruebas, base TODO OK.
- 2026-12-19: M16-B2 · **Notificaciones al entrar** (ventana al abrir dentro como app y reactivación sola por persona; sin migraciones) integrada en `main` y subida. 801 pruebas, base TODO OK.
- 2026-12-19: M16-B · **Notificaciones en el celular** (0058 `push_notifications`, Edge Function `send-push`, tarjeta en Inicio e interruptor en Configuración) integrada en `main` y subida con «Sí, integra y publica», para que Diego la pruebe en su celular. 795 pruebas, base TODO OK.
- 2026-12-18: **Movimiento lateral en el celular** (selector de sucursal y textos largos; sin migraciones) integrado en `main` y subido. 745 pruebas, base TODO OK.
- 2026-12-18: **Saludo de Inicio** con enlace a la siguiente tarea de la guía (sin migraciones) integrado en `main` y subido. 732 pruebas, base TODO OK.
- 2026-12-18: **Barra superior y menú** (logotipo de dentro, buscador a la derecha, barra lila en celular, menú con partes fijas y brillos; sin migraciones) integrado en `main` y subido. 731 pruebas, base TODO OK.
- 2026-12-18: **Aviso «Descarga dentro como app»** (arriba de Inicio, con los pasos de iPhone; sin migraciones) integrado en `main` y subido. 729 pruebas, base TODO OK.
- 2026-12-18: **Zoom en el celular** (campos a 16 px en pantallas táctiles y sin zoom en la app instalada; sin migraciones) integrado en `main` y subido. 729 pruebas, base TODO OK.
- 2026-12-17: M16-A · **App en la pantalla de inicio** (ficha de la app, iconos y botón «Instalar» en la guía, Inicio y Configuración; sin migraciones) integrada en `main` y subida con «Sí, integra y publica», para que Diego la pruebe en su celular. 727 pruebas, base TODO OK.
- 2026-12-17: M14-B2 · **Chat para visitantes** (0057 `visitor_chat`, Edge Function `visitor-chat`, «Escríbenos» en `dentro.mx` y «Mensajes de visitantes» en dentro - Admin) integrada en `main` y subida. 720 pruebas, base TODO OK. Sin publicar.
- 2026-12-17: **Registro en modo día y «Mi resumen»** (`/registro` siempre claro; corrección del resumen de los doctores, que no cargaba; «Comisiones este mes»; sin migraciones) integrados en `main` y subidos. 695 pruebas, base TODO OK. Publicados el mismo día.
- 2026-12-17: M14-B1 · **Página de inicio de `dentro.mx`** (HTML estático en `site/`, precios desde `src/lib/plans.ts`, registro por plan, `noindex`; sin migraciones) integrada en `main` y subida. 693 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-17: M14-A · **Registro con plan y referido** (0056 `tenant_referrals`; plan elegido en el enlace, «¿Quién te recomendó?» solo para dentro - Admin; modo nocturno en Configuración; guía de inicio que guarda y sigue con la siguiente tarea; portada de anuncios de 1600 × 900 px) integrada en `main` y subida. 688 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-17: M15-B3 · **Anuncios** (0054 `announcements` y 0055 `announcement_images`: anuncios de la clínica y de dentro con imagen de portada, aviso en la campana; Inicio con la cabecera «Tu negocio, por dentro», Mi día con cobrado o comisiones de hoy, carrusel de anuncios y columnas; «Cómo va tu clínica»; submenú CRM) integrada en `main` y subida. 674 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-17: M15-B2-B · **Guía por sección** (15 artículos en el código, «?» con panel lateral en cada pantalla, «Ayuda y soporte» con pestañas Guía | Tickets, «Ver la guía» en Inicio; sin migraciones) integrada en `main` y subida. 656 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-16: M15-B2-A · **Tickets de soporte** (0053 `support_tickets`: «Ayuda y soporte» en la clínica con capturas, «Escríbenos» con el pedido escrito, «Tickets de soporte» en dentro - Admin, avisos en las dos campanas) integrada en `main` y subida. 647 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-16: M15-B1 · **Avisos en dos campanas** (0052 `account_notices`: avisos de cuenta para la gerencia y avisos de la plataforma por superadmin; entrada a dentro - Admin al iniciar sesión, dentro - Admin arriba del menú y en colores petróleo; registro abierto en el build de producción) integrada en `main` y subida. 637 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-16: M15-A · **dentro - Admin, planes y prueba de 30 días** (0051 `platform_plans`; límites del plan, solo lectura al vencer, panel con uso de Supabase y acciones con motivo, «Atiendo pacientes», días de prueba en Inicio, separador «Administración»; `invite-member` desplegada) integrada en `main` y subida. 626 pruebas, base TODO OK. Publicada el mismo día.
- 2026-12-16: E5 · **limpieza 0050** (ya no existe el seguimiento sin nota) integrada en `main` y subida. 607 pruebas, base TODO OK. Sin cambios en pantallas: no hace falta publicar.
- 2026-12-15: E5 · M9 · **Tablero del dueño** (0048 `owner_dashboard`; 0049 seguimiento con nota, historial y filas Presentados / En duda / Aceptados) integrada en `main` y subida. 607 pruebas, base TODO OK. Publicada el 2026-12-15.
- 2026-12-15: E4-B2 · **Recorrido F1–F4** (fechas en el día local, «Falta marcar si llegó», «Volver» al origen, «Nuevo presupuesto» en la ficha, buscador `/buscar`, Inicio reordenado con vínculos y tarjetas de citas, aviso de fecha pasada, «dentro» con las letras del logo) integrada en `main` y subida. 596 pruebas, base TODO OK. Sin migraciones. Publicada.
- 2026-12-14: E4-B1 · **Pendientes de M8** (0047: «Confirmar cita» que no regresa; franja «Eventos» en «Por unidad», tareas en Mes, enlace de evento a su sucursal, «Tarea hoy»/«Tarea vencida» en el Kanban) integrada en `main` y subida. 576 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-14: E4-A · **Actividad del paciente** (0046) integrada en `main` y subida. 570 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-14: E3 · M8-B2 · **Tareas con hora en la agenda y «Confirmar cita»** (0045) integrada en `main` y subida. 561 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-14: **Ajuste de diseño** (contenido a todo el ancho en escritorio, formularios centrados) integrado en `main` y subido. 554 pruebas.
- 2026-12-14: E3 · M8-B1 · **Eventos en el calendario** (0044) integrada en `main` y subida. 554 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-12: E3 · M8-A · **Tareas, notificaciones, recordatorios y vencidas** (0039–0043) integrada en `main` y subida. 542 pruebas, base TODO OK. Publicada el 2026-12-12.
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
