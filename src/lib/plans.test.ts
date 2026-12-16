import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  EXTRA_BRANCH_PRICE,
  EXTRA_DOCTOR_PRICE,
  formatBytes,
  isFull,
  monthlyPrice,
  planChangeError,
  platformStatus,
  readOnlyReason,
  showTrialWarning,
  trialState,
  trialWarningText,
  usageShare,
  usageText,
} from './plans'

const NOW = new Date('2026-12-16T12:00:00Z')
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000).toISOString()

describe('M15-A · reglas del plan', () => {
  it('los límites y precios son los de la migración y docs/planes.md', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216000100_platform_plans.sql'), 'utf8')
    expect(sql).toContain("when 'doctors'  then case when p_kind = 'independent' then 2 else 5 end + p_extra_doctors")
    expect(sql).toContain("when 'interns'  then 3")
    expect(sql).toContain(`Agrega otro por $${EXTRA_DOCTOR_PRICE} al mes.`)
    expect(sql).toContain(`Agrega otra por $${EXTRA_BRANCH_PRICE} al mes.`)
    expect(monthlyPrice('independent', 3, 0)).toBe(696)
    expect(monthlyPrice('clinic', 1, 2)).toBe(699 + 99 + 398)
    expect(monthlyPrice('independent', 0, 5)).toBe(399)
  })

  it('días de prueba, aviso desde 7 días antes y solo lectura al vencer', () => {
    expect(trialState(null, NOW)).toEqual({ kind: 'none' })
    expect(trialState(inDays(30), NOW)).toMatchObject({ kind: 'trial', daysLeft: 30 })
    expect(trialState(inDays(0.2), NOW)).toMatchObject({ kind: 'trial', daysLeft: 1 })
    expect(trialState(inDays(-0.001), NOW).kind).toBe('expired')
    expect(showTrialWarning(trialState(inDays(8), NOW))).toBe(false)
    expect(showTrialWarning(trialState(inDays(7), NOW))).toBe(true)
    expect(trialWarningText(1)).toBe('Te queda 1 día de prueba.')
    expect(trialWarningText(5)).toBe('Te quedan 5 días de prueba.')
    expect(readOnlyReason({ status: 'active', trial_ends_at: inDays(-1) }, NOW)).toBe('trial_expired')
    expect(readOnlyReason({ status: 'suspended', trial_ends_at: null }, NOW)).toBe('suspended')
    expect(readOnlyReason({ status: 'active', trial_ends_at: inDays(3) }, NOW)).toBeNull()
  })

  it('uso, tamaños y el aviso del 80 %', () => {
    expect(usageText({ used: 3, limit: 5 })).toBe('3 de 5')
    expect(usageText({ used: 4, limit: null })).toBe('4')
    expect(isFull({ used: 5, limit: 5 })).toBe(true)
    expect(isFull({ used: 9, limit: null })).toBe(false)
    expect(formatBytes(850 * 1024 * 1024)).toBe('850 MB')
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5 GB')
    expect(usageShare(400, 500)).toEqual({ percent: 80, warn: true })
    expect(usageShare(100, 500)).toEqual({ percent: 20, warn: false })
    expect(usageShare(900, 500).percent).toBe(100)
  })

  it('reglas al cambiar el plan y estatus del panel', () => {
    expect(planChangeError('independent', 4, 0)).toBe('El plan Consultorio admite hasta 3 doctores extra.')
    expect(planChangeError('independent', 0, 1)).toBe('El plan Consultorio no admite sucursales extra.')
    expect(planChangeError('clinic', 1.5, 0)).toBe('Los extras son números enteros desde 0.')
    expect(planChangeError('clinic', 12, 3)).toBeNull()
    expect(platformStatus({ status: 'active', trial_ends_at: inDays(1) }, NOW)).toEqual({ label: 'Prueba · 1 día', tone: 'info' })
    expect(platformStatus({ status: 'active', trial_ends_at: inDays(-1) }, NOW).label).toBe('Prueba vencida')
    expect(platformStatus({ status: 'active', trial_ends_at: null }, NOW).label).toBe('Activa')
    expect(platformStatus({ status: 'suspended', trial_ends_at: null }, NOW).label).toBe('Suspendida')
  })
})
