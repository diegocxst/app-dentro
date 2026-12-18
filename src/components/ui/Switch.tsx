import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

type SwitchProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'role' | 'onChange' | 'children'> & {
  checked: boolean
  onChange: (checked: boolean) => void
}

/** Interruptor de encendido y apagado con efecto inmediato. Necesita `aria-label` o `aria-labelledby`. */
export function Switch({ checked, onChange, className, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn('flex h-11 w-14 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0', className)}
      {...rest}
    >
      <span className={cn('flex h-7 w-12 items-center rounded-pill p-1 transition-colors', checked ? 'bg-violet' : 'bg-ink-muted')}>
        <span className={cn('size-5 rounded-pill bg-white transition-transform motion-reduce:transition-none', checked && 'translate-x-5')} />
      </span>
    </button>
  )
}
