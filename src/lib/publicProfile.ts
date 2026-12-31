import { SOCIAL_NETWORKS, type ProfileView, type SocialNetwork } from '../../supabase/functions/_shared/profilePage.ts'

export { SOCIAL_NETWORKS, type SocialNetwork }

/** Reglas puras del perfil público (E6-A · M13). La página la arma `_shared/profilePage.ts`. */

export const ABOUT_MAX = 600

export type ProfileDoctor = { id: string; name: string; specialty: string; license: string | null; selected: boolean }
export type ProfileTreatment = { id: string; name: string; category: string; price: number; selected: boolean }

/** Lo que devuelve `get_public_profile`. */
export type ProfileSettings = {
  slug: string
  is_published: boolean
  about: string
  show_prices: boolean
  show_whatsapp: boolean
  social: SocialLinks
  /** Sucursal elegida para el encabezado; `null` = la primera con dirección. */
  header_branch_id: string | null
  branches: { id: string; name: string; address: string }[]
  doctors: ProfileDoctor[]
  treatments: ProfileTreatment[]
  /** La página como está guardada; nombre, sucursales y color salen de aquí. */
  view: ProfileView
}

export type SocialLinks = Partial<Record<SocialNetwork, string>>
export type ProfileDraft = { about: string; showPrices: boolean; showWhatsapp: boolean; doctors: string[]; treatments: string[]; social: SocialLinks; headerBranch: string | null }

/** Las mismas reglas que `private.valid_social` (0063) y dónde vive el usuario de cada red. */
const NETWORK_RULES: Record<SocialNetwork, { host: RegExp; base?: string }> = {
  instagram: { host: /^(www\.)?instagram\.com$/, base: 'https://www.instagram.com/' },
  facebook: { host: /^([a-z-]+\.)?(facebook|fb)\.com$/, base: 'https://www.facebook.com/' },
  tiktok: { host: /^([a-z]+\.)?tiktok\.com$/, base: 'https://www.tiktok.com/@' },
  youtube: { host: /^(([a-z]+\.)?youtube\.com|youtu\.be)$/, base: 'https://www.youtube.com/@' },
  linkedin: { host: /^([a-z]+\.)?linkedin\.com$/, base: 'https://www.linkedin.com/company/' },
  x: { host: /^(www\.)?(x|twitter)\.com$/, base: 'https://x.com/' },
  sitio: { host: /^[^.]+(\.[^.]+)+$/ },
}

/** «@clinica», «instagram.com/clinica» o el enlace completo → enlace https. `null` = no es de esa red. */
export function socialUrl(network: SocialNetwork, input: string): string | null {
  const { host, base } = NETWORK_RULES[network]
  const text = input.trim()
  if (base && /^@?[\w.-]+$/.test(text) && (text.startsWith('@') || !/\.com$|\.be$/i.test(text))) return `${base}${text.replace(/^@/, '')}`
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.username || url.password || url.port || !host.test(url.hostname) || (base && url.pathname === '/')) return null
  url.protocol = 'https:'
  // Instagram y TikTok agregan quién compartió el enlace: no hace falta.
  if (network === 'instagram' || network === 'tiktok') url.search = ''
  return url.href.length <= 200 && /^https:\/\/[^\s<>"'\\]+$/.test(url.href) ? url.href : null
}

/** Lo que se guarda y las redes por corregir. */
export function readSocial(social: SocialLinks): { links: SocialLinks; wrong: SocialNetwork[] } {
  const links: SocialLinks = {}
  const wrong: SocialNetwork[] = []
  for (const n of Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]) {
    const text = social[n]?.trim()
    if (!text) continue
    const url = socialUrl(n, text)
    if (url) links[n] = url
    else wrong.push(n)
  }
  return { links, wrong }
}

export const draftOf = (s: ProfileSettings): ProfileDraft => ({
  about: s.about,
  showPrices: s.show_prices,
  showWhatsapp: s.show_whatsapp,
  doctors: s.doctors.filter((d) => d.selected).map((d) => d.id),
  treatments: s.treatments.filter((t) => t.selected).map((t) => t.id),
  social: s.social,
  headerBranch: s.branches.some((b) => b.id === s.header_branch_id) ? s.header_branch_id : null,
})

export function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
  const key = (d: ProfileDraft) => JSON.stringify([d.about.trim(), d.showPrices, d.showWhatsapp, [...d.doctors].sort(), [...d.treatments].sort(), d.headerBranch, (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).map((n) => d.social[n]?.trim() ?? '')])
  return key(a) === key(b)
}

/** Cómo quedaría la página con lo que hay en pantalla, aún sin guardar. */
export function previewView(s: ProfileSettings, d: ProfileDraft, whatsapp: string | null): ProfileView {
  const withAddress = s.branches.filter((b) => b.address.trim())
  const header = withAddress.find((b) => b.id === d.headerBranch) ?? withAddress[0]
  return {
    ...s.view,
    social: readSocial(d.social).links,
    header_branch: header ? { name: header.name, address: header.address.trim() } : null,
    slug: s.slug,
    about: d.about.trim(),
    whatsapp: d.showWhatsapp ? whatsapp : null,
    doctors: s.doctors.filter((x) => d.doctors.includes(x.id)).map(({ name, specialty, license }) => ({ name, specialty, license })),
    treatments: s.treatments
      .filter((x) => d.treatments.includes(x.id))
      .map(({ id, name, category, price }) => ({ id, name, category, price: d.showPrices && price > 0 ? price : null })),
  }
}

export type ProfileGap = { text: string; to?: string; cta?: string }

/** Lo que le falta a la página para salir completa (Diego, 2026-12-27). No impide publicarla. */
export function profileGaps(s: ProfileSettings, d: ProfileDraft, whatsapp: string | null, hasLogo: boolean): ProfileGap[] {
  const chosen = s.treatments.filter((t) => d.treatments.includes(t.id))
  const gaps: (ProfileGap | false)[] = [
    !hasLogo && { text: 'Tu logo', to: '/configuracion/identidad', cta: 'Subirlo' },
    !d.about.trim() && { text: 'La presentación de tu clínica' },
    chosen.length === 0 && { text: 'Los tratamientos que ofreces' },
    d.showPrices && chosen.some((t) => t.price <= 0) && { text: 'El precio de algunos tratamientos', to: '/configuracion/tratamientos', cta: 'Agregarlo' },
    !s.view.branches.some((b) => b.address.trim()) && { text: 'La dirección de tu sucursal: sin ella tu aviso de privacidad sale incompleto', to: '/configuracion/sucursales', cta: 'Agregarla' },
    Object.keys(readSocial(d.social).links).length === 0 && { text: 'Tus redes sociales' },
    d.showWhatsapp && !whatsapp && { text: 'El WhatsApp de tu clínica', to: '/configuracion/identidad', cta: 'Agregarlo' },
  ]
  return gaps.filter((g): g is ProfileGap => g !== false)
}
