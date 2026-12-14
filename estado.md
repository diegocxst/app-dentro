# estado.md — dentro
Última actualización: 2026-12-14 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E3 · Módulos esenciales.** **M8-A · Tareas cerrada y publicada** (2026-12-12, `9f7f591`). **M8-B1 · Eventos cerrada e integrada en `main`** (2026-12-14, sin publicar). **Sigue: M8-B2** (tareas con hora en la agenda y «Confirmar cita»).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **M8-B1 · Eventos** (integrada el 2026-12-14, sin publicar).
- **En línea** (`app.dentro.mx`): publicado **`9f7f591`** (M8-A · Tareas, notificaciones, recordatorios y vencidas).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0044 aplicadas** (0044 · eventos, el 2026-12-14; la interfaz está en `main`, sin publicar). Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 44 migraciones aplicadas, 554 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — M8-B2 · Tareas con hora en la agenda y «Confirmar cita»
- **M8-B1 · Eventos cerrada e integrada** (2026-12-14, migración 0044 aplicada; detalle en `docs/historial.md`). **Falta publicarla** en `app.dentro.mx` (la base ya tiene la 0044; el sitio en línea no usa eventos hasta publicar).
- **Pendientes menores de M8-B1:** el enlace de la notificación abre la agenda de la sucursal activa (si el evento es de otra sucursal no se ve); en la vista «Por unidad» no se pintan eventos.
- **Qué entra en M8-B2:** tareas con hora en la agenda y «Confirmar cita» automática (proceso diario con `pg_cron` que crea la tarea para recepción por cada cita de mañana sin confirmar y la cierra al confirmarla).
- **Pendiente menor de M8-A:** la etiqueta «Tarea para hoy» en el Kanban de presupuestos.

## Lo próximo, en orden
1. **Publicar M8-B1** cuando Diego diga «Sí, publica» → **M8-B2** (tareas con hora en la agenda y «Confirmar cita»).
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
- 2026-12-14: E3 · M8-B1 · **Eventos en el calendario** (0044) integrada en `main` y subida. 554 pruebas, base TODO OK. Sin publicar.
- 2026-12-12: E3 · M8-A · **Tareas, notificaciones, recordatorios y vencidas** (0039–0043) integrada en `main` y subida. 542 pruebas, base TODO OK. Publicada el 2026-12-12.
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
