import { useEffect, useMemo, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useRecentNotifications } from '@/hooks/useNotifications'
import { useRecentPlatformNotices } from '@/hooks/usePlatformNotices'
import { adminMenuCounts, clinicMenuCounts, isOnScreen } from '@/lib/menuNotices'
import { useWorkspace } from '@/workspace/workspace-context'
import { NoticesContext } from './notices-context'

/** Lo más que entrega el servidor por consulta; de sobra para contar por página. */
const LIMIT = 100

/**
 * Una sola consulta de avisos para la campana, los mensajes y el menú (antes cada campana pedía
 * los suyos). Se revisa al cambiar de pantalla, cada minuto y en cuanto se abre un aviso.
 */
export function NoticesProvider({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation()
  const { state } = useWorkspace()
  const isAdmin = state.status === 'ready' && state.isPlatformAdmin
  const { data: clinicData, open: openClinic } = useRecentNotifications(pathname, LIMIT, true)
  const { data: platformData, open: openPlatform } = useRecentPlatformNotices(pathname, LIMIT, { enabled: isAdmin, live: true })

  // Abrir el presupuesto o el evento desde su página también cuenta como ver su aviso
  // (las tareas, los tickets, los anuncios y los mensajes ya lo hacen en su pantalla).
  useEffect(() => {
    for (const n of clinicData?.items ?? []) if (!n.opened_at && isOnScreen(n, pathname, search)) openClinic(n)
  }, [clinicData, pathname, search, openClinic])

  const value = useMemo(
    () => ({
      clinic: { data: clinicData, open: openClinic },
      platform: { data: platformData, open: openPlatform },
      menu: clinicMenuCounts(clinicData?.items ?? []),
      adminMenu: adminMenuCounts(platformData?.items ?? []),
    }),
    [clinicData, openClinic, platformData, openPlatform],
  )
  return <NoticesContext.Provider value={value}>{children}</NoticesContext.Provider>
}
