import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { vi } from 'vitest'
import { addDays, addMonths, DEFAULT_TZ, todayIn, weekStart, zonedParts, zonedToUtc } from '@/lib/agenda'
import { examProblem, type ExamContent } from '@/lib/clinicalExam'
import { canSeeNotes, noteProblem, signProblem, type NoteContent, type NotesAccess } from '@/lib/evolutionNotes'
import { alertsFrom, isMinor, missingForValidation, type HistoryContent, type IdentityForCheck } from '@/lib/clinicalHistory'
import { slugProblem } from '@/lib/slug'
import { socialUrl, type SocialNetwork } from '@/lib/publicProfile'
import { CONDITIONS, currentFrom, isValidSurface, isValidTooth, validPerio, type Condition, type Layer, type Surface } from '@/lib/odontogram'

// Supabase simulado para las pruebas (sin red). Se instala en src/test/setup.ts.

type Listener = (event: AuthChangeEvent, session: Session | null) => void
const listeners = new Set<Listener>()
let current: Session | null = null

export function fakeUser(overrides: Partial<User> = {}): User {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    email: 'duena@example.test',
    email_confirmed_at: '2026-11-15T00:00:00Z',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-11-15T00:00:00Z',
    updated_at: '2026-11-15T00:00:00Z',
    ...overrides,
  } as User
}

export function fakeSession(user: User = fakeUser()): Session {
  return { access_token: 'x', refresh_token: 'y', expires_in: 3600, token_type: 'bearer', user } as Session
}

const ok = <T>(data: T) => Promise.resolve({ data, error: null })

export const fakeSupabase = {
  auth: {
    getSession: vi.fn(() => ok({ session: current })),
    onAuthStateChange: vi.fn((cb: Listener) => {
      listeners.add(cb)
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
    }),
    initialize: vi.fn(() => Promise.resolve({ error: null })),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    resetPasswordForEmail: vi.fn(() => ok({})),
    updateUser: vi.fn(() => Promise.resolve({ data: {}, error: null })),
    verifyOtp: vi.fn(),
    setSession: vi.fn(),
    resend: vi.fn(() => ok({ user: null, session: null })),
    signOut: vi.fn(() => {
      emitAuth('SIGNED_OUT', null)
      return Promise.resolve({ error: null })
    }),
  },
  from: vi.fn((table: string) => query(table)),
  functions: {
    invoke: vi.fn((name: string, { body }: { body: Record<string, unknown> }) => functionHandler(name, body)),
  },
  storage: {
    from: vi.fn((bucket: string) => ({
      upload: vi.fn((path: string, file: File) => {
        fakeStorage.push({ bucket, path, type: file.type })
        return Promise.resolve({ data: { path }, error: null })
      }),
      remove: vi.fn((paths: string[]) => {
        fakeStorage.splice(0, fakeStorage.length, ...fakeStorage.filter((o) => !paths.includes(o.path)))
        return Promise.resolve({ data: [], error: null })
      }),
      createSignedUrl: vi.fn((path: string) => Promise.resolve({ data: { signedUrl: `https://storage.test/${bucket}/${path}?token=firmado` }, error: null })),
      createSignedUrls: vi.fn((paths: string[]) => Promise.resolve({ data: paths.map((path) => ({ path, signedUrl: `https://storage.test/${bucket}/${path}?token=firmado`, error: null })), error: null })),
    })),
  },
  rpc: vi.fn((fn: string, args: Record<string, unknown> = {}) => rpcHandler(fn, args)),
}

// ── Base en memoria (solo lo que usa la app; la RLS real se prueba en npm run test:db) ──
type Row = Record<string, unknown>
type Db = { tenants: Row[]; memberships: Row[]; profiles: Row[]; branches: Row[]; privacy_notices: Row[]; account_consents: Row[]; invitations: Row[]; chairs: Row[]; treatments: Row[]; patients: Row[]; patient_notes: Row[]; patient_access_log: Row[]; patient_documents: Row[]; document_access_log: Row[]; arco_requests: Row[]; appointments: Row[]; leads: Row[]; lead_activity: Row[]; quotes: Row[]; quote_items: Row[]; payments: Row[]; payment_allocations: Row[]; commission_schemes: Row[]; commission_entries: Row[]; commission_payouts: Row[]; commission_treatment_rules: Row[]; doctor_settings: Row[]; clinical_history_versions: Row[]; odontogram_entries: Row[]; quote_plan_entries: Row[]; perio_entries: Row[]; clinical_exam_versions: Row[]; signatures: Row[]; clinical_history_signatures: Row[]; evolution_notes: Row[]; evolution_note_addenda: Row[]; tasks: Row[]; notifications: Row[]; calendar_events: Row[]; quote_followups: Row[]; platform_notifications: Row[]; support_tickets: Row[]; support_messages: Row[]; support_attachments: Row[]; announcements: Row[]; announcement_reads: Row[]; visitor_chats: Row[]; visitor_messages: Row[]; public_profiles: Row[] }
export const fakeStorage: { bucket: string; path: string; type: string }[] = []
export const fakeDb: Db = { tenants: [], memberships: [], profiles: [], branches: [], privacy_notices: [], account_consents: [], invitations: [], chairs: [], treatments: [], patients: [], patient_notes: [], patient_access_log: [], patient_documents: [], document_access_log: [], arco_requests: [], appointments: [], leads: [], lead_activity: [], quotes: [], quote_items: [], payments: [], payment_allocations: [], commission_schemes: [], commission_entries: [], commission_payouts: [], commission_treatment_rules: [], doctor_settings: [], clinical_history_versions: [], odontogram_entries: [], quote_plan_entries: [], perio_entries: [], clinical_exam_versions: [], signatures: [], clinical_history_signatures: [], evolution_notes: [], evolution_note_addenda: [], tasks: [], notifications: [], calendar_events: [], quote_followups: [], platform_notifications: [], support_tickets: [], support_messages: [], support_attachments: [], announcements: [], announcement_reads: [], visitor_chats: [], visitor_messages: [], public_profiles: [] }

export const NOTICE_ID = '30000000-0000-4000-8000-000000000001'
export const NOTICE_VERSION = 'borrador-2026-11-15'

/** Aviso vigente y, si `accepted`, la aceptación de la persona de la sesión. */
export function seedNotice({ accepted = true, version = NOTICE_VERSION }: { accepted?: boolean; version?: string } = {}) {
  fakeDb.privacy_notices.push({ id: NOTICE_ID, version, title: 'Aviso de privacidad de dentro (borrador)', url_path: '/aviso-de-privacidad', is_current: true, is_draft: true })
  if (accepted) fakeDb.account_consents.push({ id: 1, user_id: fakeUser().id, notice_id: NOTICE_ID, source: 'signup' })
}

export const TENANT_ID = '10000000-0000-4000-8000-000000000001'
export const BRANCH_ID = '20000000-0000-4000-8000-000000000001'

export function fakeTenant(overrides: Row = {}): Row {
  return {
    id: TENANT_ID,
    kind: 'clinic',
    display_name: 'Clínica Prueba',
    slug: 'clinica-prueba',
    status: 'active',
    owner_display_name: 'Dra. Prueba',
    owner_title: 'Propietaria',
    logo_path: null,
    brand_color: '#0E5E8A',
    commission_period: 'quincenal',
    notes_read_admin: false,
    notes_read_reception: false,
    onboarding_state: { tasks: { identity: true } },
    whatsapp_e164: null,
    city: '',
    created_by: null,
    created_at: '2026-11-15T00:00:00Z',
    updated_at: '2026-11-15T00:00:00Z',
    trial_ends_at: null,
    extra_doctors: 0,
    extra_branches: 0,
    ...overrides,
  }
}

/** Siembra una clínica con la persona de la sesión como dueña y una sucursal. */
export function seedClinic(tenant: Row = fakeTenant(), userId = fakeUser().id, role = 'owner', branch: Row = {}) {
  fakeDb.tenants.push(tenant)
  fakeDb.memberships.push({ id: `m-${String(tenant.id)}`, tenant_id: tenant.id, user_id: userId, role, status: 'active', display_name: '', attends: role === 'owner', created_at: '2026-11-15T00:00:00Z' })
  if (!fakeDb.profiles.some((p) => p.id === userId)) fakeDb.profiles.push({ id: userId, full_name: 'Dueña Prueba', phone_e164: null, avatar_path: null, title: '' })
  fakeDb.branches.push({ id: tenant.id === TENANT_ID ? BRANCH_ID : `b-${String(tenant.id)}`, tenant_id: tenant.id, name: 'Sucursal principal', address: '', is_active: true, timezone: 'America/Mexico_City', opening_hours: {}, ...branch })
}

function query(table: string) {
  const filters: [string, unknown][] = []
  const inFilters: [string, unknown[]][] = []
  const preds: ((r: Row) => boolean)[] = []
  let withCount = false
  let range: [number, number] | null = null
  let single = false
  const run = () => {
    let rows = (table === 'payment_allocations' ? allocationsView() : ((fakeDb as Record<string, Row[] | undefined>)[table] ?? [])).filter(
      (r) => filters.every(([k, v]) => r[k] === v) && inFilters.every(([k, vs]) => vs.includes(r[k])) && preds.every((f) => f(r)),
    )
    const total = rows.length
    if (range) rows = rows.slice(range[0], range[1] + 1)
    // Como Supabase: cada respuesta trae objetos nuevos (copias), no referencias a la base.
    rows = rows.map((r) => structuredClone(r))
    if (table === 'memberships') {
      rows = rows.map((m) => {
        const tenant = fakeDb.tenants.find((t) => t.id === m.tenant_id)
        return { ...m, tenant: tenant ? structuredClone(tenant) : null }
      })
    }
    return Promise.resolve(single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null, count: withCount ? total : null })
  }
  const like = (v: unknown, pattern: string) =>
    String(v ?? '').toLowerCase().includes(pattern.replace(/^%|%$/g, '').replace(/\\(.)/g, '$1').toLowerCase())
  const builder = {
    select: (_cols?: string, opts?: { count?: string }) => {
      if (opts?.count) withCount = true
      return builder
    },
    is: (k: string, v: unknown) => {
      preds.push((r) => (r[k] ?? null) === v)
      return builder
    },
    not: (k: string, _op: string, v: unknown) => {
      preds.push((r) => (r[k] ?? null) !== v)
      return builder
    },
    ilike: (k: string, pattern: string) => {
      preds.push((r) => like(r[k], pattern))
      return builder
    },
    or: (expr: string) => {
      const parts = expr.split(',').map((p) => p.split('.ilike.') as [string, string])
      preds.push((r) => parts.some(([k, pat]) => like(r[k], pat)))
      return builder
    },
    range: (a: number, b: number) => {
      range = [a, b]
      return builder
    },
    eq: (k: string, v: unknown) => {
      filters.push([k, v])
      return builder
    },
    in: (k: string, vs: unknown[]) => {
      inFilters.push([k, vs])
      return builder
    },
    lte: (k: string, v: unknown) => {
      preds.push((r) => r[k] !== null && r[k] !== undefined && String(r[k]) <= String(v))
      return builder
    },
    order: () => builder,
    limit: () => builder,
    maybeSingle: () => {
      single = true
      return run()
    },
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => run().then(resolve, reject),
  }
  return builder
}

type FnResult = Promise<{ data: unknown; error: { context?: { json: () => Promise<unknown> } } | null }>
export const functionOverrides: Record<string, (body: Record<string, unknown>) => FnResult> = {}

function functionHandler(name: string, body: Record<string, unknown>): FnResult {
  const override = functionOverrides[name]
  if (override) return override(body)
  if (name === 'document-url') {
    const doc = fakeDb.patient_documents.find((d) => d.id === body.document_id)
    if (!doc) return Promise.resolve({ data: null, error: { context: { json: () => Promise.resolve({ status: 'error', code: 'not_found', message: 'No encontramos este documento o no tienes acceso.' }) } } })
    fakeDb.document_access_log.push({ document_id: doc.id, action: body.action })
    return Promise.resolve({ data: { status: 'ok', url: `https://storage.test/firmado/${String(doc.id)}`, expires_in: 60 }, error: null })
  }
  if (name === 'invite-member') {
    const existing = fakeDb.invitations.find((i) => i.tenant_id === body.tenant_id && i.email === body.email && i.status === 'pending')
    if (existing) {
      existing.role = body.role
      existing.membership_id = body.membership_id ?? existing.membership_id ?? null
    } else {
      fakeDb.invitations.push({
        id: `inv-${fakeDb.invitations.length + 1}`,
        tenant_id: body.tenant_id,
        email: body.email,
        role: body.role,
        branch_ids: body.branch_ids,
        membership_id: body.membership_id ?? null,
        status: 'pending',
        expires_at: '2026-11-22T00:00:00Z',
        created_at: '2026-11-15T00:00:00Z',
      })
    }
    return Promise.resolve({ data: { status: 'sent', invitation_id: 'inv-1' }, error: null })
  }
  return Promise.resolve({ data: null, error: null })
}

type RpcResult = Promise<{ data: unknown; error: { code: string; message: string } | null }>
export const rpcOverrides: Record<string, (args: Record<string, unknown>) => RpcResult> = {}



// ── Doctores (M6-B1): nombre en la clínica, perfil y doctores sin acceso, con las reglas de la base ──
const DOCTOR_COLORS = ['violet', 'turquoise', 'orange', 'info', 'success', 'warning']
/** Nombre en la clínica o, si está vacío, el de la cuenta. */
export const memberLabel = (m: Row) => String(m.display_name ?? '').trim() || String(fakeDb.profiles.find((p) => p.id === m.user_id)?.full_name ?? '').trim()
function badDoctorFields(a: Record<string, unknown>) {
  return String(a.p_specialty ?? '').length > 80 || (a.p_color != null && !DOCTOR_COLORS.includes(String(a.p_color))) || (a.p_phone != null && !/^\+[1-9]\d{7,14}$/.test(String(a.p_phone)))
}
function upsertDoctorSettings(m: Row, a: Record<string, unknown>) {
  const row = { membership_id: m.id, tenant_id: m.tenant_id, specialty: String(a.p_specialty ?? '').trim(), calendar_color: a.p_color ?? null, phone_e164: a.p_phone ?? null }
  const i = fakeDb.doctor_settings.findIndex((d) => d.membership_id === m.id)
  if (i >= 0) fakeDb.doctor_settings[i] = { ...fakeDb.doctor_settings[i], ...row } // como el servidor: no toca el horario
  else fakeDb.doctor_settings.push(row)
}

// ── Comisiones (M6-A): mismas reglas y límites que la base (periodo ≤ 400 días, ≤ 200 movimientos) ──
const err = (code: string, message: string = code) => Promise.resolve({ data: null, error: { code, message } })

// ------------------------------------------------------------ planes (0051) --
/** Superadmin de plataforma en las pruebas (como `private.platform_admins`). */
/** `adminIds`: superadmins que reciben los avisos de tickets (como `private.platform_admins`). */
export const fakePlatform = { admin: false, spaceOver: false, spaceCheckedOn: '', adminIds: [] as string[], referrals: {} as Record<string, string> }
type PlanCat = 'doctors' | 'staff' | 'interns' | 'branches'
const memberCats = (role: unknown, attends: unknown): PlanCat[] => {
  const out: PlanCat[] = []
  if (role === 'doctor' || role === 'doctor_collab' || ((role === 'owner' || role === 'admin') && attends === true)) out.push('doctors')
  if (role === 'admin' || role === 'reception') out.push('staff')
  if (role === 'doctor_intern') out.push('interns')
  return out
}
function planLimit(t: Row | undefined, cat: PlanCat): number | null {
  const indep = t?.kind === 'independent'
  const extraD = Number(t?.extra_doctors ?? 0)
  const extraB = Number(t?.extra_branches ?? 0)
  if (cat === 'doctors') return (indep ? 2 : 5) + extraD
  if (cat === 'staff') return indep ? 1 : null
  if (cat === 'interns') return 3
  return indep ? 1 : 1 + extraB
}
function planUsed(tenantId: unknown, cat: PlanCat, skipMembership?: unknown): number {
  if (cat === 'branches') return fakeDb.branches.filter((b) => b.tenant_id === tenantId && b.is_active !== false).length
  const members = fakeDb.memberships.filter((m) => m.tenant_id === tenantId && m.status !== 'revoked' && m.id !== skipMembership && memberCats(m.role, m.attends).includes(cat)).length
  const invites = fakeDb.invitations.filter((i) => i.tenant_id === tenantId && i.status === 'pending' && i.membership_id == null && memberCats(i.role, false).includes(cat)).length
  return members + invites
}
function planFullMessage(t: Row | undefined, cat: PlanCat, limit: number): string {
  const indep = t?.kind === 'independent'
  if (cat === 'doctors' && indep && limit >= 5) return 'Tu plan Consultorio llega hasta 5 doctores. Cambia al plan Clínica para agregar más.'
  if (cat === 'doctors') return `Ya tienes tus ${limit} doctores. Agrega otro por $99 al mes.`
  if (cat === 'staff') return 'Tu plan Consultorio incluye 1 cuenta de recepción o administración. Cambia al plan Clínica para tener más.'
  if (cat === 'interns') return 'Puedes tener hasta 3 pasantes.'
  if (indep) return 'Tu plan Consultorio incluye 1 sucursal. Cambia al plan Clínica para agregar más.'
  return limit === 1 ? 'Tu plan incluye 1 sucursal. Agrega otra por $199 al mes.' : `Ya tienes tus ${limit} sucursales. Agrega otra por $199 al mes.`
}
/** Como `private.check_plan_room`: null si cabe; si no, el error DL001 con el texto de la base. */
function planRoom(tenantId: unknown, cat: PlanCat, skipMembership?: unknown): RpcResult | null {
  const t = fakeDb.tenants.find((x) => x.id === tenantId)
  const limit = planLimit(t, cat)
  if (limit !== null && planUsed(tenantId, cat, skipMembership) >= limit) return err('DL001', planFullMessage(t, cat, limit))
  return null
}
const usageOf = (t: Row | undefined, cat: PlanCat) => ({ used: planUsed(t?.id, cat), limit: planLimit(t, cat) })

function planRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  if (fn === 'am_i_platform_admin') return Promise.resolve({ data: fakePlatform.admin, error: null })
  if (fn === 'plan_usage') {
    const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
    const mine = fakeDb.memberships.some((m) => m.tenant_id === args.p_tenant && m.user_id === current?.user.id && m.status === 'active')
    if (!t || (!mine && !fakePlatform.admin)) return err('P0002')
    return Promise.resolve({
      data: { kind: t.kind, trial_ends_at: t.trial_ends_at ?? null, extra_doctors: t.extra_doctors ?? 0, extra_branches: t.extra_branches ?? 0, doctors: usageOf(t, 'doctors'), staff: usageOf(t, 'staff'), interns: usageOf(t, 'interns'), branches: usageOf(t, 'branches') },
      error: null,
    })
  }
  if (fn === 'set_member_attends') {
    const m = fakeDb.memberships.find((x) => x.id === args.p_membership)
    if (!m) return err('P0002')
    const mine = fakeDb.memberships.find((x) => x.tenant_id === m.tenant_id && x.user_id === current?.user.id && x.status === 'active')
    if (!mine || (mine.role !== 'owner' && mine.role !== 'admin')) return err('42501')
    if (m.role !== 'owner' && m.role !== 'admin') return err('22023')
    if (args.p_attends === true && m.attends !== true) {
      const full = planRoom(m.tenant_id, 'doctors', m.id)
      if (full) return full
    }
    m.attends = args.p_attends === true
    return Promise.resolve({ data: structuredClone(m), error: null })
  }
  if (fn === 'list_platform_notifications' || fn === 'open_platform_notifications') return platformNoticesRpc(fn, args)
  if (!fn.startsWith('platform_') && fn !== 'admin_set_tenant_status') return null
  if (!fakePlatform.admin) return err('42501')
  const reasonOk = String(args.p_reason ?? '').trim().length >= 5
  if (fn === 'platform_overview') {
    const now = Date.now()
    const tenants = fakeDb.tenants
    const trialOf = (t: Row) => (t.trial_ends_at == null ? 'none' : new Date(String(t.trial_ends_at)).getTime() > now ? 'trial' : 'expired')
    return Promise.resolve({
      data: {
        db_bytes: 12 * 1024 * 1024,
        storage_bytes: 850 * 1024 * 1024,
        users: fakeDb.profiles.length,
        tenants: tenants.length,
        in_trial: tenants.filter((t) => t.status === 'active' && trialOf(t) === 'trial').length,
        trial_expired: tenants.filter((t) => t.status === 'active' && trialOf(t) === 'expired').length,
        active: tenants.filter((t) => t.status === 'active' && trialOf(t) === 'none').length,
        suspended: tenants.filter((t) => t.status === 'suspended').length,
        cancelled: tenants.filter((t) => t.status === 'cancelled').length,
        weeks: ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].map((week, i) => ({ week, tenants: i === 7 ? tenants.length : 0 })),
      },
      error: null,
    })
  }
  if (fn === 'platform_tenants') {
    const filter = String(args.p_filter ?? 'all')
    if (!['all', 'trial', 'expired', 'active', 'suspended', 'cancelled'].includes(filter)) return err('22023')
    const q = String(args.p_search ?? '').trim().toLowerCase()
    const now = Date.now()
    const rows = fakeDb.tenants
      .filter((t) => !q || String(t.display_name).toLowerCase().includes(q) || String(t.slug).includes(q))
      .filter((t) => {
        const trial = t.trial_ends_at == null ? 'none' : new Date(String(t.trial_ends_at)).getTime() > now ? 'trial' : 'expired'
        if (filter === 'all') return true
        if (filter === 'trial' || filter === 'expired') return t.status === 'active' && trial === filter
        if (filter === 'active') return t.status === 'active' && trial === 'none'
        return t.status === filter
      })
    const limit = Math.min(Math.max(Number(args.p_limit ?? 50), 1), 100)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    const page = rows.slice(offset, offset + limit).map((t) => ({
      id: t.id, display_name: t.display_name, slug: t.slug, kind: t.kind, status: t.status, trial_ends_at: t.trial_ends_at ?? null, created_at: t.created_at,
      extra_doctors: t.extra_doctors ?? 0, extra_branches: t.extra_branches ?? 0, owner_name: t.owner_display_name, owner_email: 'duena@example.test', referred_by: fakePlatform.referrals[String(t.id)] ?? null,
      doctors: usageOf(t, 'doctors'), staff: usageOf(t, 'staff'), interns: usageOf(t, 'interns'), branches: usageOf(t, 'branches'),
      users: fakeDb.memberships.filter((m) => m.tenant_id === t.id && m.status === 'active' && m.user_id != null).length,
      patients: fakeDb.patients.filter((p) => p.tenant_id === t.id).length, appointments_30d: 0, storage_bytes: 0, last_activity: null,
    }))
    return Promise.resolve({ data: { total: rows.length, rows: page }, error: null })
  }
  const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
  if (!reasonOk) return err('22023')
  if (!t) return err('P0002')
  if (fn === 'platform_set_trial') {
    const ends = args.p_ends_at == null ? null : String(args.p_ends_at)
    if (ends !== null && new Date(ends).getTime() <= Date.now()) return err('22023')
    const wasTrial = t.trial_ends_at != null
    t.trial_ends_at = ends
    if (wasTrial && ends === null && t.status === 'active') notifyManagers(t.id, 'account_active')
    return Promise.resolve({ data: structuredClone(t), error: null })
  }
  if (fn === 'platform_update_plan') {
    const kind = args.p_kind
    const extraD = Number(args.p_extra_doctors)
    const extraB = Number(args.p_extra_branches)
    if (kind === 'independent' && (extraD > 3 || extraB > 0)) return err('22023')
    const next = { ...t, kind, extra_doctors: extraD, extra_branches: extraB }
    for (const cat of ['doctors', 'staff', 'interns', 'branches'] as const) {
      const limit = planLimit(next, cat)
      const used = planUsed(t.id, cat)
      if (limit !== null && used > limit) return err('DL001', `La clínica usa ${used} y el plan quedaría en ${limit}. Primero que archive o quite lo que sobra.`)
    }
    const changed = t.kind !== kind || Number(t.extra_doctors ?? 0) !== extraD || Number(t.extra_branches ?? 0) !== extraB
    Object.assign(t, { kind, extra_doctors: extraD, extra_branches: extraB })
    if (changed) notifyManagers(t.id, 'plan_changed')
    return Promise.resolve({ data: structuredClone(t), error: null })
  }
  if (fn === 'admin_set_tenant_status') {
    if (t.status !== 'active' && args.p_status === 'active') notifyManagers(t.id, 'account_active')
    t.status = args.p_status
    return Promise.resolve({ data: structuredClone(t), error: null })
  }
  return null
}
// ------------------------------------------------- avisos de cuenta (0052) ---
const isManager = (m: Row | undefined) => m?.role === 'owner' || m?.role === 'admin'
/** Como el trigger tenants_notify_account: avisa a la gerencia activa. */
function notifyManagers(tenantId: unknown, kind: 'plan_changed' | 'account_active') {
  for (const m of fakeDb.memberships.filter((x) => x.tenant_id === tenantId && x.status === 'active' && isManager(x))) notify(tenantId, m.id, kind)
}
const trialEndDate = (t: Row | undefined) => (t?.trial_ends_at ? localDate(t.trial_ends_at) : null)
/** Como private.ensure_trial_notifications: 7, 3 o 1 día (el más cercano) o vencida. */
function ensureTrialNotices(tenantId: unknown, me: Row) {
  const t = fakeDb.tenants.find((x) => x.id === tenantId)
  if (!isManager(me) || !t?.trial_ends_at || t.status !== 'active') return
  const left = new Date(String(t.trial_ends_at)).getTime() - Date.now()
  const end = trialEndDate(t)
  const kind = left <= 0 ? 'trial_expired' : 'trial_ending'
  const days = left <= 0 ? null : left <= 86400000 ? 1 : left <= 3 * 86400000 ? 3 : left <= 7 * 86400000 ? 7 : undefined
  if (days === undefined) return
  if (!fakeDb.notifications.some((n) => n.recipient === me.id && n.kind === kind && n.ref_date === end && (n.notice_days ?? null) === days))
    notify(tenantId, me.id, kind, { ref_date: end, notice_days: days })
}
/** Como can_see_notification (0052) para los avisos de cuenta. */
function accountNoticeVisible(n: Row, me: Row) {
  if (!['trial_ending', 'trial_expired', 'plan_changed', 'account_active'].includes(String(n.kind))) return true
  if (!isManager(me)) return false
  if (n.kind === 'plan_changed' || n.kind === 'account_active') return true
  return trialEndDate(fakeDb.tenants.find((x) => x.id === n.tenant_id)) === n.ref_date
}
const accountFields = (n: Row) => {
  const t = fakeDb.tenants.find((x) => x.id === n.tenant_id)
  const plan = n.kind === 'plan_changed' || n.kind === 'account_active'
  const trial = n.kind === 'trial_ending' || n.kind === 'trial_expired'
  return { notice_days: n.notice_days ?? null, ref_date: n.ref_date ?? null, plan_kind: plan ? (t?.kind ?? null) : null, trial_ends_at: trial ? (t?.trial_ends_at ?? null) : null }
}
/** Como list_platform_notifications / open_platform_notifications (0052): por superadmin. */
function platformNoticesRpc(fn: string, args: Record<string, unknown>): RpcResult {
  if (!fakePlatform.admin) return err('42501')
  const me = current?.user.id
  const mine = () => fakeDb.platform_notifications.filter((n) => n.recipient === me)
  const add = (kind: string, extra: Row) =>
    fakeDb.platform_notifications.push({ id: `pn-${fakeDb.platform_notifications.length + 1}`, recipient: me, kind, tenant_id: null, ref_date: null, opened_at: null, created_at: new Date().toISOString(), ...extra })
  if (fn === 'open_platform_notifications') {
    if (args.p_id && !mine().some((n) => n.id === args.p_id)) return err('P0002', 'Aviso no encontrado')
    const rows = mine().filter((n) => !n.opened_at && (!args.p_id || n.id === args.p_id))
    for (const n of rows) n.opened_at = new Date().toISOString()
    return Promise.resolve({ data: rows.length, error: null })
  }
  const scope = String(args.p_scope ?? 'recent')
  if (!['recent', 'all'].includes(scope)) return err('22023', 'Filtro no válido')
  const now = Date.now()
  for (const t of fakeDb.tenants.filter((x) => x.status === 'active' && x.trial_ends_at != null)) {
    const ends = new Date(String(t.trial_ends_at)).getTime()
    if (ends > now + 3 * 86400000) continue
    const kind = ends <= now ? 'tenant_trial_expired' : 'tenant_trial_ending'
    const ref = trialEndDate(t)
    if (!mine().some((n) => n.kind === kind && n.tenant_id === t.id && n.ref_date === ref)) add(kind, { tenant_id: t.id, ref_date: ref })
  }
  // Espacio: el resumen falso usa 850 MB de 1 GB en documentos (pasa del 80 %); una revisión al día.
  const today = localDate(new Date(now).toISOString())
  if (fakePlatform.spaceCheckedOn !== today) {
    fakePlatform.spaceCheckedOn = today
    if (!fakePlatform.spaceOver) add('space_storage', { ref_date: today })
    fakePlatform.spaceOver = true
  }
  const visible = mine().filter((n) => {
    if (n.visitor_chat_id && args.p_visitors !== true) return false
    if (n.kind !== 'tenant_trial_ending' && n.kind !== 'tenant_trial_expired') return true
    const t = fakeDb.tenants.find((x) => x.id === n.tenant_id)
    return t?.status === 'active' && trialEndDate(t) === n.ref_date
  })
  const shown = visible
    .filter((n) => !n.opened_at || (scope === 'recent' ? now - new Date(String(n.opened_at)).getTime() < 48 * 3600000 : now - new Date(String(n.created_at)).getTime() < 15 * 86400000))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(b.id).localeCompare(String(a.id)))
  const limit = Math.min(Math.max(Number(args.p_limit ?? 20), 1), 100)
  const offset = Math.max(Number(args.p_offset ?? 0), 0)
  const items = shown.slice(offset, offset + limit).map((n) => {
    const t = fakeDb.tenants.find((x) => x.id === n.tenant_id)
    return { id: n.id, kind: n.kind, created_at: n.created_at, opened_at: n.opened_at, tenant_id: n.tenant_id, tenant_name: t?.display_name ?? null, tenant_kind: t?.kind ?? null, trial_ends_at: t?.trial_ends_at ?? null, ref_date: n.ref_date, ...ticketFields(n.ticket_id), ...visitorFields(n.visitor_chat_id) }
  })
  return Promise.resolve({ data: { total: shown.length, unread: visible.filter((n) => !n.opened_at).length, items }, error: null })
}
// ------------------------------------------------ tickets de soporte (0053) --
const SUPPORT_STATUS = ['abierto', 'en_proceso', 'resuelto']
const supportMember = (tenant: unknown) => {
  const t = fakeDb.tenants.find((x) => x.id === tenant)
  return t && t.status !== 'cancelled' ? taskMe(tenant) : undefined
}
/** Como private.can_see_ticket: plataforma, quien lo abrió o la gerencia. */
const ticketSeen = (t: Row) => {
  if (fakePlatform.admin) return true
  const me = supportMember(t.tenant_id)
  return !!me && (t.created_by === current?.user.id || isManager(me))
}
const authorName = (tenant: unknown, uid: unknown) => {
  const m = fakeDb.memberships.find((x) => x.tenant_id === tenant && x.user_id === uid)
  return (m ? memberLabel(m) : String(fakeDb.profiles.find((p) => p.id === uid)?.full_name ?? '').trim()) || null
}
function ticketFields(id: unknown) {
  const t = fakeDb.support_tickets.find((x) => x.id === id)
  return { ticket_id: id ?? null, ticket_number: t?.number ?? null, ticket_subject: t?.subject ?? null, ticket_status: t?.status ?? null, ticket_kind: t?.kind ?? null }
}
const ticketSummary = (t: Row) => ({
  id: t.id, number: t.number, kind: t.kind, subject: t.subject, status: t.status, last_from: t.last_from, created_at: t.created_at,
  last_message_at: t.last_message_at, mine: t.created_by === current?.user.id, author_name: authorName(t.tenant_id, t.created_by),
  tenant_id: t.tenant_id, tenant_name: fakeDb.tenants.find((x) => x.id === t.tenant_id)?.display_name ?? null,
})
const byLast = (a: Row, b: Row) => String(b.last_message_at).localeCompare(String(a.last_message_at)) || String(a.id).localeCompare(String(b.id))
const okBody = (v: unknown) => { const n = String(v ?? '').trim().length; return n >= 1 && n <= 4000 }
/** Como notify_ticket_clinic: quien lo abrió y la dueña o el dueño; uno sin abrir por ticket y tipo. */
function notifyTicketClinic(t: Row, kind: string) {
  for (const m of fakeDb.memberships.filter((x) => x.tenant_id === t.tenant_id && x.status === 'active' && (x.user_id === t.created_by || x.role === 'owner'))) {
    const open = fakeDb.notifications.find((n) => n.recipient === m.id && n.kind === kind && n.ticket_id === t.id && !n.opened_at)
    if (open) open.created_at = new Date().toISOString()
    else notify(t.tenant_id, m.id, kind, { ticket_id: t.id })
  }
}
/** Como notify_ticket_platform: a cada superadmin (en las pruebas, `fakePlatform.adminIds`). */
function notifyTicketPlatform(t: Row, kind: string) {
  for (const uid of fakePlatform.adminIds) {
    const open = fakeDb.platform_notifications.find((n) => n.recipient === uid && n.kind === kind && n.ticket_id === t.id && !n.opened_at)
    if (open) open.created_at = new Date().toISOString()
    else fakeDb.platform_notifications.push({ id: `pn-${fakeDb.platform_notifications.length + 1}`, recipient: uid, kind, tenant_id: t.tenant_id, ticket_id: t.id, ref_date: null, opened_at: null, created_at: new Date().toISOString() })
  }
}
function addMessage(t: Row, body: unknown, fromPlatform: boolean) {
  const m = { id: `sm-${fakeDb.support_messages.length + 1}`, tenant_id: t.tenant_id, ticket_id: t.id, author: current?.user.id, from_platform: fromPlatform, body: String(body).trim(), created_at: new Date().toISOString() }
  fakeDb.support_messages.push(m)
  t.last_message_at = m.created_at
  t.last_from = fromPlatform ? 'platform' : 'clinic'
  return m
}
const supportPage = (rows: Row[], args: Record<string, unknown>) => {
  const limit = Math.min(Math.max(Number(args.p_limit ?? 25), 1), 100)
  const offset = Math.max(Number(args.p_offset ?? 0), 0)
  return rows.slice(offset, offset + limit).map(ticketSummary)
}
// ------------------------------------------------------- anuncios (0054) ----
const annToday = () => todayIn(DEFAULT_TZ)
const annWritable = (tenant: unknown) => {
  const t = fakeDb.tenants.find((x) => x.id === tenant)
  return !!t && t.status === 'active' && (t.trial_ends_at == null || new Date(String(t.trial_ends_at)).getTime() > Date.now())
}
/** Como private.can_see_announcement: vigente y para mí dentro de esta clínica. */
function annVisible(a: Row, tenant: unknown, me: Row | undefined) {
  if (!me || a.archived_at) return false
  if (a.ends_on && String(a.ends_on) < annToday()) return false
  if (!(a.tenant_id === tenant || (a.tenant_id == null && a.from_platform))) return false
  return a.audience === 'team' || isManager(me)
}
const annRead = (memberId: unknown, id: unknown) => fakeDb.announcement_reads.some((r) => r.member_id === memberId && r.announcement_id === id)
function annJson(a: Row, tenant: unknown, me: Row) {
  const mine = a.created_by === current?.user.id
  const canWrite = isManager(me) && annWritable(tenant)
  return {
    id: a.id, title: a.title, body: a.body, link_url: a.link_url ?? null, ends_on: a.ends_on ?? null, from_platform: !!a.from_platform, audience: a.audience,
    image_path: a.image_path ?? null, image_alt: a.image_alt ?? null,
    created_at: a.created_at, updated_at: a.updated_at, archived_at: a.archived_at ?? null,
    author_name: a.from_platform ? null : authorName(tenant, a.created_by),
    read: annRead(me.id, a.id), mine,
    can_edit: !a.from_platform && !a.archived_at && mine && canWrite,
    can_archive: !a.from_platform && !a.archived_at && (mine || me.role === 'owner') && canWrite,
    reads: !a.from_platform && isManager(me) ? fakeDb.announcement_reads.filter((r) => r.tenant_id === tenant && r.announcement_id === a.id).length : null,
  }
}
function annCheck(args: Record<string, unknown>): RpcResult | null {
  const title = String(args.p_title ?? '').trim()
  const body = String(args.p_body ?? '').trim()
  const link = String(args.p_link ?? '').trim()
  if (title.length < 3 || title.length > 120) return err('22023', 'Escribe el título (de 3 a 120 letras)')
  if (!body || body.length > 2000) return err('22023', 'Escribe el texto (hasta 2000 letras)')
  if (link && (link.length > 500 || !/^(https?:\/\/\S+|\/\S*)$/.test(link))) return err('22023', 'El enlace debe empezar con https://')
  if (args.p_ends_on && String(args.p_ends_on) < annToday()) return err('22023', 'La fecha de fin no puede ser anterior a hoy')
  return null
}
const annContent = (args: Record<string, unknown>) => ({
  title: String(args.p_title).trim(), body: String(args.p_body).trim(), link_url: String(args.p_link ?? '').trim() || null, ends_on: args.p_ends_on ?? null,
})
/** Como ensure_announcement_notifications: vigentes sin leer, posteriores a mi alta y no míos. */
function ensureAnnouncementNotices(tenant: unknown, me: Row) {
  for (const a of fakeDb.announcements) {
    if (!annVisible(a, tenant, me) || a.created_by === me.user_id || annRead(me.id, a.id)) continue
    if (String(a.created_at) < String(me.created_at ?? '')) continue
    if (!fakeDb.notifications.some((n) => n.recipient === me.id && n.kind === 'announcement' && n.announcement_id === a.id)) notify(tenant, me.id, 'announcement', { announcement_id: a.id })
  }
}
function announcementFields(n: Row) {
  const a = fakeDb.announcements.find((x) => x.id === n.announcement_id)
  return { announcement_id: n.announcement_id ?? null, announcement_title: a?.title ?? null, announcement_from_platform: a ? !!a.from_platform : null }
}
function announcementRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  const page = <T,>(rows: T[]) => {
    const limit = Math.min(Math.max(Number(args.p_limit ?? 20), 1), 100)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    return rows.slice(offset, offset + limit)
  }
  const newest = (a: Row, b: Row) => String(b.created_at).localeCompare(String(a.created_at)) || String(a.id).localeCompare(String(b.id))
  if (fn === 'list_announcements') {
    const me = supportMember(args.p_tenant)
    if (!me) return err('42501', 'Sin acceso')
    const scope = String(args.p_scope ?? 'active')
    if (!['active', 'unread', 'past'].includes(scope)) return err('22023', 'Filtro no válido')
    if (scope === 'past' && !isManager(me)) return err('42501', 'Sin acceso')
    const visible = fakeDb.announcements.filter((a) => annVisible(a, args.p_tenant, me))
    const found = scope === 'past'
      ? fakeDb.announcements.filter((a) => a.tenant_id === args.p_tenant && !a.from_platform && (a.archived_at || (a.ends_on && String(a.ends_on) < annToday())))
      : visible.filter((a) => scope === 'active' || !annRead(me.id, a.id))
    return ok({ total: found.length, unread: visible.filter((a) => !annRead(me.id, a.id)).length, items: page([...found].sort(newest)).map((a) => annJson(a, args.p_tenant, me)) })
  }
  if (fn === 'get_announcement' || fn === 'read_announcement') {
    const me = supportMember(args.p_tenant)
    if (!me) return err('42501', 'Sin acceso')
    const a = fakeDb.announcements.find((x) => x.id === args.p_id)
    const seen = !!a && (annVisible(a, args.p_tenant, me) || (fn === 'get_announcement' && a.tenant_id === args.p_tenant && !a.from_platform && isManager(me)))
    if (!a || !seen) return err('P0002', 'Anuncio no encontrado')
    if (fn === 'get_announcement') return ok(annJson(a, args.p_tenant, me))
    if (!annRead(me.id, a.id)) fakeDb.announcement_reads.push({ tenant_id: args.p_tenant, member_id: me.id, announcement_id: a.id, read_at: new Date().toISOString() })
    for (const n of fakeDb.notifications.filter((x) => x.recipient === me.id && x.kind === 'announcement' && x.announcement_id === a.id && !x.opened_at)) n.opened_at = new Date().toISOString()
    return ok(null)
  }
  if (fn === 'create_announcement') {
    const me = supportMember(args.p_tenant)
    if (!isManager(me)) return err('42501', 'Solo la dueña, el dueño o la administración publican anuncios')
    if (!annWritable(args.p_tenant)) return err('42501', 'Tu clínica está en solo lectura')
    const bad = annCheck(args)
    if (bad) return bad
    const now = new Date().toISOString()
    const a: Row = { id: `an-${fakeDb.announcements.length + 1}`, tenant_id: args.p_tenant, from_platform: false, audience: 'team', ...annContent(args), created_by: current?.user.id, created_at: now, updated_at: now, archived_at: null }
    fakeDb.announcements.push(a)
    return ok({ id: a.id })
  }
  if (fn === 'update_announcement' || fn === 'archive_announcement') {
    const a = fakeDb.announcements.find((x) => x.id === args.p_id)
    const me = a?.tenant_id ? supportMember(a.tenant_id) : undefined
    if (!a || !me) return err('P0002', 'Anuncio no encontrado')
    if (a.from_platform) return err('42501', 'Los anuncios de dentro no se pueden cambiar')
    if (!isManager(me)) return err('42501', 'Solo la dueña, el dueño o la administración cambian anuncios')
    if (!annWritable(a.tenant_id)) return err('42501', 'Tu clínica está en solo lectura')
    if (a.created_by !== current?.user.id && !(fn === 'archive_announcement' && me.role === 'owner')) return err('42501', 'Solo quien lo publicó puede cambiarlo')
    if (a.archived_at) return err('22023', 'El anuncio ya está archivado')
    if (fn === 'archive_announcement') {
      a.archived_at = new Date().toISOString()
      return ok(null)
    }
    const bad = annCheck(args)
    if (bad) return bad
    Object.assign(a, annContent(args), { updated_at: new Date().toISOString() })
    return ok(null)
  }
  if (fn === 'set_announcement_image') {
    // Como 0055: quien puede editar el anuncio; ruta <dueño>/<anuncio>/<uuid>.webp ya subida.
    const a = fakeDb.announcements.find((x) => x.id === args.p_id)
    const me = a?.tenant_id ? supportMember(a.tenant_id) : undefined
    if (!a || (a.from_platform ? !fakePlatform.admin : !me)) return err('P0002', 'Anuncio no encontrado')
    if (a.archived_at) return err('22023', 'El anuncio ya está archivado')
    const canEdit = a.from_platform ? fakePlatform.admin : a.created_by === current?.user.id && isManager(me) && annWritable(a.tenant_id)
    if (!canEdit) return err('42501', 'Solo quien lo publicó puede cambiar la imagen')
    const alt = String(args.p_alt ?? '').trim()
    if (alt.length > 200) return err('22023', 'La descripción de la imagen va de hasta 200 letras')
    const path = (args.p_path as string | null | undefined) ?? null
    if (path) {
      const owner = a.from_platform ? 'plataforma' : String(a.tenant_id)
      if (!new RegExp(`^${owner}/${String(a.id)}/[0-9a-f-]{36}\\.webp$`).test(path)) return err('22023', 'La imagen no corresponde a este anuncio')
      if (!fakeStorage.some((o) => o.bucket === 'announcement-images' && o.path === path)) return err('P0002', 'No encontramos la imagen subida')
    }
    const old = a.image_path !== path ? (a.image_path ?? null) : null
    Object.assign(a, { image_path: path, image_alt: path ? alt || null : null, updated_at: new Date().toISOString() })
    return ok({ old_path: old })
  }
  if (fn.startsWith('platform_') && fn.includes('announcement')) {
    if (!fakePlatform.admin) return err('42501', 'Solo la plataforma puede hacer esto')
    if (fn === 'platform_announcements') {
      if (!['active', 'past'].includes(String(args.p_scope ?? 'active'))) return err('22023', 'Filtro no válido')
      const active = (args.p_scope ?? 'active') === 'active'
      const rows = fakeDb.announcements.filter((a) => a.from_platform && active === (!a.archived_at && (!a.ends_on || String(a.ends_on) >= annToday()))).sort(newest)
      return ok({ total: rows.length, items: page(rows).map((a) => ({
        id: a.id, title: a.title, body: a.body, link_url: a.link_url ?? null, ends_on: a.ends_on ?? null, audience: a.audience,
        image_path: a.image_path ?? null, image_alt: a.image_alt ?? null,
        tenant_id: a.tenant_id ?? null, tenant_name: fakeDb.tenants.find((t) => t.id === a.tenant_id)?.display_name ?? null,
        created_at: a.created_at, updated_at: a.updated_at, archived_at: a.archived_at ?? null,
        reads: fakeDb.announcement_reads.filter((r) => r.announcement_id === a.id).length,
      })) })
    }
    if (fn === 'platform_create_announcement') {
      if (!['team', 'management'].includes(String(args.p_audience))) return err('22023', 'Elige a quién va el anuncio')
      if (args.p_tenant != null && !fakeDb.tenants.some((t) => t.id === args.p_tenant && t.status !== 'cancelled')) return err('P0002', 'Clínica no encontrada')
      const bad = annCheck(args)
      if (bad) return bad
      const now = new Date().toISOString()
      const a: Row = { id: `an-${fakeDb.announcements.length + 1}`, tenant_id: args.p_tenant ?? null, from_platform: true, audience: args.p_audience, ...annContent(args), created_by: current?.user.id, created_at: now, updated_at: now, archived_at: null }
      fakeDb.announcements.push(a)
      return ok({ id: a.id })
    }
    const a = fakeDb.announcements.find((x) => x.id === args.p_id && x.from_platform)
    if (!a) return err('P0002', 'Anuncio no encontrado')
    if (a.archived_at) return err('22023', 'El anuncio ya está archivado')
    if (fn === 'platform_archive_announcement') {
      a.archived_at = new Date().toISOString()
      return ok(null)
    }
    const bad = annCheck(args)
    if (bad) return bad
    Object.assign(a, annContent(args), { updated_at: new Date().toISOString() })
    return ok(null)
  }
  return null
}

// ---------------------------------------- mensajes de visitantes (0057) -----
const VISITOR_STATUS = ['nuevo', 'contestado', 'cerrado']
function visitorFields(id: unknown) {
  const c = fakeDb.visitor_chats.find((x) => x.id === id)
  return { visitor_chat_id: id ?? null, visitor_number: c?.number ?? null, visitor_name: c?.name ?? null }
}
const visitorMessages = (id: unknown) => fakeDb.visitor_messages.filter((m) => m.chat_id === id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
/** Las del visitante son solo para service_role: aquí no existen. */
function visitorRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  if (!['platform_visitor_chats', 'platform_visitor_chat', 'platform_reply_visitor', 'platform_set_visitor_status'].includes(fn)) return null
  if (!fakePlatform.admin) return err('42501')
  const row = (c: Row) => ({ id: c.id, number: c.number, name: c.name, phone: c.phone_e164 ?? null, email: c.email ?? null, status: c.status, last_from: c.last_from, created_at: c.created_at, last_message_at: c.last_message_at })
  if (fn === 'platform_visitor_chats') {
    if (args.p_status != null && !VISITOR_STATUS.includes(String(args.p_status))) return err('22023', 'Filtro no válido')
    const q = String(args.p_search ?? '').trim().toLowerCase()
    const digits = q.replace(/\D/g, '')
    const rows = fakeDb.visitor_chats
      .filter((c) => (!args.p_status || c.status === args.p_status) && (!q || String(c.name).toLowerCase().includes(q) || String(c.email ?? '').includes(q)
        || (digits !== '' && String(c.phone_e164 ?? '').includes(digits)) || String(c.number) === q.replace(/^#/, '')))
      .sort((a, b) => VISITOR_STATUS.indexOf(String(a.status)) - VISITOR_STATUS.indexOf(String(b.status)) || byLast(a, b))
    const limit = Math.min(Math.max(Number(args.p_limit ?? 25), 1), 100)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    const items = rows.slice(offset, offset + limit).map((c) => ({ ...row(c), preview: String(visitorMessages(c.id).at(-1)?.body ?? '').slice(0, 140) }))
    return Promise.resolve({ data: { total: rows.length, waiting: fakeDb.visitor_chats.filter((c) => c.status === 'nuevo').length, items }, error: null })
  }
  const c = fakeDb.visitor_chats.find((x) => x.id === args.p_chat)
  if (fn === 'platform_set_visitor_status' && !VISITOR_STATUS.includes(String(args.p_status))) return err('22023', 'Estatus no válido')
  const body = String(args.p_body ?? '').trim()
  if (fn === 'platform_reply_visitor' && (body.length < 1 || body.length > 2000)) return err('22023', 'Escribe tu respuesta')
  if (!c) return err('P0002', 'Conversación no encontrada')
  if (fn === 'platform_visitor_chat') {
    const messages = visitorMessages(c.id).map((m) => ({ id: m.id, body: m.body, from_platform: m.from_platform, created_at: m.created_at }))
    return Promise.resolve({ data: { ...row(c), messages }, error: null })
  }
  if (fn === 'platform_set_visitor_status') {
    c.status = args.p_status
    return Promise.resolve({ data: { status: c.status }, error: null })
  }
  const at = new Date().toISOString()
  fakeDb.visitor_messages.push({ id: `vm-${fakeDb.visitor_messages.length + 1}`, chat_id: c.id, from_platform: true, body, created_at: at })
  Object.assign(c, { status: 'contestado', last_from: 'platform', last_message_at: at })
  for (const n of fakeDb.platform_notifications.filter((x) => x.visitor_chat_id === c.id && x.recipient === current?.user.id && !x.opened_at)) n.opened_at = at
  return Promise.resolve({ data: { status: 'contestado' }, error: null })
}

function supportRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  if (fn === 'create_support_ticket') {
    const me = supportMember(args.p_tenant)
    if (!me) return err('42501', 'Sin acceso')
    if (!['duda', 'falla', 'plan'].includes(String(args.p_kind))) return err('22023', 'Elige el tipo de ticket')
    if (args.p_kind === 'plan' && !isManager(me)) return err('42501', 'Solo la gerencia pide cambios de plan')
    const subject = String(args.p_subject ?? '').trim()
    if (subject.length < 3 || subject.length > 120 || !okBody(args.p_body)) return err('22023', 'Revisa el asunto y el mensaje')
    const now = new Date().toISOString()
    const t: Row = { id: `st-${fakeDb.support_tickets.length + 1}`, number: fakeDb.support_tickets.length + 1, tenant_id: args.p_tenant, created_by: current?.user.id, kind: args.p_kind, subject, status: 'abierto', last_from: 'clinic', created_at: now, last_message_at: now }
    fakeDb.support_tickets.push(t)
    const m = addMessage(t, args.p_body, false)
    notifyTicketPlatform(t, 'ticket_new')
    return Promise.resolve({ data: { id: t.id, number: t.number, message_id: m.id }, error: null })
  }
  if (fn === 'reply_support_ticket') {
    const t = fakeDb.support_tickets.find((x) => x.id === args.p_ticket)
    const me = t ? supportMember(t.tenant_id) : undefined
    if (!t || !me || !(t.created_by === current?.user.id || isManager(me))) return err('P0002', 'Ticket no encontrado')
    if (!okBody(args.p_body)) return err('22023', 'Escribe tu mensaje')
    const m = addMessage(t, args.p_body, false)
    if (t.status === 'resuelto') t.status = 'abierto'
    notifyTicketPlatform(t, 'ticket_message')
    return Promise.resolve({ data: { message_id: m.id, status: t.status }, error: null })
  }
  if (fn === 'platform_reply_ticket' || fn === 'platform_set_ticket_status' || fn === 'platform_tickets') {
    if (!fakePlatform.admin) return err('42501')
    if (args.p_status != null && !SUPPORT_STATUS.includes(String(args.p_status))) return err('22023', 'Estatus no válido')
    if (fn === 'platform_tickets') {
      const q = String(args.p_search ?? '').trim().toLowerCase()
      const rows = fakeDb.support_tickets.filter((t) => (!args.p_status || t.status === args.p_status) && (!q
        || String(t.subject).toLowerCase().includes(q) || String(fakeDb.tenants.find((x) => x.id === t.tenant_id)?.display_name ?? '').toLowerCase().includes(q)
        || String(t.number) === q.replace(/^#/, '')))
        .sort((a, b) => Number(a.status === 'resuelto') - Number(b.status === 'resuelto') || byLast(a, b))
      return Promise.resolve({ data: { total: rows.length, open: fakeDb.support_tickets.filter((t) => t.status !== 'resuelto').length, items: supportPage(rows, args) }, error: null })
    }
    const t = fakeDb.support_tickets.find((x) => x.id === args.p_ticket)
    if (!t) return err('P0002', 'Ticket no encontrado')
    if (fn === 'platform_set_ticket_status') {
      if (args.p_status == null) return err('22023', 'Estatus no válido')
      if (t.status !== args.p_status) {
        t.status = args.p_status
        notifyTicketClinic(t, 'ticket_status')
      }
      return Promise.resolve({ data: { status: t.status }, error: null })
    }
    if (!okBody(args.p_body)) return err('22023', 'Escribe tu respuesta')
    const m = addMessage(t, args.p_body, true)
    if (args.p_status) t.status = args.p_status
    notifyTicketClinic(t, 'ticket_reply')
    for (const n of fakeDb.platform_notifications.filter((x) => x.ticket_id === t.id && x.recipient === current?.user.id && !x.opened_at)) n.opened_at = new Date().toISOString()
    return Promise.resolve({ data: { message_id: m.id, status: t.status }, error: null })
  }
  if (fn === 'list_support_tickets') {
    const me = supportMember(args.p_tenant)
    if (!me) return err('42501', 'Sin acceso')
    if (args.p_status != null && !SUPPORT_STATUS.includes(String(args.p_status))) return err('22023', 'Filtro no válido')
    const rows = fakeDb.support_tickets
      .filter((t) => t.tenant_id === args.p_tenant && (isManager(me) || t.created_by === current?.user.id) && (!args.p_status || t.status === args.p_status))
      .sort(byLast)
    return Promise.resolve({ data: { total: rows.length, items: supportPage(rows, args) }, error: null })
  }
  if (fn === 'get_support_ticket') {
    const t = fakeDb.support_tickets.find((x) => x.id === args.p_ticket)
    if (!t || !ticketSeen(t)) return err('P0002', 'Ticket no encontrado')
    const messages = fakeDb.support_messages.filter((m) => m.ticket_id === t.id).map((m) => ({
      id: m.id, body: m.body, from_platform: m.from_platform, created_at: m.created_at, mine: m.author === current?.user.id,
      author_name: m.from_platform ? null : authorName(t.tenant_id, m.author),
      attachments: fakeDb.support_attachments.filter((a) => a.message_id === m.id).map((a) => ({ id: a.id, path: a.storage_path, mime: a.mime, size: a.size_bytes })),
    }))
    return Promise.resolve({ data: { ...ticketSummary(t), messages }, error: null })
  }
  if (fn === 'attach_support_files') {
    const m = fakeDb.support_messages.find((x) => x.id === args.p_message)
    if (!m || m.author !== current?.user.id) return err('P0002', 'Mensaje no encontrado')
    const paths = (args.p_paths as string[] | undefined) ?? []
    if (paths.length === 0 || paths.length + fakeDb.support_attachments.filter((a) => a.message_id === m.id).length > 3) return err('22023', 'Hasta 3 capturas por mensaje')
    for (const path of paths) {
      if (!path.startsWith(`${String(m.tenant_id)}/${String(m.ticket_id)}/`)) return err('22023', 'La captura no corresponde a este ticket')
      const obj = fakeStorage.find((o) => o.bucket === 'support-attachments' && o.path === path)
      if (!obj) return err('P0002', 'No encontramos la captura subida')
      fakeDb.support_attachments.push({ id: `sa-${fakeDb.support_attachments.length + 1}`, tenant_id: m.tenant_id, ticket_id: m.ticket_id, message_id: m.id, storage_path: path, mime: obj.type, size_bytes: 1 })
    }
    return Promise.resolve({ data: paths.length, error: null })
  }
  return null
}
// Como la base: la fecha de un movimiento es la del día en la zona de la clínica (no UTC).
const localDate = (iso: unknown) => {
  const v = String(iso)
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? v.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
const activeScheme = (doctor: unknown) => fakeDb.commission_schemes.find((x) => x.membership_id === doctor && !x.ended_at)

/**
 * Aplicaciones de pagos a presupuestos (0024). Como la migración: un pago con presupuesto
 * que se cargó directo en la prueba (sin aplicación propia) cuenta como aplicado completo.
 */
export function allocationsView(): Row[] {
  const own = new Set(fakeDb.payment_allocations.map((a) => a.payment_id))
  const implied = fakeDb.payments
    .filter((x) => x.quote_id && !own.has(x.id))
    .map((x) => ({ id: `al-${String(x.id)}`, tenant_id: x.tenant_id, payment_id: x.id, quote_id: x.quote_id, patient_id: x.patient_id, doctor_id: x.doctor_id ?? null,
      amount: Number(x.amount), source: 'pago', applied_at: x.paid_at, voided_at: x.voided_at ?? null }))
  return [...fakeDb.payment_allocations, ...implied]
}
const liveAllocations = () => allocationsView().filter((a) => !a.voided_at)
const quotePaid = (qid: unknown) => liveAllocations().filter((a) => a.quote_id === qid).reduce((t, a) => t + Number(a.amount), 0)
const paymentFree = (pay: Row) => Number(pay.amount) - liveAllocations().filter((a) => a.payment_id === pay.id).reduce((t, a) => t + Number(a.amount), 0)
const WON = ['aceptado', 'en_tratamiento', 'terminado']

/** Igual que private.patient_credit (0024): lo pagado que no se ha aplicado. */
function patientCredit(patientId: unknown) {
  return Math.round(fakeDb.payments.filter((x) => x.patient_id === patientId && !x.voided_at).reduce((t, x) => t + paymentFree(x), 0) * 100) / 100
}

function allocate(pay: Row, quote: Row, amount: number, source: 'pago' | 'saldo_a_favor', appliedAt: unknown) {
  const patient = fakeDb.patients.find((p) => p.id === pay.patient_id)
  const a = { id: `al-${fakeDb.payment_allocations.length + 1}`, tenant_id: pay.tenant_id, payment_id: pay.id, quote_id: quote.id, patient_id: pay.patient_id,
    doctor_id: source === 'pago' ? (pay.doctor_id ?? null) : (quote.doctor_id ?? patient?.primary_doctor_id ?? null), amount, source, applied_at: appliedAt, voided_at: null }
  fakeDb.payment_allocations.push(a)
  commissionOnAllocation(a)
}

/** Igual que private.apply_patient_credit (0024): al presupuesto más antiguo, con los pagos más antiguos. */
function applyCredit(patientId: unknown) {
  const quotes = fakeDb.quotes.filter((q) => q.patient_id === patientId && WON.includes(String(q.status))).sort((a, b) => Number(a.folio) - Number(b.folio))
  for (const q of quotes) {
    let need = Math.round((Number(q.total) - quotePaid(q.id)) * 100) / 100
    if (need <= 0) continue
    const pays = fakeDb.payments.filter((x) => x.patient_id === patientId && !x.voided_at)
      .sort((a, b) => String(a.paid_at).localeCompare(String(b.paid_at)) || Number(a.folio) - Number(b.folio))
    for (const x of pays) {
      if (need <= 0) break
      const free = paymentFree(x)
      if (free <= 0) continue
      const take = Math.min(free, need)
      allocate(x, q, take, 'saldo_a_favor', new Date().toISOString())
      need = Math.round((need - take) * 100) / 100
    }
  }
}

/** Igual que private.commission_on_allocation (0024, reglas de 0023): reparte lo aplicado entre las partidas. */
function commissionOnAllocation(al: Row) {
  const sch = al.doctor_id ? activeScheme(al.doctor_id) : undefined
  if (!sch) return
  const rate = sch.kind === 'percent_collected' ? Number(sch.percent) : 100
  const amount = Number(al.amount)
  const entry = (base: number, r: number, amt: number, extra: Row = {}) =>
    fakeDb.commission_entries.push({
      id: `ce-${fakeDb.commission_entries.length + 1}`, tenant_id: al.tenant_id, doctor_id: al.doctor_id, payment_id: al.payment_id, allocation_id: al.id, scheme_id: sch.id, kind: 'comision',
      base, rate: r, amount: amt, period_date: localDate(al.applied_at), payout_id: null, created_at: '2026-11-23T12:00:00Z', voided_at: null, treatment_id: null, fixed_amount: null, ...extra,
    })
  const round = (n: number) => Math.round(n * 100) / 100
  const quote = fakeDb.quotes.find((q) => q.id === al.quote_id)
  const items = quote ? fakeDb.quote_items.filter((i) => i.quote_id === quote.id && Number(i.quantity) * Number(i.unit_price) > 0) : []
  const rules = fakeDb.commission_treatment_rules.filter((r) => r.membership_id === al.doctor_id)
  const pos = items.reduce((t, i) => t + Number(i.quantity) * Number(i.unit_price), 0)
  const groups = new Map<string, { line: number; qty: number; rule: Row }>()
  for (const i of items) {
    const rule = rules.find((r) => r.treatment_id === i.treatment_id)
    if (!rule) continue
    const g = groups.get(String(i.treatment_id)) ?? { line: 0, qty: 0, rule }
    g.line += Number(i.quantity) * Number(i.unit_price)
    g.qty += Number(i.quantity)
    groups.set(String(i.treatment_id), g)
  }
  if (sch.kind !== 'percent_collected' || !quote || Number(quote.total) <= 0 || pos <= 0 || groups.size === 0) {
    entry(amount, rate, round((amount * rate) / 100))
    return
  }
  const ruled = [...groups.values()].reduce((t, g) => t + g.line, 0)
  let left = amount
  const keys = [...groups.keys()].sort()
  keys.forEach((k, idx) => {
    const g = groups.get(k)!
    let part = idx === keys.length - 1 && ruled >= pos ? left : round((amount * g.line) / pos)
    part = Math.min(part, left)
    if (part <= 0) return
    left = round(left - part)
    if (g.rule.percent != null) entry(part, Number(g.rule.percent), round((part * Number(g.rule.percent)) / 100), { treatment_id: k })
    else entry(part, 0, round((Number(g.rule.amount) * g.qty * amount) / Number(quote.total)), { treatment_id: k, fixed_amount: Number(g.rule.amount) })
  })
  if (left > 0) entry(left, rate, round((left * rate) / 100))
}

/** Pago anulado (0024): sus aplicaciones, sus comisiones (o un ajuste) y se vuelve a aplicar el saldo a favor. */
function voidPaymentParts(pay: Row) {
  for (const a of fakeDb.payment_allocations.filter((x) => x.payment_id === pay.id && !x.voided_at)) a.voided_at = '2026-11-23T13:00:00Z'
  for (const e of fakeDb.commission_entries.filter((x) => x.payment_id === pay.id && x.kind === 'comision' && !x.voided_at)) {
    if (!e.payout_id) e.voided_at = '2026-11-23T13:00:00Z'
    else fakeDb.commission_entries.push({ ...e, id: `ce-${fakeDb.commission_entries.length + 1}`, kind: 'ajuste', base: -Number(e.base), amount: -Number(e.amount), period_date: todayIn(DEFAULT_TZ), payout_id: null })
  }
  applyCredit(pay.patient_id)
}

function badPeriod(from: unknown, to: unknown) {
  if (!from || !to) return true
  const days = (Date.parse(String(to)) - Date.parse(String(from))) / 86400000
  return days < 0 || days > 400
}


/** Igual que private.within_doctor_hours (0021): sin horario propio, sí; si tiene, la cita cabe en un turno. */
function withinDoctorHours(doctorId: unknown, branchId: unknown, startIso: unknown, endIso: unknown): boolean {
  const schedule = fakeDb.doctor_settings.find((d) => d.membership_id === doctorId)?.schedule as Record<string, [string, string][]> | null | undefined
  if (!schedule) return true
  const tz = String(fakeDb.branches.find((b) => b.id === branchId)?.timezone ?? 'America/Mexico_City')
  const parts = (iso: unknown) => {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' })
    const p = Object.fromEntries(f.formatToParts(new Date(String(iso))).map((x) => [x.type, x.value]))
    return { day: String(p.weekday).toLowerCase().slice(0, 3), date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
  }
  const a = parts(startIso)
  const b = parts(endIso)
  if (a.date !== b.date) return false
  return (schedule[a.day] ?? []).some(([from, to]) => a.time >= from && b.time <= to)
}

function commissionRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  const me = (tenant: unknown) => fakeDb.memberships.find((m) => m.tenant_id === tenant && m.user_id === current?.user.id && m.status === 'active')
  const isMgr = (tenant: unknown) => ['owner', 'admin'].includes(String(me(tenant)?.role))
  const inRange = (d: string) => d >= String(args.p_from) && d <= String(args.p_to)
  if (fn === 'commission_summary') {
    const mine = me(args.p_tenant)
    if (!mine) return err('42501')
    if (badPeriod(args.p_from, args.p_to)) return err('22023')
    const docs = fakeDb.memberships.filter(
      (m) => m.tenant_id === args.p_tenant && m.status === 'active' && ['owner', 'admin', 'doctor', 'doctor_collab'].includes(String(m.role)) && (isMgr(args.p_tenant) || m.id === mine.id),
    )
    if (!isMgr(args.p_tenant) && !['doctor', 'doctor_collab'].includes(String(mine.role))) return Promise.resolve({ data: [], error: null })
    const data = docs.map((m) => {
      const s = activeScheme(m.id)
      const pays = liveAllocations().filter((a) => a.doctor_id === m.id && inRange(localDate(a.applied_at)))
      const ents = fakeDb.commission_entries.filter((e) => e.doctor_id === m.id && !e.voided_at && inRange(String(e.period_date)))
      const sum = (rs: Row[]) => Math.round(rs.reduce((t, e) => t + Number(e.amount), 0) * 100) / 100
      const payouts = fakeDb.commission_payouts.filter((po) => po.doctor_id === m.id && po.period_from === args.p_from)
      return {
        doctor_id: m.id, full_name: memberLabel(m) || 'Sin nombre', role: m.role,
        scheme_kind: s?.kind ?? null, percent: s?.percent ?? null, rent_amount: s?.rent_amount ?? null,
        patients: new Set(pays.map((x) => x.patient_id)).size, collected: pays.reduce((t, x) => t + Number(x.amount), 0),
        commission: sum(ents), pending: sum(ents.filter((e) => !e.payout_id)), paid: sum(ents.filter((e) => e.payout_id)),
        rent_due: s?.kind === 'chair_rent' && !payouts.some((po) => Number(po.rent) > 0) ? Number(s.rent_amount) : 0,
        last_paid_at: payouts.map((po) => String(po.paid_at)).sort().at(-1) ?? null,
      }
    })
    return Promise.resolve({ data, error: null })
  }
  if (fn === 'commission_lines') {
    const doc = fakeDb.memberships.find((m) => m.id === args.p_doctor)
    if (!doc || !(isMgr(doc.tenant_id) || me(doc.tenant_id)?.id === doc.id)) return err('P0002')
    if (badPeriod(args.p_from, args.p_to)) return err('22023')
    const all = fakeDb.commission_entries
      .filter((e) => e.doctor_id === doc.id && !e.voided_at && inRange(String(e.period_date)))
      .map((e) => {
        const pay = fakeDb.payments.find((x) => x.id === e.payment_id)
        const al = allocationsView().find((a) => a.id === e.allocation_id) ?? allocationsView().find((a) => a.payment_id === e.payment_id)
        const q = fakeDb.quotes.find((x) => x.id === (al?.quote_id ?? pay?.quote_id))
        return { id: e.id, kind: e.kind, base: e.base, rate: e.rate, amount: e.amount, period_date: e.period_date, paid: Boolean(e.payout_id),
          scheme_kind: fakeDb.commission_schemes.find((x) => x.id === e.scheme_id)?.kind ?? null, folio: pay?.folio,
          treatment: fakeDb.treatments.find((t) => t.id === e.treatment_id)?.name ?? null, fixed_amount: e.fixed_amount ?? null, source: al?.source ?? null,
          method: pay?.method, patient: fakeDb.patients.find((x) => x.id === pay?.patient_id)?.full_name, quote_title: q?.title ?? null, quote_folio: q?.folio ?? null }
      })
      .sort((a, b) => String(b.period_date).localeCompare(String(a.period_date)) || Number(b.folio) - Number(a.folio))
    const limit = Math.min(Math.max(Number(args.p_limit ?? 50), 1), 200)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    return Promise.resolve({ data: { total: all.length, rows: all.slice(offset, offset + limit) }, error: null })
  }
  if (fn === 'pay_commissions') {
    const doc = fakeDb.memberships.find((m) => m.id === args.p_doctor)
    if (!doc || !isMgr(doc.tenant_id)) return err('P0002')
    if (badPeriod(args.p_from, args.p_to)) return err('22023')
    const pend = fakeDb.commission_entries.filter((e) => e.doctor_id === doc.id && !e.voided_at && !e.payout_id && inRange(String(e.period_date)))
    const s = activeScheme(doc.id)
    const rent = s?.kind === 'chair_rent' && !fakeDb.commission_payouts.some((po) => po.doctor_id === doc.id && po.period_from === args.p_from && Number(po.rent) > 0) ? Number(s.rent_amount) : 0
    if (pend.length === 0 && rent === 0) return err('22023')
    const commissions = pend.reduce((t, e) => t + Number(e.amount), 0)
    const po = { id: `po-${fakeDb.commission_payouts.length + 1}`, tenant_id: doc.tenant_id, doctor_id: doc.id, period_from: args.p_from, period_to: args.p_to, commissions, rent, total: commissions - rent, notes: args.p_notes ?? null, paid_at: '2026-11-23T14:00:00Z', paid_by: current?.user.id }
    fakeDb.commission_payouts.push(po)
    for (const e of pend) e.payout_id = po.id
    return Promise.resolve({ data: po, error: null })
  }
  if (fn === 'set_commission_scheme') {
    const doc = fakeDb.memberships.find((m) => m.id === args.p_membership)
    if (!doc || !isMgr(doc.tenant_id)) return err('P0002')
    if (!['admin', 'doctor', 'doctor_collab'].includes(String(doc.role))) return err('22023')
    const pct = Number(args.p_percent)
    if (args.p_kind === 'percent_collected' && !(pct > 0 && pct <= 100)) return err('22023')
    if (args.p_kind === 'chair_rent' && !(Number(args.p_rent) > 0)) return err('22023')
    for (const x of fakeDb.commission_schemes) if (x.membership_id === doc.id && !x.ended_at) x.ended_at = '2026-11-23T12:00:00Z'
    if (!args.p_kind) return Promise.resolve({ data: null, error: null })
    const row = { id: `cs-${fakeDb.commission_schemes.length + 1}`, tenant_id: doc.tenant_id, membership_id: doc.id, kind: args.p_kind,
      percent: args.p_kind === 'percent_collected' ? pct : null, rent_amount: args.p_kind === 'chair_rent' ? Number(args.p_rent) : null, started_at: '2026-11-23T12:00:00Z', ended_at: null, created_by: current?.user.id }
    fakeDb.commission_schemes.push(row)
    return Promise.resolve({ data: row, error: null })
  }
  // Reportes (M6-B2b, 0022): solo la dueña o el dueño; periodo ≤ 400 días.
  const isOwner = (tenant: unknown) => me(tenant)?.role === 'owner'
  const quoteGroups = (qs: Row[]) => {
    const g = (st: string[]) => qs.filter((q) => st.includes(String(q.status)))
    const amt = (rs: Row[]) => rs.reduce((t, q) => t + Number(q.total), 0)
    const won = g(['aceptado', 'en_tratamiento', 'terminado'])
    const wait = g(['presentado', 'en_duda'])
    const open = g(['aceptado', 'en_tratamiento'])
    const lost = g(['perdido'])
    return { presented: qs.length, presented_amount: amt(qs), accepted: won.length, accepted_amount: amt(won), waiting: wait.length, waiting_amount: amt(wait),
      unfinished: open.length, unfinished_amount: amt(open), lost: lost.length, lost_amount: amt(lost) }
  }
  const periodQuotes = (tenant: unknown) =>
    fakeDb.quotes.filter((q) => q.tenant_id === tenant && q.status !== 'borrador' && inRange(localDate(q.sent_at ?? q.created_at)))
  if (fn === 'doctor_quote_report') {
    if (!isOwner(args.p_tenant)) return err('42501')
    if (badPeriod(args.p_from, args.p_to)) return err('22023')
    const qs = periodQuotes(args.p_tenant)
    const docs = fakeDb.memberships.filter(
      (m) => m.tenant_id === args.p_tenant && ((m.status === 'active' && ['owner', 'admin', 'doctor', 'doctor_collab'].includes(String(m.role))) || qs.some((q) => q.doctor_id === m.id)),
    )
    const data = docs.map((m) => ({ doctor_id: m.id, full_name: memberLabel(m) || 'Sin nombre', role: m.role, ...quoteGroups(qs.filter((q) => q.doctor_id === m.id)) }))
    const none = qs.filter((q) => !q.doctor_id)
    if (none.length) data.push({ doctor_id: null as unknown as string, full_name: 'Sin doctor', role: null, ...quoteGroups(none) })
    data.sort((a, b) => b.presented_amount - a.presented_amount || a.full_name.localeCompare(b.full_name))
    return Promise.resolve({ data: data.slice(0, 200), error: null })
  }
  if (fn === 'doctor_history') {
    const doc = fakeDb.memberships.find((m) => m.id === args.p_doctor)
    if (!doc || !isOwner(doc.tenant_id)) return err('P0002')
    if (badPeriod(args.p_from, args.p_to)) return err('22023')
    const now = new Date().toISOString()
    const toItem = (a: Row) => ({ id: a.id, starts_at: a.starts_at, status: a.status, kind: a.kind ?? 'tratamiento',
      patient: fakeDb.patients.find((p) => p.id === a.patient_id)?.full_name ?? '', treatment: fakeDb.treatments.find((t) => t.id === a.treatment_id)?.name ?? null })
    const all = fakeDb.appointments.filter((a) => a.doctor_id === doc.id)
    const ap = all.filter((a) => inRange(localDate(a.starts_at)))
    const sum = (rs: Row[]) => Math.round(rs.reduce((t, r) => t + Number(r.amount), 0) * 100) / 100
    const data = {
      appointments: { attended: ap.filter((a) => a.status === 'llego').length, no_show: ap.filter((a) => a.status === 'no_asistio').length,
        cancelled: ap.filter((a) => a.status === 'cancelada').length, total: ap.length },
      patients: new Set(ap.filter((a) => a.status === 'llego').map((a) => a.patient_id)).size,
      collected: sum(liveAllocations().filter((a) => a.doctor_id === doc.id && inRange(localDate(a.applied_at)))),
      commission: sum(fakeDb.commission_entries.filter((e) => e.doctor_id === doc.id && !e.voided_at && inRange(String(e.period_date)))),
      quotes: quoteGroups(periodQuotes(doc.tenant_id).filter((q) => q.doctor_id === doc.id)),
      upcoming: all.filter((a) => String(a.starts_at) >= now && ['programada', 'confirmada'].includes(String(a.status)))
        .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at))).slice(0, 10).map(toItem),
      recent: ap.filter((a) => String(a.starts_at) < now).sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at))).slice(0, 10).map(toItem),
    }
    return Promise.resolve({ data, error: null })
  }
  if (fn === 'set_treatment_commission') {
    const doc = fakeDb.memberships.find((m) => m.id === args.p_membership)
    if (!doc || !isMgr(doc.tenant_id)) return err('P0002')
    if (!fakeDb.treatments.some((t) => t.id === args.p_treatment && t.tenant_id === doc.tenant_id)) return err('P0002')
    const pct = args.p_percent == null ? null : Number(args.p_percent)
    const amt = args.p_amount == null ? null : Number(args.p_amount)
    if (pct != null && amt != null) return err('22023')
    if (pct != null && !(pct > 0 && pct <= 100)) return err('22023')
    if (amt != null && !(amt > 0 && amt <= 10000000)) return err('22023')
    const i = fakeDb.commission_treatment_rules.findIndex((r) => r.membership_id === doc.id && r.treatment_id === args.p_treatment)
    if (pct == null && amt == null) {
      if (i >= 0) fakeDb.commission_treatment_rules.splice(i, 1)
      return Promise.resolve({ data: null, error: null })
    }
    if (activeScheme(doc.id)?.kind !== 'percent_collected') return err('22023')
    const row = { id: i >= 0 ? fakeDb.commission_treatment_rules[i]!.id : `ctr-${fakeDb.commission_treatment_rules.length + 1}`, tenant_id: doc.tenant_id, membership_id: doc.id, treatment_id: args.p_treatment, percent: pct, amount: amt }
    if (i >= 0) fakeDb.commission_treatment_rules[i] = row
    else fakeDb.commission_treatment_rules.push(row)
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'set_notes_access') {
    if (String(me(args.p_tenant)?.role) !== 'owner') return err('42501')
    if (typeof args.p_admin !== 'boolean' || typeof args.p_reception !== 'boolean') return err('22023')
    const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
    if (t) Object.assign(t, { notes_read_admin: args.p_admin, notes_read_reception: args.p_reception })
    return Promise.resolve({ data: t, error: null })
  }
  if (fn === 'set_commission_period') {
    if (!isMgr(args.p_tenant)) return err('42501')
    if (!['quincenal', 'mensual'].includes(String(args.p_period))) return err('22023')
    const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
    if (t) t.commission_period = args.p_period
    return Promise.resolve({ data: t, error: null })
  }
  return null
}

// ── Firmas (0032): PNG en base64 hasta 200 KB; la huella la calcula «la base» ──
const PNG_B64 = 'iVBORw0KGgo'
function fakePng(v: unknown): string | null {
  const b64 = typeof v === 'string' ? v.replace(/^data:image\/png;base64,/, '') : ''
  return b64.startsWith(PNG_B64) && (b64.length * 3) / 4 <= 204800 ? b64 : null
}
function addSignature(pt: Row, purpose: string, kind: string, name: string, png: string, member: Row | null = null) {
  const id = `sig-${fakeDb.signatures.length + 1}`
  const license = member ? (fakeDb.profiles.find((p) => p.id === member.user_id)?.professional_license ?? null) : null
  fakeDb.signatures.push({ id, tenant_id: pt.tenant_id, patient_id: pt.id, purpose, signer_kind: kind, signer_name: name, signer_member: member?.id ?? null,
    signer_license: license, png, sha256: `${String(fakeDb.signatures.length + 1).padStart(4, '0')}${'ab'.repeat(30)}`, device: 'Prueba', signed_at: `2026-12-08T17:${String(fakeDb.signatures.length % 60).padStart(2, '0')}:00Z` })
  return id
}
/** Reglas del consentimiento al dar de alta: digital exige firma; un menor no firma solo. */
function consentSignatureCheck(args: Record<string, unknown>, birthDate: unknown): string | null {
  if (args.p_consent_method === 'papel') return args.p_consent_signature == null ? null : '22023'
  if (!fakePng(args.p_consent_signature)) return '22023'
  const signer = args.p_consent_signer ?? 'paciente'
  if (signer !== 'paciente' && signer !== 'tutor') return '22023'
  if (signer === 'paciente' && isMinor((birthDate as string | null) ?? null)) return '22023'
  if (signer === 'tutor' && !String(args.p_consent_signer_name ?? '').trim()) return '22023'
  return null
}
function attachConsentSignature(pt: Row & { consent?: Row }, args: Record<string, unknown>) {
  if (args.p_consent_method !== 'digital' || !pt.consent) return
  const tutor = args.p_consent_signer === 'tutor'
  pt.consent.signature_id = addSignature(pt, 'consent', tutor ? 'tutor' : 'paciente', tutor ? String(args.p_consent_signer_name).trim() : String(pt.full_name), fakePng(args.p_consent_signature) ?? '')
}
const chartMark = (patientId: unknown) =>
  `${fakeDb.odontogram_entries.filter((e) => e.patient_id === patientId).map((e) => `${e.id}:${e.status}`).join(',')}|${fakeDb.perio_entries.filter((e) => e.patient_id === patientId).length}`

/** Como private.titled_name (0038): el título del perfil al frente, sin repetirlo. */
const titledName = (memberId: unknown, name: string | null) => {
  const m = fakeDb.memberships.find((x) => x.id === memberId)
  const title = String(fakeDb.profiles.find((p) => p.id === m?.user_id)?.title ?? '')
  if (name == null || !title || name.toLowerCase().startsWith(`${title.toLowerCase()} `)) return name
  return `${title} ${name}`
}
/** Como private.titled_label (0038), para los PDF. */
const labelOf = (id: unknown) => {
  const m = fakeDb.memberships.find((x) => x.id === id)
  return m ? titledName(id, memberLabel(m) || 'Sin nombre') : null
}
/** Como private.signed_notes (0037): notas firmadas con adendas y lo realizado, de la más antigua a la más reciente. */
const signedNotes = (patientId: unknown) =>
  fakeDb.evolution_notes
    .filter((n) => n.patient_id === patientId && n.status === 'signed')
    .sort((a, b) => String(a.attended_at).localeCompare(String(b.attended_at)) || Number(a.seq) - Number(b.seq))
    .map((n) => ({
      id: n.id, attended_at: n.attended_at, content: n.content ?? {},
      treatment_name: fakeDb.treatments.find((t) => t.id === n.treatment_id)?.name ?? null,
      appointment_starts_at: fakeDb.appointments.find((a) => a.id === n.appointment_id)?.starts_at ?? null,
      author: labelOf(n.author_member), signed_at: n.signed_at, signer_name: n.signer_name, signer_display: titledName(n.author_member, n.signer_name as string), signer_license: n.signer_license ?? null, content_sha256: n.content_sha256,
      plan_done: fakeDb.odontogram_entries.filter((o) => o.evolution_note_id === n.id).map((o) => ({ tooth: o.tooth, surface: o.surface ?? null, condition: o.condition,
        treatment_name: fakeDb.treatments.find((t) => t.id === o.treatment_id)?.name ?? null, status: o.status, reopened_at: o.reopened_at ?? null,
        reopened_by: labelOf(o.reopened_member), reopen_reason: o.reopen_reason ?? null })),
      addenda: fakeDb.evolution_note_addenda.filter((d) => d.note_id === n.id).map((d) => ({ body: d.body, author: labelOf(d.author_member), created_at: d.created_at })),
    }))

// ── Tareas (0039, M8-A): mismas reglas y límites que la base ──
const MGMT = ['owner', 'admin', 'reception']
const taskErr = (code: string, message: string) => Promise.resolve({ data: null, error: { code, message } })
const taskMe = (tenant: unknown) => fakeDb.memberships.find((m) => m.tenant_id === tenant && m.user_id === current?.user.id && m.status === 'active')
const memberSees = (tenant: unknown, mid: unknown, patient: unknown, lead: unknown, quote: unknown) => {
  const m = fakeDb.memberships.find((x) => x.id === mid && x.tenant_id === tenant && x.status === 'active')
  if (!m) return false
  const role = String(m.role)
  if (lead && !MGMT.includes(role)) return false
  if (quote && role === 'doctor_intern') return false
  if (patient && !MGMT.includes(role) && fakeDb.patients.find((p) => p.id === patient)?.primary_doctor_id !== m.id) return false
  return true
}
const taskVisible = (t: Row) => {
  const me = taskMe(t.tenant_id)
  if (!me) return false
  if (MGMT.includes(String(me.role))) return true
  if (t.lead_id) return false
  if (t.patient_id && fakeDb.patients.find((p) => p.id === t.patient_id)?.primary_doctor_id !== me.id) return false
  return t.assigned_to === me.id || t.created_by === current?.user.id
}
// ── Notificaciones (0040, M8-A): mismos avisos que los triggers y list_notifications ──
const notify = (tenant: unknown, recipient: unknown, kind: string, extra: Row = {}) => {
  fakeDb.notifications.push({ id: `n-${fakeDb.notifications.length + 1}`, tenant_id: tenant, recipient, kind, task_id: null, quote_id: null, actor: null, ref_date: null, opened_at: null, created_at: new Date().toISOString(), ...extra })
}
/** Como private.notify_task_change al cerrar: avisa a quien la creó, si no fue quien la cerró ni la tiene. */
const notifyClosed = (t: Row) => {
  const actor = taskMe(t.tenant_id)
  const creator = fakeDb.memberships.find((m) => m.tenant_id === t.tenant_id && m.user_id === t.created_by && m.status === 'active')
  if (creator && creator.id !== actor?.id && creator.id !== t.assigned_to) notify(t.tenant_id, creator.id, 'task_closed', { task_id: t.id, actor: actor?.id ?? null })
}
/** Como el trigger task_schedule_changed (0042): cuenta desde ahora y quita los avisos de horario sin abrir. */
const rescheduled = (t: Row) => {
  t.schedule_set_at = new Date().toISOString()
  fakeDb.notifications = fakeDb.notifications.filter((n) => !(n.task_id === t.id && ['task_due', 'task_overdue', 'task_reminder'].includes(String(n.kind)) && !n.opened_at))
}
const taskOut = (t: Row, meId: unknown) => ({
  id: t.id, title: t.title, note: t.note ?? null, due_date: t.due_date, due_time: t.due_time ? String(t.due_time).slice(0, 5) : null, assigned_to: t.assigned_to,
  status: t.status, status_note: t.status_note ?? null, origin: t.origin, done_at: t.done_at ?? null, created_at: t.created_at,
  mine: t.assigned_to === meId, is_new: t.assigned_to === meId && !t.seen_at, created_by_me: t.created_by === current?.user.id,
  patient_id: t.patient_id ?? null, patient_name: fakeDb.patients.find((p) => p.id === t.patient_id)?.full_name ?? null,
  lead_id: t.lead_id ?? null, lead_name: fakeDb.leads.find((l) => l.id === t.lead_id)?.full_name ?? null,
  quote_id: t.quote_id ?? null, quote_folio: fakeDb.quotes.find((q) => q.id === t.quote_id)?.folio ?? null,
  ...apptOut(t),
})
/** Cita de «Confirmar cita» (0045), en la zona de la sucursal. */
function apptOut(t: Row) {
  const a = t.appointment_id ? fakeDb.appointments.find((x) => x.id === t.appointment_id) : undefined
  if (!a) return { appointment_id: null, appointment_starts_at: null, appointment_date: null, appointment_time: null, appointment_status: null, appointment_doctor: null }
  const tz = String(fakeDb.branches.find((b) => b.id === a.branch_id)?.timezone ?? DEFAULT_TZ)
  const at = zonedParts(new Date(String(a.starts_at)), tz)
  const doc = fakeDb.memberships.find((m) => m.id === a.doctor_id)
  return { appointment_id: a.id, appointment_starts_at: a.starts_at, appointment_date: at.date, appointment_time: at.time, appointment_status: a.status, appointment_doctor: doc ? memberLabel(doc) : '' }
}
/** Como el trigger appointments_confirm_task (0045): cierra «Confirmar cita» sola. */
function closeAppointmentTasks(a: Row, prevDay?: string) {
  const open = fakeDb.tasks.filter((t) => t.appointment_id === a.id && t.status === 'pendiente')
  for (const t of open) {
    if (a.status === 'confirmada' || a.status === 'llego') Object.assign(t, { status: 'hecha', status_note: null, done_at: '2026-11-18T13:00:00Z' })
    else if (a.status === 'cancelada' || a.status === 'no_asistio') Object.assign(t, { status: 'anulada', done_at: null, status_note: a.status === 'cancelada' ? 'La cita se canceló' : 'El paciente no asistió' })
    else if (prevDay && t.appointment_day !== zonedParts(new Date(String(a.starts_at)), String(fakeDb.branches.find((b) => b.id === a.branch_id)?.timezone ?? DEFAULT_TZ)).date)
      Object.assign(t, { status: 'anulada', done_at: null, status_note: 'La cita cambió de día' })
  }
}
/** Como el trigger quotes_close_tasks: al aceptarse o perderse, sus tareas abiertas se cierran. */
function closeQuoteTasks(quoteId: unknown, status: unknown) {
  if (!['aceptado', 'en_tratamiento', 'terminado', 'perdido'].includes(String(status))) return
  for (const t of fakeDb.tasks.filter((x) => x.quote_id === quoteId && x.status === 'pendiente')) {
    Object.assign(t, { status: 'hecha', done_at: '2026-11-18T13:05:00Z', status_note: status === 'perdido' ? 'Presupuesto perdido' : 'Presupuesto aceptado' })
    notifyClosed(t)
  }
}
const taskCmp = (pending: boolean) => (a: Row, b: Row) =>
  pending
    ? String(a.due_date).localeCompare(String(b.due_date)) || (a.due_time ? (b.due_time ? String(a.due_time).localeCompare(String(b.due_time)) : -1) : b.due_time ? 1 : 0)
    : String(b.updated_at).localeCompare(String(a.updated_at))

// ── Eventos del calendario (0044, M8-B1): mismas reglas y límites que la base ──
const inBranch = (m: Row, branch: unknown) => {
  const list = m.branch_ids as unknown[] | undefined
  return !list || list.length === 0 || list.includes(branch)
}
const eventSeen = (e: Row, me: Row) =>
  e.created_by === me.user_id || e.member_id === me.id || ((me.role === 'owner' || Boolean(e.for_team)) && inBranch(me, e.branch_id))
const eventEditable = (e: Row, me: Row) =>
  fakeDb.tenants.find((t) => t.id === e.tenant_id)?.status === 'active' &&
  (e.created_by === me.user_id || e.member_id === me.id || (me.role === 'owner' && inBranch(me, e.branch_id)) || (Boolean(e.for_team) && ['admin', 'reception'].includes(String(me.role))))
const eventFields = (id: unknown) => {
  const e = fakeDb.calendar_events.find((x) => x.id === id)
  return { event_id: id ?? null, event_title: e?.title ?? null, event_starts_at: e?.starts_at ?? null, event_all_day: e?.all_day ?? null, event_for_team: e?.for_team ?? null, event_repeat: e?.repeat ?? null, event_branch_id: e?.branch_id ?? null }
}
/** Datos de la cita de un recordatorio (0059). `recipient`: al doctor no se le repite su nombre. */
const apptFields = (n: Row) => {
  const a = fakeDb.appointments.find((x) => x.id === n.appointment_id)
  const doc = fakeDb.memberships.find((m) => m.id === a?.doctor_id)
  const branch = a?.branch_id ?? fakeDb.calendar_events.find((x) => x.id === n.event_id)?.branch_id
  return { appointment_id: n.appointment_id ?? null, appointment_starts_at: a?.starts_at ?? null, appointment_doctor: doc && doc.id !== n.recipient ? memberLabel(doc) : null, branch_tz: branch ? branchTz(branch) : null }
}
/** Como los triggers de 0059: si cambió la hora, la persona o el recordatorio, cuenta desde ahora y el aviso anterior se quita. */
const reminderReset = (row: Row, prev: Row, kind: 'appointment_reminder' | 'event_reminder') => {
  if (row.all_day) row.remind_minutes = null
  const same = ['doctor_id', 'member_id', 'for_team', 'remind_minutes'].every((k) => (row[k] ?? null) === (prev[k] ?? null)) && Date.parse(String(row.starts_at)) === Date.parse(String(prev.starts_at))
  if (same) return
  row.remind_set_at = new Date().toISOString()
  const key = kind === 'event_reminder' ? 'event_id' : 'appointment_id'
  fakeDb.notifications = fakeDb.notifications.filter((n) => !(n.kind === kind && n[key] === row.id))
}
/** Como ensure_due_notifications (0059): recordatorios de citas y eventos que ya llegaron y no han terminado. */
function ensureAgendaReminders(tenant: unknown, me: Row) {
  const now = Date.now()
  const due = (r: Row) => {
    if (r.tenant_id !== tenant || r.remind_minutes == null || Date.parse(String(r.ends_at)) <= now) return false
    const at = Date.parse(String(r.starts_at)) - Number(r.remind_minutes) * 60_000
    return at <= now && at > Date.parse(String(r.remind_set_at ?? r.created_at))
  }
  const once = (kind: string, key: string, id: unknown) => {
    if (!fakeDb.notifications.some((n) => n.recipient === me.id && n.kind === kind && n[key] === id)) notify(tenant, me.id, kind, { [key]: id })
  }
  for (const a of fakeDb.appointments) if (due(a) && apptUp(a) && (a.doctor_id === me.id || a.created_by === me.user_id)) once('appointment_reminder', 'appointment_id', a.id)
  for (const e of fakeDb.calendar_events) if (due(e) && (e.member_id === me.id || (e.for_team && inBranch(me, e.branch_id)))) once('event_reminder', 'event_id', e.id)
}
/** Como private.notify_new_appointment (0060): al doctor, si otra persona le agendó (o le pasó) la cita. */
const notifyNewAppointment = (a: Row, prevDoctor?: unknown) => {
  if (prevDoctor !== undefined) {
    if (prevDoctor === a.doctor_id) return
    fakeDb.notifications = fakeDb.notifications.filter((n) => !(n.kind === 'appointment_new' && n.appointment_id === a.id))
  }
  const doc = fakeDb.memberships.find((m) => m.id === a.doctor_id && m.status === 'active')
  if (!apptUp(a) || Date.parse(String(a.starts_at)) <= Date.now() || !doc?.user_id || !current || doc.user_id === current.user.id) return
  notify(a.tenant_id, doc.id, 'appointment_new', { appointment_id: a.id, actor: taskMe(a.tenant_id)?.id ?? null })
}
const apptUp = (a: Row) => ['programada', 'confirmada'].includes(String(a.status))
const branchTz = (branch: unknown) => String(fakeDb.branches.find((b) => b.id === branch)?.timezone ?? DEFAULT_TZ)
/** Como private.event_occurrences: valida y genera las repeticiones (hora local de la sucursal). */
function eventOccurrences(tz: string, allDay: boolean, startsAt: unknown, endsAt: unknown, repeat: string, until: unknown): { error: string } | [string, string][] {
  const s = Date.parse(String(startsAt))
  const e = Date.parse(String(endsAt))
  if (!(e > s)) return { error: 'Revisa la hora del evento' }
  if (s < Date.now() - 86_400_000) return { error: 'No se agendan eventos en el pasado' }
  const ls = zonedParts(new Date(s), tz)
  const le = zonedParts(new Date(e), tz)
  const days = (Date.parse(`${le.date}T00:00:00Z`) - Date.parse(`${ls.date}T00:00:00Z`)) / 86_400_000
  if (allDay) {
    if (ls.time !== '00:00' || le.time !== '00:00' || days > 31) return { error: 'Revisa los días del evento' }
  } else if (ls.date !== le.date && !(days === 1 && le.time === '00:00')) return { error: 'Un evento con hora empieza y termina el mismo día' }
  if (repeat === 'none') return until ? { error: 'Revisa la repetición' } : [[new Date(s).toISOString(), new Date(e).toISOString()]]
  if (!['weekdays', 'weekly'].includes(repeat)) return { error: 'Revisa la repetición' }
  const u = String(until ?? '')
  if (!u || u < ls.date || u > addDays(ls.date, 366)) return { error: 'La repetición termina como máximo en un año' }
  if (allDay && days > 1) return { error: 'Un evento de varios días no se repite' }
  const out: [string, string][] = []
  const len = e - s
  for (let d = ls.date, i = 0; d <= u; d = addDays(d, 1), i++) {
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    if ((repeat === 'weekly' && i % 7 === 0) || (repeat === 'weekdays' && dow >= 1 && dow <= 5)) {
      const start = zonedToUtc(d, ls.time, tz)
      out.push([start, new Date(Date.parse(start) + len).toISOString()])
    }
  }
  return out.length ? out : { error: 'La repetición no tiene días' }
}
/** Como private.check_event: a quién puede apartar quien llama. */
function checkEvent(me: Row | undefined, branch: Row | undefined, member: unknown, forTeam: boolean): { code: string; message: string } | null {
  if (!me || fakeDb.tenants.find((t) => t.id === me.tenant_id)?.status !== 'active') return { code: '42501', message: 'No tienes permiso para agendar en esta clínica' }
  if (!branch || !branch.is_active) return { code: 'P0002', message: 'Sucursal no encontrada' }
  if (!inBranch(me, branch.id)) return { code: '42501', message: 'Esa sucursal no está asignada a ti' }
  const mgmt = MGMT.includes(String(me.role))
  if (forTeam) {
    if (member) return { code: '22023', message: 'Un evento para todo el equipo no lleva persona' }
    return mgmt ? null : { code: '42501', message: 'Solo gerencia y recepción crean eventos para todo el equipo' }
  }
  if (!member || member === me.id) return null
  if (!mgmt) return { code: '42501', message: 'Solo puedes apartar tu propio horario' }
  const m = fakeDb.memberships.find((x) => x.id === member && x.tenant_id === me.tenant_id && x.status === 'active')
  if (!m || !['doctor', 'doctor_collab', 'doctor_intern'].includes(String(m.role))) return { code: '22023', message: 'Elige un doctor activo de la clínica' }
  return inBranch(m, branch.id) ? null : { code: '42501', message: 'Esa sucursal no está asignada al doctor' }
}
/** Como el EXCLUDE: dos eventos con hora de la misma persona no se enciman. */
const eventOverlaps = (rows: Row[], ignore: Set<unknown>) =>
  rows.some((r) => !r.all_day && r.member_id && fakeDb.calendar_events.some((x) => !ignore.has(x.id) && x.id !== r.id && !x.all_day && x.member_id === r.member_id
    && Date.parse(String(x.starts_at)) < Date.parse(String(r.ends_at)) && Date.parse(String(x.ends_at)) > Date.parse(String(r.starts_at))))
const notifyEvent = (e: Row, actor: Row) => {
  if (e.for_team) {
    for (const m of fakeDb.memberships.filter((x) => x.tenant_id === e.tenant_id && x.status === 'active' && x.user_id && x.id !== actor.id && inBranch(x, e.branch_id))) notify(e.tenant_id, m.id, 'event', { event_id: e.id, actor: actor.id })
  } else if (e.member_id !== actor.id && fakeDb.memberships.some((x) => x.id === e.member_id && x.user_id)) notify(e.tenant_id, e.member_id, 'event', { event_id: e.id, actor: actor.id })
}

/** set_appointment_reminder y set_event_reminder (0059), con los mismos límites. */
function reminderRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  if (fn !== 'set_appointment_reminder' && fn !== 'set_event_reminder') return null
  const min = (args.p_minutes ?? null) as number | null
  const badMinutes = min !== null && (!Number.isInteger(min) || min < 0 || min > 43_200)
  if (fn === 'set_appointment_reminder') {
    const a = fakeDb.appointments.find((x) => x.id === args.p_appointment)
    if (!a) return taskErr('P0002', 'Cita no encontrada')
    if (!apptUp(a)) return taskErr('22023', 'Solo se editan citas programadas o confirmadas')
    if (badMinutes) return taskErr('22023', 'El recordatorio va de 0 minutos a 30 días antes')
    const prev = { ...a }
    a.remind_minutes = min
    reminderReset(a, prev, 'appointment_reminder')
    return Promise.resolve({ data: null, error: null })
  }
  const ev = fakeDb.calendar_events.find((x) => x.id === args.p_event)
  const me = ev ? taskMe(ev.tenant_id) : undefined
  if (!ev || !me || !eventSeen(ev, me)) return taskErr('P0002', 'Evento no encontrado')
  if (!eventEditable(ev, me)) return taskErr('42501', 'No puedes editar este evento')
  const scope = String(args.p_scope ?? 'one')
  if (!['one', 'series'].includes(scope) || (scope === 'series' && !ev.series_id)) return taskErr('22023', 'Revisa qué eventos cambiar')
  if (badMinutes) return taskErr('22023', 'El recordatorio va de 0 minutos a 30 días antes')
  if (min !== null && ev.all_day) return taskErr('22023', 'Un evento de todo el día no lleva recordatorio')
  const rows = fakeDb.calendar_events.filter((x) => !x.all_day && (x.remind_minutes ?? null) !== min && (x.id === ev.id || (scope === 'series' && x.series_id === ev.series_id && Date.parse(String(x.ends_at)) > Date.now())))
  for (const x of rows) {
    const prev = { ...x }
    x.remind_minutes = min
    reminderReset(x, prev, 'event_reminder')
  }
  return Promise.resolve({ data: rows.length, error: null })
}

function eventRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  if (!['create_event', 'update_event', 'delete_event', 'list_events', 'event_appointment_conflicts'].includes(fn)) return null
  if (fn === 'create_event') {
    const branch = fakeDb.branches.find((b) => b.id === args.p_branch)
    if (!branch) return taskErr('P0002', 'Sucursal no encontrada')
    const me = taskMe(branch.tenant_id)
    const forTeam = Boolean(args.p_for_team)
    const bad = checkEvent(me, branch, args.p_member ?? null, forTeam)
    if (bad) return taskErr(bad.code, bad.message)
    const title = String(args.p_title ?? '').trim()
    if (title.length < 1 || title.length > 120) return taskErr('22023', 'Escribe el título del evento (hasta 120 letras)')
    if (String(args.p_notes ?? '').length > 1000) return taskErr('22023', 'La nota es muy larga')
    const repeat = String(args.p_repeat ?? 'none')
    const occ = eventOccurrences(String(branch.timezone ?? DEFAULT_TZ), Boolean(args.p_all_day), args.p_starts_at, args.p_ends_at, repeat, args.p_repeat_until ?? null)
    if ('error' in occ) return taskErr('22023', occ.error)
    const series = repeat === 'none' ? null : `serie-${fakeDb.calendar_events.length + 1}`
    const rows = occ.map(([s, e], i) => ({
      id: `ev-${fakeDb.calendar_events.length + i + 1}`, tenant_id: branch.tenant_id, branch_id: branch.id, member_id: forTeam ? null : (args.p_member ?? me!.id), for_team: forTeam,
      kind: args.p_kind ?? 'compromiso', title, notes: String(args.p_notes ?? '').trim() || null, all_day: Boolean(args.p_all_day), starts_at: s, ends_at: e,
      series_id: series, repeat, repeat_until: series ? args.p_repeat_until : null, created_by: me!.user_id, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }))
    if (eventOverlaps(rows, new Set())) return taskErr('23P01', 'calendar_events_no_member_overlap')
    fakeDb.calendar_events.push(...rows)
    notifyEvent(rows[0]!, me!)
    return Promise.resolve({ data: { id: rows[0]!.id, series_id: series, count: rows.length }, error: null })
  }
  if (fn === 'update_event' || fn === 'delete_event') {
    const ev = fakeDb.calendar_events.find((x) => x.id === args.p_event)
    const me = ev ? taskMe(ev.tenant_id) : undefined
    if (!ev || !me || !eventSeen(ev, me)) return taskErr('P0002', 'Evento no encontrado')
    if (!eventEditable(ev, me)) return taskErr('42501', 'No puedes editar este evento')
    const scope = String(args.p_scope ?? 'one')
    if (!['one', 'series'].includes(scope) || (scope === 'series' && !ev.series_id)) return taskErr('22023', 'Revisa qué eventos cambiar')
    const targets = scope === 'one' ? [ev] : fakeDb.calendar_events.filter((x) => x.series_id === ev.series_id && (x.id === ev.id || Date.parse(String(x.ends_at)) > Date.now()))
    if (fn === 'delete_event') {
      const ids = new Set(targets.map((x) => x.id))
      fakeDb.calendar_events = fakeDb.calendar_events.filter((x) => !ids.has(x.id))
      fakeDb.notifications = fakeDb.notifications.filter((n) => !ids.has(n.event_id))
      return Promise.resolve({ data: ids.size, error: null })
    }
    const forTeam = Boolean(args.p_for_team)
    const branch = fakeDb.branches.find((b) => b.id === ev.branch_id)
    const keep = !forTeam && (args.p_member ?? null) === ev.member_id
    const bad = checkEvent(me, branch, keep ? null : (args.p_member ?? null), forTeam)
    if (bad) return taskErr(bad.code, bad.message)
    const title = String(args.p_title ?? '').trim()
    if (title.length < 1 || title.length > 120) return taskErr('22023', 'Escribe el título del evento (hasta 120 letras)')
    const tz = branchTz(ev.branch_id)
    const occ = eventOccurrences(tz, Boolean(args.p_all_day), args.p_starts_at, args.p_ends_at, 'none', null)
    if ('error' in occ) return taskErr('22023', occ.error)
    const shift = Date.parse(String(args.p_starts_at)) - Date.parse(String(ev.starts_at))
    const len = Date.parse(String(args.p_ends_at)) - Date.parse(String(args.p_starts_at))
    const member = forTeam ? null : (args.p_member ?? me.id)
    const next: Row[] = targets.map((x): Row => {
      const start = x.id === ev.id ? String(args.p_starts_at) : new Date(Date.parse(String(x.starts_at)) + shift).toISOString()
      return { ...x, title, notes: String(args.p_notes ?? '').trim() || null, kind: args.p_kind ?? x.kind, member_id: member, for_team: forTeam, all_day: Boolean(args.p_all_day),
        starts_at: new Date(Date.parse(start)).toISOString(), ends_at: new Date(Date.parse(start) + len).toISOString(), updated_at: new Date().toISOString() }
    })
    if (eventOverlaps(next, new Set(next.map((x) => x.id)))) return taskErr('23P01', 'calendar_events_no_member_overlap')
    for (const n of next) {
      const row = fakeDb.calendar_events.find((x) => x.id === n.id)!
      const prev = { ...row }
      reminderReset(Object.assign(row, n), prev, 'event_reminder')
    }
    if (member !== ev.member_id || forTeam !== Boolean(ev.for_team)) notifyEvent(fakeDb.calendar_events.find((x) => x.id === ev.id)!, me)
    return Promise.resolve({ data: next.length, error: null })
  }
  const branch = fakeDb.branches.find((b) => b.id === args.p_branch)
  const me = branch ? taskMe(branch.tenant_id) : undefined
  if (!branch || !me || !inBranch(me, branch.id)) return taskErr('P0002', 'Sucursal no encontrada')
  if (fn === 'list_events') {
    const from = Date.parse(String(args.p_from))
    const to = Date.parse(String(args.p_to))
    // Igual que el servidor: hasta 400 días por consulta.
    if (!(to > from) || to - from > 400 * 86_400_000) return taskErr('22023', 'Rango de fechas inválido')
    const rows = fakeDb.calendar_events
      .filter((e) => e.branch_id === branch.id && Date.parse(String(e.starts_at)) < to && Date.parse(String(e.ends_at)) > from)
      .filter((e) => !args.p_member || e.member_id === args.p_member || e.for_team)
      .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))
      .map((e) => {
        const seen = eventSeen(e, me)
        const m = fakeDb.memberships.find((x) => x.id === e.member_id)
        return {
          id: e.id, tenant_id: e.tenant_id, branch_id: e.branch_id, member_id: e.member_id ?? null, member_name: m ? memberLabel(m) : null, for_team: Boolean(e.for_team),
          all_day: Boolean(e.all_day), starts_at: e.starts_at, ends_at: e.ends_at, series_id: e.series_id ?? null, repeat: e.repeat ?? 'none', repeat_until: e.repeat_until ?? null,
          can_see: seen, can_edit: seen && eventEditable(e, me), kind: seen ? e.kind : null, title: seen ? e.title : null, notes: seen ? (e.notes ?? null) : null,
        }
      })
    return Promise.resolve({ data: rows, error: null })
  }
  // event_appointment_conflicts
  const occ = eventOccurrences(String(branch.timezone ?? DEFAULT_TZ), Boolean(args.p_all_day), args.p_starts_at, args.p_ends_at, String(args.p_repeat ?? 'none'), args.p_repeat_until ?? null)
  if ('error' in occ) return taskErr('22023', occ.error)
  const member = args.p_for_team ? null : (args.p_member ?? me.id)
  const rows = fakeDb.appointments
    .filter((a) => !['cancelada', 'no_asistio'].includes(String(a.status)) && (member ? a.doctor_id === member : a.branch_id === branch.id))
    .filter((a) => occ.some(([s, e]) => Date.parse(String(a.starts_at)) < Date.parse(e) && Date.parse(String(a.ends_at)) > Date.parse(s)))
    .filter((a) => MGMT.includes(String(me.role)) || a.doctor_id === me.id)
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))
    .slice(0, 50)
    .map((a) => {
      const p = fakeDb.patients.find((x) => x.id === a.patient_id) ?? fakeDb.leads.find((x) => x.id === a.lead_id)
      const m = fakeDb.memberships.find((x) => x.id === a.doctor_id)
      return { id: a.id, starts_at: a.starts_at, ends_at: a.ends_at, patient_name: p?.full_name ?? '', doctor_name: m ? memberLabel(m) : '', status: a.status }
    })
  return Promise.resolve({ data: rows, error: null })
}

function taskRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  const today = todayIn(DEFAULT_TZ)
  if (fn === 'set_task_reminder') {
    const t = fakeDb.tasks.find((x) => x.id === args.p_task)
    if (!t || !taskVisible(t)) return taskErr('P0002', 'Tarea no encontrada')
    const min = args.p_minutes ?? null
    if (t.status !== 'pendiente') return taskErr('22023', 'Solo se edita una tarea pendiente')
    if (min !== null && ![0, 10, 30, 60, 120, 1440].includes(Number(min))) return taskErr('22023', 'Ese recordatorio no es válido')
    if (min !== null && !t.due_time) return taskErr('22023', 'Ponle hora a la tarea para recordarte antes')
    if (min !== (t.remind_minutes ?? null)) {
      t.remind_minutes = min
      rescheduled(t)
    }
    return Promise.resolve({ data: structuredClone(t), error: null })
  }
  if (fn === 'delete_task') {
    const t = fakeDb.tasks.find((x) => x.id === args.p_task)
    if (!t || !taskVisible(t)) return taskErr('P0002', 'Tarea no encontrada')
    if (t.status !== 'anulada') return taskErr('22023', 'Primero anula la tarea')
    fakeDb.tasks = fakeDb.tasks.filter((x) => x.id !== t.id)
    fakeDb.notifications = fakeDb.notifications.filter((n) => n.task_id !== t.id)
    return Promise.resolve({ data: null, error: null })
  }
  if (fn === 'list_team_emails') {
    if (!taskMe(args.p_tenant)) return taskErr('42501', 'Sin acceso')
    const data = fakeDb.memberships.filter((m) => m.tenant_id === args.p_tenant && m.status === 'active' && m.user_id).map((m) => ({
      membership_id: m.id, email: m.user_id === current?.user.id ? current?.user.email : fakeDb.profiles.find((p) => p.id === m.user_id)?.email,
    }))
    return Promise.resolve({ data: data.filter((r) => r.email), error: null })
  }
  if (fn === 'list_notifications' || fn === 'open_notifications') {
    const me = taskMe(args.p_tenant)
    if (!me) return taskErr('42501', 'Sin acceso')
    const now = Date.now()
    const visible = (n: Row) => {
      if (n.task_id) {
        const t = fakeDb.tasks.find((x) => x.id === n.task_id)
        if (!t || !taskVisible(t)) return false
      }
      if (n.quote_id && me.role === 'doctor_intern') return false
      if (n.event_id) {
        const e = fakeDb.calendar_events.find((x) => x.id === n.event_id)
        if (!e || !eventSeen(e, me)) return false
        if (n.kind === 'event_reminder' && Date.parse(String(e.ends_at)) <= now) return false
      }
      if (n.appointment_id) {
        const a = fakeDb.appointments.find((x) => x.id === n.appointment_id)
        if (!a || !apptUp(a) || Date.parse(String(a.ends_at)) <= now) return false
      }
      if (n.lead_id && !['owner', 'admin', 'reception'].includes(String(me.role))) return false
      if (n.ticket_id) {
        const st = fakeDb.support_tickets.find((x) => x.id === n.ticket_id)
        if (!st || !ticketSeen(st)) return false
      }
      if (n.announcement_id) {
        const an = fakeDb.announcements.find((x) => x.id === n.announcement_id)
        if (!an || !annVisible(an, args.p_tenant, me)) return false
      }
      return accountNoticeVisible(n, me)
    }
    if (fn === 'open_notifications') {
      if (args.p_id && !fakeDb.notifications.some((n) => n.id === args.p_id && n.recipient === me.id)) return taskErr('P0002', 'Notificación no encontrada')
      const rows = fakeDb.notifications.filter((n) => n.tenant_id === args.p_tenant && n.recipient === me.id && !n.opened_at
        && (!args.p_id || n.id === args.p_id) && (!args.p_task || n.task_id === args.p_task))
      for (const n of rows) {
        n.opened_at = new Date(now).toISOString()
        const t = n.kind === 'task_assigned' ? fakeDb.tasks.find((x) => x.id === n.task_id && x.assigned_to === me.id) : undefined
        if (t && !t.seen_at) t.seen_at = n.opened_at
      }
      return Promise.resolve({ data: rows.length, error: null })
    }
    if (!['recent', 'all'].includes(String(args.p_scope ?? 'recent'))) return taskErr('22023', 'Filtro no válido')
    // Como ensure_due_notifications (0042): a la hora (sin hora, 7:00), vencida a las 7:00 del día
    // siguiente y el recordatorio; solo si el momento llegó después de agendarla.
    const at = (date: string, time: string) => new Date(zonedToUtc(date, time, DEFAULT_TZ)).getTime()
    for (const t of fakeDb.tasks.filter((x) => x.tenant_id === args.p_tenant && x.assigned_to === me.id && x.status === 'pendiente')) {
      const since = new Date(String(t.schedule_set_at ?? t.created_at)).getTime()
      const dueAt = at(String(t.due_date), t.due_time ? String(t.due_time).slice(0, 5) : '07:00')
      const overdueAt = at(addDays(String(t.due_date), 1), '07:00')
      const moments: [string, number][] = [['task_due', dueAt], ['task_overdue', overdueAt]]
      if (t.due_time && t.remind_minutes != null) moments.push(['task_reminder', dueAt - Number(t.remind_minutes) * 60000])
      for (const [kind, when] of moments) {
        if (when > now || when <= since) continue
        if (kind === 'task_due' && overdueAt <= now) continue
        if (!fakeDb.notifications.some((n) => n.recipient === me.id && n.kind === kind && n.task_id === t.id && n.ref_date === t.due_date)) notify(t.tenant_id, me.id, kind, { task_id: t.id, ref_date: t.due_date })
      }
    }
    if (me.role !== 'doctor_intern') {
      for (const q of fakeDb.quotes.filter((x) => x.tenant_id === args.p_tenant && x.created_by === me.user_id && ['presentado', 'en_duda'].includes(String(x.status)))) {
        const since = String(q.last_followup_at ?? q.sent_at ?? q.status_changed_at)
        if (now - new Date(since).getTime() < 3 * 86400000) continue
        const ref = since.slice(0, 10)
        if (!fakeDb.notifications.some((n) => n.recipient === me.id && n.kind === 'quote_no_reply' && n.quote_id === q.id && n.ref_date === ref)) notify(q.tenant_id, me.id, 'quote_no_reply', { quote_id: q.id, ref_date: ref })
      }
    }
    ensureAgendaReminders(args.p_tenant, me)
    ensureTrialNotices(args.p_tenant, me)
    ensureAnnouncementNotices(args.p_tenant, me)
    const mine = fakeDb.notifications.filter((n) => n.tenant_id === args.p_tenant && n.recipient === me.id && visible(n))
    const shown = mine
      .filter((n) =>
        !n.opened_at ||
        ((args.p_scope ?? 'recent') === 'recent'
          ? now - new Date(String(n.opened_at)).getTime() < 48 * 3600000
          : now - new Date(String(n.created_at)).getTime() < 15 * 86400000))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(b.id).localeCompare(String(a.id)))
    const limit = Math.min(Math.max(Number(args.p_limit ?? 20), 1), 100)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    const items = shown.slice(offset, offset + limit).map((n) => {
      const t = fakeDb.tasks.find((x) => x.id === n.task_id)
      const qid = n.quote_id ?? t?.quote_id ?? null
      const q = fakeDb.quotes.find((x) => x.id === qid)
      const ap1 = fakeDb.appointments.find((x) => x.id === n.appointment_id)
      const pid = t?.patient_id ?? q?.patient_id ?? ap1?.patient_id ?? null
      const lid = n.lead_id ?? t?.lead_id ?? ap1?.lead_id ?? null
      const am = fakeDb.memberships.find((m) => m.id === n.actor)
      const ap = fakeDb.profiles.find((p) => p.id === am?.user_id)
      return {
        id: n.id, kind: n.kind, created_at: n.created_at, opened_at: n.opened_at, actor: n.actor,
        actor_name: (String(am?.display_name ?? '').trim() || String(ap?.full_name ?? '').trim()) || null,
        task_id: n.task_id, task_title: t?.title ?? null, task_status: t?.status ?? null, due_date: t?.due_date ?? null,
        due_time: t?.due_time ? String(t.due_time).slice(0, 5) : null, quote_id: qid, quote_folio: q?.folio ?? null,
        patient_id: pid, patient_name: fakeDb.patients.find((p) => p.id === pid)?.full_name ?? null,
        lead_id: lid, lead_name: fakeDb.leads.find((l) => l.id === lid)?.full_name ?? null,
        ...eventFields(n.event_id),
        ...apptFields(n),
        ...ticketFields(n.ticket_id),
        ...announcementFields(n),
        ...accountFields(n),
      }
    })
    return Promise.resolve({ data: { total: shown.length, unread: mine.filter((n) => !n.opened_at).length, items }, error: null })
  }
  if (fn === 'create_task') {
    const me = taskMe(args.p_tenant)
    if (!me) return taskErr('42501', 'No tienes permiso para crear tareas')
    const title = String(args.p_title ?? '').trim()
    if (title.length < 1 || title.length > 160) return taskErr('22023', 'Escribe la tarea (hasta 160 caracteres)')
    if (!args.p_due_date) return taskErr('22023', 'Elige la fecha')
    if (String(args.p_note ?? '').length > 1000) return taskErr('22023', 'La nota es muy larga')
    if (args.p_lead && (args.p_patient || args.p_quote)) return taskErr('22023', 'Una tarea va ligada a un lead o a un paciente, no a los dos')
    let patient: unknown = args.p_patient ?? null
    if (args.p_quote) {
      const q = fakeDb.quotes.find((x) => x.id === args.p_quote)
      if (!q || me.role === 'doctor_intern') return taskErr('P0002', 'Presupuesto no encontrado')
      if (patient && patient !== q.patient_id) return taskErr('22023', 'El presupuesto es de otro paciente')
      patient = q.patient_id
    }
    if (args.p_lead && !MGMT.includes(String(me.role))) return taskErr('P0002', 'Lead no encontrado')
    const assigned = args.p_assigned_to ?? me.id
    if (!memberSees(args.p_tenant, assigned, patient, args.p_lead, args.p_quote)) return taskErr('22023', 'Esa persona no puede recibir esta tarea')
    const row: Row = {
      id: `task-${fakeDb.tasks.length + 1}`, tenant_id: args.p_tenant, title, note: String(args.p_note ?? '').trim() || null, due_date: args.p_due_date,
      due_time: args.p_due_time ?? null, assigned_to: assigned, patient_id: patient, lead_id: args.p_lead ?? null, quote_id: args.p_quote ?? null,
      status: 'pendiente', status_note: null, origin: 'manual', seen_at: assigned === me.id ? '2026-11-18T12:00:00Z' : null, done_at: null, done_by: null,
      schedule_set_at: new Date().toISOString(),
      created_by: current?.user.id ?? null, created_at: '2026-11-18T12:00:00Z', updated_at: '2026-11-18T12:00:00Z',
    }
    fakeDb.tasks.push(row)
    if (assigned !== me.id) notify(args.p_tenant, assigned, 'task_assigned', { task_id: row.id, actor: me.id })
    return Promise.resolve({ data: structuredClone(row), error: null })
  }
  if (fn === 'update_task' || fn === 'set_task_status') {
    const t = fakeDb.tasks.find((x) => x.id === args.p_task)
    if (!t || !taskVisible(t)) return taskErr('P0002', 'Tarea no encontrada')
    const me = taskMe(t.tenant_id)
    if (fn === 'update_task') {
      if (t.status !== 'pendiente') return taskErr('22023', 'Solo se edita una tarea pendiente')
      if (args.p_title !== undefined && (String(args.p_title).trim().length < 1 || String(args.p_title).trim().length > 160)) return taskErr('22023', 'Escribe la tarea (hasta 160 caracteres)')
      if (String(args.p_note ?? '').length > 1000) return taskErr('22023', 'La nota es muy larga')
      const assigned = args.p_assigned_to ?? t.assigned_to
      if (assigned !== t.assigned_to && !memberSees(t.tenant_id, assigned, t.patient_id, t.lead_id, t.quote_id)) return taskErr('22023', 'Esa persona no puede recibir esta tarea')
      const before = `${t.due_date}|${t.due_time ?? ''}`
      if (args.p_title !== undefined) t.title = String(args.p_title).trim()
      if (args.p_due_date !== undefined) t.due_date = args.p_due_date
      if (args.p_due_time !== undefined) t.due_time = String(args.p_due_time).trim() || null
      if (!t.due_time) t.remind_minutes = null
      if (`${t.due_date}|${t.due_time ?? ''}` !== before) rescheduled(t)
      if (args.p_note !== undefined) t.note = String(args.p_note).trim() || null
      if (assigned !== t.assigned_to) {
        t.seen_at = assigned === me?.id ? '2026-11-18T13:00:00Z' : null
        if (assigned !== me?.id) notify(t.tenant_id, assigned, 'task_assigned', { task_id: t.id, actor: me?.id ?? null })
      }
      t.assigned_to = assigned
    } else {
      const from = t.status
      const to = args.p_status
      if (to !== from) {
        if (!((from === 'pendiente' && (to === 'hecha' || to === 'anulada')) || (from === 'hecha' && to === 'pendiente'))) return taskErr('22023', 'Ese cambio no es posible')
        if (to === 'anulada' && !String(args.p_reason ?? '').trim()) return taskErr('22023', 'Escribe por qué la anulas')
        Object.assign(t, { status: to, status_note: to === 'anulada' ? String(args.p_reason).trim() : null, done_at: to === 'hecha' ? '2026-11-18T13:00:00Z' : null })
        if (from === 'pendiente') notifyClosed(t)
      }
    }
    t.updated_at = '2026-11-18T13:00:00Z'
    return Promise.resolve({ data: structuredClone(t), error: null })
  }
  if (fn === 'list_agenda_tasks') {
    const me = taskMe(args.p_tenant)
    if (!me) return taskErr('42501', 'Sin acceso')
    const from = String(args.p_from ?? '')
    const to = String(args.p_to ?? '')
    // Mismo límite que la base: hasta 62 días.
    if (!from || !to || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 62) return taskErr('22023', 'Rango de fechas inválido')
    const rows = fakeDb.tasks
      .filter((t) => t.tenant_id === args.p_tenant && t.assigned_to === me.id && t.due_time && ['pendiente', 'hecha'].includes(String(t.status))
        && String(t.due_date) >= from && String(t.due_date) <= to && taskVisible(t))
      .sort(taskCmp(true))
    return Promise.resolve({
      data: rows.map((t) => ({
        id: t.id, title: t.title, due_date: t.due_date, due_time: String(t.due_time).slice(0, 5), status: t.status,
        patient_id: t.patient_id ?? null, patient_name: fakeDb.patients.find((p) => p.id === t.patient_id)?.full_name ?? null,
        lead_id: t.lead_id ?? null, lead_name: fakeDb.leads.find((l) => l.id === t.lead_id)?.full_name ?? null,
      })),
      error: null,
    })
  }
  if (fn === 'list_tasks' || fn === 'task_bell' || fn === 'mark_tasks_seen') {
    const me = taskMe(args.p_tenant)
    if (!me) return taskErr('42501', 'Sin acceso')
    if (fn === 'mark_tasks_seen') {
      const fresh = fakeDb.tasks.filter((t) => t.tenant_id === args.p_tenant && t.assigned_to === me.id && !t.seen_at)
      for (const t of fresh) t.seen_at = '2026-11-18T13:00:00Z'
      return Promise.resolve({ data: fresh.length, error: null })
    }
    if (fn === 'task_bell') {
      const reason = (t: Row) => (!t.seen_at ? 'new' : String(t.due_date) < today ? 'overdue' : 'today')
      const rank = { new: 0, overdue: 1, today: 2 }
      const mine = fakeDb.tasks
        .filter((t) => t.tenant_id === args.p_tenant && t.assigned_to === me.id && t.status === 'pendiente' && (!t.seen_at || String(t.due_date) <= today) && taskVisible(t))
        .sort((a, b) => rank[reason(a)] - rank[reason(b)] || taskCmp(true)(a, b))
      return Promise.resolve({
        data: { count: mine.length, new: mine.filter((t) => reason(t) === 'new').length, items: mine.slice(0, 20).map((t) => ({ ...taskOut(t, me.id), reason: reason(t) })) },
        error: null,
      })
    }
    if (!['mine', 'all'].includes(String(args.p_scope ?? 'mine'))) return taskErr('22023', 'Filtro no válido')
    const status = args.p_status ?? 'pendiente'
    const limit = Math.min(Math.max(Number(args.p_limit ?? 50), 1), 100)
    const offset = Math.max(Number(args.p_offset ?? 0), 0)
    const rows = fakeDb.tasks
      .filter((t) => t.tenant_id === args.p_tenant && t.status === status && ((args.p_scope ?? 'mine') === 'all' || t.assigned_to === me.id)
        && (!args.p_until || String(t.due_date) <= String(args.p_until)) && (!args.p_patient || t.patient_id === args.p_patient)
        && (!args.p_quote || t.quote_id === args.p_quote) && taskVisible(t))
      .sort(taskCmp(status === 'pendiente'))
    return Promise.resolve({ data: { total: rows.length, items: rows.slice(offset, offset + limit).map((t) => taskOut(t, me.id)) }, error: null })
  }
  return null
}

/** Dispositivos con notificaciones (0058). `key: null` = el servidor aún no puede enviar. */
export const fakePush: { key: string | null; devices: { endpoint: string; user: string }[] } = { key: null, devices: [] }
function pushRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  const me = current?.user.id
  if (fn === 'push_public_key') return Promise.resolve({ data: fakePush.key, error: null })
  if (fn === 'has_push_subscription') return Promise.resolve({ data: fakePush.devices.some((d) => d.endpoint === args.p_endpoint && d.user === me), error: null })
  if (fn === 'remove_push_subscription') {
    fakePush.devices = fakePush.devices.filter((d) => d.endpoint !== args.p_endpoint || d.user !== me)
    return Promise.resolve({ data: null, error: null })
  }
  if (fn === 'save_push_subscription') {
    const endpoint = String(args.p_endpoint)
    const ok = /^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com)\//.test(endpoint) && /^[\w-]{87}$/.test(String(args.p_p256dh)) && /^[\w-]{22}$/.test(String(args.p_auth))
    if (!ok || !me) return err('22023', 'Dispositivo no válido')
    fakePush.devices = [...fakePush.devices.filter((d) => d.endpoint !== endpoint), { endpoint, user: me }]
    return Promise.resolve({ data: null, error: null })
  }
  return null
}

/** 0062: solo gerencia; escribir exige clínica activa con su prueba vigente. */
function publicProfileRpc(fn: string, args: Record<string, unknown>): RpcResult {
  const bad = (code: string, message = 'no') => Promise.resolve({ data: null, error: { code, message } })
  const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
  const me = fakeDb.memberships.find((m) => m.tenant_id === args.p_tenant && m.user_id === current?.user.id && m.status === 'active')
  if (!t || !me || (me.role !== 'owner' && me.role !== 'admin')) return bad('42501')
  const expired = Boolean(t.trial_ends_at) && new Date(String(t.trial_ends_at)).getTime() <= Date.now()
  if (fn !== 'get_public_profile' && fn !== 'public_profile_stats' && (t.status !== 'active' || expired)) return bad('42501')
  let p = fakeDb.public_profiles.find((x) => x.tenant_id === t.id)
  const nameOf = (m: Row) => String(m.display_name || fakeDb.profiles.find((x) => x.id === m.user_id)?.full_name || '')
  const doctors = fakeDb.memberships.filter((m) => m.tenant_id === t.id && m.status === 'active' && nameOf(m) && (m.role === 'doctor' || m.role === 'doctor_collab' || ((m.role === 'owner' || m.role === 'admin') && m.attends)))
  const treatments = fakeDb.treatments.filter((x) => x.tenant_id === t.id && x.is_active)
  const branches = fakeDb.branches.filter((b) => b.tenant_id === t.id && b.is_active)
  if (fn === 'public_profile_stats') {
    // La cuenta real se prueba en la suite; aquí, un periodo sin visitas.
    if (![7, 30, 90].includes(Number(args.p_days))) return bad('22023')
    const none = { visits: 0, visitors: 0, whatsapp: 0, map: 0, social: 0, share: 0, leads: 0 }
    const days = Array.from({ length: Number(args.p_days) }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 29 - Number(args.p_days) + 1 + i)).toISOString().slice(0, 10), visits: 0, contact: 0 }))
    return Promise.resolve({ data: { from: days[0]!.day, to: '2026-12-29', since: null, current: none, previous: null, days, sources: {}, networks: {} }, error: null })
  }
  if (fn === 'set_tenant_slug') {
    const slug = String(args.p_slug).trim().toLowerCase()
    if (p?.is_published) return bad('22023')
    if (slugProblem(slug)) return bad('23514')
    if (fakeDb.tenants.some((x) => x !== t && x.slug === slug)) return bad('23505')
    t.slug = slug
    return Promise.resolve({ data: slug, error: null })
  }
  if (fn !== 'get_public_profile' && !p) {
    p = { tenant_id: t.id, is_published: false, about: '', show_prices: true, show_whatsapp: true, doctors: [], treatments: [], social: {}, header_branch_id: null }
    fakeDb.public_profiles.push(p)
  }
  if (fn === 'save_public_profile') {
    const [d, x] = [args.p_doctors as string[], args.p_treatments as string[]]
    if (String(args.p_about).trim().length > 600 || d.some((id) => !doctors.some((m) => m.id === id)) || x.some((id) => !treatments.some((y) => y.id === id))) return bad('22023')
    // Como la base: enlaces ya completos y una sucursal activa de la clínica.
    const social = args.p_social as Record<string, string>
    if (Object.entries(social).some(([n, url]) => socialUrl(n as SocialNetwork, url) !== url)) return bad('22023')
    if (args.p_header_branch && !branches.some((b) => b.id === args.p_header_branch)) return bad('22023')
    Object.assign(p!, { social, header_branch_id: args.p_header_branch })
    Object.assign(p!, { about: String(args.p_about).trim(), show_prices: args.p_show_prices, show_whatsapp: args.p_show_whatsapp, doctors: d, treatments: x })
  }
  if (fn === 'set_public_profile_published') p!.is_published = args.p_published
  const has = (list: unknown, id: unknown) => Array.isArray(list) && list.includes(id)
  return Promise.resolve({
    data: {
      slug: t.slug, is_published: p?.is_published ?? false, about: p?.about ?? '', show_prices: p?.show_prices ?? true, show_whatsapp: p?.show_whatsapp ?? true,
      social: p?.social ?? {}, header_branch_id: p?.header_branch_id ?? null, branches: branches.map((b) => ({ id: b.id, name: b.name, address: b.address })),
      doctors: doctors.map((m) => ({ id: m.id, name: nameOf(m), specialty: '', license: null, selected: has(p?.doctors, m.id) })),
      treatments: treatments.map((x) => ({ id: x.id, name: x.name, category: x.category, price: x.price_mxn, selected: has(p?.treatments, x.id) })),
      view: {
        slug: t.slug, name: t.display_name, kind: t.kind, city: t.city, brand_color: t.brand_color, has_logo: Boolean(t.logo_path), about: p?.about ?? '',
        whatsapp: t.whatsapp_e164, doctors: [], treatments: [],
        branches: branches.map((b) => ({ name: b.name, address: b.address, hours: b.opening_hours })),
      },
    },
    error: null,
  })
}

function rpcHandler(fn: string, args: Record<string, unknown>): RpcResult {
  const override = rpcOverrides[fn]
  if (override) return override(args)
  const push = pushRpc(fn, args)
  if (push) return push
  const task = taskRpc(fn, args)
  if (task) return task
  const calendar = reminderRpc(fn, args) ?? eventRpc(fn, args)
  if (calendar) return calendar
  const commission = commissionRpc(fn, args)
  if (commission) return commission
  const visitor = visitorRpc(fn, args)
  if (visitor) return visitor
  const support = supportRpc(fn, args)
  if (support) return support
  const announcement = announcementRpc(fn, args)
  if (announcement) return announcement
  const plan = planRpc(fn, args)
  if (plan) return plan
  if (fn === 'accept_privacy_notice') {
    const notice = fakeDb.privacy_notices.find((n) => n.is_current)
    if (!notice || notice.version !== args.p_version) return Promise.resolve({ data: null, error: { code: '22023', message: 'cambió' } })
    const userId = current?.user.id
    if (!fakeDb.account_consents.some((c) => c.user_id === userId && c.notice_id === notice.id)) {
      fakeDb.account_consents.push({ id: fakeDb.account_consents.length + 1, user_id: userId, notice_id: notice.id, source: args.p_source })
    }
    return Promise.resolve({ data: {}, error: null })
  }
  if (fn === 'accept_my_invitations') return Promise.resolve({ data: 0, error: null })
  if (fn === 'register_payment' || fn === 'void_payment' || fn === 'patient_account' || fn === 'payment_stats' || fn === 'receivables') {
    const paidOf = quotePaid
    if (fn === 'register_payment') {
      const q = fakeDb.quotes.find((x) => x.id === args.p_quote)
      if (q && Number(args.p_amount) > Number(q.total) - paidOf(q.id)) return Promise.resolve({ data: null, error: { code: '22023', message: 'saldo' } })
      const row = {
        id: `pay-${fakeDb.payments.length + 1}`, tenant_id: TENANT_ID, folio: fakeDb.payments.length + 1, patient_id: args.p_patient, quote_id: args.p_quote ?? null,
        doctor_id: q ? (q.doctor_id ?? fakeDb.patients.find((p) => p.id === args.p_patient)?.primary_doctor_id ?? null) : null, amount: args.p_amount, method: args.p_method, paid_at: args.p_paid_at ?? '2026-11-19T12:00:00Z', reference: args.p_reference ?? null,
        notes: args.p_notes ?? null, registered_by: 'u-1', created_at: '2026-11-19T12:00:00Z', voided_at: null, voided_by: null, void_reason: null,
      }
      fakeDb.payments.push(row)
      if (q) {
        allocate(row, q, Number(row.amount), 'pago', row.paid_at)
        if (q.status === 'presentado' || q.status === 'en_duda') {
          q.status = 'aceptado'
          closeQuoteTasks(q.id, 'aceptado')
          applyCredit(q.patient_id)
        }
      } else applyCredit(row.patient_id)
      return Promise.resolve({ data: row, error: null })
    }
    if (fn === 'void_payment') {
      const pay = fakeDb.payments.find((x) => x.id === args.p_payment)
      if (!pay) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
      Object.assign(pay, { voided_at: '2026-11-19T13:00:00Z', void_reason: args.p_reason })
      voidPaymentParts(pay)
      return Promise.resolve({ data: pay, error: null })
    }
    const open = (pid?: unknown) =>
      fakeDb.quotes
        .filter((q) => (!pid || q.patient_id === pid) && ['presentado', 'en_duda', 'aceptado', 'en_tratamiento', 'terminado'].includes(String(q.status)))
        .map((q): Row => ({ ...q, paid: paidOf(q.id), balance: Number(q.total) - paidOf(q.id) }))
    const won = (q: Row) => ['aceptado', 'en_tratamiento', 'terminado'].includes(String(q.status))
    if (fn === 'patient_account') {
      if (fakeDb.memberships.some((m) => m.user_id === current?.user.id && m.status === 'active' && m.role === 'doctor_intern')) return Promise.resolve({ data: null, error: { code: '42501', message: 'Sin acceso a montos' } })
      const qs = open(args.p_patient)
      const paid = fakeDb.payments.filter((x) => x.patient_id === args.p_patient && !x.voided_at).reduce((t, x) => t + Number(x.amount), 0)
      return Promise.resolve({ data: { quotes: qs, paid_total: paid, balance: qs.filter(won).reduce((t, q) => t + Number(q.balance), 0), credit: patientCredit(args.p_patient), last_payment_at: null }, error: null })
    }
    if (fn === 'payment_stats') {
      const sum = fakeDb.payments.filter((x) => !x.voided_at).reduce((t, x) => t + Number(x.amount), 0)
      return Promise.resolve({ data: { today: sum, month: sum, month_count: fakeDb.payments.filter((x) => !x.voided_at).length, receivable: open().filter(won).reduce((t, q) => t + Number(q.balance), 0) }, error: null })
    }
    const byPatient = new Map<unknown, number>()
    for (const q of open().filter(won)) byPatient.set(q.patient_id, (byPatient.get(q.patient_id) ?? 0) + Number(q.balance))
    return Promise.resolve({
      data: [...byPatient].filter(([, b]) => b > 0).map(([pid, balance]) => {
        const p = fakeDb.patients.find((x) => x.id === pid)
        return { patient_id: pid, full_name: p?.full_name ?? '', phone_e164: p?.phone_e164 ?? null, balance, quotes: 1, last_payment_at: null }
      }),
      error: null,
    })
  }
  if (fn === 'save_quote') {
    const items = (args.p_items as Row[]) ?? []
    if (items.length === 0) return Promise.resolve({ data: null, error: { code: '22023', message: 'partidas' } })
    const total = items.reduce((t, i) => t + Number(i.quantity) * Number(i.unit_price), 0)
    // Igual que la 0025: con tratante sale a su nombre (solo la gerencia lo cambia); sin
    // tratante, el elegido queda como tratante. «Atendió»: el indicado, el que tenía o quien captura.
    const prev = fakeDb.quotes.find((x) => x.id === args.p_quote)
    const pat = fakeDb.patients.find((x) => x.id === args.p_patient)
    const me = fakeDb.memberships.find((m) => m.tenant_id === TENANT_ID && m.user_id === current?.user.id && m.status === 'active')
    const fixed = (prev ? (prev.doctor_id ?? pat?.primary_doctor_id) : pat?.primary_doctor_id) ?? null
    const role = String(me?.role ?? '')
    const doctor = ['doctor', 'doctor_collab'].includes(role) ? (fixed ?? me?.id ?? null) : ['owner', 'admin'].includes(role) ? (args.p_doctor ?? fixed) : (fixed ?? args.p_doctor ?? null)
    const attended = args.p_attended_by ?? prev?.attended_by ?? me?.id ?? null
    if (attended && !fakeDb.memberships.some((m) => m.id === attended && m.tenant_id === TENANT_ID && m.status === 'active')) return Promise.resolve({ data: null, error: { code: '22023', message: 'atendió' } })
    if (pat && !pat.primary_doctor_id && doctor) pat.primary_doctor_id = doctor
    const fields = {
      patient_id: args.p_patient, doctor_id: doctor, attended_by: attended, title: args.p_title ?? '', total,
      down_payment: Number(args.p_installments) > 0 ? Number(args.p_down_payment ?? 0) : 0, installments: Number(args.p_installments ?? 0),
      valid_until: args.p_valid_until ?? '2026-12-18', notes: args.p_notes ?? null, updated_at: '2026-11-18T12:30:00Z',
    }
    // 0029: marcas del plan de cada partida (del paciente, de plan, activas, sin repetirse y
    // sin estar en otro presupuesto vigente).
    const seen = new Set<string>()
    for (const i of items) {
      if (i.plan_entries === undefined || i.plan_entries === null) continue
      if (!Array.isArray(i.plan_entries) || i.plan_entries.length > 64) return Promise.resolve({ data: null, error: { code: '22023', message: 'plan' } })
      for (const eid of i.plan_entries as string[]) {
        const e = fakeDb.odontogram_entries.find((x) => x.id === eid && x.patient_id === args.p_patient)
        if (!e) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'Marca del plan no encontrada' } })
        const elsewhere = fakeDb.quote_plan_entries.some((l) => l.entry_id === eid && l.quote_id !== args.p_quote && fakeDb.quotes.find((x) => x.id === l.quote_id)?.status !== 'perdido')
        if (e.layer !== 'plan' || e.status !== 'active' || seen.has(eid) || elsewhere) return Promise.resolve({ data: null, error: { code: '22023', message: 'plan' } })
        seen.add(eid)
      }
    }
    let q = fakeDb.quotes.find((x) => x.id === args.p_quote)
    if (q) Object.assign(q, fields)
    else {
      q = { id: `q-${fakeDb.quotes.length + 1}`, tenant_id: TENANT_ID, folio: fakeDb.quotes.length + 1, status: 'borrador', lost_reason: null, sent_at: null, last_followup_at: null, status_changed_at: '2026-11-18T12:00:00Z', created_by: 'u-1', created_at: '2026-11-18T12:00:00Z', ...fields }
      fakeDb.quotes.push(q)
    }
    fakeDb.quote_items = fakeDb.quote_items.filter((i) => i.quote_id !== q.id)
    fakeDb.quote_plan_entries = fakeDb.quote_plan_entries.filter((l) => l.quote_id !== q.id)
    items.forEach((i, position) => {
      const itemId = `${String(q.id)}-${position}`
      fakeDb.quote_items.push({ id: itemId, tenant_id: TENANT_ID, quote_id: q.id, position, treatment_id: i.treatment_id ?? null, concept: i.concept, note: i.note ?? '', quantity: i.quantity, unit_price: i.unit_price })
      for (const eid of (i.plan_entries as string[] | undefined) ?? []) fakeDb.quote_plan_entries.push({ tenant_id: TENANT_ID, quote_id: q.id, quote_item_id: itemId, entry_id: eid })
    })
    return Promise.resolve({ data: q, error: null })
  }
  if (fn === 'set_quote_status' || fn === 'mark_quote_followup') {
    const q = fakeDb.quotes.find((x) => x.id === args.p_quote)
    if (!q) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    if (fn === 'mark_quote_followup') {
      // 0049: nota obligatoria de 1 a 300 y solo presentados o en duda. 0050: ya no existe la versión sin nota.
      if (!('p_note' in args)) return Promise.resolve({ data: null, error: { code: '42883', message: 'function public.mark_quote_followup(uuid) does not exist' } })
      const note = String(args.p_note ?? '').trim()
      if (!note || note.length > 300 || !['presentado', 'en_duda'].includes(String(q.status))) return Promise.resolve({ data: null, error: { code: '22023', message: 'nota' } })
      const me = fakeDb.memberships.find((m) => m.tenant_id === q.tenant_id && m.user_id === current?.user.id)
      fakeDb.quote_followups.push({ id: `qf-${fakeDb.quote_followups.length + 1}`, tenant_id: q.tenant_id, quote_id: q.id, note, by: me ? labelOf(me.id) : null,
        created_at: new Date(Date.UTC(2026, 10, 18, 13, fakeDb.quote_followups.length)).toISOString() })
      q.last_followup_at = '2026-11-18T13:00:00Z'
    } else {
      if (args.p_status === 'perdido' && !args.p_reason) return Promise.resolve({ data: null, error: { code: '22023', message: 'motivo' } })
      const before = String(q.status)
      // 0029: al reabrir un perdido se sueltan las marcas que ya están en otro presupuesto vigente.
      if (before === 'perdido' && args.p_status !== 'perdido') {
        fakeDb.quote_plan_entries = fakeDb.quote_plan_entries.filter((l) => l.quote_id !== q.id
          || !fakeDb.quote_plan_entries.some((o) => o.entry_id === l.entry_id && o.quote_id !== q.id && fakeDb.quotes.find((x) => x.id === o.quote_id)?.status !== 'perdido'))
      }
      q.status = args.p_status
      q.lost_reason = args.p_status === 'perdido' ? args.p_reason : null
      if (['borrador', 'presentado', 'en_duda'].includes(before)) closeQuoteTasks(q.id, args.p_status)
      // 0024: al aceptarse (o pasar a tratamiento) se le aplica el saldo a favor.
      if (['aceptado', 'en_tratamiento'].includes(String(args.p_status)) && !WON.includes(before)) applyCredit(q.patient_id)
      if (args.p_status === 'presentado') q.sent_at ??= '2026-11-18T12:45:00Z'
    }
    q.updated_at = '2026-11-18T13:05:00Z'
    return Promise.resolve({ data: q, error: null })
  }
  if (fn === 'quote_stats') {
    // El pasante no ve montos (0021).
    if (fakeDb.memberships.some((m) => m.tenant_id === args.p_tenant && m.user_id === current?.user.id && m.role === 'doctor_intern')) return Promise.resolve({ data: null, error: { code: '42501', message: 'Sin acceso' } })
    const won = fakeDb.quotes.filter((q) => ['aceptado', 'en_tratamiento', 'terminado'].includes(String(q.status)))
    const decided = won.length + fakeDb.quotes.filter((q) => q.status === 'perdido').length
    const doubt = fakeDb.quotes.filter((q) => q.status === 'en_duda').reduce((t, q) => t + Number(q.total), 0)
    return Promise.resolve({ data: { won: won.length, decided, in_doubt_total: doubt, avg_ticket: won.length ? won.reduce((t, q) => t + Number(q.total), 0) / won.length : 0 }, error: null })
  }
  if (fn === 'public_profile_stats' || fn === 'get_public_profile' || fn === 'save_public_profile' || fn === 'set_public_profile_published' || fn === 'set_tenant_slug') return publicProfileRpc(fn, args)
  if (fn === 'create_lead') {
    if (args.p_notice_shared !== true) return Promise.resolve({ data: null, error: { code: '22023', message: 'aviso' } })
    const row = {
      id: `lead-${fakeDb.leads.length + 1}`, tenant_id: args.p_tenant, full_name: args.p_full_name, phone_e164: args.p_phone_e164 ?? null,
      email: args.p_email ?? null, interest: args.p_interest ?? '', source: args.p_source ?? 'manual', status: 'nuevo', lost_reason: null,
      assigned_to: args.p_assigned_to ?? null, notice_version: 'clinica-borrador-2026-11', converted_patient_id: null, first_response_at: null,
      status_changed_at: '2026-11-16T12:00:00Z', created_by: 'u-1', created_at: '2026-11-16T12:00:00Z', updated_at: '2026-11-16T12:00:00Z',
    }
    fakeDb.leads.push(row)
    fakeDb.lead_activity.push({ id: fakeDb.lead_activity.length + 1, tenant_id: row.tenant_id, lead_id: row.id, actor_id: 'u-1', kind: 'created', from_status: null, to_status: 'nuevo', body: null, created_at: '2026-11-16T12:00:00Z' })
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'delete_lead') {
    const fail = (code: string) => Promise.resolve({ data: null, error: { code, message: 'no' } })
    const l = fakeDb.leads.find((x) => x.id === args.p_lead)
    const role = fakeDb.memberships.find((m) => m.tenant_id === l?.tenant_id && m.user_id === current?.user.id)?.role
    if (!l || !['owner', 'admin', 'reception'].includes(String(role))) return fail('P0002')
    if (role === 'reception') return fail('42501')
    if (!['solicitud', 'duplicado', 'prueba', 'otro'].includes(String(args.p_reason)) || l.status === 'convertido') return fail('22023')
    if (fakeDb.appointments.some((a) => a.lead_id === l.id && !['cancelada', 'no_asistio'].includes(String(a.status)))) return fail('22023')
    for (const table of ['appointments', 'lead_activity', 'tasks', 'notifications'] as const) fakeDb[table] = fakeDb[table].filter((x) => x.lead_id !== l.id)
    fakeDb.leads = fakeDb.leads.filter((x) => x.id !== l.id)
    return Promise.resolve({ data: null, error: null })
  }
  if (fn === 'set_lead_status' || fn === 'update_lead' || fn === 'add_lead_note') {
    const l = fakeDb.leads.find((x) => x.id === args.p_lead)
    if (!l) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    const log = (kind: string, extra: Row = {}) =>
      fakeDb.lead_activity.push({ id: fakeDb.lead_activity.length + 1, tenant_id: l.tenant_id, lead_id: l.id, actor_id: 'u-1', kind, from_status: null, to_status: null, body: null, created_at: '2026-11-16T13:00:00Z', ...extra })
    if (fn === 'set_lead_status') {
      if (args.p_status === 'perdido' && !args.p_reason) return Promise.resolve({ data: null, error: { code: '22023', message: 'motivo' } })
      log('status', { from_status: l.status, to_status: args.p_status, body: args.p_reason ?? null })
      l.first_response_at ??= l.status === 'nuevo' ? '2026-11-16T13:00:00Z' : null
      l.status = args.p_status
      l.lost_reason = args.p_status === 'perdido' ? args.p_reason : null
    } else if (fn === 'add_lead_note') {
      log('note', { body: args.p_body })
    } else {
      const map: Record<string, string> = { p_full_name: 'full_name', p_phone_e164: 'phone_e164', p_email: 'email', p_interest: 'interest', p_source: 'source', p_assigned_to: 'assigned_to' }
      for (const [k, col] of Object.entries(map)) if (k in args) l[col] = args[k] === '' ? null : args[k]
      l.updated_at = '2026-11-16T13:30:00Z'
      log('p_assigned_to' in args ? 'assigned' : 'updated')
    }
    return Promise.resolve({ data: fn === 'add_lead_note' ? null : l, error: null })
  }
  if (fn === 'lead_stats') {
    return Promise.resolve({ data: { leads: fakeDb.leads.length, reached_valoracion: fakeDb.leads.filter((l) => l.status === 'valoracion' || l.status === 'convertido').length, median_response_minutes: 130, unanswered_24h: 0 }, error: null })
  }
  if (fn === 'list_appointments') {
    const from = Date.parse(String(args.p_from))
    const to = Date.parse(String(args.p_to))
    // Igual que el servidor: hasta 400 días por consulta.
    if (!(to > from) || to - from > 400 * 86_400_000) return Promise.resolve({ data: null, error: { code: '22023', message: 'Rango de fechas inválido' } })
    // Y siempre pide de quién o de dónde son las citas.
    if (!args.p_branch && !args.p_patient && !args.p_lead) return Promise.resolve({ data: null, error: { code: '22023', message: 'Indica la sucursal, el paciente o el lead' } })
    const rows = fakeDb.appointments
      .filter((a) => (!args.p_branch || a.branch_id === args.p_branch) && (!args.p_patient || a.patient_id === args.p_patient) && (!args.p_lead || a.lead_id === args.p_lead))
      .filter((a) => Date.parse(String(a.starts_at)) < to && Date.parse(String(a.ends_at)) > from)
      .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))
      .map((a) => {
        const p = fakeDb.patients.find((x) => x.id === a.patient_id) ?? fakeDb.leads.find((x) => x.id === a.lead_id)
        const m = fakeDb.memberships.find((x) => x.id === a.doctor_id)
        return {
          ...a,
          lead_id: a.lead_id ?? null,
          patient_name: p?.full_name ?? '',
          patient_phone: p?.phone_e164 ?? null,
          doctor_name: m ? memberLabel(m) : '',
          chair_name: fakeDb.chairs.find((x) => x.id === a.chair_id)?.name ?? '',
          branch_name: fakeDb.branches.find((x) => x.id === a.branch_id)?.name ?? '',
          treatment_name: fakeDb.treatments.find((x) => x.id === a.treatment_id)?.name ?? null,
        }
      })
    return Promise.resolve({ data: rows, error: null })
  }
  if (fn === 'create_lead_appointment') {
    const l = fakeDb.leads.find((x) => x.id === args.p_lead)
    if (!l) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    const row = {
      id: `cita-${fakeDb.appointments.length + 1}`, tenant_id: TENANT_ID, patient_id: null, lead_id: l.id, status: 'programada', kind: 'valoracion',
      doctor_id: args.p_doctor, branch_id: args.p_branch, chair_id: args.p_chair, starts_at: args.p_starts_at, ends_at: args.p_ends_at,
      treatment_id: args.p_treatment ?? null, notes: args.p_notes ?? null, cancel_reason: null, created_by: current?.user.id ?? null,
    }
    fakeDb.appointments.push(row)
    notifyNewAppointment(row)
    l.status = 'valoracion'
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'lead_patient_matches') {
    const l = fakeDb.leads.find((x) => x.id === args.p_lead)
    return Promise.resolve({ data: fakeDb.patients.filter((p) => l && ((l.phone_e164 && p.phone_e164 === l.phone_e164) || (l.email && p.email === l.email))), error: null })
  }
  if (fn === 'convert_lead') {
    const l = fakeDb.leads.find((x) => x.id === args.p_lead)
    if (!l) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    let p = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!p) {
      if (!args.p_consent_method) return Promise.resolve({ data: null, error: { code: '22023', message: 'consentimiento' } })
      const sigError = consentSignatureCheck(args, args.p_birth_date)
      if (sigError) return Promise.resolve({ data: null, error: { code: sigError, message: 'firma' } })
      p = {
        id: `p-conv-${fakeDb.patients.length + 1}`, tenant_id: l.tenant_id, full_name: l.full_name, phone_e164: l.phone_e164, email: l.email,
        source: l.source, primary_doctor_id: args.p_primary_doctor ?? null, birth_date: args.p_birth_date ?? null, tags: [], archived_at: null,
        created_at: '2026-11-16T14:00:00Z', consent: { method: args.p_consent_method, notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-16T14:00:00Z' },
      }
      fakeDb.patients.push(p)
      attachConsentSignature(p, args)
    }
    for (const a of fakeDb.appointments) if (a.lead_id === l.id) Object.assign(a, { patient_id: p.id, lead_id: null })
    Object.assign(l, { status: 'convertido', converted_patient_id: p.id })
    return Promise.resolve({ data: p, error: null })
  }
  if (fn === 'create_appointment' || fn === 'update_appointment') {
    const s0 = Date.parse(String(args.p_starts_at))
    const e0 = Date.parse(String(args.p_ends_at))
    const clash = fakeDb.appointments.some(
      (a) =>
        a.id !== args.p_appointment &&
        a.status !== 'cancelada' &&
        (a.chair_id === args.p_chair || a.doctor_id === args.p_doctor) &&
        Date.parse(String(a.starts_at)) < e0 &&
        Date.parse(String(a.ends_at)) > s0,
    )
    if (clash) return Promise.resolve({ data: null, error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' } })
    if (!withinDoctorHours(args.p_doctor, args.p_branch, args.p_starts_at, args.p_ends_at)) return Promise.resolve({ data: null, error: { code: 'DH002', message: 'Fuera del horario del doctor' } })
    const fields = {
      doctor_id: args.p_doctor, branch_id: args.p_branch, chair_id: args.p_chair, starts_at: args.p_starts_at, ends_at: args.p_ends_at,
      kind: args.p_kind ?? 'tratamiento', treatment_id: args.p_treatment ?? null, notes: args.p_notes ?? null,
    }
    if (fn === 'update_appointment') {
      const a = fakeDb.appointments.find((x) => x.id === args.p_appointment)
      if (!a) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
      const prev = String(a.starts_at)
      const before = { ...a }
      Object.assign(a, fields, { status: 'programada' })
      reminderReset(a, before, 'appointment_reminder')
      notifyNewAppointment(a, before.doctor_id)
      closeAppointmentTasks(a, prev)
      return Promise.resolve({ data: a, error: null })
    }
    const row = {
      id: `cita-${fakeDb.appointments.length + 1}`, tenant_id: TENANT_ID, patient_id: args.p_patient, status: 'programada',
      cancel_reason: null, created_by: current?.user.id ?? 'u-1', created_at: '2026-11-16T12:00:00Z', updated_at: '2026-11-16T12:00:00Z', ...fields,
    }
    fakeDb.appointments.push(row)
    notifyNewAppointment(row)
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'set_appointment_status') {
    const a = fakeDb.appointments.find((x) => x.id === args.p_appointment)
    if (!a) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    a.status = args.p_status
    if (args.p_status === 'cancelada') a.cancel_reason = args.p_reason ?? null
    closeAppointmentTasks(a)
    return Promise.resolve({ data: a, error: null })
  }
  if (fn === 'set_branch_timezone') {
    const b = fakeDb.branches.find((x) => x.id === args.p_branch)
    if (b) b.timezone = args.p_timezone
    return Promise.resolve({ data: b ?? null, error: null })
  }
  if (fn === 'create_arco_request') {
    const p = fakeDb.patients.find((x) => x.id === args.p_patient)
    const id = `arco-${fakeDb.arco_requests.length + 1}`
    fakeDb.arco_requests.push({
      id, tenant_id: p?.tenant_id, patient_id: args.p_patient, right: args.p_right, channel: args.p_channel,
      received_on: args.p_received_on, due_on: new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10), // lejos de hoy: la prueba no caduca con el calendario details: args.p_details ?? null, status: 'recibida',
      response: null, created_by: 'u-1', created_at: '2026-11-16T12:00:00Z', resolved_by: null, resolved_at: null,
    })
    return Promise.resolve({ data: id, error: null })
  }
  if (fn === 'update_arco_request') {
    const r = fakeDb.arco_requests.find((x) => x.id === args.p_request)
    if (!r) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    r.status = args.p_status
    if (args.p_response) r.response = args.p_response
    if (args.p_status === 'atendida' || args.p_status === 'improcedente') r.resolved_at = '2026-11-16T13:00:00Z'
    return Promise.resolve({ data: r, error: null })
  }
  if (fn === 'export_patient_data') {
    const p = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!p) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    return Promise.resolve({
      data: {
        format: 'dentro.patient-export.v1', generated_at: '2026-11-16T12:00:00Z',
        clinic: { name: 'Clínica Prueba', city: 'CDMX', notice_version: 'clinica-borrador-2026-11' },
        patient: { ...p, primary_doctor: null, updated_at: p.created_at }, notes: [], documents: [], access_log: [],
        consents: p.consent ? [{ ...(p.consent as Row), signature_id: (p.consent as Row).signature_id ?? null }] : [],
        // 0033: odontograma, periodonto y firmas (con imagen).
        odontogram: fakeDb.odontogram_entries.filter((e) => e.patient_id === p.id).map((e) => ({ tooth: e.tooth, surface: e.surface ?? null, condition: e.condition, layer: e.layer,
          status: e.status, recorded_at: e.recorded_at ?? '2026-12-01T10:00:00Z', recorded_by: null, voided_at: e.voided_at ?? null, voided_by: null, void_reason: e.void_reason ?? null,
          done_at: e.done_at ?? null, done_by: labelOf(e.done_member), evolution_note_id: e.evolution_note_id ?? null,
          reopened_at: e.reopened_at ?? null, reopened_by: labelOf(e.reopened_member), reopen_reason: e.reopen_reason ?? null })),
        // 0037: siempre las notas firmadas (derecho de acceso).
        evolution_notes: signedNotes(p.id),
        perio: fakeDb.perio_entries.filter((e) => e.patient_id === p.id).map((e) => ({ tooth: e.tooth, probing_max_mm: e.probing_max_mm, bleeding: e.bleeding, mobility: e.mobility, recorded_at: e.recorded_at, recorded_by: null })),
        signatures: fakeDb.signatures.filter((g) => g.patient_id === p.id).map((g) => ({ id: g.id, purpose: g.purpose, signer_kind: g.signer_kind, signer_name: g.signer_name,
          signer_license: g.signer_license ?? null, signed_at: g.signed_at ?? '2026-12-02T12:00:00Z', device: g.device ?? null, ip: g.ip ?? null, sha256: g.sha256, png: g.png })),
        history_signatures: fakeDb.clinical_history_signatures.filter((h) => h.patient_id === p.id).map((h) => ({ signed_at: h.signed_at, statement_version: h.statement_version,
          statement: 'Declaro que…', history_version: h.history_version, exam_version: h.exam_version, patient_signature_id: h.patient_signature_id, doctor_signature_id: h.doctor_signature_id })),
        arco_requests: fakeDb.arco_requests.filter((r) => r.patient_id === p.id),
      },
      error: null,
    })
  }
  if (fn === 'register_document') {
    const obj = fakeStorage.find((o) => o.path === args.p_storage_path)
    if (!obj) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    const row = {
      id: `d-${fakeDb.patient_documents.length + 1}`,
      tenant_id: String(args.p_storage_path).split('/')[0],
      patient_id: args.p_patient,
      kind: args.p_kind,
      name: args.p_name,
      storage_path: args.p_storage_path,
      mime: obj.type,
      size_bytes: 2048,
      created_at: '2026-11-16T12:00:00Z',
      archived_at: null,
    }
    fakeDb.patient_documents.push(row)
    fakeDb.document_access_log.push({ document_id: row.id, action: 'upload' })
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'set_document_archived') {
    const d = fakeDb.patient_documents.find((x) => x.id === args.p_document)
    if (d) d.archived_at = args.p_archived ? '2026-11-16T13:00:00Z' : null
    return Promise.resolve({ data: d ?? null, error: null })
  }
  if (fn === 'create_patient') {
    if (!args.p_consent_method) return Promise.resolve({ data: null, error: { code: '22023', message: 'consent' } })
    const sigError = consentSignatureCheck(args, args.p_birth_date)
    if (sigError) return Promise.resolve({ data: null, error: { code: sigError, message: 'Falta la firma del paciente' } })
    const row: Row & { consent?: Row } = {
      id: `p-${fakeDb.patients.length + 1}`,
      tenant_id: args.p_tenant,
      record_number: fakeDb.patients.filter((x) => x.tenant_id === args.p_tenant).length + 1,
      full_name: String(args.p_full_name).trim(),
      birth_date: args.p_birth_date ?? null,
      phone_e164: args.p_phone_e164 ?? null,
      email: args.p_email ?? null,
      source: args.p_source ?? 'manual',
      primary_doctor_id: args.p_primary_doctor ?? null,
      tags: [],
      archived_at: null,
      created_at: '2026-11-16T10:00:00Z',
      consent: { method: args.p_consent_method, notice_version: 'clinica-borrador-2026-11', recorded_at: '2026-11-16T10:00:00Z' },
    }
    fakeDb.patients.push(row)
    attachConsentSignature(row, args)
    fakeDb.patient_access_log.push({ patient_id: row.id, action: 'create' })
    return Promise.resolve({ data: row, error: null })
  }
  // ── Odontograma (0028): mismas reglas que la base ──
  if (fn === 'odontogram' || fn === 'record_odontogram_entries' || fn === 'void_odontogram_entry' || fn === 'reopen_odontogram_entry' || fn === 'record_perio_entries') {
    const byEntry = fn === 'void_odontogram_entry' || fn === 'reopen_odontogram_entry'
    const entry = byEntry ? fakeDb.odontogram_entries.find((e) => e.id === args.p_entry) : undefined
    if (byEntry && !entry) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'Marca no encontrada' } })
    const pt = fakeDb.patients.find((x) => x.id === (entry ? entry.patient_id : args.p_patient))
    if (!pt) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'Paciente no encontrado' } })
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    const canMark = ['owner', 'doctor', 'doctor_collab', 'doctor_intern'].includes(String(me?.role))
    const label = (id: unknown) => {
      const m = fakeDb.memberships.find((x) => x.id === id)
      return m ? memberLabel(m) || 'Sin nombre' : null
    }
    const bad = (code: string) => Promise.resolve({ data: null, error: { code, message: code } })
    if (fn === 'odontogram') {
      // 0030: con p_at, como estaba antes de ese instante (lo quitado después sí aparece); p_tz válida.
      const tz = String(args.p_tz ?? 'America/Mexico_City')
      try {
        new Intl.DateTimeFormat('en-CA', { timeZone: tz })
      } catch {
        return bad('22023')
      }
      const at = args.p_at ? String(args.p_at) : null
      const before = (t: unknown) => !at || Date.parse(String(t)) < Date.parse(at)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
      const all = fakeDb.odontogram_entries.filter((e) => e.patient_id === pt.id) as (Row & { seq: number; status: string; tooth: number; surface: Surface | null; layer: Layer; condition: Condition })[]
      // 0036: estado de cada marca en ese momento (pendiente, realizada o fuera).
      const stateAt = (e: Row): string => {
        if (!at) return String(e.status)
        if (e.status === 'voided' && before(e.voided_at)) return 'voided'
        if (e.status === 'reopened' && before(e.reopened_at)) return 'reopened'
        if (e.done_at && before(e.done_at)) return 'done'
        return 'active'
      }
      const events = all.filter((e) => before(e.recorded_at)).map((e) => ({ ...e, status: stateAt(e) }) as typeof e)
      const view = (e: Row) => ({ id: e.id, tooth: e.tooth, surface: e.surface ?? null, condition: e.condition, layer: e.layer, treatment_id: e.treatment_id ?? null, recorded_at: e.recorded_at, recorded_by: label(e.recorded_member) })
      const doneView = (e: Row) => (e.status === 'done' ? { status: 'done', done_at: e.done_at, done_by: label(e.done_member), note_id: e.evolution_note_id } : { status: 'active' })
      // 0029: el presupuesto vigente de cada marca del plan (id y folio).
      const quoteOf = (e: Row) => {
        const q = fakeDb.quote_plan_entries.map((l) => (l.entry_id === e.id ? fakeDb.quotes.find((x) => x.id === l.quote_id && x.status !== 'perdido') : undefined)).find(Boolean)
        return q ? { id: q.id, folio: q.folio } : null
      }
      const perioAll = fakeDb.perio_entries.filter((e) => e.patient_id === pt.id).sort((a, b) => Number(b.seq) - Number(a.seq))
      const perioUntil = perioAll.filter((e) => before(e.recorded_at))
      const perioView = (e: Row) => ({ tooth: e.tooth, probing_max_mm: e.probing_max_mm, bleeding: e.bleeding, mobility: e.mobility, recorded_at: e.recorded_at, recorded_by: label(e.recorded_member) })
      const latest = new Map<number, Row>()
      for (const e of perioUntil) if (!latest.has(Number(e.tooth))) latest.set(Number(e.tooth), e)
      const dayOf = (t: unknown) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(String(t)))
      const days = [...new Set([...all.map((e) => e.recorded_at), ...all.filter((e) => e.voided_at).map((e) => e.voided_at), ...all.filter((e) => e.done_at).map((e) => e.done_at), ...all.filter((e) => e.reopened_at).map((e) => e.reopened_at), ...perioAll.map((e) => e.recorded_at)].map(dayOf))].sort().reverse()
      return Promise.resolve({
        data: structuredClone({
          can_mark: canMark,
          as_of: at,
          current: currentFrom(events).map((e) => ({ ...view(e), ...doneView(e), quote: at || e.status === 'done' ? null : quoteOf(e) })),
          log: [...events].sort((a, b) => b.seq - a.seq).slice(0, 500).map((e) => {
            const orig = all.find((x) => x.id === e.id)!
            return { ...view(e), status: orig.status, voided_at: orig.voided_at ?? null, voided_by: label(orig.voided_member), void_reason: orig.void_reason ?? null,
              done_at: orig.done_at ?? null, done_by: label(orig.done_member), note_id: orig.evolution_note_id ?? null,
              reopened_at: orig.reopened_at ?? null, reopened_by: label(orig.reopened_member), reopen_reason: orig.reopen_reason ?? null }
          }),
          perio: [...latest.values()].sort((a, b) => Number(a.tooth) - Number(b.tooth)).map(perioView),
          perio_log: perioUntil.slice(0, 500).map((e) => ({ id: e.id, ...perioView(e) })),
          days: days.slice(0, 366),
          first_day: days.at(-1) ?? null,
        }),
        error: null,
      })
    }
    if (!canMark) return bad('42501')
    if (fn === 'record_perio_entries') {
      const rows = args.p_entries as Row[]
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 52) return bad('22023')
      const teeth = rows.map((r) => Number(r.tooth))
      if (new Set(teeth).size !== teeth.length) return bad('22023')
      if (!rows.every((r) => validPerio({ tooth: Number(r.tooth), probing_max_mm: r.probing_max_mm as number, bleeding: r.bleeding as boolean, mobility: r.mobility as number }))) return bad('22023')
      for (const r of rows) {
        const seq = fakeDb.perio_entries.length + 1
        fakeDb.perio_entries.push({ id: `pe-${seq}`, seq, tenant_id: pt.tenant_id, patient_id: pt.id, tooth: Number(r.tooth), probing_max_mm: r.probing_max_mm, bleeding: r.bleeding, mobility: r.mobility,
          recorded_member: me?.id ?? null, recorded_at: `2026-12-08T15:${String(seq % 60).padStart(2, '0')}:00Z` })
      }
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: rows.length, error: null })
    }
    if (fn === 'reopen_odontogram_entry') {
      if (!String(args.p_reason ?? '').trim()) return bad('22023')
      if (entry!.status !== 'done') return bad('22023')
      Object.assign(entry!, { status: 'reopened', reopen_reason: String(args.p_reason).trim(), reopened_member: me?.id ?? null, reopened_at: '2026-12-10T18:00:00Z' })
      const seq = fakeDb.odontogram_entries.length + 1
      const copy = { id: `od-${seq}`, seq, tenant_id: pt.tenant_id, patient_id: pt.id, tooth: entry!.tooth, surface: entry!.surface ?? null, condition: entry!.condition, layer: 'plan',
        treatment_id: entry!.treatment_id ?? null, status: 'active', recorded_member: me?.id ?? null, recorded_at: '2026-12-10T18:00:00Z' }
      fakeDb.odontogram_entries.push(copy)
      for (const l of fakeDb.quote_plan_entries.filter((x) => x.entry_id === entry!.id && fakeDb.quotes.find((q) => q.id === x.quote_id)?.status !== 'perdido'))
        fakeDb.quote_plan_entries.push({ ...l, entry_id: copy.id })
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: copy.id, error: null })
    }
    if (fn === 'void_odontogram_entry') {
      if (!String(args.p_reason ?? '').trim()) return bad('22023')
      if (entry!.status !== 'active') return bad('22023')
      Object.assign(entry!, { status: 'voided', void_reason: String(args.p_reason).trim(), voided_member: me?.id ?? null, voided_at: '2026-11-30T13:00:00Z' })
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: null, error: null })
    }
    const marks = args.p_entries as Row[]
    if (!Array.isArray(marks) || marks.length < 1 || marks.length > 64) return bad('22023')
    for (const m of marks) {
      const c = CONDITIONS[m.condition as Condition]
      const surface = (m.surface ?? null) as Surface | null
      const ok = c && isValidTooth(Number(m.tooth)) && isValidSurface(Number(m.tooth), surface) && (c.kind === 'surface') === (surface !== null)
        && ['finding', 'plan'].includes(String(m.layer)) && (m.condition !== 'sano' || m.layer === 'finding') && (!m.treatment_id || m.layer === 'plan')
      if (!ok) return bad('22023')
    }
    for (const m of marks) {
      const seq = fakeDb.odontogram_entries.length + 1
      fakeDb.odontogram_entries.push({ id: `od-${seq}`, seq, tenant_id: pt.tenant_id, patient_id: pt.id, tooth: Number(m.tooth), surface: m.surface ?? null, condition: m.condition, layer: m.layer,
        status: 'active', treatment_id: m.treatment_id ?? null, recorded_member: me?.id ?? null, recorded_at: `2026-11-30T12:${String(seq % 60).padStart(2, '0')}:00Z`, void_reason: null, voided_member: null, voided_at: null })
    }
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
    return Promise.resolve({ data: marks.length, error: null })
  }
  // ── Aviso corto de la agenda (0027): pacientes con alertas, hasta 300, sin registro ──
  if (fn === 'appointment_alert_flags') {
    const ids = (args.p_patients as string[]) ?? []
    if (ids.length > 300) return Promise.resolve({ data: null, error: { code: '22023', message: 'Demasiados pacientes' } })
    const data = ids.flatMap((pid) => {
      const cur = fakeDb.clinical_history_versions.filter((v) => v.patient_id === pid).sort((a, b) => Number(b.version) - Number(a.version))[0]
      return cur && alertsFrom(cur.content as HistoryContent).length > 0 ? [{ patient_id: pid, validated: Boolean(cur.validated_at) }] : []
    })
    return Promise.resolve({ data, error: null })
  }
  // ── Firmas de la historia (0032): mismas reglas que la base ──
  if (fn === 'clinical_history_signatures' || fn === 'sign_clinical_history' || fn === 'signature_image') {
    const bad = (code: string) => Promise.resolve({ data: null, error: { code, message: code } })
    const sig = fn === 'signature_image' ? fakeDb.signatures.find((x) => x.id === args.p_signature) : undefined
    if (fn === 'signature_image' && !sig) return bad('P0002')
    const pt = fakeDb.patients.find((x) => x.id === (sig ? sig.patient_id : args.p_patient))
    if (!pt) return bad('P0002')
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!me) return bad('P0002')
    const canSign = ['owner', 'doctor', 'doctor_collab', 'doctor_intern'].includes(String(me.role))
    const canSee = canSign || me.role === 'admin'
    if (sig) {
      if (sig.purpose === 'history' && !canSee) return bad('42501')
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: sig.purpose === 'history' ? 'history_view' : 'view' })
      return Promise.resolve({ data: { id: sig.id, png: sig.png, sha256: sig.sha256, signer_kind: sig.signer_kind, signer_name: sig.signer_name, signer_license: sig.signer_license, signed_at: sig.signed_at }, error: null })
    }
    const hist = fakeDb.clinical_history_versions.filter((v) => v.patient_id === pt.id).sort((a, b) => Number(b.version) - Number(a.version))[0]
    const exam = fakeDb.clinical_exam_versions.filter((v) => v.patient_id === pt.id).reduce<number | null>((m, v) => Math.max(m ?? 0, Number(v.version)), null)
    const mark = chartMark(pt.id)
    const list = fakeDb.clinical_history_signatures.filter((x) => x.patient_id === pt.id).reverse()
    const prof = fakeDb.profiles.find((p) => p.id === me.user_id)
    const myLabel = [prof?.title, memberLabel(me) || 'Odontólogo'].filter(Boolean).join(' ')
    if (fn === 'sign_clinical_history') {
      if (!canSign) return bad('42501')
      const signer = args.p_signer
      if (signer !== 'paciente' && signer !== 'tutor') return bad('22023')
      if (signer === 'paciente' && isMinor((pt.birth_date as string | null) ?? null)) return bad('22023')
      const name = signer === 'tutor' ? String(args.p_signer_name ?? pt.guardian_name ?? '').trim() : String(pt.full_name)
      if (!name) return bad('22023')
      const pPng = fakePng(args.p_patient_signature)
      const dPng = fakePng(args.p_doctor_signature)
      if (!pPng || !dPng) return bad('22023')
      if (!hist?.validated_at) return bad('22023')
      if (Number(args.p_history_version) !== Number(hist.version) || (args.p_exam_version ?? null) !== exam || args.p_chart_mark !== mark) return bad('22023')
      const ps = addSignature(pt, 'history', String(signer), name, pPng)
      const ds = addSignature(pt, 'history', 'odontologo', myLabel, dPng, me)
      const row = { id: `chs-${fakeDb.clinical_history_signatures.length + 1}`, tenant_id: pt.tenant_id, patient_id: pt.id, statement_version: 'declaracion-2026-12',
        history_version: hist.version, exam_version: exam, chart_mark: mark, patient_signature_id: ps, doctor_signature_id: ds, signed_at: `2026-12-08T18:${String(fakeDb.clinical_history_signatures.length).padStart(2, '0')}:00Z` }
      fakeDb.clinical_history_signatures.push(row)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: { id: row.id, signed_at: row.signed_at }, error: null })
    }
    if (!canSee) return bad('42501')
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
    const last = list[0]
    const byId = (id: unknown) => fakeDb.signatures.find((x) => x.id === id) as Row
    return Promise.resolve({
      data: structuredClone({
        statement: { version: 'declaracion-2026-12', text: 'Declaro que la información que proporcioné para esta historia clínica es verdadera y completa hasta donde sé.' },
        current: { history_version: hist?.version ?? null, history_validated: Boolean(hist?.validated_at), exam_version: exam, chart_mark: mark },
        can_sign: canSign,
        is_minor: isMinor((pt.birth_date as string | null) ?? null),
        patient_name: pt.full_name,
        guardian_name: pt.guardian_name ?? null,
        my_label: myLabel,
        my_license: prof?.professional_license ?? null,
        has_changes: last ? last.history_version !== hist?.version || last.exam_version !== exam || last.chart_mark !== mark : false,
        signatures: list.slice(0, 50).map((h) => {
          const ps = byId(h.patient_signature_id)
          const ds = byId(h.doctor_signature_id)
          return { id: h.id, signed_at: h.signed_at, statement_version: h.statement_version, history_version: h.history_version, exam_version: h.exam_version,
            patient_signature_id: ps.id, doctor_signature_id: ds.id, signer_kind: ps.signer_kind, signer_name: ps.signer_name, patient_sha256: ps.sha256,
            doctor_name: ds.signer_name, doctor_license: ds.signer_license, doctor_sha256: ds.sha256, device: ps.device }
        }),
      }),
      error: null,
    })
  }
  // ── PDF de la historia (0033): lo vigente; las firmas solo si no hubo cambios ──
  if (fn === 'clinical_history_print') {
    const bad = (code: string) => Promise.resolve({ data: null, error: { code, message: code } })
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!pt) return bad('P0002')
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!me) return bad('P0002')
    if (!['owner', 'admin', 'doctor', 'doctor_collab', 'doctor_intern'].includes(String(me.role))) return bad('42501')
    // 0038: los nombres del PDF llevan el título del perfil.
    const label = labelOf
    const hist = fakeDb.clinical_history_versions.filter((v) => v.patient_id === pt.id).sort((a, b) => Number(b.version) - Number(a.version))[0]
    const exam = fakeDb.clinical_exam_versions.filter((v) => v.patient_id === pt.id).sort((a, b) => Number(b.version) - Number(a.version))[0]
    const mark = chartMark(pt.id)
    const last = fakeDb.clinical_history_signatures.filter((x) => x.patient_id === pt.id).at(-1)
    const changes = last ? last.history_version !== hist?.version || last.exam_version !== (exam?.version ?? null) || last.chart_mark !== mark : false
    const printSig = (id: unknown) => {
      const g = fakeDb.signatures.find((x) => x.id === id)
      return g ? { signer_kind: g.signer_kind, signer_name: g.signer_name, signer_license: g.signer_license ?? null, signed_at: g.signed_at, sha256: g.sha256, png: g.png } : null
    }
    // Como 0037: lo vigente con lo realizado (cuenta como trabajo existente desde su fecha).
    const entries = fakeDb.odontogram_entries.filter((e) => e.patient_id === pt.id && (e.status === 'active' || e.status === 'done')) as (Row & { seq: number; status: string; tooth: number; surface: Surface | null; layer: Layer; condition: Condition })[]
    const latest = new Map<number, Row>()
    for (const e of fakeDb.perio_entries.filter((x) => x.patient_id === pt.id).sort((a, b) => Number(b.seq) - Number(a.seq))) if (!latest.has(Number(e.tooth))) latest.set(Number(e.tooth), e)
    const notesOk = canSeeNotes(String(me.role), fakeDb.tenants.find((t) => t.id === pt.tenant_id) as NotesAccess | undefined)
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_print' })
    return Promise.resolve({
      data: structuredClone({
        generated_at: '2026-12-08T19:00:00Z',
        patient: { ...pt, primary_doctor: label(pt.primary_doctor_id) },
        is_minor: isMinor((pt.birth_date as string | null) ?? null),
        history: hist ? { version: hist.version, created_at: hist.created_at, captured_by: label(hist.captured_member), validated_by: label(hist.validated_member),
          validated_at: hist.validated_at ?? null, content: hist.content, alerts: [] } : null,
        exam: exam ? { version: exam.version, created_at: exam.created_at, captured_by: label(exam.captured_member), content: exam.content, documents: [] } : null,
        chart: currentFrom(entries).filter((e) => e.condition !== 'sano').map((e) => ({ tooth: e.tooth, surface: e.surface ?? null, condition: e.condition, layer: e.layer,
          treatment: fakeDb.treatments.find((t) => t.id === e.treatment_id)?.name ?? null, recorded_at: e.recorded_at,
          status: e.status, done_at: e.status === 'done' ? (e.done_at ?? null) : null, done_by: e.status === 'done' ? labelOf(e.done_member) : null })),
        // 0037: las notas, solo si quien saca el PDF puede verlas.
        notes_included: notesOk,
        notes: notesOk ? signedNotes(pt.id) : null,
        perio: [...latest.values()].sort((a, b) => Number(a.tooth) - Number(b.tooth)).map((e) => ({ tooth: e.tooth, probing_max_mm: e.probing_max_mm, bleeding: e.bleeding, mobility: e.mobility, recorded_at: e.recorded_at })),
        statement: { version: 'declaracion-2026-12', text: 'Declaro que la información que proporcioné para esta historia clínica es verdadera y completa hasta donde sé.' },
        signature: last ? { signed_at: last.signed_at, has_changes: changes, history_version: last.history_version, exam_version: last.exam_version,
          patient: changes ? null : printSig(last.patient_signature_id), doctor: changes ? null : printSig(last.doctor_signature_id) } : null,
      }),
      error: null,
    })
  }
  // ── Notas de evolución (0034): mismas reglas que la base ──
  if (fn === 'evolution_notes' || fn === 'save_evolution_note' || fn === 'sign_evolution_note' || fn === 'discard_evolution_note' || fn === 'add_evolution_addendum') {
    const bad = (code: string) => Promise.resolve({ data: null, error: { code, message: code } })
    const note = args.p_note ? fakeDb.evolution_notes.find((n) => n.id === args.p_note) : undefined
    if (fn !== 'evolution_notes' && fn !== 'save_evolution_note' && !note) return bad('P0002')
    const pt = fakeDb.patients.find((x) => x.id === (fn === 'evolution_notes' || fn === 'save_evolution_note' ? args.p_patient : note?.patient_id))
    if (!pt) return bad('P0002')
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!me) return bad('P0002')
    const canWrite = ['owner', 'doctor', 'doctor_collab', 'doctor_intern'].includes(String(me.role))
    const tenant = fakeDb.tenants.find((t) => t.id === pt.tenant_id)
    const canRead = canSeeNotes(String(me.role), tenant as NotesAccess | undefined)
    if (fn === 'evolution_notes' ? !canRead : !canWrite) return bad('42501')
    const label = (id: unknown) => {
      const m = fakeDb.memberships.find((x) => x.id === id)
      return m ? memberLabel(m) || 'Sin nombre' : null
    }
    // 0036: el plan de la nota es del paciente (P0002) y sigue pendiente (22023).
    const planCheck = (patientId: unknown, ids: string[]) => {
      for (const id of ids) {
        const e = fakeDb.odontogram_entries.find((o) => o.id === id && o.patient_id === patientId)
        if (!e) return 'P0002'
        if (e.layer !== 'plan' || e.status !== 'active') return '22023'
      }
      return null
    }
    const now = () => `2026-12-09T17:${String((fakeDb.evolution_notes.length + fakeDb.evolution_note_addenda.length) % 60).padStart(2, '0')}:00Z`
    if (fn === 'evolution_notes') {
      const limit = Math.min(Math.max(Number(args.p_limit ?? 20), 1), 50)
      const rows = fakeDb.evolution_notes
        .filter((n) => n.patient_id === pt.id && n.status !== 'voided' && (args.p_before == null || Number(n.seq) < Number(args.p_before)))
        .sort((a, b) => Number(b.seq) - Number(a.seq))
      const pageRows = rows.slice(0, limit)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
      const tname = (id: unknown) => fakeDb.treatments.find((t) => t.id === id)?.name ?? null
      const pendingPlan = currentFrom(fakeDb.odontogram_entries.filter((e) => e.patient_id === pt.id && e.layer === 'plan' && e.status === 'active') as (Row & { seq: number; status: string; tooth: number; surface: Surface | null; layer: Layer; condition: Condition })[])
      return Promise.resolve({
        data: structuredClone({
          can_write: canWrite, me: me.id, next_before: rows.length > limit ? pageRows[limit - 1]?.seq : null,
          plan_pending: pendingPlan.map((e) => ({ id: e.id, tooth: e.tooth, surface: e.surface ?? null, condition: e.condition, treatment_id: e.treatment_id ?? null, treatment_name: tname(e.treatment_id) })),
          notes: pageRows.map((n) => ({
            ...n, author: label(n.author_member),
            appointment_starts_at: fakeDb.appointments.find((a) => a.id === n.appointment_id)?.starts_at ?? null,
            treatment_name: fakeDb.treatments.find((t) => t.id === n.treatment_id)?.name ?? null,
            addenda: fakeDb.evolution_note_addenda.filter((d) => d.note_id === n.id).map((d) => ({ id: d.id, body: d.body, author: label(d.author_member), created_at: d.created_at })),
            plan_done: fakeDb.odontogram_entries.filter((o) => o.evolution_note_id === n.id).map((o) => ({ id: o.id, tooth: o.tooth, surface: o.surface ?? null, condition: o.condition,
              treatment_name: tname(o.treatment_id), status: o.status, reopened_at: o.reopened_at ?? null, reopened_by: label(o.reopened_member), reopen_reason: o.reopen_reason ?? null })),
          })),
        }),
        error: null,
      })
    }
    if (fn === 'save_evolution_note') {
      const content = args.p_content as Row
      if (!content || typeof content !== 'object' || Array.isArray(content)) return bad('22023')
      const allowed = ['procedimiento', 'piezas', 'evolucion', 'vitales', 'diagnostico', 'pronostico', 'indicaciones', 'medicamentos', 'plan']
      if (Object.keys(content).some((k) => !allowed.includes(k)) || noteProblem(content as NoteContent)) return bad('22023')
      if (content.plan != null && !Array.isArray(content.plan)) return bad('22023')
      const planProblem = planCheck(pt.id, (content.plan as string[] | undefined) ?? [])
      if (planProblem) return bad(planProblem)
      if (args.p_appointment && !fakeDb.appointments.some((a) => a.id === args.p_appointment && a.patient_id === pt.id)) return bad('P0002')
      if (args.p_treatment && !fakeDb.treatments.some((t) => t.id === args.p_treatment && t.tenant_id === pt.tenant_id)) return bad('P0002')
      if (note) {
        if (note.patient_id !== pt.id) return bad('P0002')
        if (note.author_member !== me.id || note.status !== 'draft') return bad('42501')
        Object.assign(note, { content: structuredClone(content), appointment_id: args.p_appointment ?? null, treatment_id: args.p_treatment ?? null, updated_at: now() })
      } else if (args.p_note) {
        return bad('P0002')
      }
      const row = note ?? {
        id: `ev-${fakeDb.evolution_notes.length + 1}`, seq: fakeDb.evolution_notes.length + 1, tenant_id: pt.tenant_id, patient_id: pt.id, status: 'draft',
        content: structuredClone(content), appointment_id: args.p_appointment ?? null, treatment_id: args.p_treatment ?? null, author_member: me.id,
        attended_at: now(), updated_at: now(), signed_at: null, signer_name: null, signer_license: null, content_sha256: null,
      }
      if (!note) fakeDb.evolution_notes.push(row)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: { id: row.id, attended_at: row.attended_at, updated_at: row.updated_at }, error: null })
    }
    if (!note) return bad('P0002')
    if (fn === 'sign_evolution_note') {
      if (note.author_member !== me.id) return bad('42501')
      if (note.status !== 'draft' || signProblem(note.content as NoteContent, (note.treatment_id as string | null) ?? null)) return bad('22023')
      const planIds = ((note.content as NoteContent).plan ?? []) as string[]
      const planProblem = planCheck(note.patient_id, planIds)
      if (planProblem) return bad(planProblem)
      const profile = fakeDb.profiles.find((x) => x.id === me.user_id)
      const signedAt = now()
      for (const o of fakeDb.odontogram_entries.filter((x) => planIds.includes(String(x.id))))
        Object.assign(o, { status: 'done', evolution_note_id: note.id, done_at: signedAt, done_member: me.id })
      Object.assign(note, { status: 'signed', signed_at: signedAt, signer_name: label(me.id), signer_license: profile?.professional_license ?? null, content_sha256: 'ab'.repeat(32) })
    } else if (fn === 'discard_evolution_note') {
      if (note.author_member !== me.id || note.status !== 'draft') return bad('42501')
      if (!String(args.p_reason ?? '').trim()) return bad('22023')
      Object.assign(note, { status: 'voided', void_reason: String(args.p_reason).trim() })
    } else {
      const body = String(args.p_body ?? '').trim()
      if (note.status !== 'signed' || !body || body.length > 2000) return bad('22023')
      fakeDb.evolution_note_addenda.push({ id: `ad-${fakeDb.evolution_note_addenda.length + 1}`, note_id: note.id, body, author_member: me.id, created_at: now() })
    }
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
    return Promise.resolve({ data: fn === 'discard_evolution_note' ? null : { id: note.id }, error: null })
  }
  // ── Exploración y diagnóstico (0031): mismas reglas que la base ──
  if (fn === 'clinical_exam' || fn === 'clinical_exam_version' || fn === 'save_clinical_exam') {
    const bad = (code: string) => Promise.resolve({ data: null, error: { code, message: code } })
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!pt) return bad('P0002')
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!me) return bad('P0002')
    const canEdit = ['owner', 'doctor', 'doctor_collab', 'doctor_intern'].includes(String(me.role))
    const canSee = canEdit || me.role === 'admin'
    const label = (id: unknown) => {
      const m = fakeDb.memberships.find((x) => x.id === id)
      return m ? memberLabel(m) || 'Sin nombre' : null
    }
    const versions = fakeDb.clinical_exam_versions.filter((v) => v.patient_id === pt.id).sort((a, b) => Number(b.version) - Number(a.version))
    const docsOf = (content: Row | undefined) => {
      const ids = new Set(((content?.estudios as Row[] | undefined) ?? []).map((e) => e.document_id).filter(Boolean))
      return fakeDb.patient_documents.filter((d) => d.patient_id === pt.id && ids.has(d.id)).map((d) => ({ id: d.id, name: d.name, kind: d.kind, archived_at: d.archived_at ?? null }))
    }
    if (fn === 'save_clinical_exam') {
      if (!canEdit) return bad('42501')
      const content = args.p_content as Row
      if (!content || typeof content !== 'object' || Array.isArray(content)) return bad('22023')
      const allowed = ['vitales', 'extraoral', 'intraoral', 'estudios', 'diagnosticos', 'pronostico']
      if (Object.keys(content).some((k) => !allowed.includes(k)) || examProblem(content as ExamContent)) return bad('22023')
      const studies = (content.estudios as Row[] | undefined) ?? []
      if (studies.some((e) => e.document_id && !fakeDb.patient_documents.some((d) => d.id === e.document_id && d.patient_id === pt.id))) return bad('P0002')
      const row = { id: `cev-${fakeDb.clinical_exam_versions.length + 1}`, tenant_id: pt.tenant_id, patient_id: pt.id, version: (versions[0]?.version as number ?? 0) + 1,
        content: structuredClone(content), captured_member: me.id, created_at: `2026-12-08T16:${String(fakeDb.clinical_exam_versions.length % 60).padStart(2, '0')}:00Z` }
      fakeDb.clinical_exam_versions.push(row)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: { id: row.id, version: row.version }, error: null })
    }
    if (!canSee) return bad('42501')
    if (fn === 'clinical_exam_version') {
      const v = versions.find((x) => Number(x.version) === Number(args.p_version))
      if (!v) return bad('P0002')
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
      return Promise.resolve({ data: structuredClone({ version: v.version, content: v.content, captured_at: v.created_at, captured_by: label(v.captured_member), documents: docsOf(v.content as Row) }), error: null })
    }
    const cur = versions[0]
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
    return Promise.resolve({
      data: structuredClone({
        version: cur?.version ?? null, content: cur?.content ?? {}, captured_at: cur?.created_at ?? null, captured_by: cur ? label(cur.captured_member) : null,
        can_edit: canEdit, documents: docsOf(cur?.content as Row | undefined),
        history: versions.slice(0, 200).map((v) => ({ version: v.version, created_at: v.created_at, captured_by: label(v.captured_member) })),
      }),
      error: null,
    })
  }
  // ── Historia clínica (0026 y 0027): mismas reglas que la base ──
  if (fn === 'set_patient_identity' || fn === 'save_clinical_history' || fn === 'validate_clinical_history' || fn === 'clinical_history' || fn === 'patient_alerts' || fn === 'clinical_history_version') {
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!pt) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'Paciente no encontrado' } })
    const me = fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    const canValidate = ['owner', 'doctor', 'doctor_collab'].includes(String(me?.role))
    const versions = fakeDb.clinical_history_versions.filter((v) => v.patient_id === pt.id).sort((a, b) => Number(a.version) - Number(b.version))
    const cur = versions.at(-1)
    const label = (id: unknown) => {
      const m = fakeDb.memberships.find((x) => x.id === id)
      return m ? memberLabel(m) || 'Sin nombre' : null
    }
    const save = (content: Row, validate: boolean) => {
      const row = { id: `chv-${fakeDb.clinical_history_versions.length + 1}`, tenant_id: pt.tenant_id, patient_id: pt.id, version: versions.length + 1, content,
        captured_member: me?.id ?? null, validated_member: validate ? (me?.id ?? null) : null, created_at: '2026-11-30T12:00:00Z', validated_at: validate ? '2026-11-30T12:00:00Z' : null }
      fakeDb.clinical_history_versions.push(row)
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_update' })
      return Promise.resolve({ data: { id: row.id, version: row.version, validated: validate }, error: null })
    }
    const incomplete = (content: Row) => missingForValidation(content as HistoryContent, pt as unknown as IdentityForCheck).length > 0
    if (fn === 'set_patient_identity') {
      const map: Record<string, string> = { p_sex: 'sex', p_curp: 'curp', p_address: 'address', p_occupation: 'occupation', p_marital_status: 'marital_status', p_emergency_name: 'emergency_name',
        p_emergency_phone: 'emergency_phone', p_guardian_name: 'guardian_name', p_guardian_relationship: 'guardian_relationship', p_guardian_phone: 'guardian_phone' }
      const next: Row = { ...pt }
      for (const [k, col] of Object.entries(map)) if (k in args && args[k] != null) next[col] = args[k] === '' ? null : args[k]
      const age = next.birth_date ? (Date.now() - Date.parse(String(next.birth_date))) / (365.25 * 86400000) : 99
      if (age < 18 && (!next.guardian_name || !next.guardian_relationship || !next.guardian_phone)) return Promise.resolve({ data: null, error: { code: '22023', message: 'tutor' } })
      Object.assign(pt, next)
      return Promise.resolve({ data: pt, error: null })
    }
    if (fn === 'save_clinical_history') {
      const content = args.p_content as Row
      if (!content || typeof content !== 'object' || Array.isArray(content)) return Promise.resolve({ data: null, error: { code: '22023', message: 'contenido' } })
      if (args.p_validate) {
        if (!canValidate) return Promise.resolve({ data: null, error: { code: '42501', message: 'valida' } })
        if (incomplete(content)) return Promise.resolve({ data: null, error: { code: '22023', message: 'falta' } })
      }
      return save(content, Boolean(args.p_validate))
    }
    if (fn === 'validate_clinical_history') {
      if (!canValidate) return Promise.resolve({ data: null, error: { code: '42501', message: 'valida' } })
      if (!cur) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'sin historia' } })
      if (cur.validated_at || incomplete(cur.content as Row)) return Promise.resolve({ data: null, error: { code: '22023', message: 'no' } })
      return save(cur.content as Row, true)
    }
    if (fn === 'clinical_history_version') {
      const v = versions.find((x) => Number(x.version) === Number(args.p_version))
      if (!v) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'Versión no encontrada' } })
      fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
      return Promise.resolve({ data: structuredClone({ version: v.version, content: v.content, captured_at: v.created_at, captured_by: label(v.captured_member),
        validated_at: v.validated_at ?? null, validated_by: label(v.validated_member), alerts: alertsFrom(v.content as HistoryContent) }), error: null })
    }
    const alerts = alertsFrom((cur?.content ?? {}) as HistoryContent)
    if (fn === 'patient_alerts') {
      if (alerts.length > 0) fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'alerts_view' })
      return Promise.resolve({ data: { recorded_at: cur?.created_at ?? null, validated: Boolean(cur?.validated_at), alerts }, error: null })
    }
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'history_view' })
    return Promise.resolve({
      data: structuredClone({ version: cur?.version ?? null, versions: versions.length, content: cur?.content ?? {}, captured_at: cur?.created_at ?? null, captured_by: label(cur?.captured_member),
        validated_at: cur?.validated_at ?? null, validated_by: label(cur?.validated_member), can_validate: canValidate, alerts,
        history: [...versions].reverse().slice(0, 200).map((v) => ({ version: v.version, created_at: v.created_at, captured_by: label(v.captured_member),
          validated_by: label(v.validated_member), validated_at: v.validated_at ?? null })) }),
      error: null,
    })
  }
  // E5-B · historial de seguimientos (0049): lo más reciente primero, hasta 50.
  if (fn === 'list_quote_followups') {
    const q = fakeDb.quotes.find((x) => x.id === args.p_quote)
    if (!q) return err('P0002')
    const rows = fakeDb.quote_followups.filter((f) => f.quote_id === q.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 50)
    return Promise.resolve({ data: structuredClone(rows.map(({ id, note, created_at, by }) => ({ id, note, created_at, by }))), error: null })
  }
  // E5 · Tablero del dueño (0048): mismos roles, periodos y reglas que la base.
  if (fn === 'owner_dashboard') {
    const me = fakeDb.memberships.find((m) => m.tenant_id === args.p_tenant && m.user_id === current?.user.id && m.status === 'active')
    const role = String(me?.role ?? '')
    if (!['owner', 'admin', 'reception'].includes(role)) return err('42501')
    const period = args.p_period === undefined ? 'month' : args.p_period
    if (period !== 'week' && period !== 'month' && period !== 'year') return err('22023')
    const money = role !== 'reception'
    const tenant = args.p_tenant
    const day = (iso: unknown) => zonedParts(new Date(String(iso)), DEFAULT_TZ).date
    const today = todayIn(DEFAULT_TZ)
    const from = period === 'week' ? weekStart(today) : period === 'month' ? `${today.slice(0, 8)}01` : `${today.slice(0, 4)}-01-01`
    const back = (d: string) => (period === 'week' ? addDays(d, -7) : addMonths(d, period === 'month' ? -1 : -12))
    const [prevFrom, prevTo] = [back(from), back(today)]
    const within = (iso: unknown, a: string, b: string) => iso != null && day(iso) >= a && day(iso) <= b
    const now = Date.now()
    const quotes = fakeDb.quotes.filter((q) => q.tenant_id === tenant)
    const sum = (rows: Row[], k = 'total') => rows.reduce((t, r) => t + Number(r[k]), 0)
    const pays = fakeDb.payments.filter((x) => x.tenant_id === tenant && !x.voided_at)
    const fu = quotes
      .filter((q) => ['presentado', 'en_duda'].includes(String(q.status)))
      .map((q) => ({ q, ref: new Date(String(q.last_followup_at ?? q.sent_at ?? q.status_changed_at ?? q.created_at)).getTime() }))
      .filter(({ q, ref }) => ref <= now - 3 * 86_400_000 && !fakeDb.tasks.some((t) => t.quote_id === q.id && t.status === 'pendiente' && String(t.due_date) >= today))
      .map(({ q, ref }) => {
        const pt = fakeDb.patients.find((x) => x.id === q.patient_id)
        return { quote_id: q.id, folio: q.folio, title: q.title, patient_id: q.patient_id, patient: pt?.full_name, doctor: labelOf(q.doctor_id), days: Math.floor((now - ref) / 86_400_000), total: Number(q.total) }
      })
      .sort((a, b) => b.total - a.total || b.days - a.days || Number(a.folio) - Number(b.folio))
    const fq = quotes.filter((q) => q.status !== 'borrador' && within(q.sent_at ?? q.created_at, from, today))
    const ap = fakeDb.appointments.filter((a) => a.tenant_id === tenant && a.status !== 'cancelada' && new Date(String(a.starts_at)).getTime() <= now && within(a.starts_at, from, today))
    const owed = quotes.filter((q) => ['aceptado', 'en_tratamiento', 'terminado'].includes(String(q.status))).map((q) => ({ p: q.patient_id, b: Number(q.total) - quotePaid(q.id) })).filter((x) => x.b > 0)
    const docs = new Map<unknown, number>()
    for (const a of liveAllocations().filter((x) => x.tenant_id === tenant && within(x.applied_at, from, today))) docs.set(a.doctor_id ?? null, (docs.get(a.doctor_id ?? null) ?? 0) + Number(a.amount))
    const st = (r: Row[], ...ss: string[]) => r.filter((q) => ss.includes(String(q.status)))
    return Promise.resolve({
      data: structuredClone({
        period, from, to: today, prev_from: prevFrom, prev_to: prevTo, sees_money: money,
        collected: money ? { amount: sum(pays.filter((x) => within(x.paid_at, from, today)), 'amount'), prev_amount: sum(pays.filter((x) => within(x.paid_at, prevFrom, prevTo)), 'amount') } : null,
        open: money ? { count: st(quotes, 'presentado', 'en_duda').length, amount: sum(st(quotes, 'presentado', 'en_duda')) } : null,
        no_shows: { count: ap.filter((a) => a.status === 'no_asistio').length, of: ap.length },
        receivable: money ? { amount: owed.reduce((t, x) => t + x.b, 0), patients: new Set(owed.map((x) => x.p)).size } : null,
        funnel: money
          ? { presented: fq.length, presented_amount: sum(fq), in_doubt: st(fq, 'en_duda').length, in_doubt_amount: sum(st(fq, 'en_duda')),
              accepted: st(fq, 'aceptado', 'en_tratamiento', 'terminado').length, accepted_amount: sum(st(fq, 'aceptado', 'en_tratamiento', 'terminado')),
              in_treatment: st(fq, 'en_tratamiento').length, in_treatment_amount: sum(st(fq, 'en_tratamiento')) }
          : null,
        // 0049: filas de tarjetas (hasta 4, lo más reciente primero).
        stages: money
          ? Object.fromEntries(([['presented', ['presentado']], ['in_doubt', ['en_duda']], ['accepted', ['aceptado', 'en_tratamiento', 'terminado']]] as const).map(([k, ss]) => {
              const rows = fq.filter((q) => (ss as readonly string[]).includes(String(q.status)))
                .map((q) => ({ quote_id: q.id, folio: q.folio, title: q.title, patient: fakeDb.patients.find((x) => x.id === q.patient_id)?.full_name, status: q.status, total: Number(q.total),
                  days: Math.floor((now - new Date(String(q.sent_at ?? q.created_at)).getTime()) / 86_400_000) }))
                .sort((a, b) => a.days - b.days || Number(b.folio) - Number(a.folio))
              return [k, { count: rows.length, items: rows.slice(0, 4) }]
            }))
          : null,
        followup: { count: fu.length, amount: money ? fu.reduce((t, x) => t + x.total, 0) : null, items: fu.slice(0, 5).map((x) => ({ ...x, total: money ? x.total : null })) },
        doctors: money ? [...docs].map(([id, amount]) => ({ doctor_id: id, name: id ? labelOf(id) : null, amount })).sort((a, b) => b.amount - a.amount).slice(0, 10) : null,
      }),
      error: null,
    })
  }
  // E4-A · Actividad (0046): mismas reglas de lectura y el mismo límite de 1 a 200.
  if (fn === 'patient_activity') {
    const limit = args.p_limit === undefined ? 15 : Number(args.p_limit)
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) return err('22023')
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    const me = pt && fakeDb.memberships.find((m) => m.tenant_id === pt.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!pt || !me) return err('P0002')
    const role = String(me.role)
    const mgmt = MGMT.includes(role)
    if (!mgmt && pt.primary_doctor_id !== me.id) return err('P0002')
    const money = role !== 'doctor_intern'
    const tenant = fakeDb.tenants.find((t) => t.id === pt.tenant_id)
    const byUser = (u: unknown) => {
      const m = fakeDb.memberships.find((x) => x.tenant_id === pt.tenant_id && x.user_id === u)
      return m ? labelOf(m.id) : null
    }
    const ev: Row[] = [{ kind: 'patient_created', at: pt.created_at, ref: pt.id, source: pt.source, by: byUser(pt.created_by) }]
    if (mgmt) for (const l of fakeDb.leads.filter((x) => x.converted_patient_id === pt.id)) ev.push({ kind: 'lead_created', at: l.created_at, ref: l.id, source: l.source })
    for (const a of fakeDb.appointments.filter((x) => x.patient_id === pt.id && (mgmt || x.doctor_id === me.id))) {
      const base = { ref: a.id, appointment_kind: a.kind, starts_at: a.starts_at, treatment: fakeDb.treatments.find((t) => t.id === a.treatment_id)?.name ?? null, doctor: labelOf(a.doctor_id) }
      ev.push({ kind: 'appointment_created', at: a.created_at ?? a.starts_at, ...base })
      if (['llego', 'no_asistio'].includes(String(a.status)) && String(a.starts_at) <= new Date().toISOString()) ev.push({ kind: `appointment_${a.status}`, at: a.starts_at, ...base })
      if (a.status === 'cancelada') ev.push({ kind: 'appointment_cancelada', at: a.updated_at ?? a.starts_at, ...base })
    }
    if (money) {
      for (const q of fakeDb.quotes.filter((x) => x.patient_id === pt.id)) {
        const base = { ref: q.id, folio: q.folio, title: q.title, total: q.total }
        ev.push({ kind: 'quote_created', at: q.created_at, ...base })
        if (q.sent_at) ev.push({ kind: 'quote_sent', at: q.sent_at, ...base })
        if (['aceptado', 'en_tratamiento', 'terminado', 'perdido'].includes(String(q.status)) && q.status_changed_at) ev.push({ kind: `quote_${q.status}`, at: q.status_changed_at, ...base })
      }
      for (const pay of fakeDb.payments.filter((x) => x.patient_id === pt.id)) {
        const base = { ref: pay.id, folio: pay.folio, amount: pay.amount, method: pay.method }
        ev.push({ kind: 'payment', at: pay.paid_at, ...base, by: byUser(pay.registered_by) })
        if (pay.voided_at) ev.push({ kind: 'payment_voided', at: pay.voided_at, ...base, by: byUser(pay.voided_by) })
      }
    }
    for (const d of fakeDb.patient_documents.filter((x) => x.patient_id === pt.id)) ev.push({ kind: 'document', at: d.created_at, ref: d.id, document_kind: d.kind, name: d.name, by: byUser(d.uploaded_by) })
    for (const n of fakeDb.patient_notes.filter((x) => x.patient_id === pt.id)) ev.push({ kind: 'note', at: n.created_at, ref: n.id, by: n.author_name ?? null })
    if (canSeeNotes(role, tenant as NotesAccess | undefined)) {
      for (const n of fakeDb.evolution_notes.filter((x) => x.patient_id === pt.id && x.status === 'signed')) ev.push({ kind: 'evolution_signed', at: n.signed_at, ref: n.id, by: titledName(n.author_member, (n.signer_name as string | null) ?? null) })
    }
    for (const t of fakeDb.tasks.filter((x) => x.patient_id === pt.id && x.status === 'hecha' && x.done_at && taskVisible(x))) ev.push({ kind: 'task_done', at: t.done_at, ref: t.id, title: t.title, by: byUser(t.done_by) })
    const sorted = ev
      .filter((e) => e.at)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)) || String(a.kind).localeCompare(String(b.kind)) || String(a.ref).localeCompare(String(b.ref)))
    return Promise.resolve({ data: { items: structuredClone(sorted.slice(0, limit)), has_more: sorted.length > limit }, error: null })
  }
  if (fn === 'open_patient') {
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (!pt) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'no' } })
    fakeDb.patient_access_log.push({ patient_id: pt.id, action: 'view' })
    const { consent, ...patient } = pt as Row & { consent?: Row }
    const notes = fakeDb.patient_notes.filter((n) => n.patient_id === pt.id).reverse()
    return Promise.resolve({ data: structuredClone({ patient, consent: consent ?? null, notes }), error: null })
  }
  if (fn === 'add_patient_note') {
    fakeDb.patient_notes.push({ id: `n-${fakeDb.patient_notes.length + 1}`, patient_id: args.p_patient, body: args.p_body, author_id: current?.user.id, author_name: 'Dueña Prueba', created_at: '2026-11-16T11:00:00Z' })
    return Promise.resolve({ data: {}, error: null })
  }
  if (fn === 'update_patient') {
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (pt) {
      const map = { p_full_name: 'full_name', p_birth_date: 'birth_date', p_phone_e164: 'phone_e164', p_email: 'email', p_source: 'source', p_primary_doctor: 'primary_doctor_id' } as const
      for (const [a, c] of Object.entries(map)) if (typeof args[a] === 'string') pt[c] = args[a] || null
    }
    return Promise.resolve({ data: pt ?? null, error: null })
  }
  if (fn === 'set_patient_archived') {
    const pt = fakeDb.patients.find((x) => x.id === args.p_patient)
    if (pt) pt.archived_at = args.p_archived ? '2026-11-16T12:00:00Z' : null
    return Promise.resolve({ data: pt ?? null, error: null })
  }
  if (fn === 'set_branch_hours') {
    // Fila nueva (como el servidor: cada lectura trae objetos nuevos).
    const i = fakeDb.branches.findIndex((x) => x.id === args.p_branch)
    if (i >= 0) fakeDb.branches[i] = { ...fakeDb.branches[i]!, opening_hours: args.p_hours }
    return Promise.resolve({ data: fakeDb.branches[i] ?? null, error: null })
  }
  if (fn === 'update_my_profile') {
    const p = fakeDb.profiles.find((x) => x.id === current?.user.id)
    if (p) {
      if (typeof args.p_full_name === 'string') p.full_name = args.p_full_name
      if (typeof args.p_phone_e164 === 'string') p.phone_e164 = args.p_phone_e164 || null
      if (typeof args.p_title === 'string') {
        // Igual que el servidor: solo «Dr.», «Dra.» o sin título.
        if (!['', 'Dr.', 'Dra.'].includes(args.p_title.trim())) return Promise.resolve({ data: null, error: { code: '22023', message: 'Título inválido' } })
        p.title = args.p_title.trim()
      }
      if (typeof args.p_license === 'string') {
        // Igual que el servidor: de 4 a 10 dígitos; '' la quita.
        const lic = args.p_license.trim()
        if (lic && !/^\d{4,10}$/.test(lic)) return Promise.resolve({ data: null, error: { code: '22023', message: 'Cédula inválida' } })
        p.professional_license = lic || null
      }
    }
    return Promise.resolve({ data: p ?? null, error: null })
  }
  if (fn === 'create_chair') {
    const b = fakeDb.branches.find((x) => x.id === args.p_branch)
    const dup = fakeDb.chairs.some((c) => c.branch_id === args.p_branch && String(c.name).toLowerCase() === String(args.p_name).trim().toLowerCase())
    if (dup) return Promise.resolve({ data: null, error: { code: '23505', message: 'dup' } })
    if (fakeDb.chairs.filter((c) => c.branch_id === args.p_branch && c.is_active !== false).length >= 15) return err('DL001', 'Llegaste al máximo de 15 sillones en esta sucursal.')
    const row = { id: `chair-${fakeDb.chairs.length + 1}`, tenant_id: b?.tenant_id, branch_id: args.p_branch, name: String(args.p_name).trim(), is_active: true, created_at: `2026-11-16T00:00:0${fakeDb.chairs.length}Z` }
    fakeDb.chairs.push(row)
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'update_chair') {
    const c = fakeDb.chairs.find((x) => x.id === args.p_chair)
    if (c && typeof args.p_is_active === 'boolean') c.is_active = args.p_is_active
    return Promise.resolve({ data: c ?? null, error: null })
  }
  if (fn === 'create_branch') {
    const full = planRoom(args.p_tenant, 'branches')
    if (full) return full
    const row = { id: `branch-${fakeDb.branches.length + 1}`, tenant_id: args.p_tenant, name: args.p_name, address: args.p_address ?? '', is_active: true, created_at: '2026-11-16T01:00:00Z' }
    fakeDb.branches.push(row)
    return Promise.resolve({ data: row, error: null })
  }
  if (fn === 'update_branch') {
    const b = fakeDb.branches.find((x) => x.id === args.p_branch)
    if (b) {
      if (typeof args.p_name === 'string') b.name = args.p_name
      if (typeof args.p_address === 'string') b.address = args.p_address
    }
    return Promise.resolve({ data: b ?? null, error: null })
  }
  if (fn === 'save_treatments') {
    const items = args.p_items as Row[]
    for (const it of items) {
      if (it.id) {
        const t = fakeDb.treatments.find((x) => x.id === it.id)
        if (t) Object.assign(t, it)
      } else {
        fakeDb.treatments.push({ ...it, id: `t-${fakeDb.treatments.length + 1}`, tenant_id: args.p_tenant })
      }
    }
    return Promise.resolve({ data: items.length, error: null })
  }
  if (fn === 'set_onboarding_task') {
    const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
    if (t) {
      const state = (t.onboarding_state ?? {}) as { tasks?: Record<string, boolean> }
      t.onboarding_state = { ...state, tasks: { ...(state.tasks ?? {}), [String(args.p_task)]: Boolean(args.p_done) } }
    }
    return Promise.resolve({ data: t?.onboarding_state ?? null, error: null })
  }
  if (fn === 'revoke_invitation') {
    const inv = fakeDb.invitations.find((i) => i.id === args.p_invitation)
    if (inv) inv.status = 'revoked'
    return Promise.resolve({ data: inv ?? null, error: null })
  }
  if (fn === 'set_doctor_schedule') {
    // Igual que el servidor: la gerencia o el propio doctor; hasta dos turnos por día.
    const target = fakeDb.memberships.find((x) => x.id === args.p_membership)
    const mine = target && fakeDb.memberships.find((m) => m.tenant_id === target.tenant_id && m.user_id === current?.user.id && m.status === 'active')
    if (!target || !mine) return err('P0002')
    if (!['owner', 'admin'].includes(String(mine.role)) && mine.id !== target.id) return err('42501')
    const hours = args.p_hours as Record<string, [string, string][]> | null
    if (hours && Object.values(hours).some((r) => r.length > 2)) return err('22023')
    const i = fakeDb.doctor_settings.findIndex((d) => d.membership_id === target.id)
    if (i >= 0) fakeDb.doctor_settings[i]!.schedule = hours
    else fakeDb.doctor_settings.push({ membership_id: target.id, tenant_id: target.tenant_id, specialty: '', calendar_color: null, phone_e164: null, schedule: hours })
    return Promise.resolve({ data: fakeDb.doctor_settings.find((d) => d.membership_id === target.id) ?? null, error: null })
  }
  if (fn === 'create_doctor' || fn === 'update_doctor_profile') {
    const target = fn === 'update_doctor_profile' ? fakeDb.memberships.find((x) => x.id === args.p_membership && x.status === 'active') : null
    const tenant = fn === 'create_doctor' ? args.p_tenant : target?.tenant_id
    const mine = fakeDb.memberships.find((m) => m.tenant_id === tenant && m.user_id === current?.user.id && m.status === 'active')
    if (fn === 'update_doctor_profile' && (!target || !mine)) return err('P0002')
    if (!mine || (mine.role !== 'owner' && mine.role !== 'admin')) return err('42501')
    const name = String(args.p_name ?? '').trim()
    const offline = fn === 'create_doctor' || target?.user_id == null
    if (fn === 'create_doctor' && !['doctor', 'doctor_collab', 'doctor_intern'].includes(String(args.p_role ?? 'doctor'))) return err('22023')
    if (name.length > 120 || (name.length < 2 && (offline || name !== ''))) return err('22023')
    if (badDoctorFields(args)) return err('22023')
    if (!target) {
      const full = planRoom(tenant, args.p_role === 'doctor_intern' ? 'interns' : 'doctors')
      if (full) return full
    }
    const m: Row = target ?? { id: `m-doc-${fakeDb.memberships.length + 1}`, tenant_id: tenant, user_id: null, role: args.p_role ?? 'doctor', status: 'active', created_at: '2026-11-23T12:00:00Z' }
    m.display_name = name
    if (!target) fakeDb.memberships.push(m)
    upsertDoctorSettings(m, args)
    return Promise.resolve({ data: structuredClone(m), error: null })
  }
  if (fn === 'update_member_role' || fn === 'revoke_member') {
    const m = fakeDb.memberships.find((x) => x.id === args.p_membership)
    if (m && fn === 'update_member_role' && m.user_id == null && !['doctor', 'doctor_collab', 'doctor_intern'].includes(String(args.p_role))) return err('22023')
    if (m && fn === 'update_member_role') {
      const before = m.status === 'revoked' ? [] : memberCats(m.role, m.attends)
      for (const cat of memberCats(args.p_role, m.attends)) {
        const full = before.includes(cat) ? null : planRoom(m.tenant_id, cat, m.id)
        if (full) return full
      }
      m.role = args.p_role
    }
    if (m && fn === 'revoke_member') m.status = 'revoked'
    return Promise.resolve({ data: m ?? null, error: null })
  }
  if (fn === 'update_tenant_identity') {
    const t = fakeDb.tenants.find((x) => x.id === args.p_tenant)
    if (t && typeof args.p_logo_path === 'string') t.logo_path = args.p_logo_path || null
    if (t) {
      for (const [arg, col] of [['p_display_name', 'display_name'], ['p_owner_display_name', 'owner_display_name'], ['p_owner_title', 'owner_title'], ['p_brand_color', 'brand_color'], ['p_city', 'city']] as const) {
        if (typeof args[arg] === 'string') t[col] = args[arg]
      }
      if (typeof args.p_whatsapp_e164 === 'string') t.whatsapp_e164 = args.p_whatsapp_e164 || null
    }
    return Promise.resolve({ data: t ?? null, error: null })
  }
  if (fn === 'create_tenant') {
    const referred = String(args.p_referred_by ?? '').trim()
    if (referred.length > 120) return Promise.resolve({ data: null, error: { code: '22023', message: 'Dato inválido' } })
    const tenant = fakeTenant({
      id: '10000000-0000-4000-8000-0000000000ff',
      display_name: args.p_display_name,
      kind: args.p_kind,
      slug: args.p_slug,
      owner_display_name: args.p_owner_display_name,
      owner_title: args.p_owner_title,
      brand_color: args.p_brand_color,
      whatsapp_e164: args.p_whatsapp_e164 || null,
      city: args.p_city,
    })
    seedClinic(tenant)
    if (referred) fakePlatform.referrals[String(tenant.id)] = referred
    return Promise.resolve({ data: tenant, error: null })
  }
  return Promise.resolve({ data: null, error: null })
}

/** Cambia la sesión y avisa a los suscriptores, como haría supabase-js. */
export function emitAuth(event: AuthChangeEvent, session: Session | null) {
  current = session
  for (const l of listeners) l(event, session)
}

/** Sesión inicial (la que devuelve getSession al montar la app). */
export function setInitialSession(session: Session | null) {
  current = session
}

export function resetFakeSupabase() {
  fakePush.key = null
  fakePush.devices = []
  current = null
  listeners.clear()
  for (const group of [fakeSupabase.auth, fakeSupabase]) {
    for (const fn of Object.values(group)) if (vi.isMockFunction(fn)) fn.mockClear()
  }
  fakeSupabase.auth.signInWithPassword.mockReset()
  fakeSupabase.auth.signUp.mockReset()
  fakeSupabase.auth.updateUser.mockReset()
  fakeSupabase.auth.updateUser.mockImplementation(() => Promise.resolve({ data: {}, error: null }))
  fakeSupabase.auth.verifyOtp.mockReset()
  fakeSupabase.auth.setSession.mockReset()
  for (const k of Object.keys(fakeDb) as (keyof Db)[]) fakeDb[k] = []
  fakeStorage.length = 0
  fakePlatform.admin = false
  fakePlatform.spaceOver = false
  fakePlatform.spaceCheckedOn = ''
  fakePlatform.adminIds = []
  fakePlatform.referrals = {}
  for (const k of Object.keys(rpcOverrides)) delete rpcOverrides[k]
  for (const k of Object.keys(functionOverrides)) delete functionOverrides[k]
}
