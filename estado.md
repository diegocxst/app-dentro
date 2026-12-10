# estado.md — dentro
Última actualización: 2026-12-09 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-09)
- **Fase E3 · Módulos esenciales.** En curso M7-B · Historia clínica, **HC-D1 · Notas de evolución** (`docs/historia-clinica.md` §3.17). HC-B2b cerrada (detalle en `docs/historial.md`).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **HC-B2b · PDF y ARCO**.
- **En línea** (`app.dentro.mx`): publicado **`fb918e5`** (HC-B2b).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0035 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 35 migraciones, 498 pruebas de la app (en la rama del ajuste), Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — HC-D1 · Notas de evolución (rama `feature/e3-hc-d1-notas`)
- Decisiones de Diego (2026-12-09, `docs/decisiones.md`): HC-D se parte en **D1 notas** y **D2 seguimiento** (plan del odontograma «realizado» desde la nota, notas en el PDF y en ARCO). Firma con **«Firmar nota»** (sesión, nombre, cédula, fecha, hora y huella); cita **sugerida, no obligatoria**; escriben como en el odontograma; recepción y administración **no ven** las notas.
- **Migración 0034** `20261209000100_evolution_notes` **aplicada en dev** (2026-12-09); suites `evolution_notes`, `odontogram`, `clinical_exam` y `signatures` pasan en el proyecto real; tipos reales; advisors sin avisos nuevos: `evolution_notes` (borrador → firmada inmutable, o descartada con motivo) y `evolution_note_addenda` (inmutables). RPC `save_evolution_note`, `sign_evolution_note`, `discard_evolution_note`, `add_evolution_addendum`, `evolution_notes` (paginada). Suite `evolution_notes` y 3 mutaciones detectadas (firma de otro, editar firmada, administración ve).
- **Interfaz:** sub-pestaña «Notas de evolución» en Historia clínica: nueva nota (cita de hoy sugerida, tratamiento del catálogo, procedimiento, piezas, evolución, signos vitales opcionales, cambios de diagnóstico y pronóstico, indicaciones, medicamentos), «Guardar borrador», «Guardar y firmar», «Firmar nota», «Editar», «Descartar» con motivo, adendas, «Ver notas anteriores» y «Agendar la próxima cita» al firmar.
- Verificación local: tsc, eslint, vitest ×3 (489), `test:db` y build OK.
- Revisión visual en `localhost:5173` (ficha ficticia, sin guardar): carga citas y catálogo reales, sin errores en consola.
- **Falta:** pruebas guiadas de Diego (se quedó en el paso 1: agendó la cita en otro día y no encontró cómo editarla → ajuste «Editar cita» en `feature/e3-ajuste-editar-cita`).

## EN CURSO — Ajuste «Editar cita» (rama `feature/e3-ajuste-editar-cita`, sale de la de HC-D1)
- El botón «Reagendar» ahora dice **«Editar cita»** (y la pantalla, «Editar cita»); el detalle de la cita se abre **a la vista** (panel flotante a la derecha en pantallas medianas, hoja abajo en el celular; al lado como siempre en pantallas grandes) y se cierra con «Cerrar», tocando fuera o con Escape. La pestaña **Citas** de la ficha tiene **«Editar»** en las citas programadas o confirmadas. Sin migración.
- Verificación: tsc, eslint, vitest ×3 (491), build OK; revisión visual en escritorio y celular.
- Arreglo: al guardar una adenda el formulario se queda cargando → ahora se cierra y avisa junto a la nota. Texto de ayuda junto a «Agregar adenda».
- **Permiso de lectura de notas** (pedido de Diego, `docs/decisiones.md`): **migración 0035** `20261209000200_notes_staff_access` (**aplicada en dev** el 2026-12-09; suites `notes_staff_access`, `evolution_notes` y `core` pasan en el proyecto real; tipos reales; advisors sin avisos nuevos): columnas `tenants.notes_read_admin` y `notes_read_reception` (apagadas), RPC `set_notes_access` (solo la dueña o el dueño), `private.can_see_notes` las toma en cuenta. Suite `notes_staff_access` y 3 mutaciones detectadas (admin sin permiso, admin cambia el permiso, recepción con el permiso de admin). Interfaz: tarjeta **Permisos** en «Tu equipo» (solo la dueña o el dueño) y la pestaña de notas en solo lectura para admin y recepción con permiso.
- Verificación: tsc, eslint, vitest ×3 (498), `test:db` y build OK.
- Revisión visual: la tarjeta «Permisos» carga con las dos casillas apagadas, sin errores en consola.
- **Falta:** que Diego lo pruebe y retome las pruebas guiadas de HC-D1 desde el paso 1.

## Lo próximo, en orden
1. Cerrar **HC-D1** (arriba).
2. **HC-D2 · Seguimiento:** la nota marca como «realizado» el plan del odontograma; notas en el PDF de la historia y en ARCO.
3. **M8 · Tareas y eventos** (alcance ampliado el 2026-12-09): tareas con «Recordarme si no responde» (presupuestos, P20) y «Tareas de hoy» en Mi día, y **eventos en el calendario** que apartan horario (aviso y pregunta al agendar encima; el equipo ve «Ocupado»).
4. **E4** procesos de punta a punta (F1–F4) → **E5** M9 tablero con datos reales → **E6** integraciones (M11 Meta, link de pago con cuentas de la clínica —B6—, M13 perfil público, Google Calendar).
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
- 2026-12-09: **publicado `fb918e5`** en `app.dentro.mx` (HC-B2b PDF de la historia y ARCO completa). Paquete `publicaciones/dentro-fb918e5.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` desde el Administrador de archivos (sesión de Diego en Chrome). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` responde 200, `.htaccess` sigue protegido y la app carga `index-DUf6Dube.js` con sesión. Los `assets` viejos siguen en el servidor (no estorban).
- 2026-12-08: **publicado `75c8910`** en `app.dentro.mx` (HC-B2a firmas en pantalla y cédula). Paquete `publicaciones/dentro-75c8910.zip`; se subieron los 7 archivos nuevos de `assets` y luego `index.html`. Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` responde y la app carga `index-eDdZ6lH-.js` con sesión.
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
- 2026-12-09: E3 · M7-B · **HC-B2b PDF de la historia y ARCO completa** (0033) integrada en `main` y subida. Incluye los ajustes de Diego (cédula opcional en el PDF, avisos al guardar, sin versión nueva si no hay cambios) y el arreglo de una prueba de ARCO con fecha fija.
- 2026-12-08: E3 · M7-B · **HC-B2a Firmas en pantalla y cédula** (0032) integrada en `main` y subida (`75c8910`).
