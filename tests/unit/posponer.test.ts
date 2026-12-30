import { describe, expect, it } from 'vitest'
import { avisosDelDia } from '@/avisos/calcular'
import { recordatoriosActivos, resolver } from '@/domain/fechas'
import { posponerMarcado } from '@/domain/posponer'
import { validarAntes } from '@/domain/recordatorios'
import type { Recordatorio } from '@/domain/tipos'

const rec = (r: Partial<Recordatorio>): Recordatorio => ({ id: 'r', titulo: 'Médico', dia: '12-31', avisarDiasAntes: 1, ...r })
const activo = (r: Recordatorio, hoy: string) => recordatoriosActivos([r], hoy).map((x) => [x.proxima, x.dias])

describe('pospuesto más allá de su fecha: vuelve y sigue hasta resolverlo', () => {
  const una = rec({ anio: 2026, repeticion: 'nunca', pospuestoHasta: '2027-01-14' })
  it('de una sola vez', () => {
    expect(activo(una, '2027-01-13')).toEqual([])
    expect(activo(una, '2027-01-14')).toEqual([['2026-12-31', -14]])
    expect(activo(una, '2027-01-20')).toEqual([['2026-12-31', -20]])
    const { pospuestoHasta: _p, ...hecho } = resolver(una, '2027-01-20')
    expect(hecho.resueltoAnio).toBe(2026)
    expect(activo(resolver(una, '2027-01-20'), '2027-01-21')).toEqual([])
  })
  it('anual: resolverlo no esconde el del año siguiente', () => {
    const anual = rec({ dia: '01-05', pospuestoHasta: '2027-01-14' })
    expect(activo(anual, '2027-01-14')).toEqual([['2027-01-05', -9]])
    const hecho = resolver(anual, '2027-01-14')
    expect(activo(hecho, '2027-01-15')).toEqual([])
    expect(activo(hecho, '2028-01-05')).toEqual([['2028-01-05', 0]])
  })
  it('uno viejo que pasó sin posponerse sigue escondido, como siempre', () => {
    expect(activo(rec({ anio: 2026, repeticion: 'nunca' }), '2027-01-14')).toEqual([])
    expect(activo(rec({ anio: 2026, repeticion: 'nunca', pospuestoHasta: '2026-12-30' }), '2027-01-14')).toEqual([])
    expect(activo(rec({ pospuestoHasta: '2026-12-20' }), '2027-01-14')).toEqual([])
  })
  it('el aviso del día dice cuándo era', () => {
    expect(avisosDelDia({ fechas: [], vencimientos: [], recordatorios: [una] }, '2027-01-14')[0].cuerpo).toBe('Era el 31 de diciembre')
  })
})

describe('con hora: a la vista si ya avisó o es hoy', () => {
  const h = (r: Partial<Recordatorio>) => rec({ anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0, ...r })
  it('es hoy', () => expect(activo(h({ ocurrencia: '2026-12-31T12:00:00Z' }), '2026-12-31')).toEqual([['2026-12-31', 0]]))
  it('todavía no', () => expect(activo(h({ ocurrencia: '2026-12-31T12:00:00Z' }), '2026-12-30')).toEqual([]))
  it('avisó hace días y no tocó Listo', () => expect(activo(h({ avisadoDe: '2026-12-31T12:00:00Z' }), '2027-01-02')).toEqual([['2026-12-31', -2]]))
  it('Listo', () => expect(activo(h({ resueltoAnio: 2026 }), '2026-12-31')).toEqual([]))
})

describe('posponerMarcado: la opción más larga que no se pasa de la fecha', () => {
  it.each([[15, 1, 1], [15, 10, 7], [15, 60, 15], [15, 0, 1], [15, -3, 1], [7, 60, 7]])('%i con %i días por delante → %i', (def, dias, r) => {
    expect(posponerMarcado(def, dias)).toBe(r)
  })
})

describe('validarAntes (para Deshacer)', () => {
  const nada = { resueltoAnio: null, pospuestoHasta: null, avisarEn: null, ocurrencia: null, avisadoDe: null }
  it('acepta lo que devolvió la app, y solo esos campos', () => {
    expect(validarAntes({ ...nada, resueltoAnio: 2026, titulo: 'x' })).toEqual({ ...nada, resueltoAnio: 2026 })
    expect(validarAntes({ ...nada, avisarEn: '2026-12-31T12:00:00+00:00', pospuestoHasta: '2026-12-31' })).toMatchObject({ pospuestoHasta: '2026-12-31' })
  })
  it.each([[null], ['x'], [{ ...nada, avisarEn: 'ayer' }], [{ ...nada, pospuestoHasta: '2026-13-45' }], [{ ...nada, resueltoAnio: '2026' }], [{ resueltoAnio: null }]])('rechaza %j', (x) => {
    expect(validarAntes(x)).toBeNull()
  })
})
