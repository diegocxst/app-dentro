import type { ProfileView } from '../../supabase/functions/_shared/profilePage.ts'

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
  doctors: ProfileDoctor[]
  treatments: ProfileTreatment[]
  /** La página como está guardada; nombre, sucursales y color salen de aquí. */
  view: ProfileView
}

export type ProfileDraft = { about: string; showPrices: boolean; showWhatsapp: boolean; doctors: string[]; treatments: string[] }

export const draftOf = (s: ProfileSettings): ProfileDraft => ({
  about: s.about,
  showPrices: s.show_prices,
  showWhatsapp: s.show_whatsapp,
  doctors: s.doctors.filter((d) => d.selected).map((d) => d.id),
  treatments: s.treatments.filter((t) => t.selected).map((t) => t.id),
})

export function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
  const key = (d: ProfileDraft) => JSON.stringify([d.about.trim(), d.showPrices, d.showWhatsapp, [...d.doctors].sort(), [...d.treatments].sort()])
  return key(a) === key(b)
}

/** Cómo quedaría la página con lo que hay en pantalla, aún sin guardar. */
export function previewView(s: ProfileSettings, d: ProfileDraft, whatsapp: string | null): ProfileView {
  return {
    ...s.view,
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
    !s.view.branches.some((b) => b.address.trim()) && { text: 'La dirección de tu sucursal', to: '/configuracion/sucursales', cta: 'Agregarla' },
    d.showWhatsapp && !whatsapp && { text: 'El WhatsApp de tu clínica', to: '/configuracion/identidad', cta: 'Agregarlo' },
  ]
  return gaps.filter((g): g is ProfileGap => g !== false)
}
