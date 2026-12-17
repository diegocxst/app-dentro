# estado.md — dentro
Última actualización: 2026-12-17 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E4 · Procesos.** E3 cerrada y publicada (M8-B2, `90dce4d`). **E4-A · Actividad del paciente** cerrada y publicada (`ec8b2d2`). E4-B1 · pendientes de M8 publicada (`9b32f70`). **E4-B2 · recorrido F1–F4** integrada, subida y **publicada** (2026-12-15).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **M15-B2-B · Guía por sección** (publicada 2026-12-17).
- **En línea** (`app.dentro.mx`): publicado **`aed7aa4`** (M15-B2-B · Guía por sección, 2026-12-17).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0053 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 53 migraciones aplicadas, 656 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## M15-B2-B · Guía por sección (publicada, 2026-12-17)
- **Decisiones de Diego (2026-12-17, `docs/decisiones.md`):** artículos en el código, uno por pantalla, «?» con panel lateral (hoja en móvil), «Ayuda y soporte» con pestañas Guía | Tickets.
- **Hecho (sin migración):** `src/lib/help.ts` con 15 artículos (3 a 6 pasos, «Ten en cuenta» y relacionados; cada rol ve los de sus secciones), buscador sin acentos y el artículo de cada pantalla. «?» en la barra superior (escritorio y móvil, no en dentro - Admin) que abre el panel con «Ver toda la guía» y «Escríbenos» (ticket de duda «Duda sobre <artículo>»); el panel va en un portal para quedar sobre la barra inferior en móvil. `/ayuda` abre en «Guía» (buscador y tarjetas); «Tickets» en `?vista=tickets` (ahí regresan «Volver», «Cancelar» y los avisos sin ticket). `/ayuda/guia/:id` muestra el artículo. «Ver la guía» en «¿Tienes dudas?» de Inicio. 9 pruebas nuevas.
- **Verificación:** tsc, eslint, **656 pruebas ×3**, base TODO OK, build OK. Revisión visual en `localhost` (recepción en Dientitos): panel de Agenda en escritorio, guía en `/ayuda` y hoja de Pacientes en móvil; sin errores en consola. **Pruebas guiadas y textos de los artículos: Diego, todo bien (2026-12-17).**

## Lo próximo, en orden
1. **M15-B3 · Anuncios** (rama nueva `feature/e3-m15-b3-anuncios` desde `main`). **Decisiones ya tomadas (2026-12-17, `docs/decisiones.md`):** publica la gerencia (dueño y administración) para su equipo y la plataforma a todas las clínicas o a una y a todo el equipo o solo la gerencia; página «Anuncios» en el menú, aviso en la campana y tarjeta en Inicio con los no leídos; título, texto, enlace y fecha de fin opcionales, sin imágenes; se archiva, no se borra. **Retomar en el paso 3 del ciclo** (rama, migración 0054 con suite de 6 actores y mutaciones). Reusar el patrón de avisos de 0052 (`account_notices`) y de 0053 (`support_tickets`).
2. **M14** página de inicio en `dentro.mx` con precios (`docs/planes.md`), 30 días de prueba y referido; **ajuste del logo**.
3. **E6:** E6-A perfil público (M13), Google Calendar; Meta (B5) y link de pago (B6) cuando estén listos. Referidos con premio, finanzas ligeras y portal del paciente quedan en Fase 2+ (`docs/roadmap.md`).
4. **Al final (decisión de Diego):** guía de pruebas por módulo para Diego y su cuñada.

## Pendientes de Diego (no bloquean E3)
- **P5** revisión legal (aviso de privacidad, contrato, **firmas en pantalla antes de usarlas con pacientes reales**). Pacientes reales solo después de P5 y con un proyecto de Supabase de producción de pago (ver `docs/despliegue.md`).
- **Protección de contraseñas filtradas** en Supabase Auth (plan de pago).
- **B6** cuentas de Mercado Pago/Stripe (E6) · **B5** revisión de la app de Meta (Lalo, M11) · **P6** pricing · **P7** validar con dentistas.
- Revisar con su contador el **precio sin desglose de IVA** (CFDI en Fase 2).
- Limpiar la copia suelta en `public_html/assets` de `dentro.mx`.
- Preguntas abiertas de HC-D1: sugerir la cita más reciente cuando no hay una hoy; ventana para editar después de firmar (recomendado: no).
- Propuestas sin decidir: agendar **fuera de horario** con motivo (gerencia); vista de **solicitudes ARCO de toda la clínica**; arrastrar tarjetas en los Kanban; horario por doctor.
- Observaciones de Diego y su etapa: `docs/observaciones.md` (límites por plan, landing con 30 días gratis, anuncios: decididas, falta etapa).

## Datos ficticios en dev (no son reales; no borrar sin permiso)
- Clínica de Diego «Dientitos». Sucursal principal, sillones No.1 y No.2, horario 09:00–20:00.
- Pacientes ficticios: «Paciente Ficticio Prueba» (`ce3d88e9-aac9-4ae1-8950-3e3b3059cddf`, con documento, ARCO atendida, cita, presupuesto P-0001 aceptado y pago R-0001), «Lead Ficticio Prueba» convertido (`9f76352f-4001-44cc-b7e0-57aae75550df`), y otras fichas de prueba (Ana Díaz, Ficticio, Firma Ficticia Uno, Juanito perez, Ramer Ficticio).
- Ticket de soporte ficticio **#4 «Prueba ficticia de soporte»** (Dientitos, abierto por `hola.grater`, «En proceso») y el que Diego abrió en sus pruebas guiadas.
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-17: **publicado `aed7aa4`** (M15-B2-B: guía por sección, «?» en cada pantalla, Ayuda y soporte con pestañas; sin migraciones). Paquete `publicaciones/dentro-aed7aa4.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-C-nkajuR.js`, `/pacientes`, `/ayuda` y `/ayuda/guia/agenda` 200, `.htaccess` 403.
- 2026-12-16: **publicado `2577311`** (M15-B2-A: «Ayuda y soporte» y «Tickets de soporte»; 0053 ya aplicada). Paquete `publicaciones/dentro-2577311.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-SyygIdqP.js`, `/pacientes` y `/ayuda` 200, `.htaccess` 403.
- 2026-12-16: **publicado `a082fa7`** (M15-B1: avisos en dos campanas, dentro - Admin en otros colores y **registro abierto**; 0052 ya aplicada). Paquete `publicaciones/dentro-a082fa7.zip`. Claude subió los 7 `assets` nuevos y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-6WJOumDY.js`, `/pacientes` 200, `.htaccess` 403 y `/registro` muestra «Registra tu clínica».
- 2026-12-16: **publicado `9ab886b`** (M15-A: dentro - Admin, límites del plan y prueba de 30 días; migración 0051 ya aplicada, `invite-member` ya desplegada). Paquete `publicaciones/dentro-9ab886b.zip`. Claude salió del acceso de administrador de Inver360 en hPanel (con permiso de Diego), subió los 7 `assets` nuevos y luego `index.html` (reemplazo). Comprobado: los 8 archivos idénticos al build (SHA-256), `/` sirve `index-m_wJxSPZ.js`, `/pacientes` 200.
- 2026-12-15: **publicado `3b1b661`** (E4-B2: recorrido F1–F4; sin migraciones). Paquete `publicaciones/dentro-3b1b661.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Se **vació la caché del CDN** de app.dentro.mx: guardaba la página de respaldo de `pdfBase` porque se consultó antes de subirlo. Comprobado: los 8 archivos idénticos al build (SHA-256, 3 rondas), `/pacientes` 200, `.htaccess` 403, Inicio con el orden nuevo y `/buscar?q=P-0012` encuentra el presupuesto.
- 2026-12-14: **publicado `9b32f70`** (E4-B1: pendientes de M8; 0047 ya aplicada). Paquete `publicaciones/dentro-9b32f70.zip`; Claude subió los 6 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` 200, `.htaccess` 403, y la app carga `index-CTmAX4U4.js` con sesión en «Por unidad».
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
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
