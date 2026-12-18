import { createContext, useContext } from 'react'
import type { AdminMenuKey, ClinicMenuKey, MenuCounts } from '@/lib/menuNotices'
import type { NotificationItem, NotificationPage } from '@/lib/notifications'
import type { PlatformNotice, PlatformNoticePage } from '@/lib/platformNotices'

export type Notices = {
  /** Avisos de la clínica de la persona. */
  clinic: { data: NotificationPage | null; open: (n: NotificationItem) => void }
  /** Avisos de dentro - Admin (solo superadmin; para los demás queda vacío). */
  platform: { data: PlatformNoticePage | null; open: (n: PlatformNotice) => void }
  /** Sin abrir por página del menú. */
  menu: MenuCounts<ClinicMenuKey>
  adminMenu: MenuCounts<AdminMenuKey>
}

const nothing = () => undefined
export const NoticesContext = createContext<Notices>({
  clinic: { data: null, open: nothing },
  platform: { data: null, open: nothing },
  menu: {},
  adminMenu: {},
})

export const useNotices = () => useContext(NoticesContext)
