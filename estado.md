# estado.md — dentro
Última actualización: 2026-12-10 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-10)
- **Fase E3 · Módulos esenciales.** M7-B · Historia clínica: **HC-D1 · Notas de evolución cerrada** (publicada y probada por Diego el 2026-12-10). **En curso HC-D2a** (rama `feature/e3-hc-d2`).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **HC-D1 · Notas de evolución** (con «Editar cita» y el permiso de lectura de notas).
- **En línea** (`app.dentro.mx`): publicado **`607e751`** (HC-D1 notas de evolución, «Editar cita» y permiso de lectura de notas).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0036 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 36 migraciones, 505 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — HC-D2a · Plan realizado desde la nota y «Reabrir» (rama `feature/e3-hc-d2`)
- Decisiones del 2026-12-10 en `docs/decisiones.md` (HC-D2 en dos: **D2a** realizado y reabrir; **D2b** notas en el PDF y ARCO).
- **Base (0036, aplicada en dev el 2026-12-10):** la nota guarda en su contenido el plan que realiza (`plan`); al **firmar** pasa a «realizado» (fecha y doctor de la firma); `reopen_odontogram_entry` lo regresa a pendiente con motivo (lo realizado queda «reabierto», se agrega una marca pendiente igual y sigue en los mismos presupuestos); el odontograma dibuja lo realizado como trabajo hecho (también por fecha); `save_quote` acepta marcas ya realizadas que ya estaban en ese presupuesto. Suite `plan_follow_up` + 3 mutaciones detectadas.
- **Interfaz:** casillas «Plan del odontograma que hiciste en esta atención» en la nota; la nota firmada dice «Plan realizado» (y si se reabrió); en el odontograma, «Realizado · fecha · doctor» y botón «Reabrir» con motivo; el plan y «Crear presupuesto» ya no toman lo realizado.
- **Verificación:** tsc, eslint, vitest ×3 (505), `test:db` TODO OK, build OK. En el proyecto real: suites `plan_follow_up`, `evolution_notes`, `odontogram`, `plan_to_quote`, `perio_history`, `notes_staff_access` y `core` pasaron; tipos reales 0001–0036; advisors sin novedad (solo `reopen_odontogram_entry` en la advertencia de siempre). Revisión visual: odontograma y notas cargan con 0036 sin errores (la ficha ficticia no tiene plan; no se crearon datos).
- **Pruebas guiadas de Diego: aprobadas (2026-12-10).** **Falta:** «Sí, integra y sube». El PDF aún no muestra lo realizado: entra en D2b.

## CERRADA — HC-D1 · Notas de evolución
- Publicada (`607e751`) y probada por Diego el 2026-12-10: notas, «Editar cita», arreglo de la adenda y **permiso de lectura de notas** («Permisos» en «Tu equipo»). Detalle en `docs/historial.md`.
- Preguntas abiertas (no bloquean): sugerir la cita más reciente cuando no hay una hoy (hoy: solo la de hoy); ventana para editar después de firmar (recomendado: no).

## Lo próximo, en orden
1. **HC-D2 · Seguimiento:** D2a (en curso) y **D2b** notas firmadas con adendas y lo realizado en el PDF de la historia y en ARCO.
2. **M8 · Tareas y eventos** (alcance ampliado el 2026-12-09): tareas con «Recordarme si no responde» (presupuestos, P20) y «Tareas de hoy» en Mi día, y **eventos en el calendario** que apartan horario (aviso y pregunta al agendar encima; el equipo ve «Ocupado»).
3. **E4** procesos de punta a punta (F1–F4) → **E5** M9 tablero con datos reales → **E6** integraciones (M11 Meta, link de pago con cuentas de la clínica —B6—, M13 perfil público, Google Calendar).
4. **Al final (decisión de Diego):** guía de pruebas por módulo para Diego y su cuñada.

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
- 2026-12-10: **publicado `607e751`** en `app.dentro.mx` (HC-D1 notas de evolución + permiso de lectura de notas + «Editar cita»). Paquete `publicaciones/dentro-607e751.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el nuevo Administrador de archivos de hPanel (sesión de Diego en Chrome). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` responde 200, `.htaccess` sigue protegido (403) y la app carga `index-CaEcqkM9.js` con sesión y la tarjeta «Permisos».
- 2026-12-09: **publicado `fb918e5`** en `app.dentro.mx` (HC-B2b PDF de la historia y ARCO completa). Paquete `publicaciones/dentro-fb918e5.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` desde el Administrador de archivos (sesión de Diego en Chrome). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` responde 200, `.htaccess` sigue protegido y la app carga `index-DUf6Dube.js` con sesión. Los `assets` viejos siguen en el servidor (no estorban).
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-10: E3 · M7-B · **HC-D1 Notas de evolución** (0034) + **permiso de lectura de notas** (0035) + ajuste **«Editar cita»** integrados en `main` y subidos.
- 2026-12-09: E3 · M7-B · **HC-B2b PDF de la historia y ARCO completa** (0033) integrada en `main` y subida. Incluye los ajustes de Diego (cédula opcional en el PDF, avisos al guardar, sin versión nueva si no hay cambios) y el arreglo de una prueba de ARCO con fecha fija.
- 2026-12-08: E3 · M7-B · **HC-B2a Firmas en pantalla y cédula** (0032) integrada en `main` y subida (`75c8910`).
