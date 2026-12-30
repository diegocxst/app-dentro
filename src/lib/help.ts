import { canSeeCommissions, canSeeSection } from '@/lib/access'
import type { TenantRole } from '@/lib/db'

/**
 * Guía por sección (M15-B2-B). Los artículos viven en el código (decisión de Diego, 2026-12-17):
 * los escribe Claude, los revisa Diego y cambian con cada publicación.
 * Uno por pantalla; cada rol ve solo los de las secciones que tiene.
 */

export type HelpArticle = {
  id: string
  title: string
  /** Una frase: para qué sirve la pantalla. */
  summary: string
  /** Pasos numerados, frases cortas. */
  steps: string[]
  /** «Ten en cuenta». */
  notes?: string[]
  /** Palabras extra para el buscador (sinónimos). */
  keywords?: string
  /** Pantallas donde el «?» abre este artículo (se revisan en orden). */
  paths: RegExp[]
  /** Artículos relacionados (por id). */
  related?: string[]
  /** Quién lo ve; sin esto, todo el equipo. */
  visible?: (role: TenantRole | undefined) => boolean
}

export const HELP_PATH = '/ayuda'
export const helpArticleHref = (id: string) => `${HELP_PATH}/guia/${id}`

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: 'inicio',
    title: 'Inicio',
    summary: 'Tu día de un vistazo: citas, tareas, avisos y cómo va tu clínica.',
    steps: [
      'En «Mi día» ves tus citas y tareas de hoy. Toca una para abrirla.',
      'En «Avisos» están tus notificaciones más recientes. Toca «Ver todas» para ver el resto.',
      'Si diriges la clínica, abajo ves lo cobrado, los presupuestos por cerrar y los leads del mes.',
      'Usa «+ Nuevo» para agendar una cita o registrar un paciente desde cualquier pantalla.',
    ],
    notes: ['Si tienes dudas, en «¿Tienes dudas?» repites el recorrido, abres la guía o nos escribes.'],
    keywords: 'mi día resumen tablero panel principal hoy',
    paths: [/^\/$/, /^\/guia$/],
    related: ['agenda', 'seguimientos'],
  },
  {
    id: 'agenda',
    title: 'Agenda',
    summary: 'Las citas y eventos de tu sucursal, por día, semana, mes o unidad dental.',
    steps: [
      'Elige la vista: Día (por doctor), Semana, Mes o Por unidad.',
      'Para agendar, toca «+ Nuevo» y luego «Cita». Elige paciente, doctor, unidad, día y hora.',
      'Toca una cita para confirmarla, marcar que llegó o que no asistió, editarla o cancelarla.',
      'Para apartar tu horario (junta, vacaciones, curso), crea un evento.',
      'Si quieres que te avisemos antes, elige el «Recordatorio» al crear o editar la cita o el evento. Las citas y los eventos nuevos ya avisan a la hora. Con «Personalizado» pones los minutos, horas o días.',
      'Cambia de sucursal arriba, en el selector de sucursal.',
    ],
    notes: [
      'Los colores dicen el estado: sin confirmar, confirmada, llegó o no asistió.',
      'No se puede agendar fuera del horario de la sucursal ni encimar dos citas en la misma unidad.',
      'Para cancelar una cita se pide el motivo.',
      'El recordatorio de una cita les llega al doctor y a quien la agendó, nunca al paciente. El de un evento, a quien se le aparta el horario.',
      'Si otra persona le agenda una cita a un doctor, le llega un aviso.',
    ],
    keywords: 'recordatorio avisar cita citas calendario agendar confirmar llegó no asistió cancelar evento horario unidad sillón doctor semana mes',
    paths: [/^\/agenda/],
    related: ['pacientes', 'seguimientos'],
  },
  {
    id: 'leads',
    title: 'Leads',
    summary: 'Personas interesadas que todavía no son pacientes, ordenadas por etapa.',
    steps: [
      'Registra un lead con «+ Nuevo» y luego «Lead»: nombre, teléfono, cómo llegó y qué le interesa.',
      'Muévelo de etapa: Nuevo, Contactado, Valoración agendada, Convertido o Perdido.',
      'Abre el lead para agregar notas o marcarlo como contactado.',
      'Cuando venga a su cita, toca «Convertir en paciente». Pide su consentimiento antes.',
    ],
    notes: ['Si se pierde, anota por qué: te ayuda a ver qué mejorar.'],
    keywords: 'interesado prospecto contacto convertir paciente embudo kanban origen meta whatsapp referido',
    paths: [/^\/leads/],
    related: ['pacientes'],
    visible: (r) => canSeeSection(r, 'leads'),
  },
  {
    id: 'pacientes',
    title: 'Pacientes',
    summary: 'La lista de pacientes de tu clínica y cómo registrar uno nuevo.',
    steps: [
      'Busca por nombre o teléfono en la lista o en el buscador de arriba.',
      'Para registrar uno, toca «+ Nuevo» y luego «Paciente».',
      'Llena sus datos y registra su consentimiento para tratar sus datos.',
      'Toca un paciente para abrir su ficha.',
    ],
    notes: [
      'Los doctores ven solo a sus pacientes.',
      'Nada se borra: un paciente que ya no viene se archiva.',
    ],
    keywords: 'paciente registrar alta nuevo lista buscar archivar consentimiento',
    paths: [/^\/pacientes(\/nuevo)?\/?$/],
    related: ['ficha', 'historia-clinica'],
  },
  {
    id: 'ficha',
    title: 'Ficha del paciente',
    summary: 'Todo lo de un paciente en un lugar: datos, citas, historia clínica, presupuestos, pagos y documentos.',
    steps: [
      'En «Resumen» ves su próxima cita, su cuenta, sus tareas y sus presupuestos.',
      'Usa las pestañas para ver su historia clínica, citas, presupuestos, pagos, documentos y notas.',
      'Para cambiar sus datos, toca «Editar».',
      'Sube documentos (radiografías, identificación, estudios) en «Documentos».',
      'Las alertas médicas se ven arriba, en rojo, en toda la ficha.',
    ],
    notes: ['Puedes descargar su expediente en PDF y atender sus solicitudes de acceso, corrección o cancelación (ARCO).'],
    keywords: 'expediente ficha datos documentos archivos radiografía alertas alergias arco pdf editar notas',
    paths: [/^\/pacientes\/[^/]+(\/editar)?\/?$/],
    related: ['historia-clinica', 'presupuestos', 'cobros'],
  },
  {
    id: 'historia-clinica',
    title: 'Historia clínica',
    summary: 'Antecedentes, odontograma, exploración, notas de evolución y firmas del paciente.',
    steps: [
      'En la ficha, abre la pestaña «Historia clínica».',
      'Llena los antecedentes. Lo marcado como obligatorio se necesita para validarla.',
      'En «Odontograma», marca los hallazgos de cada pieza y lo que hay que tratar.',
      'Escribe una nota de evolución por cada consulta y fírmala.',
      'En «Declaración y firmas», el paciente y el doctor firman en la pantalla.',
    ],
    notes: [
      'Cada guardado crea una versión: nada se borra.',
      'Una nota firmada ya no se edita. Si algo cambió, escribe otra nota.',
    ],
    keywords: 'antecedentes odontograma exploración diagnóstico nota evolución firma firmar periodontograma nom-004 expediente',
    paths: [],
    related: ['ficha'],
  },
  {
    id: 'presupuestos',
    title: 'Presupuestos',
    summary: 'Arma presupuestos con tu catálogo y dales seguimiento hasta que el paciente diga que sí.',
    steps: [
      'Toca «+ Nuevo» y luego «Presupuesto». Elige al paciente.',
      'Agrega tratamientos de tu catálogo o un concepto libre. Ajusta cantidad y descuento.',
      'Si hace falta, define el anticipo y las mensualidades.',
      'Envíalo por WhatsApp o correo con el PDF de tu clínica.',
      'Muévelo de etapa desde su detalle: Presentado, En duda, Aceptado, En tratamiento o Terminado.',
    ],
    notes: [
      'Activa «Recordarme si no responde» para que te llegue una tarea a los 3 días.',
      'Puedes verlos en Kanban o en lista.',
    ],
    keywords: 'presupuesto cotización plan de tratamiento precio descuento anticipo mensualidades enviar pdf whatsapp etapa aceptado',
    paths: [/^\/presupuestos/],
    related: ['cobros', 'seguimientos'],
    visible: (r) => canSeeSection(r, 'presupuestos'),
  },
  {
    id: 'cobros',
    title: 'Cobros',
    summary: 'Pagos y abonos de tus pacientes, y quién tiene saldo pendiente.',
    steps: [
      'Toca «Registrar pago». Elige al paciente y el presupuesto que paga.',
      'Escribe cuánto paga y la forma de pago: efectivo, transferencia o tarjeta.',
      'Envía el comprobante por WhatsApp o correo.',
      'En «Pacientes con saldo» ves a quién le falta pagar.',
    ],
    notes: [
      'El dinero llega directo a tu clínica: dentro no lo toca.',
      'El comprobante no es una factura (CFDI).',
      'Un pago no se borra: se anula con motivo.',
    ],
    keywords: 'pago abono cobrar saldo comprobante recibo anular efectivo transferencia tarjeta factura',
    paths: [/^\/cobros/],
    related: ['presupuestos'],
    visible: (r) => canSeeSection(r, 'cobros'),
  },
  {
    id: 'seguimientos',
    title: 'Seguimientos',
    summary: 'Tareas y recordatorios para que ningún presupuesto se pierda y ningún paciente se olvide.',
    steps: [
      'Toca «Nueva tarea». Escribe qué hay que hacer, para cuándo y quién la hace.',
      'Si quieres, ponle hora y un recordatorio.',
      'Lígala a un paciente, un lead o un presupuesto para tenerla a la mano.',
      'Márcala como hecha al terminarla.',
    ],
    notes: [
      'Las tareas con hora también salen en la agenda.',
      'Una tarea se anula con motivo. Ya anulada, se puede eliminar.',
    ],
    keywords: 'tarea tareas pendiente recordatorio seguimiento llamar vencida hecha anular asignar',
    paths: [/^\/seguimientos/],
    related: ['notificaciones', 'agenda'],
  },
  {
    id: 'notificaciones',
    title: 'Notificaciones',
    summary: 'Los avisos de tu clínica: tareas asignadas, vencidas, presupuestos sin respuesta y más.',
    steps: [
      'La campana de arriba se mueve cuando tienes avisos sin abrir.',
      'En el menú, las páginas con avisos se marcan en negritas y con un número.',
      'Toca un aviso para abrir lo que avisa. Al tocarlo queda como leído y el número baja.',
      'En «Notificaciones» ves los avisos de los últimos 15 días y los que no has abierto.',
      'Para recibirlos en tu celular, abre dentro como app y toca «Activar notificaciones». También puedes activarlas o apagarlas en Configuración.',
    ],
    notes: ['Los avisos abiertos se quitan de la campana 48 horas después.', 'De 9 de la noche a 7 de la mañana, en tu celular solo suenan las tareas y los recordatorios con hora.'],
    keywords: 'avisos campana alerta notificación leída celular bloqueado push activar',
    paths: [/^\/notificaciones/],
    related: ['seguimientos', 'anuncios'],
  },
  {
    id: 'anuncios',
    title: 'Anuncios',
    summary: 'Avisos para todo el equipo: cambios de horario, juntas, novedades de tu clínica y de dentro.',
    steps: [
      'En «Anuncios» ves los de tu clínica y los de dentro. Los que no has leído tienen la marca «Nuevo».',
      'Toca un anuncio para leerlo completo. Al abrirlo queda como leído.',
      'Si diriges la clínica, toca «Nuevo anuncio». Escribe el título y el texto; si quieres, agrega una imagen, un enlace y una fecha de fin.',
      'Para cambiarlo o quitarlo, ábrelo y toca «Editar» o «Archivar».',
    ],
    notes: [
      'Cuando se publica un anuncio, a tu equipo le llega un aviso en la campana y lo ve en Inicio hasta leerlo.',
      'Con fecha de fin, deja de mostrarse al día siguiente. Los archivados y vencidos quedan en «Pasados».',
      'La imagen de portada se ve mejor en 1600 × 900 px (horizontal). Con otra proporción, se recortan las orillas.',
      'No pongas datos de pacientes en el texto ni en la imagen.',
    ],
    keywords: 'anuncio imagen portada medida tamaño comunicado aviso equipo junta horario novedad publicar archivar',
    paths: [/^\/anuncios/],
    related: ['notificaciones', 'inicio'],
  },
  {
    id: 'comisiones',
    title: 'Comisiones y reportes',
    summary: 'Cuánto le toca a cada doctor según lo cobrado, y cómo va cada uno.',
    steps: [
      'Elige el periodo que quieres revisar.',
      'Ve las comisiones por doctor y los movimientos del periodo.',
      'Para cambiar el esquema de un doctor, ábrelo desde «Tu equipo».',
    ],
    notes: [
      'Las comisiones se calculan sobre lo cobrado, no sobre lo presupuestado.',
      'Cada doctor ve solo las suyas.',
    ],
    keywords: 'comisión comisiones doctor pago a doctores reporte porcentaje renta unidad esquema',
    paths: [/^\/doctores\/(comisiones|reportes)/],
    related: ['equipo'],
    visible: canSeeCommissions,
  },
  {
    id: 'equipo',
    title: 'Tu equipo',
    summary: 'Quién trabaja en tu clínica, con qué rol y su color en la agenda.',
    steps: [
      'Para invitar a alguien, escribe su correo y elige su rol: administración, recepción o doctor.',
      'La persona recibe un correo para crear su cuenta.',
      'Para dar de alta un doctor, toca «+ Nuevo» y luego «Doctor».',
      'Abre a un doctor para ver su correo, su especialidad, su color y su esquema de comisión.',
    ],
    notes: ['El correo y el teléfono de cada quien los ve todo tu equipo.', 'Solo quien dirige la clínica invita y cambia roles.', 'Cuántas personas puedes tener depende de tu plan.'],
    keywords: 'equipo invitar usuario rol doctor recepción administración permisos cuenta color especialidad',
    paths: [/^\/equipo/, /^\/doctores/],
    related: ['comisiones', 'configuracion'],
  },
  {
    id: 'perfil-publico',
    title: 'Mi perfil',
    summary: 'Tu página en dentro.mx y cuántas personas la ven.',
    steps: [
      'En «Perfil público» escribe tu presentación y elige doctores, tratamientos y precios.',
      'Elige qué sucursal sale debajo del nombre y agrega tus redes sociales.',
      'Revisa la vista previa y toca «Guardar cambios».',
      'Enciende «Mostrar mi perfil» para publicarlo. Compártelo con «Compartir» y revísalo con «Ver como cliente».',
      'En «Ver estadísticas» ves visitas, clics y solicitudes de los últimos 7, 30 o 90 días.',
    ],
    notes: ['Quien deje sus datos llega a Leads y te avisamos.', 'Solo lo ve y lo cambia quien dirige la clínica.', 'No guardamos quién visita tu perfil: solo contamos visitas y toques.'],
    keywords: 'perfil público página web dentro.mx compartir enlace redes sociales instagram facebook tiktok estadísticas visitas clics publicar',
    paths: [/^\/mi-perfil/],
    related: ['configuracion', 'leads'],
    visible: (role) => canSeeSection(role, 'perfil-publico'),
  },
  {
    id: 'configuracion',
    title: 'Configuración',
    summary: 'Los datos de tu clínica, sucursales, tratamientos y tu perfil.',
    steps: [
      'En «Identidad de tu clínica» cambias nombre, logo, color, responsable y WhatsApp.',
      'En «Sucursales y unidades dentales» defines dirección, horario y unidades.',
      'En «Tratamientos y precios» armas tu catálogo para los presupuestos.',
      'En «Mis datos» cambias tu nombre, tu teléfono y tu cédula.',
      'En «Descarga dentro como app» ves cómo ponerla en tu pantalla de inicio, con su icono.',
      'Con «Modo nocturno» activas o desactivas los colores oscuros en ese dispositivo.',
    ],
    notes: ['La identidad y las sucursales solo las cambia quien dirige la clínica.', 'Al subir tu logo, acércalo y muévelo para que llene el recuadro. Con «Ajustar» cambias el que ya tienes.'],
    keywords: 'configuración ajustes mis datos dirección logo color sucursal horario unidad sillón tratamiento catálogo precio perfil nombre teléfono identidad modo nocturno oscuro tema instalar app descargar celular pantalla de inicio icono iphone android',
    paths: [/^\/configuracion/],
    related: ['equipo'],
  },
  {
    id: 'buscar',
    title: 'Buscar',
    summary: 'Encuentra pacientes, leads y presupuestos desde cualquier pantalla.',
    steps: [
      'Escribe en el buscador de arriba: nombre, teléfono o folio.',
      'Da Enter para ver los resultados.',
      'Toca un resultado para abrirlo.',
    ],
    notes: ['Para buscar un presupuesto por folio, escribe algo como P-0012.'],
    keywords: 'buscar búsqueda encontrar folio nombre teléfono',
    paths: [/^\/buscar/],
  },
  {
    id: 'soporte',
    title: 'Ayuda y soporte',
    summary: 'Busca en la guía o escríbenos si algo no funciona.',
    steps: [
      'Busca tu duda en la guía. En cada pantalla, el «?» de arriba abre su artículo.',
      'Si no la resuelves, toca «Enviar mensaje». Elige el tipo, escribe el asunto y el mensaje.',
      'Si ayuda, adjunta hasta 3 capturas de pantalla.',
      'Te avisamos en la campana cuando te contestemos.',
    ],
    notes: [
      'No escribas ni muestres datos de pacientes en tus tickets.',
      'Los cambios de plan los pide quien dirige la clínica.',
    ],
    keywords: 'ayuda soporte ticket escríbenos falla error duda contacto captura plan',
    paths: [/^\/ayuda/],
  },
]

const byId = new Map(HELP_ARTICLES.map((a) => [a.id, a]))

export const canSeeArticle = (a: HelpArticle, role: TenantRole | undefined) => Boolean(role) && (a.visible ? a.visible(role) : true)

/** Artículos que ve el rol, en el orden de la guía. */
export function articlesFor(role: TenantRole | undefined): HelpArticle[] {
  return HELP_ARTICLES.filter((a) => canSeeArticle(a, role))
}

/** El artículo, si existe y el rol lo puede ver. */
export function findArticle(id: string | undefined, role: TenantRole | undefined): HelpArticle | null {
  const a = id ? byId.get(id) : undefined
  return a && canSeeArticle(a, role) ? a : null
}

/** El artículo de la pantalla abierta (para el «?»). */
export function articleForPath(pathname: string, role: TenantRole | undefined): HelpArticle | null {
  const a = HELP_ARTICLES.find((x) => x.paths.some((p) => p.test(pathname)))
  return a && canSeeArticle(a, role) ? a : null
}

/** Minúsculas y sin acentos, para buscar «agenda» o «AGÉNDA» igual. */
export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Buscador de la guía: cada palabra debe aparecer en el artículo (título, resumen, pasos,
 * notas o sinónimos). Primero los que la tienen en el título.
 */
export function searchArticles(query: string, role: TenantRole | undefined): HelpArticle[] {
  const words = normalize(query).split(/\s+/).filter((w) => w.length > 1)
  const list = articlesFor(role)
  if (words.length === 0) return list
  const scored = list
    .map((a) => {
      const title = normalize(a.title)
      const text = normalize([a.title, a.summary, ...a.steps, ...(a.notes ?? []), a.keywords ?? ''].join(' '))
      if (!words.every((w) => text.includes(w))) return null
      return { a, score: words.filter((w) => title.includes(w)).length }
    })
    .filter((x): x is { a: HelpArticle; score: number } => x !== null)
  return scored.sort((x, y) => y.score - x.score).map((x) => x.a)
}

/** Relacionados que el rol puede ver. */
export function relatedFor(a: HelpArticle, role: TenantRole | undefined): HelpArticle[] {
  return (a.related ?? []).map((id) => findArticle(id, role)).filter((x): x is HelpArticle => x !== null)
}

/** El «Escríbenos» de un artículo: ticket de duda ya titulado. */
export const articleQuestion = (a: HelpArticle) => ({ kind: 'duda' as const, subject: `Duda sobre ${a.title}` })

