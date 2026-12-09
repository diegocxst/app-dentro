import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

type Props = {
  label: string
  hint?: string | undefined
  error?: string | undefined
  /** PNG en data URL al terminar cada trazo; null al borrar. */
  onChange: (png: string | null) => void
}

const INK = '#1b1530'

/**
 * Recuadro para firmar con el dedo o la pluma (celular o tablet de la clínica) o con el
 * mouse. Entrega la firma como PNG transparente. El recuadro es blanco (como papel) también en
 * modo nocturno, para que la tinta oscura se vea y se imprima igual. No se desplaza la página al firmar.
 */
export function SignaturePad({ label, hint, error, onChange }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [hasInk, setHasInk] = useState(false)
  const id = useId()

  // Resolución nítida en pantallas de alta densidad (máximo 2x para que el PNG pese poco).
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.round((c.clientWidth || 600) * ratio)
    c.height = Math.round((c.clientHeight || 180) * ratio)
    ctx.scale(ratio, ratio)
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = INK
    ctx.fillStyle = INK
  }, [])

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX || 0) - r.left, y: (e.clientY || 0) - r.top }
  }

  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drawing.current = true
    const p = point(e)
    last.current = p
    const ctx = e.currentTarget.getContext('2d')
    ctx?.beginPath()
    ctx?.arc(p.x, p.y, 1.2, 0, Math.PI * 2)
    ctx?.fill()
  }

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return
    const p = point(e)
    const ctx = e.currentTarget.getContext('2d')
    ctx?.beginPath()
    ctx?.moveTo(last.current.x, last.current.y)
    ctx?.lineTo(p.x, p.y)
    ctx?.stroke()
    last.current = p
  }

  const end = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    drawing.current = false
    last.current = null
    setHasInk(true)
    onChange(e.currentTarget.toDataURL('image/png'))
  }

  const clear = () => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (c && ctx) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.restore()
    }
    setHasInk(false)
    onChange(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-2">
        <span id={`${id}-label`} className="text-ui font-medium">
          {label}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={!hasInk} aria-label={`Borrar ${label.toLowerCase()}`}>
          Borrar
        </Button>
      </div>
      <canvas
        ref={canvas}
        role="img"
        aria-labelledby={`${id}-label`}
        aria-describedby={hint || error ? `${id}-help` : undefined}
        data-signed={hasInk ? 'true' : 'false'}
        className={cn('h-44 w-full cursor-crosshair touch-none rounded-md border-2 border-dashed bg-white', error ? 'border-error' : hasInk ? 'border-violet' : 'border-border')}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        onPointerCancel={end}
      />
      <p id={`${id}-help`} className={cn('m-0 text-caption', error ? 'text-error' : 'text-ink-muted')}>
        {error ?? hint ?? (hasInk ? 'Listo. Si no quedó bien, bórrala y fírmala de nuevo.' : 'Firma con el dedo dentro del recuadro.')}
      </p>
    </div>
  )
}
