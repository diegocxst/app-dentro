# estado.md — dentro
Última actualización: 2026-12-14 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E3 · Módulos esenciales.** **M8-A · Tareas cerrada y publicada** (2026-12-12, `9f7f591`). **En curso: M8-B1 · Eventos** en la rama `feature/e3-m8b-eventos` (decisiones del 2026-12-12 en `docs/decisiones.md`); después M8-B2 (tareas con hora en la agenda y «Confirmar cita»).
- **GitHub** (`diegocxst/app-dentro`, `main` `e9de8c4`): todo hasta **M8-A · Tareas** (publicada).
- **En línea** (`app.dentro.mx`): publicado **`9f7f591`** (M8-A · Tareas, notificaciones, recordatorios y vencidas).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0044 aplicadas** (0044 · eventos, el 2026-12-14, aún sin publicar la interfaz). Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 44 migraciones aplicadas, 554 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — M8-B1 · Eventos (rama `feature/e3-m8b-eventos`, desde `main` `e9de8c4`)
- **Hecho y aplicado (2026-12-14):** migración **0044 `20261214000100_calendar_events.sql`** (+ rollback + suite `calendar_events_rls_isolation.sql`, 6 actores; 3 mutaciones detectadas: privacidad del detalle, doctor que aparta a otro, tope de un año). Interfaz: `src/lib/events.ts`, `src/data/events.ts`, `EventFormPage` (`/agenda/evento/nuevo` y `/agenda/evento/:id/editar`), `EventDetail`, eventos en la agenda (bloques punteados, «Ocupado», «Todo el día», listas de celular y conteo en Mes), aviso «Tiene un evento a esa hora» en Nueva cita y «Tienes N citas a esa hora» al guardar un evento, notificación `event` en la campana.
- **Valores por omisión que tomé (fila del 2026-12-14 en `docs/decisiones.md`, **aprobados por Diego** con «Sí, apruébalo y aplica»):** la persona apartada ve el detalle; editan quien lo creó, la persona apartada y la dueña/el dueño (y en los de todo el equipo, administración y recepción); dos eventos con hora de la misma persona no se enciman; el evento se quita de verdad; «Toda la serie» = este y los que no han pasado.
- **Verificación:** local (`tsc`, `eslint`, 553 pruebas ×3, `test:db` TODO OK, `build`) y en el proyecto real: `db push` de la 0044, suite remota «eventos: todas las pruebas pasaron», tipos regenerados (0001–0044), advisors sin errores (solo los WARN esperados de RPC `security definer` y contraseñas filtradas). Revisión visual en `localhost`: se creó y se quitó un «Evento ficticio de prueba» (mar 15 dic) en la clínica de Diego; sin errores en consola.
- **Ajuste de Diego (2026-12-14):** los eventos de todo el día van en turquesa suave (`ALL_DAY_BLOCK`) y tienen una franja bajo el nombre del doctor (Día: «Todo el día · título»), bajo la fecha (Semana: «Evento · persona») y en el Mes (franja bajo la fecha). Revisado en `localhost` con un evento ficticio (creado y quitado).
- **Siguiente paso:** pruebas guiadas de Diego; con su resultado, «Sí, integra y sube».
- **Pendiente menor:** el enlace de la notificación abre la agenda de la sucursal activa (si el evento es de otra sucursal no se ve); en la vista «Por unidad» no se pintan eventos (apartan a personas, no unidades).
- **M8-B2 después:** tareas con hora en la agenda y «Confirmar cita» automática (proceso diario con `pg_cron` que crea la tarea para recepción por cada cita de mañana sin confirmar y la cierra al confirmarla).
- **Pendiente menor de M8-A:** la etiqueta «Tarea para hoy» en el Kanban de presupuestos.

## Lo próximo, en orden
1. **M8-B1 Eventos → M8-B2** (tareas con hora en la agenda y «Confirmar cita»).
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
- 2026-12-12: **publicado `9f7f591`** en `app.dentro.mx` (M8-A: tareas, notificaciones, recordatorios, vencidas con «¿Qué pasó?» y cambios de Configuración sin refrescar; 0039–0043 ya aplicadas). Paquete `publicaciones/dentro-9f7f591.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (sesión de Diego en Chrome). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` responde 200, `.htaccess` sigue protegido (403) y la app carga `index-BdN_x8cW.js` con sesión.
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-12: E3 · M8-A · **Tareas, notificaciones, recordatorios y vencidas** (0039–0043) integrada en `main` y subida. 542 pruebas, base TODO OK. Publicada el 2026-12-12.
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
