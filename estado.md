# estado.md — dentro
Última actualización: 2026-12-10 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-10)
- **Fase E3 · Módulos esenciales.** M7-B · Historia clínica: **HC-D2a cerrada y publicada**; **HC-D2b publicada**; sigue **M8 · Tareas y eventos**.
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **HC-D2b · Notas firmadas y lo realizado en el PDF y en ARCO**.
- **En línea** (`app.dentro.mx`): publicado **`825fceb`** (HC-D2b notas firmadas y lo realizado en el PDF y en ARCO, títulos Dr./Dra.).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0038 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 38 migraciones aplicadas, 511 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## PUBLICADA — HC-D2b · Notas firmadas y lo realizado en el PDF y en ARCO
- Rama `feature/e3-hc-d2b`. Migración **0037 `notes_in_print`** (**aplicada** el 2026-12-10): `private.signed_notes` (firmadas con adendas y lo realizado, de la más antigua a la más reciente; sin borradores). `clinical_history_print` lleva las notas **solo si quien lo saca puede verlas** (`notes_included`; si no, el PDF avisa) y el odontograma actual con lo realizado (fecha y doctor). `export_patient_data` lleva **siempre** las notas y, en cada marca, lo realizado y lo reabierto. Auditoría del PDF: solo si llevó notas.
- Suite `notes_in_print_rls_isolation.sql`; 3 mutaciones detectadas (PDF siempre con notas, borradores en las notas, PDF sin lo realizado). Ajuste en `history_print_rls_isolation.sql` (la auditoría ahora trae `notes`).
- Interfaz: sección «Notas de evolución» en el PDF de la historia y en el de ARCO; «Realizado» en el odontograma del PDF; `summarizeNote`/`planDoneLine` en `src/lib/evolutionNotes.ts`. Sin cambios de tipos (las RPC no cambian de firma).
- Aplicada: suites notes_in_print, history_print, plan_follow_up, evolution_notes, notes_staff_access y arco pasan en el proyecto real; tipos regenerados (sin cambios); advisors sin avisos nuevos. Revisión visual (ficha ficticia): el PDF y ARCO se generan sin errores. Hasta publicar, el PDF en `app.dentro.mx` muestra lo realizado como «Plan».
- Ajustes de Diego (2026-12-11): título «Dr./Dra.» en los nombres de los PDF (migración **0038 `print_titles`, aplicada** el 2026-12-11; suites notes_in_print, history_print, arco y evolution_notes pasan en el proyecto real; tipos sin cambios; advisors sin avisos nuevos), aviso «sin notas» en pantalla en vez de en el PDF, y ARCO baja el PDF solo y el JSON con su botón. 512 pruebas.
- **Pruebas guiadas de Diego: aprobadas** (2026-12-11).
- **Publicada** el 2026-12-11 (`825fceb`).
- Preguntas abiertas de HC-D1 (no bloquean): sugerir la cita más reciente cuando no hay una hoy (hoy: solo la de hoy); ventana para editar después de firmar (recomendado: no).

## Lo próximo, en orden
1. **HC-D2b** publicada (cerrar M7-B: pasar su detalle a `docs/historial.md`). Preguntas abiertas de HC-D1 (no bloquean): sugerir la cita más reciente cuando no hay una hoy; ventana para editar después de firmar (recomendado: no).
2. **M8 · Tareas y eventos** (alcance ampliado el 2026-12-09): tareas con «Recordarme si no responde» (presupuestos, P20) y «Tareas de hoy» en Mi día, y **eventos en el calendario** que apartan horario (aviso y pregunta al agendar encima; el equipo ve «Ocupado»).
3. **E4** procesos de punta a punta (F1–F4) → **E5** M9 tablero con datos reales → **E6** integraciones (M11 Meta, link de pago con cuentas de la clínica —B6—, M13 perfil público, Google Calendar).
4. **Antes del lanzamiento (aprobado el 2026-12-11):** M14 página de inicio con 30 días de prueba y campo de referido, M15 panel de la plataforma con anuncios, y ajuste del logo. Referidos con premio, finanzas ligeras y portal del paciente quedan en Fase 2+ (`docs/roadmap.md`).
5. **Al final (decisión de Diego):** guía de pruebas por módulo para Diego y su cuñada.

## Pendientes de Diego (no bloquean E3)
- **P5** revisión legal (aviso de privacidad, contrato, **firmas en pantalla antes de usarlas con pacientes reales**). Pacientes reales solo después de P5 y con un proyecto de Supabase de producción de pago (ver `docs/despliegue.md`).
- **Protección de contraseñas filtradas** en Supabase Auth (plan de pago).
- **B6** cuentas de Mercado Pago/Stripe (E6) · **B5** revisión de la app de Meta (Lalo, M11) · **P6** pricing · **P7** validar con dentistas.
- Revisar con su contador el **precio sin desglose de IVA** (CFDI en Fase 2).
- Limpiar la copia suelta en `public_html/assets` de `dentro.mx`.
- Propuestas sin decidir: agendar **fuera de horario** con motivo (gerencia); vista de **solicitudes ARCO de toda la clínica**; arrastrar tarjetas en los Kanban; horario por doctor.
- Observaciones de Diego y su etapa: `docs/observaciones.md` (límites por plan, landing con 30 días gratis, anuncios: decididas, falta etapa).

## Datos ficticios en dev (no son reales; no borrar sin permiso)
- Clínica de Diego «Dientitos». Sucursal principal, sillones No.1 y No.2, horario 09:00–20:00.
- Pacientes ficticios: «Paciente Ficticio Prueba» (`ce3d88e9-aac9-4ae1-8950-3e3b3059cddf`, con documento, ARCO atendida, cita, presupuesto P-0001 aceptado y pago R-0001), «Lead Ficticio Prueba» convertido (`9f76352f-4001-44cc-b7e0-57aae75550df`), y otras fichas de prueba (Ana Díaz, Ficticio, Firma Ficticia Uno, Juanito perez, Ramer Ficticio).
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-11: **publicado `825fceb`** en `app.dentro.mx` (HC-D2b notas firmadas y lo realizado en el PDF y en ARCO, títulos Dr./Dra., JSON de ARCO con su botón; 0037 y 0038 ya aplicadas). Paquete `publicaciones/dentro-825fceb.zip`; Claude subió los 6 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (sesión de Diego en Chrome). Comprobado: los archivos idénticos al build (SHA-256, CSS sin cambio), `/pacientes` responde 200, `.htaccess` sigue protegido (403) y la app carga `index-BnWDI0GF.js` con sesión.
- 2026-12-10: **publicado `59010ed`** en `app.dentro.mx` (HC-D2a plan realizado desde la nota y «Reabrir»; la 0036 ya estaba aplicada). Paquete `publicaciones/dentro-59010ed.zip`; Claude subió los 6 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (sesión de Diego en Chrome). Comprobado: los archivos idénticos al build (SHA-256, CSS sin cambio), `/pacientes` responde 200, `.htaccess` sigue protegido (403) y la app carga `index-BqQsPRK9.js` con sesión.
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-11: E3 · M7-B · **HC-D2b Notas firmadas y lo realizado en el PDF y en ARCO** (0037 + 0038 títulos) integrada en `main` y subida.
- 2026-12-10: E3 · M7-B · **HC-D2a Plan realizado desde la nota y «Reabrir»** (0036) integrada en `main` y subida.
- 2026-12-10: E3 · M7-B · **HC-D1 Notas de evolución** (0034) + **permiso de lectura de notas** (0035) + ajuste **«Editar cita»** integrados en `main` y subidos.
- 2026-12-09: E3 · M7-B · **HC-B2b PDF de la historia y ARCO completa** (0033) integrada en `main` y subida. Incluye los ajustes de Diego (cédula opcional en el PDF, avisos al guardar, sin versión nueva si no hay cambios) y el arreglo de una prueba de ARCO con fecha fija.
- 2026-12-08: E3 · M7-B · **HC-B2a Firmas en pantalla y cédula** (0032) integrada en `main` y subida (`75c8910`).
