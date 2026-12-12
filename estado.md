# estado.md — dentro
Última actualización: 2026-12-11 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-11)
- **Fase E3 · Módulos esenciales.** **M7-B · Historia clínica cerrada** (HC-D2b publicada el 2026-12-11; detalle en `docs/historial.md`). **En curso: M8-A · Tareas** en la rama `feature/e3-m8a-tareas` (decisiones del 2026-12-11 en `docs/decisiones.md`; M8-B · Calendario después).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **HC-D2b · Notas firmadas y lo realizado en el PDF y en ARCO**.
- **En línea** (`app.dentro.mx`): publicado **`825fceb`** (HC-D2b notas firmadas y lo realizado en el PDF y en ARCO, títulos Dr./Dra.).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0042 aplicadas** (0039–0042 en la rama M8-A, sin publicar). Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 42 migraciones aplicadas, 537 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — M8-A · Tareas (rama `feature/e3-m8a-tareas`, sin subir)
- Migración **0039 `tasks`** (local, **sin aplicar**): tabla `tasks` (fecha obligatoria, hora opcional, responsable, ligada a paciente, lead o presupuesto), RPC `create_task`, `update_task`, `set_task_status` (hecha, reabrir, anular con motivo), `list_tasks` (paginada), `task_bell` y `mark_tasks_seen` (campana calculada); las tareas abiertas de un presupuesto se cierran solas al aceptarlo o perderlo.
- Suite `tasks_rls_isolation.sql` pasa; 3 mutaciones detectadas (doctor ve tareas de pacientes ajenos, lead asignable a un doctor, no se cierra al perder). `test:db` TODO OK.
- **Interfaz:** tipos ⚠️ PROVISIONALES de `tasks`; `src/lib/tasks.ts` (reglas), `src/lib/taskAssignees.ts`, `src/data/tasks.ts`; **Seguimientos** (P24: Mías / De toda la clínica, Pendientes / Hechas / Anuladas, «Ver más» paginado) y **Nueva tarea / Tarea** (P25: fecha, hora opcional, responsable, nota, marcar hecha, anular con motivo); **«Tareas de hoy» en Mi día**; **campana** con número (nuevas, vencidas y de hoy); **«Recordarme si no responde»** al enviar un presupuesto (P20, a 3 días; avisa si ya hay uno); «Crear tarea de seguimiento» en la ficha y el presupuesto, y «Crear tarea» en el lead. Fake con las reglas de 0039.
- Verificación: tsc, eslint, vitest ×3 (**522**), `test:db` TODO OK y build OK.
- **Aplicada** (2026-12-11, con «Sí, apruébalo y aplica»): **0039** en el proyecto real; suites tasks, quotes, payments, quote_doctor_attended, plan_to_quote, patient_credit, leads y core pasan en el proyecto real; tipos reales 0001–0039; advisors sin avisos nuevos (solo el `security definer` ejecutable esperado de las 6 RPC nuevas). Revisión visual (sin crear datos): Seguimientos, Nueva tarea desde la ficha ficticia, campana y «Tareas de hoy» en móvil cargan sin errores. El trigger en `quotes` ya corre en línea; sin tareas no cambia nada.
- **Ajustes de Diego tras revisar (2026-12-11, decisiones en `docs/decisiones.md`):** migración **0040 `notifications`** (**aplicada** el 2026-12-11: suites notifications, tasks, quotes, payments y core pasan en el proyecto real; tipos reales 0001–0040; advisors sin avisos nuevos): notificaciones guardadas por persona (te asignan una tarea, tu tarea es hoy o venció, terminaron o anularon tu encargo, presupuesto 3 días sin respuesta; `event` queda para M8-B); `list_notifications` ('recent' = no abiertas + abiertas hasta 48 h; 'all' = 15 días + no abiertas), `open_notifications` (una, las de una tarea o todas) y `delete_task` (solo anuladas, con sus avisos; auditoría sin contenido). Suite `notifications_rls_isolation.sql` + 3 mutaciones detectadas (48 h, eliminar pendiente, acceso a lo ligado). `task_bell` y `mark_tasks_seen` quedan sin uso. **Interfaz:** campana que se mueve mientras haya sin abrir (respeta «reducir movimiento»), no abiertas con fondo lavanda y punto; página **/notificaciones** con «Marcar todas como leídas»; tarjeta **«Avisos»** en Inicio; **«Eliminar tarea»** en anuladas (con confirmación); tarea desde un presupuesto **llena** (folio, a 3 días, título · total · plan); en el resumen del paciente, **Tareas pendientes** y **Presupuestos**. 530 pruebas. Revisión visual sin crear datos: Inicio con «Avisos», /notificaciones, resumen de la ficha ficticia con sus tareas y presupuestos, y la tarea llena desde P-0001 (sin guardar).
- **Recordatorio previo y menú (2026-12-11, pedido de Diego):** migración **0041 `task_reminders`** (**aplicada** el 2026-12-11: suites task_reminders, notifications, tasks, quotes y core pasan en el proyecto real; tipos reales 0001–0041; advisors sin avisos nuevos): `tasks.remind_minutes` (a la hora, 10/30 min, 1/2 h, 1 día antes; requiere hora), notificación `task_reminder` a quien tiene la tarea, `set_task_reminder`; suite `task_reminders_rls_isolation.sql` + 3 mutaciones detectadas. Interfaz: campo **Recordatorio** en la tarea, campana que se revisa cada minuto, **«Notificaciones» en el menú**. 534 pruebas. Revisión visual sin guardar: el campo Recordatorio se activa al poner hora y «Notificaciones» aparece en el menú.
- **Cuándo avisa una tarea (2026-12-11, decisión de Diego):** migración **0042 `task_notice_timing`** (**aplicada** el 2026-12-11: suites task_notice_timing, task_reminders, notifications, tasks, quotes y core pasan en el proyecto real —se acotaron a la clínica de prueba unos conteos que contaban datos de toda la base—; tipos reales 0001–0042; advisors sin avisos nuevos): crear no avisa; a la hora de la tarea (sin hora, 7:00), al recordatorio y «vencida» a las 7:00 del día siguiente; nada avisa si su momento ya había pasado al agendarla (`tasks.schedule_set_at`, trigger que lo fija y limpia avisos al mover la tarea). Suite `task_notice_timing_rls_isolation.sql` + 3 mutaciones detectadas; suites de 0040 y 0041 ajustadas. 535 pruebas.
- **Cambios sin refrescar el navegador (2026-12-11, reporte de Diego):** al guardar en Configuración se recargan también las sucursales (antes la agenda seguía con el horario viejo), y al entrar a otra sección o volver a la pestaña la app revisa en segundo plano la clínica y sus sucursales; si nada cambió no se redibuja. Sin migración. Pruebas: guardar el horario y abrir la agenda; cambio hecho por otra persona visible al volver a la agenda. 537 pruebas.
- **Falta:** pruebas guiadas de Diego → «Sí, integra y sube» → publicar. Sin hacer en M8-A: la etiqueta «Tarea para hoy» en el Kanban de presupuestos.

## Lo próximo, en orden
1. **M8 · Tareas y eventos** (alcance ampliado el 2026-12-09): tareas con «Recordarme si no responde» (presupuestos, P20) y «Tareas de hoy» en Mi día, y **eventos en el calendario** que apartan horario (aviso y pregunta al agendar encima; el equipo ve «Ocupado»).
2. **E4** procesos de punta a punta (F1–F4) → **E5** M9 tablero con datos reales → **E6** integraciones (M11 Meta, link de pago con cuentas de la clínica —B6—, M13 perfil público, Google Calendar).
3. **Antes del lanzamiento (aprobado el 2026-12-11):** M14 página de inicio con 30 días de prueba y campo de referido, M15 panel de la plataforma con anuncios, y ajuste del logo. Referidos con premio, finanzas ligeras y portal del paciente quedan en Fase 2+ (`docs/roadmap.md`).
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
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-11: **publicado `825fceb`** en `app.dentro.mx` (HC-D2b notas firmadas y lo realizado en el PDF y en ARCO, títulos Dr./Dra., JSON de ARCO con su botón; 0037 y 0038 ya aplicadas). Paquete `publicaciones/dentro-825fceb.zip`; Claude subió los 6 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (sesión de Diego en Chrome). Comprobado: los archivos idénticos al build (SHA-256, CSS sin cambio), `/pacientes` responde 200, `.htaccess` sigue protegido (403) y la app carga `index-BnWDI0GF.js` con sesión.
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
