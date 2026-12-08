# Odontograma interactivo — dentro
Incremento **HC-C** de M7-B (Historia clínica). Estado: **APROBADA por Diego el 2026-11-30** (propuesta del 2026-11-26; decisiones O1–O4 en §6 y en `docs/decisiones.md`).
Maqueta: `docs/diseno/pantallas/Odontograma.dc.html` (también en el lienzo de diseño V3 → sección «Historia clínica»).

## 1. Qué resuelve
- NOM-013-SSA2-2015 9.2.2.8–9: odontograma **inicial** y **de seguimiento**, nomenclatura **FDI**.
- Une la exploración con el dinero: lo que el doctor marca como **plan** se convierte en presupuesto (M4) con un clic.
- Es la pantalla más vistosa del producto: sirve para la demo de venta.

## 2. Pantalla (pestaña «Odontograma» de la Historia clínica)
1. **Encabezado del paciente** con barra de alertas médicas (alergias, anticoagulantes, etc.).
2. **Controles:** dentición Permanente / Temporal / Mixta · «Registrar en» **Hallazgos** o **Plan** · fecha y doctor del odontograma · Historial.
3. **Herramientas (paleta):** Caries, Fractura, Resina, Amalgama, Sellador (por superficie) · Ausente, Extracción, Endodoncia, Corona, Implante, Prótesis (pieza completa) · Borrar.
4. **Arcadas FDI:** 18–11 | 21–28 y 48–41 | 31–38; temporal 55–51 | 61–65 y 85–81 | 71–75; mixta muestra las cuatro.
   - Cada pieza tiene **dos vistas** (formato clásico de odontograma):
     - **Silueta anatómica** (vista vestibular): corona + raíces según el tipo de pieza. Incisivos, caninos y premolares con 1 raíz; primer premolar superior con 2; molares superiores con 3 e inferiores con 2. Superiores con la raíz hacia arriba, inferiores invertidos. Temporales a menor tamaño.
     - **Círculo de 5 superficies** (vista oclusal): anillo en 4 sectores (V, L/P, M, D) + centro (O o I). Es lo que se toca para marcar.
   - Lo que refleja la silueta: corona/prótesis rellena la corona; endodoncia = conducto naranja en las raíces; implante = tornillo en lugar de raíz; extracción = × roja; ausente = pieza atenuada con ×. Lo planeado se ve igual pero con trazo punteado violeta.
   - M y D se invierten por cuadrante; I en anteriores (x1–x3), O en posteriores.
   - Debajo del número, etiqueta de pieza completa (Co, Endo, Imp, Ext).
   - Siluetas **propias** en SVG (no copiar imágenes de otros sistemas).
5. **Panel de la pieza:** nombre («Primer molar inferior derecho»), silueta y superficies en grande, hallazgos y plan, **periodonto simplificado** (sondaje máx. mm, movilidad 0–III, sangrado), historial con fecha y doctor, «Marcar pieza como sana».
6. **Plan desde el odontograma:** lista pieza / tratamiento / superficies / precio del catálogo → **«Crear presupuesto con este plan»** (abre P19 con las partidas precargadas).

### Convención visual
| Capa | Estilo | Por qué |
|---|---|---|
| Hallazgo a tratar (caries, fractura) | relleno rojo `error` | convención clínica: rojo = patología |
| Trabajo existente (resina, corona…) | relleno azul `info` | convención clínica: azul = realizado |
| Planeado | borde punteado `violet` | se distingue sin depender del color |
- **Cada marca lleva su letra** (C, R, A, S, F, Co, Endo, Imp…): accesible y legible en impresión en blanco y negro.
- Superficies con `aria-label` («46 Distal, caries, planeado resina»); navegación con teclado.

### Dispositivos
- **Escritorio y tablet:** edición completa (es donde el doctor trabaja en el sillón).
- **Móvil:** se marca en el panel de la pieza (tocar la pieza en las arcadas solo la elige). O3 cambió el 2026-12-08; antes era solo consulta.

## 3. Modelo de datos (ajusta §6 de `historia-clinica.md`)
**Registro de eventos, no estado mutable.** Nunca se sobrescribe una marca: se agrega una nueva o se anula con motivo.

`odontogram_entries`
| Campo | Notas |
|---|---|
| `id`, `tenant_id`, `patient_id` | FK compuesta `(tenant_id, patient_id)` |
| `tooth` smallint | CHECK: FDI válido (11–18, 21–28, 31–38, 41–48, 51–55, 61–65, 71–75, 81–85) |
| `surface` text null | `O`,`I`,`M`,`D`,`V`,`L`,`P`; NULL = pieza completa |
| `condition` text | catálogo fijo (CHECK o tabla `odontogram_conditions` global) |
| `layer` text | `finding` / `plan` |
| `status` text | `active` / `done` (plan realizado) / `voided` |
| `treatment_id` null | solo `plan`: liga al catálogo M10 para el precio |
| `evolution_note_id` null | cuando una nota marca el plan como hecho (HC-D) |
| `void_reason`, `voided_by`, `voided_at` | anular con motivo |
| `recorded_by`, `recorded_at` | doctor y hora (NOM-004 5.10) |

`perio_entries` (simplificado): `tooth`, `probing_max_mm` (0–15), `bleeding` bool, `mobility` (0–3), `recorded_by`, `recorded_at`.

**Lectura:** vista o RPC `get_odontogram(patient_id, at timestamptz default now())` → última marca activa por `(tooth, surface, layer)`. El parámetro `at` permite ver el **odontograma inicial** (fecha de la primera exploración firmada) y cualquier corte de seguimiento.

**Escritura (RPC `security definer`):**
- `record_odontogram_entries(p_patient_id, p_entries jsonb)` — lote; valida FDI, superficie según pieza (I solo en anteriores x1–x3 y temporales x1–x3; O en posteriores), rol doctor (o dueña/dueño que también es doctor) con `can_see_patient`.
- `void_odontogram_entry(p_id, p_reason)` — motivo obligatorio (`coalesce(char_length(btrim(x)),0) > 0`).
- `record_perio_entry(...)`.
- `create_quote_from_plan(p_patient_id, p_entry_ids uuid[])` — crea `quote` borrador + `quote_items` desde el catálogo; reutiliza el folio `quote_seq` y las reglas de M4-D (doctor del presupuesto y «Atendió»).

**Permisos:** doctor solo sus pacientes; recepción **solo lectura** (no captura hallazgos clínicos); pasante según sus reglas (sin montos: no ve precios del plan); superadmin sin acceso. Auditoría `write_audit` sin pieza ni condición (solo «odontograma actualizado», `patient_id`).

## 4. Interfaz (código)
- `src/lib/odontogram.ts` — reglas puras: listas FDI por dentición, `surfaceLayout(tooth)` (V/L/P, M/D según cuadrante, O/I), `toothShape(tooth)` (corona y número de raíces), `toothName(tooth)`, validaciones, catálogo de condiciones (código, etiqueta, tipo superficie/pieza, color token), `reduceEntries(entries, at)`.
- `src/data/odontogram.ts` — llamadas a RPC y `get_odontogram`.
- `src/components/odontogram/` — `ToothChart` (SVG: silueta + círculo de 5 superficies por pieza), `ToolPalette`, `ToothPanel`, `PlanList`.
- Pestaña en la Historia clínica de `src/pages/patients/`.
- Pruebas: `odontogram.test.ts` (layout M/D por cuadrante, raíces por pieza, FDI inválidos, reducción por fecha) y `Odontogram.test.tsx` (marcar, cambiar de capa, crear presupuesto). Fake con los mismos límites que la base.

## 5. Fuera del MVP (Fase 2)
- Periodontograma completo (6 sitios por pieza, recesión, nivel de inserción, furcas).
- Catálogo de condiciones personalizable por clínica.
- Dibujo libre y vista 3D.
- Comparar dos fechas lado a lado.

## 6. Decisiones
| # | Pregunta | Decisión (✅ aprobada por Diego el 2026-11-30) |
|---|---|---|
| O1 | Catálogo de condiciones | **Fijo en el MVP** (12 condiciones de §2); personalizable en Fase 2 |
| O2 | Precio del plan | **Ligado al catálogo de tratamientos (M10)**; editable en el presupuesto |
| O3 | Móvil | ~~Solo consulta~~ → **se marca en el panel de la pieza** (cambio del 2026-12-08, ver `docs/decisiones.md`) |
| O4 | Orden | **HC-A → HC-C → HC-B → HC-D**: el odontograma con «Crear presupuesto» da valor comercial antes que las firmas y el PDF |

## 7. Revisión contra `CLAUDE.md` (2026-11-30)
**Cumple:**
- Escrituras solo por RPC `security definer` (`record_odontogram_entries`, `void_odontogram_entry`, `record_perio_entry`, `create_quote_from_plan`).
- Nada se borra: las marcas se anulan con motivo (`coalesce(char_length(btrim(x)), 0) > 0`).
- Auditoría sin datos clínicos («odontograma actualizado», sin pieza ni condición).
- Superadmin sin acceso; doctor solo sus pacientes; **recepción solo lectura**; **pasante sin montos** (no ve precios del plan ni crea presupuestos).
- Precios desde el catálogo M10 y presupuesto con las reglas de M4-D (doctor del tratante y «Atendió»).

**Por decidir al arrancar HC-C** (no se cambian aquí):
1. **Lectura solo por RPC.** §3 dice «vista o RPC `get_odontogram`». Para que cada consulta quede en la bitácora del paciente, como la historia (HC-A), conviene **solo RPC** y sin SELECT directo a las tablas.
2. **¿El pasante captura hallazgos?** En los antecedentes (HC-A1) el pasante captura y queda sin validar. Aquí §3 dice «rol doctor (o dueña/dueño que también es doctor)»: falta definir si el pasante marca y si su marca necesita que la confirme su doctor.
3. **La dueña o el dueño.** La base no sabe si la dueña es dentista. En HC-A1 la dueña valida; hay que confirmar si aquí también marca (y la administración, que no se menciona: se propone solo lectura, como recepción).
