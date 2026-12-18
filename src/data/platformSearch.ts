import { platformAnnouncements } from '@/data/announcements'
import { fetchPlatformTenants, type PlatformTenant } from '@/data/platform'
import { platformTickets } from '@/data/support'
import { listVisitorChats } from '@/data/visitorChats'
import type { PlatformAnnouncement } from '@/lib/announcements'
import { announcementMatches, visitorMatches } from '@/lib/search'
import type { TicketSummary } from '@/lib/support'
import type { VisitorChatPage } from '@/lib/visitorChat'

type Found<T> = { items: T[]; more: boolean }
export type PlatformSearchResults = {
  tenants: Found<PlatformTenant>
  tickets: Found<TicketSummary>
  visitors: Found<VisitorChatPage['items'][number]>
  announcements: Found<PlatformAnnouncement>
}

/** Busca en todo dentro - Admin con las mismas consultas de cada página (solo superadmin). */
export async function searchPlatform(text: string): Promise<PlatformSearchResults> {
  const [tenants, tickets, visitors, active, past] = await Promise.all([
    fetchPlatformTenants({ search: text, filter: 'all', page: 0 }),
    platformTickets({ search: text }),
    listVisitorChats({ search: text }),
    // Los anuncios no tienen búsqueda en la base: se filtran los 100 más recientes de cada grupo.
    platformAnnouncements({ scope: 'active', perPage: 100 }),
    platformAnnouncements({ scope: 'past', perPage: 100 }),
  ])
  return {
    tenants: { items: tenants.rows, more: tenants.total > tenants.rows.length },
    tickets: { items: tickets.items, more: tickets.total > tickets.items.length },
    visitors: { items: visitors.items.filter((v) => visitorMatches(v, text)), more: visitors.total > visitors.items.length },
    announcements: { items: [...active.items, ...past.items].filter((a) => announcementMatches(a, text)), more: false },
  }
}
