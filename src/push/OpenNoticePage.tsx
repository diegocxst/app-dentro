import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { openNotifications } from '@/data/notifications'
import { openPlatformNotices } from '@/data/platformNotices'
import { safePath } from '@/lib/push'
import { useWorkspace } from '@/workspace/workspace-context'

/** `/abrir`: a donde llega una notificación. Elige su clínica, la marca abierta y sigue a lo que avisa. */
export function OpenNoticePage() {
  const [params] = useSearchParams()
  const { state, active, setActiveTenant } = useWorkspace()
  const navigate = useNavigate()
  const to = safePath(params.get('ir'))
  const notice = params.get('aviso')
  const tenant = params.get('clinica')
  const ready = state.status === 'ready'
  const belongs = ready && state.memberships.some((m) => m.tenant_id === tenant)
  const activeId = active?.tenant_id

  useEffect(() => {
    if (!ready) return
    if (tenant && belongs && activeId !== tenant) {
      setActiveTenant(tenant)
      return
    }
    if (notice) void (tenant ? openNotifications(tenant, { id: notice }) : openPlatformNotices(notice)).catch(() => undefined)
    // Un aviso de una clínica a la que ya no pertenece: solo Inicio.
    void navigate(tenant && !belongs ? '/' : to, { replace: true })
  }, [ready, tenant, belongs, activeId, notice, to, navigate, setActiveTenant])

  return <p className="p-6 text-ink-muted">Abriendo…</p>
}
