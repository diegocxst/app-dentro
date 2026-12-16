# Planes y precios — dentro (V1)
2026-12-16 · Estado: **APROBADO por Diego** · Reemplaza la decisión del 2026-11-23 (límites por plan, obs. 3).
Los precios son de lanzamiento y se revisan después de mostrarlos a 5–10 dentistas (P7). Todos los precios llevan **IVA incluido**.

## 1. Planes
| | **Consultorio** | **Clínica** |
|---|---|---|
| Para quién | Dentista independiente o emprendedor con su consultorio | Clínica con equipo de trabajo y posibilidad de varias sucursales |
| Mensual | **$399** | **$699** |
| Sucursales incluidas | 1 (no puede agregar más) | 1 (+ sucursales extra) |
| Doctores incluidos | 2 (dueña o dueño + 1) | 5 (contando a la dueña o el dueño si atiende) |
| Doctores extra | Hasta 3, a $99 c/u | Sin tope, a $99 c/u |
| Equipo (recepción y administración) | 1 cuenta (recepción o administración) | Ilimitadas |
| Sillones | Ilimitados | Ilimitados |
| Agenda, pacientes, historia clínica, odontograma, presupuestos, cobros, documentos | Completo | Completo |
| Comisiones | Sí | Sí + reportes por doctor y «Lo que queda para la clínica» |
| Multi-sucursal, anuncios internos | — | Sí |

**Sillones ilimitados:** no se cobran ni se anuncian límites. Tope técnico interno contra abuso (propuesta: 15 por sucursal).

## 2. Extras (mensuales, IVA incluido)
| Extra | Precio | Disponible en |
|---|---|---|
| Doctor extra | **$99** | Consultorio (máx. 3) y Clínica |
| Sucursal extra | **$199** (sin doctores; los doctores se comparten entre sucursales) | Clínica |

**Escalera de precios:** un Consultorio con sus 3 doctores extra paga $399 + $297 = **$696**, prácticamente lo mismo que la Clínica ($699), que además trae equipo ilimitado y gestión. A partir de 4–5 doctores, el cambio a Clínica se vende solo.

## 3. Formas de pago
| Pago | Consultorio | Clínica |
|---|---|---|
| Mensual | $399 | $699 |
| Anual normal (2 meses gratis) | $3,990 (≈ $333/mes) | $6,990 (≈ $583/mes) |
| **Anual de lanzamiento** | **$2,988 ($249/mes)** | **$4,788 ($399/mes)** |

- **Renovación del anual de lanzamiento:** al cumplir el año se renueva al **anual normal con 2 meses gratis** ($3,990 / $6,990). Se informa al contratar y en el recibo.
- **Fin de la promoción:** no se anuncia una fecha en la página de inicio (decisión de Diego). Sus condiciones y vigencia sí quedan escritas en los términos de la promoción (ver §6 y P5).
- **Meses sin intereses** (3 o 6) en el pago anual: propuesta para cuando exista el cobro (B6).
- **Prueba:** 30 días gratis sin tarjeta (M14), con el plan elegido.

**Ingreso neto sin IVA (referencia):** $399 → $343.97 · $699 → $602.59 · $249 → $214.66 · $99 → $85.34 · $199 → $171.55.

## 4. Quién cuenta como doctor
| Rol | ¿Cuenta? | Qué lo distingue en la app |
|---|---|---|
| Dueña o dueño que atiende | **Sí** | Tiene agenda y pacientes |
| Doctor y colaborador (con o sin acceso) | **Sí** | Columna en la agenda, puede ser tratante, escribe y firma historia, odontograma y notas, comisión |
| Pasante | No (máx. 3 por clínica) | Atiende, pero no ve montos ni comisiones |
| Recepción y administración | No | Sin agenda propia, no puede ser tratante, no escribe ni firma lo clínico, sin comisión |
| Dueña o dueño que no atiende | No | Solo gerencia |

El rol mismo evita el abuso: un doctor dado de alta como recepción no puede agendar a su nombre, ser tratante ni firmar.

## 5. Reglas en la app
- Los límites se guardan **por clínica** (plan, doctores incluidos, doctores extra, sucursales extra, cuentas de equipo) y se revisan al invitar a alguien, al cambiar su rol y al crear una sucursal.
- Al llegar al límite: «Ya tienes tus N doctores. Agrega otro por $99 al mes.» (sin cobro todavía: la gerencia lo pide y la plataforma lo activa).
- **Mientras no exista el cobro (B6):** Diego o Lalo suben los límites a mano desde el panel de la plataforma (M15).
- Bajar de plan: no se borra a nadie; las cuentas que pasen del límite quedan **sin acceso** hasta que se ajuste el plan (nada se borra en datos de salud).
- La página de inicio (M14) muestra estos planes, extras y formas de pago desde una sola fuente.

## 6. Pendientes
| # | Pendiente | Responsable |
|---|---|---|
| V1-1 | Almacenamiento por plan (propuesta: 10 GB Consultorio, 50 GB Clínica; $99 por cada 50 GB extra) | Diego |
| V1-2 | Extras en el plan anual: ¿se cobran mensual aparte o se suman al anual con el mismo descuento? | Diego |
| V1-3 | Condiciones escritas de la promoción de lanzamiento (vigencia o cupo, renovación) en los términos | Diego + revisión legal (P5) |
| V1-4 | Costos variables por clínica (Supabase de pago, correo, WhatsApp, comisión del cobro) para confirmar margen | Claude, al definir B6 |
| V1-5 | Mostrar los precios a 5–10 dentistas antes de publicarlos (P7) | Diego |

## 7. Después (Fase 2+)
- Plan **Red** para 3 o más sucursales, cotizado a la medida.
- Paquetes de **WhatsApp automático** y **almacenamiento** por uso.
- **Arranque asistido** (pasar pacientes desde Excel, catálogo y capacitación): pago único opcional, gratis en el plan anual.
- **Servicios de Greater Studio** dentro de la app (M12): campañas, contenido y sitio web.
- Comisión por links de pago (con cuentas conectadas, sin custodiar dinero) y referidos (ya en Fase 2).
