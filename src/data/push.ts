import { supabase } from '@/lib/supabase'
import { currentSubscription, keyBytes, SW_PATH } from '@/lib/push'

/** Llave pública para activar; `null` si el servidor aún no está listo para enviar. */
export async function fetchPushKey(): Promise<string | null> {
  const { data, error } = await supabase.rpc('push_public_key')
  if (error) throw error
  return data || null
}

async function save(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', { p_endpoint: endpoint ?? '', p_p256dh: keys?.p256dh ?? '', p_auth: keys?.auth ?? '' })
  if (error) throw error
}

/** ¿Están activas aquí para esta persona? Si las activó otra cuenta en este celular, se apagan. */
export async function syncPush(): Promise<boolean> {
  const subscription = await currentSubscription()
  if (!subscription) return false
  const { data, error } = await supabase.rpc('has_push_subscription', { p_endpoint: subscription.endpoint })
  if (error) throw error
  if (data) return true
  await subscription.unsubscribe()
  return false
}

/** Activa este dispositivo. Pide el permiso: llamar directo desde el toque de la persona. */
export async function enablePush(key: string): Promise<'on' | 'off' | 'blocked'> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  await subscribe(key)
  return 'on'
}

/** Vuelve a activar a quien ya las tenía aquí, sin preguntar. Solo si el permiso sigue dado. */
export async function restorePush(key: string): Promise<boolean> {
  // Sin `requestPermission`: en iPhone solo responde si nace de un toque.
  if (Notification.permission !== 'granted') return false
  await subscribe(key)
  return true
}

async function subscribe(key: string): Promise<void> {
  await navigator.serviceWorker.register(SW_PATH, { scope: '/' })
  const registration = await navigator.serviceWorker.ready
  // Una suscripción anterior pudo crearse con otra llave.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
  try {
    await save(subscription)
  } catch (e) {
    await subscription.unsubscribe().catch(() => false)
    throw e
  }
}

/** Apaga este dispositivo. Primero en el celular: así deja de recibir aunque falle la red. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription()
  if (!subscription) return
  await subscription.unsubscribe()
  const { error } = await supabase.rpc('remove_push_subscription', { p_endpoint: subscription.endpoint })
  if (error) throw error
}
