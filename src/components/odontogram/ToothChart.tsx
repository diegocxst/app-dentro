import type { KeyboardEvent } from 'react'
import { CONDITIONS, surfaceLabel, surfaceLayout, toothShape, type OdontogramMark, type Surface, type ToothState } from '@/lib/odontogram'

/**
 * Dibujo propio de una pieza (HC-C1): silueta en vista vestibular y círculo de 5 superficies
 * en vista oclusal. Colores con los tokens de dentro: rojo = hallazgo a tratar, azul = trabajo
 * existente, violeta punteado = planeado. Cada marca lleva su letra (no depende del color).
 */

const CROWN = {
  inc: 'M12 40 L28 40 Q30.5 54 30 66 Q20 69.5 10 66 Q9.5 54 12 40 Z',
  can: 'M11 40 L29 40 Q31 52 30 60 L20 70.5 L10 60 Q9 52 11 40 Z',
  pre: 'M10 40 L30 40 Q33.5 54 30.5 65 Q25.5 70 20 66.5 Q14.5 70 9.5 65 Q6.5 54 10 40 Z',
  mol: 'M5 40 L35 40 Q38.5 55 35.5 65.5 Q31 70 27 66.5 Q23.5 70 20 66.5 Q16.5 70 13 66.5 Q9 70 4.5 65.5 Q1.5 55 5 40 Z',
}
const ROOT = {
  1: 'M13 41 Q13.5 16 20 3 Q26.5 16 27 41 Z',
  2: 'M9.5 41 Q9 19 14 5 Q18.5 19 19.5 41 Z M20.5 41 Q21.5 19 26 5 Q31 19 30.5 41 Z',
  3: 'M5.5 41 Q4.5 21 9 7 Q14 21 15 41 Z M15 41 Q16.5 17 20 3 Q23.5 17 25 41 Z M25 41 Q26 21 31 7 Q35.5 21 34.5 41 Z',
}
const CANAL = { 1: 'M20 8 L20 44', 2: 'M14.3 10 L14.8 44 M25.7 10 L25.2 44', 3: 'M9.6 12 L10.8 44 M20 8 L20 44 M30.4 12 L29.2 44' }
const SECTOR = {
  top: 'M7.98 7.98 A17 17 0 0 1 32.02 7.98 L24.95 15.05 A7 7 0 0 0 15.05 15.05 Z',
  right: 'M32.02 7.98 A17 17 0 0 1 32.02 32.02 L24.95 24.95 A7 7 0 0 0 24.95 15.05 Z',
  bottom: 'M32.02 32.02 A17 17 0 0 1 7.98 32.02 L15.05 24.95 A7 7 0 0 0 24.95 24.95 Z',
  left: 'M7.98 32.02 A17 17 0 0 1 7.98 7.98 L15.05 15.05 A7 7 0 0 0 15.05 24.95 Z',
}
const TEXT_POS = { top: [20, 13], right: [29.6, 22.5], bottom: [20, 32.5], left: [10.4, 22.5], center: [20, 22.5] } as const
const POSITIONS = ['top', 'right', 'bottom', 'left', 'center'] as const

const TONE = {
  finding: { fill: 'var(--error-soft)', stroke: 'var(--error)' },
  work: { fill: 'var(--info-soft)', stroke: 'var(--info)' },
  neutral: { fill: 'var(--surface)', stroke: 'var(--ink-muted)' },
} as const
const PLAN = 'var(--violet)'

function paint(finding?: OdontogramMark, plan?: OdontogramMark) {
  const f = finding ? TONE[CONDITIONS[finding.condition].tone] : null
  return {
    fill: f ? f.fill : 'var(--surface-raised)',
    stroke: plan ? PLAN : f ? f.stroke : 'var(--border-strong)',
    width: plan ? 1.6 : f ? 1.1 : 0.8,
    dash: plan ? '2.2 1.4' : undefined,
    text: f ? f.stroke : plan ? PLAN : 'var(--ink-muted)',
    code: finding ? CONDITIONS[finding.condition].code : plan ? CONDITIONS[plan.condition].code : '',
  }
}

/** Silueta (vista vestibular). Superiores con la raíz arriba; inferiores invertidas. */
export function ToothSilhouette({ tooth, state, width }: { tooth: number; state: ToothState; width?: number }) {
  const shape = toothShape(tooth)
  const w = width ?? (shape.temporary ? 32 : 40)
  const wf = state.whole.finding?.condition
  const wp = state.whole.plan?.condition
  const center = state.surfaces[surfaceLayout(tooth).center]?.finding
  const crownWork = wf === 'corona' || wf === 'protesis'
  const crownPlan = wp === 'corona' || wp === 'protesis'
  const crownFill = crownWork ? TONE.work.fill : center ? TONE[CONDITIONS[center.condition].tone].fill : 'var(--surface-raised)'
  const crownStroke = crownPlan ? PLAN : crownWork ? TONE.work.stroke : center ? TONE[CONDITIONS[center.condition].tone].stroke : 'var(--ink-muted)'
  const implant = wf === 'implante' || wp === 'implante'
  const endo = wf === 'endodoncia' || wp === 'endodoncia'
  const extraction = wf === 'extraccion' || wp === 'extraccion'
  return (
    <svg width={w} height={(w * 72) / 40} viewBox="0 0 40 72" aria-hidden="true" style={{ opacity: wf === 'ausente' ? 0.3 : 1 }}>
      <g transform={shape.upper ? undefined : 'translate(0,72) scale(1,-1)'}>
        {wf !== 'implante' && <path d={ROOT[shape.roots]} fill="var(--orange-soft)" stroke="var(--border-strong)" strokeWidth={0.9} strokeLinejoin="round" />}
        {endo && <path d={CANAL[shape.roots]} fill="none" stroke={wf === 'endodoncia' ? 'var(--orange)' : PLAN} strokeWidth={2.4} strokeLinecap="round" strokeDasharray={wf === 'endodoncia' ? undefined : '2.5 2'} />}
        {implant && (
          <g strokeDasharray={wf === 'implante' ? undefined : '2 1.5'}>
            <path d="M15 41 L15 9 L20 3 L25 9 L25 41 Z" fill={wf === 'implante' ? 'var(--border)' : 'none'} stroke={wf === 'implante' ? 'var(--ink-muted)' : PLAN} strokeWidth={0.9} />
            <path d="M14 13 L26 15 M14 19 L26 21 M14 25 L26 27 M14 31 L26 33 M14 37 L26 39" stroke={wf === 'implante' ? 'var(--ink-muted)' : PLAN} strokeWidth={1} />
          </g>
        )}
        <path d={CROWN[shape.crown]} fill={crownFill} stroke={crownStroke} strokeWidth={crownPlan ? 1.8 : 1} strokeDasharray={crownPlan ? '2.4 1.6' : undefined} strokeLinejoin="round" />
        {extraction && <path d="M4 6 L36 68 M36 6 L4 68" stroke={wf === 'extraccion' ? 'var(--error)' : PLAN} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={wf === 'extraccion' ? undefined : '3 2.5'} />}
      </g>
    </svg>
  )
}

/** Círculo de 5 superficies (vista oclusal). Con `onSurface` cada sector es un botón. */
export function SurfaceCircle({
  tooth,
  state,
  size = 38,
  names = false,
  onSurface,
}: {
  tooth: number
  state: ToothState
  size?: number
  names?: boolean
  onSurface?: (s: Surface) => void
}) {
  const layout = surfaceLayout(tooth)
  const absent = state.whole.finding?.condition === 'ausente'
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="group" aria-label={`Superficies de la pieza ${tooth}`}>
      {POSITIONS.map((pos) => {
        const s = layout[pos]
        const x = state.surfaces[s]
        const p = paint(x?.finding, x?.plan)
        const label = surfaceLabel(tooth, s, state)
        const props = {
          fill: p.fill,
          stroke: p.stroke,
          strokeWidth: p.width,
          strokeDasharray: p.dash,
          ...(onSurface
            ? {
                role: 'button',
                tabIndex: 0,
                'aria-label': label,
                className: 'cursor-pointer hover:brightness-95 focus:outline-none focus-visible:stroke-violet',
                onClick: () => onSurface(s),
                onKeyDown: (e: KeyboardEvent) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSurface(s)
                  }
                },
              }
            : { 'aria-label': label, role: 'img' }),
        }
        return pos === 'center' ? <circle key={pos} cx={20} cy={20} r={6.6} {...props} /> : <path key={pos} d={SECTOR[pos]} {...props} />
      })}
      <g fontFamily="Inter, sans-serif" fontSize={names ? 3.1 : 7} fontWeight={names ? 700 : 800} textAnchor="middle" pointerEvents="none" aria-hidden="true">
        {POSITIONS.map((pos) => {
          const s = layout[pos]
          const x = state.surfaces[s]
          const p = paint(x?.finding, x?.plan)
          const [tx, ty] = TEXT_POS[pos]
          const text = names ? `${s}${p.code ? ` · ${p.code}` : ''}` : p.code
          return (
            <text key={pos} x={tx} y={names ? ty - 1.3 : ty} fill={p.text}>
              {text}
            </text>
          )
        })}
      </g>
      {absent && <path d="M6 6 L34 34 M34 6 L6 34" stroke="var(--ink-muted)" strokeWidth={2} strokeLinecap="round" aria-hidden="true" />}
    </svg>
  )
}
