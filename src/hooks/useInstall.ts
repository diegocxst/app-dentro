import { useSyncExternalStore } from 'react'
import { bannerHidden, installState, subscribeInstall } from '@/lib/install'

/** Si dentro ya está instalada en este dispositivo y si se puede ofrecer (M16-A). */
export function useInstall() {
  return {
    state: useSyncExternalStore(subscribeInstall, installState),
    hidden: useSyncExternalStore(subscribeInstall, bannerHidden),
  }
}
