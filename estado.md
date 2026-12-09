# estado.md — dentro
Última actualización: 2026-12-09 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-08)
- **Fase E3 · Módulos esenciales.** En curso M7-B · Historia clínica (`docs/historia-clinica.md`).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **HC-B2b · PDF y ARCO**.
- **En línea** (`app.dentro.mx`): publicado **`fb918e5`** (HC-B2b).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0033 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 33 migraciones, 477 pruebas de la app (en la rama de HC-B2b), Edge Functions `invite-member` y `document-url` desplegadas.

## EN CURSO — HC-B2b · PDF de la historia y ARCO completa
- Integrada en `main` y subida (2026-12-09). Migración **0033** `20261208000400_history_print` **aplicada en dev**; tipos reales; suites `history_print`, `signatures`, `clinical_exam` y `arco` pasan en el proyecto real.
- Hecho: botón **«Descargar PDF»** en «Declaración y firmas» (PDF con la franja de la clínica, identificación, antecedentes con alertas, exploración, tablas de odontograma y periodonto, firmas o espacios en blanco con aviso si hubo cambios; queda en la bitácora). El PDF de ARCO suma exploración, odontograma (con lo anulado), periodonto y firmas con imagen, huella e IP.
- Ajustes de Diego (2026-12-08): sin cédula, el PDF ya no muestra esa línea; «Guardar y validar» avisa en verde «Guardamos y validamos la historia clínica.»; sin cambios no crea otra versión y avisa «La historia ya estaba guardada y validada. No hay cambios nuevos.» (si estaba sin validar, solo la valida). Es una regla de la interfaz; la base sigue aceptando un guardado igual.
- Pruebas guiadas de Diego **aprobadas** (2026-12-09), con los pasos 6 y 7 de los ajustes.
- **Publicada** en `app.dentro.mx` (2026-12-09). HC-B2b cerrada.
- **Pruebas guiadas** (en `localhost:5173`, solo fichas ficticias):
  1. Como doctor, en una ficha ficticia con antecedentes validados: Historia clínica → «Declaración y firmas» → «Descargar PDF». Baja `historia-clinica-<nombre>-<fecha>.pdf` con la franja de la clínica, identificación, antecedentes con alertas en rojo, exploración, tablas del odontograma y periodonto, y la declaración con espacios en blanco.
  2. Firmar la historia y volver a descargar: el PDF lleva las dos firmas con nombre, cédula y huella.
  3. Marcar algo en el odontograma y descargar: aviso «Hay cambios desde la firma…» y espacios en blanco.
  4. Como dueño, Privacidad → «Exportar datos»: el PDF de ARCO trae exploración, odontograma (con lo anulado), periodonto, firmas con su imagen y «PDF de la historia clínica» en la bitácora.
  5. Recepción no ve la pestaña.
  6. Con un doctor **sin cédula** en su perfil, firmar y descargar: la firma del odontólogo sale sin la línea «Cédula profesional».
  7. En Antecedentes, cambiar algo y «Guardar y validar»: aviso verde «Guardamos y validamos la historia clínica.». Pulsarlo otra vez sin cambiar nada: aviso «La historia ya estaba guardada y validada. No hay cambios nuevos.» y «Versiones anteriores» no suma otra.

## Lo próximo, en orden
1. Cerrar **HC-B2b** (arriba).
2. **HC-D · Notas de evolución:** ligadas a la cita, inmutables con adenda, odontograma de seguimiento (`docs/historia-clinica.md` §7).
3. **M8 · Tareas:** incluye «Recordarme si no responde» (presupuestos, P20) y «Tareas de hoy» en Mi día.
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
