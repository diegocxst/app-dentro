# estado.md — dentro
Última actualización: 2026-12-16 · Por: Diego (con Claude)

> **Punto de retorno.** Leer esto primero al abrir una conversación. Solo lo vigente.
> Historia completa (módulos E1–E3, verificaciones, publicaciones e integraciones anteriores, bloqueos, infraestructura): `docs/historial.md`. Leer la sección de un módulo **antes de tocarlo**.

## Dónde estamos (2026-12-14)
- **Fase E4 · Procesos.** E3 cerrada y publicada (M8-B2, `90dce4d`). **E4-A · Actividad del paciente** cerrada y publicada (`ec8b2d2`). E4-B1 · pendientes de M8 publicada (`9b32f70`). **E4-B2 · recorrido F1–F4** integrada, subida y **publicada** (2026-12-15).
- **GitHub** (`diegocxst/app-dentro`, `main`): todo hasta **E4-B2 · Recorrido F1–F4** (publicada).
- **En línea** (`app.dentro.mx`): publicado **`3df20fa`** (E5 · Tablero del dueño, 2026-12-15).
- **Supabase** (`dentro-dentistas-app`, **el mismo proyecto para `localhost` y `app.dentro.mx`**): migraciones **0001–0050 aplicadas**. Una migración que endurece reglas afecta al sitio en línea hasta publicar.
- **Números:** 50 migraciones aplicadas, 607 pruebas de la app, Edge Functions `invite-member` y `document-url` desplegadas.

## M15-A · Panel de la plataforma (en curso, rama `feature/e3-m15-plataforma`)
- **Orden decidido por Diego (2026-12-16):** M15 → M14 (página de inicio) → ajuste del logo → E6-A perfil público; luego el resto de E6. Planes y precios V1 en `docs/planes.md`. Decisiones de M14 y M15 en `docs/decisiones.md` (registro abierto sin casilla; Diego asume el riesgo de pacientes reales antes de P5).
- **Hecho (2026-12-16):** migración **0051** `platform_plans` (plan = `kind`; prueba de 30 días `trial_ends_at` y **solo lectura al vencer** vía `can_write`; límites por triggers: doctores, equipo, pasantes, sucursales y 15 sillones, error `DL001`; «Atiendo pacientes» `memberships.attends`; RPC `plan_usage`, `set_member_attends`, `platform_overview`, `platform_tenants`, `platform_update_plan`, `platform_set_trial`; clínicas existentes → Clínica, activas, sin prueba y con los extras que necesiten) + rollback + suite de 6 actores (3 mutaciones fallan donde deben) — commit `2af29e6`. Interfaz: `/plataforma` (solo superadmin, también sin clínica propia): uso de la base y documentos con aviso al 80 %, usuarios, clínicas por estatus y por semana, enlaces a Supabase y Hostinger; lista paginada con búsqueda y filtro; extender o activar la prueba, cambiar plan y extras, suspender, reactivar o cancelar, siempre con motivo. Avisos en la clínica: «Te quedan N días de prueba» (dueña, desde 7 días antes) y «Tu prueba de 30 días terminó». «Atiendo pacientes» en Mi perfil (gerencia). Mensajes del límite en doctores, sucursales e invitaciones (la Edge Function `invite-member` traduce `DL001`: **hay que volver a desplegarla** al aplicar). Tipos con aviso PROVISIONAL. Fake con las mismas reglas.
- **Verificación:** tsc, eslint, **624 pruebas ×3**, base TODO OK, build OK. Falta revisión visual (necesita 0051 aplicada) y pruebas guiadas de Diego.
- **Al aplicar 0051:** queda en solo lectura cualquier clínica de prueba creada después (30 días); Dientitos y las existentes quedan activas sin prueba. Diego (y Lalo) deben estar en `private.platform_admins` para ver el panel.

## E5 · M9 Tablero del dueño (publicada 2026-12-15)
- Decisiones de Diego registradas (2026-12-15, `docs/decisiones.md`): como `Main.dc.html` dentro de «Tu negocio, por dentro»; periodo Semana/Mes/Año; recepción sin montos; una RPC de solo lectura. Valores por omisión de Claude en la misma fecha (sin seguimiento, comparación al mismo día, etc.).
- **Hecho (2026-12-15):** migración **0048** `owner_dashboard` + rollback + suite de 6 actores (3 mutaciones fallan donde deben) — commit `9863dc6`. Interfaz: `src/lib/dashboard.ts`, `src/data/dashboard.ts`, `src/components/home/OwnerDashboard.tsx` en Inicio (gerencia y recepción, con y sin guía), «Saldos por cobrar» abre Cobros › Saldos (`?vista=saldos`), fake con las mismas reglas, 10 pruebas nuevas. Tipos regenerados.
- **Verificación:** tsc, eslint, **606 pruebas ×3**, base TODO OK, build OK.
- **Aplicada (2026-12-15, «Sí, apruébalo y aplica»):** 0048 en `dentro-dentistas-app`; suite en el proyecto real OK; tipos regenerados (0001–0048, sin provisionales); advisors sin novedades (el aviso esperado de RPC `security definer` y el de contraseñas filtradas). Revisión visual en `localhost` con los datos de Dientitos: escritorio y móvil, Semana/Mes/Año, consola sin errores nuevos. No cambia lo publicado (la versión en línea no llama a la función).
- **E5-B (pedido de Diego tras sus pruebas, 2026-12-15):** migración **0049** (`quote_followups`, `mark_quote_followup(p_quote, p_note)` con nota obligatoria, `list_quote_followups`, `owner_dashboard` con filas) + rollback + suite de 6 actores (3 mutaciones) — commit `1c8a337`. Interfaz: «Registrar seguimiento» pide «¿Qué pasó en el seguimiento?» y el presupuesto muestra su historial; reenviar por WhatsApp lo registra solo; en el tablero, filas **Presentados / En duda / Aceptados (N)** con hasta 4 tarjetas que abren el presupuesto y «Ver más»; la frase de acción va unida a «Presupuestos sin seguimiento», debajo. tsc, eslint, **607 pruebas ×3**, base TODO OK, build OK.
- **Ojo al publicar:** la versión de un argumento de `mark_quote_followup` se queda para app.dentro.mx; quitarla en una migración después de publicar E5.
- **0049 aplicada (2026-12-15):** suites remotas OK (seguimiento, tablero y presupuestos), tipos regenerados (0001–0049), advisors sin novedades. Revisión visual del tablero en `localhost` (filas y frase unida, tema oscuro); el formulario del seguimiento lo prueba Diego.
- **Pruebas guiadas de Diego (todo E5): todo bien (2026-12-15).**
- **Diego aprobó e integró (2026-12-15, «Sí, integra y sube»).** **Publicada el mismo día** («Sí, publica»): 8 archivos subidos a `public_html/app`, SHA-256 iguales a `dist/`, `/pacientes` responde 200 y el tablero se ve en app.dentro.mx. Zip en `publicaciones/dentro-3df20fa.zip`. **Limpieza (rama `feature/e5-limpieza`, «Sí, hazla»):** migración **0050** quita la versión de un argumento de `mark_quote_followup` + rollback; suites de tablero, avisos, presupuestos y seguimiento usan la versión con nota; 3 mutaciones fallan donde deben; tipos con aviso PROVISIONAL; fake igual que la base. tsc, eslint, 607 pruebas ×3, base TODO OK, build OK. **Aplicada (2026-12-15, «Sí, apruébalo y aplica»):** solo 0050 en el dry-run; suites remotas OK (seguimiento, tablero, presupuestos y avisos); tipos regenerados (0001–0050, sin provisionales); advisors sin novedades (106 RPC `security definer`, una menos, y contraseñas filtradas). No cambia lo publicado. **Prueba guiada de Diego en app.dentro.mx: todo bien (2026-12-16).** Integrada en `main` y subida el mismo día.

## E4-B2 · recorrido F1–F4 (publicada 2026-12-15)
- Decisiones en `docs/decisiones.md` (2026-12-14, E4-B2): lo que ya existe, escritorio y móvil; lo pequeño se corrige, lo grande se anota; fichas «Recorrido … Ficticio»; Diego inicia sesión por rol.
- **Recorrido hecho como dueño (2026-12-14, `localhost`, fichas ficticias):** F1 lead → contactado → valoración (17 dic, 11:00) → paciente EXP-0008; F2 presupuesto P-0012 ($950) → WhatsApp (sin descargar PDF) → tarea a 3 días → aceptado (la tarea se cerró sola) → abono R-0012 ($300); F3 citas de hoy 18:00 (No asistió) y 19:00 (Llegó) → cobro R-0013 ($200); F4 Seguimientos y Comisiones (1–15 dic). Escritorio y móvil, consola sin errores.
- **Corregido (con pruebas que fallan sin la corrección):** (1) **fechas en UTC:** la vista previa, «Presentado el …» y los PDF de presupuesto, comprobante e historia clínica ponían el día siguiente después de las 18:00 (nuevo `src/lib/dates.ts`); (2) **«Mi día»:** las citas de hoy que ya terminaron sin marcar «Llegó»/«No asistió» se mostraban como si no existieran → nueva lista «Falta marcar si llegó»; (3) **«Volver»/«Cancelar»** al agendar desde un lead o un paciente regresan a su ficha, y en «Registrar pago» respetan `?volver=`; (4) el resumen de la ficha sin presupuestos ofrece **«Nuevo presupuesto»**. Sin migraciones.
- **Pedidos de Diego (2026-12-15), hechos con pruebas:** Inicio con vínculos en cada tarjeta; citas de hoy en tarjetas miniatura (4 más cercanas + «Ver las N en la agenda»); aviso de fecha u hora pasada al agendar cita o evento (solo avisa); **buscador conectado** (`/buscar`: pacientes, presupuestos y leads; folio `P-0012`, `EXP-0008`, nombre o teléfono). Revisado en `localhost` (escritorio y móvil).
- **Pruebas guiadas de Diego de esos pedidos: todo bien (2026-12-15).**
- **Orden de Inicio (Diego, 2026-12-15), hecho con pruebas:** guía → Mi día → Avisos (3 y «Ver más») → «Tu negocio, por dentro» con las letras del logo (`src/brand/BrandWord.tsx`, claro y oscuro) → «¿Tienes dudas?». 596 pruebas ×3, base TODO OK, build OK. Falta que Diego lo pruebe.
- **Anotado para que decida Diego:** (a) «Presupuestos sin seguimiento» y las cifras de «Tu negocio, por dentro» en Inicio (dicen «Aparece cuando registres tu primer pago» aunque ya hay pagos) → **E5**; (b) un lead con valoración ya agendada sigue ofreciendo «Agendar valoración»; (c) el mensaje de WhatsApp del lead no usa lo que le interesa; (d) «Nueva cita» desde la ficha no preselecciona al doctor tratante; (e) «No asistió» no ofrece reagendar ni crear tarea; (f) en Comisiones dice «Producción de Propietario» (usa el título de la clínica); (g) en el equipo hay un usuario de Recepción «Sin nombre».
- **Diego aprobó e integró (2026-12-15, «Sí, integra y sube»).** Ficha «Lead Recorrido Ficticio» (EXP-0008) **archivada**; sus citas siguen en la agenda (varias son de las pruebas de Diego). Publicada el mismo día.
- **Datos ficticios del recorrido (cuenta de Diego):** lead/paciente «Lead Recorrido Ficticio» (EXP-0008, tel. 55 0000 0001), citas 17 dic 11:00, 14 dic 18:00 (No asistió) y 19:00 (Llegó), 15 dic 16:00 y 17:30 con Luis Cast, P-0012 aceptado, pagos R-0012 y R-0013.

## Lo próximo, en orden
1. **M15-A** aplicar y probar; **M15-B** anuncios y notificaciones.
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
- La guía de inicio de Diego en 1/7 es porque él desmarcó las tareas; no es un error.

## Publicación (las anteriores en `docs/historial.md`)
- 2026-12-15: **publicado `3b1b661`** (E4-B2: recorrido F1–F4; sin migraciones). Paquete `publicaciones/dentro-3b1b661.zip`; Claude subió los 7 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde hPanel (cuenta de Diego, sin aviso de administrador). Se **vació la caché del CDN** de app.dentro.mx: guardaba la página de respaldo de `pdfBase` porque se consultó antes de subirlo. Comprobado: los 8 archivos idénticos al build (SHA-256, 3 rondas), `/pacientes` 200, `.htaccess` 403, Inicio con el orden nuevo y `/buscar?q=P-0012` encuentra el presupuesto.
- 2026-12-14: **publicado `9b32f70`** (E4-B1: pendientes de M8; 0047 ya aplicada). Paquete `publicaciones/dentro-9b32f70.zip`; Claude subió los 6 archivos nuevos de `assets` y luego `index.html` (reemplazo) desde el Administrador de archivos de hPanel (cuenta de Diego, sin aviso de administrador). Comprobado: los 8 archivos idénticos al build (SHA-256), `/pacientes` 200, `.htaccess` 403, y la app carga `index-CTmAX4U4.js` con sesión en «Por unidad».
- Cómo publicar: `docs/despliegue.md` → «Cada publicación después de la primera» (administrador de archivos de Hostinger, carpeta `public_html/app`).

## Integración (las anteriores en `docs/historial.md`)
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
