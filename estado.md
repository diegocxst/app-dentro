# estado.md — dentro
Última actualización: 2026-12-14 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E4 · Procesos.** E3 cerrada y publicada (M8-B2, `90dce4d`). **E4-A · Actividad del paciente** en la rama `feature/e4-actividad`, **0046 aplicada**; cerrada y publicada (`ec8b2d2`). **Sigue: E4-B1 · pendientes de M8** (rama `feature/e4-pendientes`, decisiones registradas el 2026-12-14). Después: **E4-B2** recorrido F1–F4.
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **E4-A · Actividad del paciente** (publicada).
- **En línea** (`app.dentro.mx`): publicado **`ec8b2d2`** (E4-A · Actividad del paciente).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0046 aplicadas** (0046 solo agrega funciones de lectura; la versión en línea no la usa aún). Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 46 migraciones aplicadas, 570 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — E4-A · Actividad del paciente (rama `feature/e4-actividad`)
- Decisiones de E4 en `docs/decisiones.md` (2026-12-14): E4-A Actividad, E4-B recorrido F1–F4 con los pendientes menores de M8.
- **Hecho:** migración **0046** `patient_activity` (solo lectura, calculada; cada fuente con su regla de lectura; el pasante no ve presupuestos ni pagos), rollback, suite de 6 actores + pasante y 3 mutaciones detectadas; tarjeta **«Actividad»** en el resumen de la ficha (15 y «Ver más», hasta 200); tipos regenerados. 570 pruebas, base TODO OK.
- **Aplicada (2026-12-14):** 0046 en Supabase, suite en el proyecto real OK, tipos regenerados, advisors sin avisos nuevos, revisión visual en `localhost` con la ficha «Paciente Ficticio Prueba» (escritorio y móvil, «Ver más», sin errores). **Pruebas guiadas de Diego: todo bien (2026-12-14).** Integrada, subida y **publicada** el 2026-12-14 (`ec8b2d2`).
- **Pendientes menores de M8-B1:** el enlace de la notificación abre la agenda de la sucursal activa; en la vista «Por unidad» no se pintan eventos. **De M8-B2:** en la vista Mes no se pintan tareas; una «Confirmar cita» anulada y luego eliminada se vuelve a crear en la siguiente corrida si la cita sigue para mañana.
- **Pendiente menor de M8-A:** la etiqueta «Tarea para hoy» en el Kanban de presupuestos.
- **Dato ficticio de la revisión:** tarea «Prueba ficticia en la agenda» (14 dic, 19:30, hecha) en la cuenta de Diego.

## Lo próximo, en orden
1. **E4-B1** pendientes de M8 → **E4-B2** recorrido F1–F4 → **E5** M9 tablero con datos reales → **E6** integraciones (M11 Meta, link de pago con cuentas de la clínica —B6—, M13 perfil público, Google Calendar).
2. **Antes del lanzamiento (aprobado el 2026-12-11):** M14 página de inicio con 30 días de prueba y campo de referido, M15 panel de la plataforma con anuncios, y ajuste del logo. Referidos con premio, finanzas ligeras y portal del paciente quedan en Fase 2+ (`docs/roadmap.md`).
3. **Al final (decisión de Diego):** guía de pruebas por módulo para Diego y su cuñada.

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
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-14: **publicado `ec8b2d2`** (E4-A: Actividad del paciente; 0046 ya aplicada). Paquete `publicaciones/dentro-ec8b2d2.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` 200, `.htaccess` 403, y la app carga `index-C-hDMAtY.js` con la tarjeta «Actividad» en la ficha.
- 2026-12-14: **publicado `90dce4d`** (M8-B2: tareas con hora en la agenda y «Confirmar cita»; 0045 ya aplicada). Paquete `publicaciones/dentro-90dce4d.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` 200, `.htaccess` 403, y la app carga `index-n9Pr9A_0.js` con sesión y la franja «Mis tareas».
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-14: E4-A · **Actividad del paciente** (0046) integrada en `main` y subida. 570 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-14: E3 · M8-B2 · **Tareas con hora en la agenda y «Confirmar cita»** (0045) integrada en `main` y subida. 561 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-14: **Ajuste de diseño** (contenido a todo el ancho en escritorio, formularios centrados) integrado en `main` y subido. 554 pruebas.
- 2026-12-14: E3 · M8-B1 · **Eventos en el calendario** (0044) integrada en `main` y subida. 554 pruebas, base TODO OK. Publicada el 2026-12-14.
- 2026-12-12: E3 · M8-A · **Tareas, notificaciones, recordatorios y vencidas** (0039–0043) integrada en `main` y subida. 542 pruebas, base TODO OK. Publicada el 2026-12-12.
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
