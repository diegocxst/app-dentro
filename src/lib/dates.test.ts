import { describe, expect, it } from 'vitest'
import { calendarDate } from './dates'

const fmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' })

describe('calendarDate', () => {
  it('un instante de la noche en México es de ese día, no del siguiente en UTC', () => {
    // 14 dic, 22:35 en Ciudad de México = 15 dic, 04:35 UTC.
    expect(fmt.format(calendarDate('2026-12-15T04:35:00+00:00'))).toBe(fmt.format(new Date(Date.UTC(2026, 11, 14, 18))))
  })

  it('una fecha sin hora es ese mismo día', () => {
    const d = calendarDate('2027-01-13')
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 13])
  })
})
