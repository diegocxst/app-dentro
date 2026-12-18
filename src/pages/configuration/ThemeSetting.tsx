import { useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { Switch } from '@/components/ui/Switch'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { chosenTheme, setTheme, type Theme } from '@/lib/theme'

/** Modo nocturno: para todos los roles, en este dispositivo. */
export function ThemeSetting() {
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)', false)
  const [chosen, setChosen] = useState(chosenTheme)
  const dark = chosen === null ? systemDark : chosen === 'dark'

  const change = (on: boolean) => {
    const next: Theme = on ? 'dark' : 'light'
    setTheme(next)
    setChosen(next)
  }

  return (
    <section aria-label="Apariencia" className="flex min-h-16 items-center gap-4 rounded-lg border border-border bg-surface-raised p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-lavender text-violet">
        <Icon name="luna" />
      </span>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span id="theme-label" className="text-ui font-semibold">
          Modo nocturno
        </span>
        <span id="theme-hint" className="text-caption text-ink-muted">
          Colores oscuros en este dispositivo.
        </span>
      </span>
      <Switch checked={dark} onChange={change} aria-labelledby="theme-label" aria-describedby="theme-hint" />
    </section>
  )
}
