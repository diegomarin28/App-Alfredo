import { afterEach, describe, expect, it } from 'vitest'
import { agendaInicial, instante, listoHora, posponerHora, proximoAviso, textoCuando } from '@/domain/avisoHora'
import { ahora, hoy, setAhoraDePrueba, setHoyDePrueba } from '@/domain/fechas'
import type { Recordatorio } from '@/domain/tipos'

const t = (local: string) => new Date(`${local.replace(' ', 'T')}:00-03:00`)
const iso = (local: string) => t(local).toISOString()
const rec = (r: Partial<Recordatorio>): Recordatorio => ({
  id: 'r', titulo: 'R', dia: '12-31', anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0, ...r,
})
const agenda = (avisarEn: string, ocurrencia = avisarEn) => ({ avisarEn: iso(avisarEn), ocurrencia: iso(ocurrencia) })

describe('proximoAviso', () => {
  it('una vez, a esa hora; cuando ya pasó, ninguno', () => {
    expect(proximoAviso(rec({}), t('2026-12-30 10:00'))).toEqual(agenda('2026-12-31 09:00'))
    expect(proximoAviso(rec({}), t('2026-12-31 09:00'))).toBeNull()
  })
  it('1 día antes: avisa el día antes y otra vez a la hora', () => {
    const r = rec({ avisoMinutos: 1440 })
    expect(proximoAviso(r, t('2026-12-29 10:00'))).toEqual(agenda('2026-12-30 09:00', '2026-12-31 09:00'))
    expect(proximoAviso(r, t('2026-12-30 09:00'))).toEqual(agenda('2026-12-31 09:00'))
  })
  it('1 hora antes: un solo aviso', () => {
    const r = rec({ avisoMinutos: 60 })
    expect(proximoAviso(r, t('2026-12-30 10:00'))).toEqual(agenda('2026-12-31 08:00', '2026-12-31 09:00'))
    expect(proximoAviso(r, t('2026-12-31 08:00'))).toBeNull()
  })
  it('diario poco después de medianoche: el día de Montevideo', () => {
    expect(proximoAviso(rec({ dia: '12-01', repeticion: 'diaria', hora: '00:15' }), t('2026-12-30 23:50'))).toEqual(agenda('2026-12-31 00:15'))
  })
  it('mensual del 31 en febrero: el último día', () => {
    expect(proximoAviso(rec({ dia: '01-31', repeticion: 'mensual' }), t('2027-02-01 10:00'))).toEqual(agenda('2027-02-28 09:00'))
  })
  it('semanal: el próximo día marcado si el de hoy ya pasó', () => {
    const r = rec({ dia: '12-30', repeticion: 'semanal', diasSemana: [2, 4] })
    expect(proximoAviso(r, t('2026-12-31 09:01'))).toEqual(agenda('2027-01-05 09:00'))
  })
  it('despuesDe saltea esa ocurrencia', () => {
    const r = rec({ dia: '12-01', repeticion: 'diaria' })
    expect(proximoAviso(r, t('2026-12-30 08:00'), iso('2026-12-30 09:00'))).toEqual(agenda('2026-12-31 09:00'))
  })
  it('sin hora o sin fecha: ninguno', () => {
    expect(proximoAviso(rec({ hora: undefined }), t('2026-12-30 10:00'))).toBeNull()
    expect(proximoAviso(rec({ dia: null }), t('2026-12-30 10:00'))).toBeNull()
  })
  it('acepta la hora como la devuelve la base (HH:MM:SS)', () => {
    expect(instante('2026-12-31', '09:00:00')).toEqual(t('2026-12-31 09:00'))
  })
})

describe('agendaInicial', () => {
  it('"1 hora antes" de algo que es en 30 minutos: avisa ya', () => {
    const r = rec({ dia: '12-30', hora: '10:30', avisoMinutos: 60 })
    expect(agendaInicial(r, t('2026-12-30 10:00'))).toEqual(agenda('2026-12-30 10:00', '2026-12-30 10:30'))
    const semanal = { ...r, repeticion: 'semanal' as const, diasSemana: [3] }
    expect(agendaInicial(semanal, t('2026-12-30 10:00'))).toEqual(agenda('2026-12-30 10:00', '2026-12-30 10:30'))
  })
  it('si el aviso todavía no llegó, igual que proximoAviso', () => {
    expect(agendaInicial(rec({}), t('2026-12-30 10:00'))).toEqual(agenda('2026-12-31 09:00'))
  })
})

describe('posponerHora', () => {
  const r = rec({ dia: '12-01', repeticion: 'diaria', avisadoDe: iso('2026-12-30 09:00'), avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') })
  it('10 minutos, sigue siendo por la ocurrencia de hoy', () => {
    expect(posponerHora(r, '10min', t('2026-12-30 09:03'))).toEqual({ avisarEn: iso('2026-12-30 09:13'), ocurrencia: iso('2026-12-30 09:00'), avisadoDe: null, demoradoDesde: null })
  })
  it('1 hora, y mañana a la misma hora', () => {
    expect(posponerHora(r, '1hora', t('2026-12-30 09:03')).avisarEn).toBe(iso('2026-12-30 10:03'))
    expect(posponerHora(r, 'manana', t('2026-12-30 09:03')).avisarEn).toBe(iso('2026-12-31 09:00'))
  })
})

describe('listoHora', () => {
  const diario = rec({ dia: '12-01', repeticion: 'diaria' })
  it('ya avisado: lo cierra y deja el de mañana', () => {
    const r = { ...diario, avisadoDe: iso('2026-12-30 09:00'), avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') }
    expect({ ...r, ...listoHora(r, t('2026-12-30 09:05')) }).toMatchObject({ avisadoDe: null, avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') })
  })
  it('antes de que avise: pasa al de mañana', () => {
    const r = { ...diario, avisarEn: iso('2026-12-30 09:00'), ocurrencia: iso('2026-12-30 09:00') }
    expect(listoHora(r, t('2026-12-30 08:00'))).toMatchObject({ avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') })
  })
  it.each([{}, { dia: '12-01', repeticion: 'diaria' as const }])('Listo en el aviso del día antes: igual avisa a la hora %j', (x) => {
    const r = rec({ avisoMinutos: 1440, avisadoDe: iso('2026-12-31 09:00'), avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00'), ...x })
    expect(listoHora(r, t('2026-12-30 09:05'))).toEqual({ avisadoDe: null })
  })
  it('Listo cuando ya pasó la hora y el segundo aviso no llegó a salir: lo cierra', () => {
    const r = rec({ avisoMinutos: 1440, avisadoDe: iso('2026-12-31 09:00'), avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') })
    expect(listoHora(r, t('2026-12-31 09:01'))).toMatchObject({ avisarEn: null, resueltoAnio: 2026 })
  })
  it('una vez, ya avisado: resuelto y sin nada agendado', () => {
    expect(listoHora(rec({ avisadoDe: iso('2026-12-31 09:00') }), t('2027-01-02 09:05'))).toEqual({ avisadoDe: null, avisarEn: null, ocurrencia: null, demoradoDesde: null, resueltoAnio: 2026 })
  })
})

describe('textoCuando', () => {
  it.each([
    ['2026-12-30 09:00', 'Hoy a las 9:00'], ['2026-12-31 09:00', 'Mañana a las 9:00'],
    ['2027-01-07 15:30', 'Jueves 7/1 a las 15:30'], ['2026-12-29 09:00', 'Martes 29/12 a las 9:00'],
  ])('%s', (oc, texto) => expect(textoCuando(iso(oc), t('2026-12-30 08:00'))).toBe(texto))
})

describe('ahora de prueba', () => {
  afterEach(() => { setAhoraDePrueba(null); setHoyDePrueba(null) })
  it('con solo el día fijado son las 10:00; con el instante fijado, hoy sale de ahí', () => {
    setHoyDePrueba('2026-12-30')
    expect(ahora()).toEqual(t('2026-12-30 10:00'))
    setAhoraDePrueba(iso('2027-01-01 00:10'))
    expect(ahora()).toEqual(t('2027-01-01 00:10'))
    expect(hoy()).toBe('2027-01-01')
  })
})
