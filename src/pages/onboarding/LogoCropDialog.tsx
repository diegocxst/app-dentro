import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useModalPanel } from '@/hooks/useModalPanel'
import { cn } from '@/lib/cn'
import {
  clampLogoCrop,
  LOGO_CROP_START,
  LOGO_ZOOM_MAX,
  logoRect,
  minLogoZoom,
  zoomLogoCrop,
  type ImageSize,
  type LogoBackground,
  type LogoCrop,
} from '@/lib/logo'

type Props = {
  file: File
  size: ImageSize
  initialCrop: LogoCrop
  initialBackground: LogoBackground
  /** Color de la marca, ya validado por contraste. */
  brandColor: string
  /** Debe ser estable (useCallback): el panel modal la usa en un efecto. */
  onClose: () => void
  /** Genera el logo. Si falla, el recuadro sigue abierto con un aviso. */
  onApply: (crop: LogoCrop, background: LogoBackground) => Promise<void>
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Ajustar el logo al subirlo (M10): acercar, mover y llenar el recuadro. */
export function LogoCropDialog({ file, size, initialCrop, initialBackground, brandColor, onClose, onApply }: Props) {
  const [crop, setCrop] = useState(initialCrop)
  const [background, setBackground] = useState(initialBackground)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  // Dedos o mouse sobre el recuadro: uno mueve, dos acercan.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const titleId = useId()
  const zoomId = useId()
  const hintId = useId()

  useModalPanel(panel, onClose)

  // La URL se pone directo en la imagen para liberarla al cerrar.
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  const rect = logoRect(size, crop, 100)
  const min = minLogoZoom(size)
  // Escala logarítmica: cada paso del control se siente igual de lejos que de cerca.
  const level = Math.round((Math.log(crop.zoom / min) / Math.log(LOGO_ZOOM_MAX / min)) * 100)

  const move = (dx: number, dy: number) => setCrop((c) => clampLogoCrop(size, { ...c, x: c.x + dx, y: c.y + dy }))

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const active = pointers.current
    const before = active.get(e.pointerId)
    if (!before) return
    const now = { x: e.clientX, y: e.clientY }
    const other = [...active].find(([id]) => id !== e.pointerId)?.[1]
    active.set(e.pointerId, now)
    if (other) {
      const was = Math.hypot(before.x - other.x, before.y - other.y)
      const is = Math.hypot(now.x - other.x, now.y - other.y)
      if (was > 0 && is > 0) setCrop((c) => zoomLogoCrop(size, c, c.zoom * (is / was)))
      return
    }
    const side = e.currentTarget.getBoundingClientRect().width || 1
    move((now.x - before.x) / side, (now.y - before.y) / side)
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => pointers.current.delete(e.pointerId)

  const onKeyDown = (e: KeyboardEvent) => {
    const step = ARROWS[e.key]
    if (!step) return
    e.preventDefault()
    move(step[0] * 0.02, step[1] * 0.02)
  }

  const apply = () => {
    setBusy(true)
    setFailed(false)
    onApply(crop, background).catch(() => {
      setBusy(false)
      setFailed(true)
    })
  }

  const options: Array<{ value: LogoBackground; label: string; color: string }> = [
    { value: 'white', label: 'Blanco', color: '#FFFFFF' },
    { value: 'brand', label: 'Color de tu marca', color: brandColor },
  ]

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-night/50" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[95dvh] w-full flex-col overflow-y-auto rounded-t-lg bg-surface-raised shadow-lg md:w-[420px] md:rounded-lg"
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 id={titleId} className="m-0 text-subtitle text-ink">
            Ajusta tu logo
          </h2>
          <button type="button" aria-label="Cerrar sin cambios" onClick={onClose} className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-lavender">
            <Icon name="cerrar" size={20} />
          </button>
        </div>
        <div className="flex flex-col gap-4 px-5 pt-2 pb-4">
          <p id={hintId} className="m-0 text-caption text-ink-muted">
            Arrástralo para moverlo y acércalo hasta que llene el recuadro.
          </p>
          <div
            role="group"
            aria-label="Encuadre del logo"
            aria-describedby={hintId}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onKeyDown={onKeyDown}
            className="relative mx-auto aspect-square w-full max-w-64 cursor-grab touch-none overflow-hidden rounded-[27%] border border-border select-none active:cursor-grabbing"
            style={{ backgroundColor: background === 'brand' ? brandColor : '#FFFFFF' }}
          >
            <img
              ref={image}
              alt="Logo que estás ajustando"
              draggable={false}
              className="pointer-events-none absolute max-w-none"
              style={{ left: `${rect.left}%`, top: `${rect.top}%`, width: `${rect.width}%`, height: `${rect.height}%` }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={zoomId} className="text-ui font-medium">
                Acercar
              </label>
              <button type="button" onClick={() => setCrop(LOGO_CROP_START)} className="min-h-11 text-caption font-semibold text-violet hover:underline">
                Llenar y centrar
              </button>
            </div>
            <input
              id={zoomId}
              type="range"
              min={0}
              max={100}
              value={level}
              onChange={(e) => {
                const zoom = min * (LOGO_ZOOM_MAX / min) ** (Number(e.target.value) / 100)
                setCrop((c) => zoomLogoCrop(size, c, zoom))
              }}
              className="h-11 w-full cursor-pointer accent-violet"
            />
          </div>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-ui font-medium">Fondo</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((o) => (
                <label
                  key={o.value}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-ui',
                    background === o.value ? 'border-violet outline-2 outline-violet' : 'border-border',
                  )}
                >
                  <input type="radio" name={`${zoomId}-fondo`} checked={background === o.value} onChange={() => setBackground(o.value)} className="size-4 accent-violet" />
                  <span aria-hidden="true" className="size-4 rounded-sm border border-border" style={{ backgroundColor: o.color }} />
                  {o.label}
                </label>
              ))}
            </div>
            <p className="m-0 text-label font-normal text-ink-muted">Se ve si tu logo es transparente o si dejas margen.</p>
          </fieldset>
          {failed && (
            <p role="alert" className="m-0 text-caption text-error">
              No pudimos preparar esta imagen. Prueba con otra versión del logo.
            </p>
          )}
        </div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-surface-raised px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} onClick={apply}>
            Usar este logo
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
