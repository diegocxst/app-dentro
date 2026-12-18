# Roadmap — dentro

## MVP (congelado el 2026-11-05; cambios aprobados por Diego: 2026-11-26 entra M7-B; 2026-12-11 entran M14 y M15 y dos ajustes; 2026-12-17 entra M16)

**Base `core-base`:** auth · multiempresa (`tenant_id`, RLS, RPC) · privacidad LFPDPPP/ARCO a nivel datos de salud · captación pública blindada · layout, tokens y mobile first · paginación en servidor · notificaciones internas · analítica sin cookies · Soporte V1 · feature flags · billing con Stripe (se activa con la empresa propia) · pruebas.

| # | Módulo | Alcance MVP |
|---|---|---|
| M1 | Leads | Kanban, origen y estado |
| M2 | Pacientes | Ficha 360 |
| M3 | Agenda | Por doctor, sillón y sucursal |
| M4 | Presupuestos / planes de tratamiento | Kanban de conversión, catálogo de tratamientos, PDF con la marca de la clínica |
| M5 | Pagos y abonos | Registro manual + link de pago por WhatsApp |
| M6 | Doctores y comisiones | Esquemas de comisión, reportes, horarios |
| M7 | Documentos / expediente Nivel 1 | Repositorio por paciente con bitácora |
| M7-B | Historia clínica estructurada (agregado el 2026-11-26) | Antecedentes y alertas médicas, exploración, diagnóstico CIE-10, plan de tratamiento → presupuesto, odontograma FDI, periodontograma simplificado, notas de evolución y firmas (NOM-004 y NOM-013). Ver `docs/historia-clinica.md`; incrementos HC-A a HC-D |
| M8 | Seguimientos, tareas y eventos | Tareas y recordatorios manuales (base lista para automatizar). **Ampliado el 2026-12-09:** eventos en el calendario (compromisos, juntas, cursos, comida, personales) que apartan horario; una tarea con hora se ve en la agenda |
| M9 | Dashboard del dueño | Orientado a acción |
| M10 | Configuración | Sucursales, sillones, horarios, tratamientos, usuarios y roles |
| M11 | Captación | Meta Lead Ads + formulario web → M1 |
| M12 | Crece tu clínica | Catálogo propio de servicios + solicitud + estados |
| M13 | Perfil público de la clínica | Mini-sitio + agendar / dejar datos → M1 |
| M14 | Página de inicio de dentro (agregado el 2026-12-11) | Qué es dentro, cómo funciona y sus herramientas; elegir plan Clínica o Consultorio; registro con **30 días de prueba sin tarjeta** y campo «¿Quién te recomendó?». El cobro de la membresía entra con B6 (Stripe y empresa propia). Antes del lanzamiento |
| M15 | Panel de la plataforma (agregado el 2026-12-11) | Para Diego y Lalo (superadmin, sin datos clínicos): clínicas y usuarios con plan, días de prueba y estatus (activar o suspender con motivo); uso por clínica (pacientes, citas, espacio de documentos); **anuncios y notificaciones** a todos o a una clínica (observación 8). Monitoreo de Supabase y Hostinger con enlaces a sus paneles. Cobros a clínicas con B6. Antes del lanzamiento |
| M16 | App en el celular (agregado el 2026-12-17) | dentro se agrega a la pantalla de inicio y se abre como app, con botón «Instala dentro en tu celular» para todo el equipo (M16-A); notificaciones al celular, también bloqueado, con los mismos avisos de la campana (M16-B). No es una app de App Store ni Google Play |

**Ajustes aprobados el 2026-12-11 (dentro del MVP):** ajustar el logo al subirlo (acercar, mover y llenar el recuadro; M10) y el campo de referido al registrarse (M14).

## Fase 2+ (después del MVP, en orden sugerido)
1. Seguimiento Ninja automático + WhatsApp API
2. App del paciente
3. Pagos dentro de la app y firma digital
4. Tienda de productos de la clínica
5. Tienda de plantillas
6. Galería antes/después
7. Lo que queda del expediente estructurado tras M7-B: periodontograma completo de 6 puntos (D2), personalización de la historia por clínica (D5, propuesto), interconsulta y referencia, hoja de egreso voluntario y antecedentes llenados por el paciente antes de la cita
8. Chatbot IA, Google Ads
9. Contratación y pago de servicios en línea; proveedores externos
10. Directorio / marketplace de clínicas
11. Facturación CFDI integrada
12. **Programa de referidos con premio** (por cada 3 clínicas referidas, 1 mes gratis): necesita el cobro de membresías (B6); el MVP ya guarda quién recomendó (2026-12-11)
13. **Finanzas ligeras:** gastos por categoría y utilidad del mes, sumando Cobros (M5) y Comisiones (M6); junto con CFDI. Entra antes si un piloto lo pide (2026-12-11)
14. **Portal del paciente** (detalle del punto 2, sugerencias del 2026-12-11): citas próximas con confirmar o cancelar, presupuestos y aceptarlos, saldo, pagos y recibos, indicaciones y recetas de sus notas, pedir cita o tratamiento nuevo en su clínica, antecedentes antes de la cita, recordatorios, encuesta y recomendar la clínica. Acceso con enlace seguro, bitácora y revisión legal P5

> Regla: una idea nueva se anota aquí y se evalúa al terminar el MVP. Entra antes solo si un piloto la pide o paga por ella.
