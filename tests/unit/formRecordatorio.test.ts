import { describe, expect, it } from 'vitest'
import { diasAviso, claveAviso } from '@/domain/avisoDias'
import { entradaFecha, resumenAviso, valoresIniciales } from '@/domain/formRecordatorio'

const t = (local: string) => new Date(`${local.replace(' ', 'T')}:00-03:00`)
const AHORA = t('2026-12-30 10:20')

describe('valoresIniciales', () => {
  it.each([
    ['2026-12-30 10:20', { fecha: '2026-12-30', hora: '11:00' }],
    ['2026-12-30 22:59', { fecha: '2026-12-30', hora: '23:00' }],
    ['2026-12-30 23:05', { fecha: '2026-12-31', hora: '09:00' }],
  ])('%s', (a, v) => expect(valoresIniciales(t(a))).toEqual(v))
})

describe('resumenAviso', () => {
  const base = { fecha: '2026-12-31', hora: '09:00', avisoMinutos: 0, avisarDiasAntes: 0, repeticion: 'nunca' as const }
  it.each([
    [{}, 'Te aviso mañana, jueves 31, a las 9:00.'],
    [{ fecha: '2026-12-30', hora: '11:00' }, 'Te aviso hoy a las 11:00.'],
    [{ fecha: '2027-01-08', hora: '15:30' }, 'Te aviso el viernes 8 de enero a las 15:30.'],
    [{ avisoMinutos: 60 }, 'Te aviso mañana, jueves 31, a las 8:00 (1 hora antes).'],
    [{ fecha: '2027-01-08', avisoMinutos: 1440 }, 'Te aviso el jueves 7 de enero a las 9:00 (1 día antes) y otra vez a la hora.'],
    [{ fecha: '2026-12-30', hora: '10:50', avisoMinutos: 60 }, 'Te aviso apenas lo guardes, porque falta menos de 1 hora.'],
    [{ repeticion: 'diaria' as const }, 'Te aviso todos los días a las 9:00.'],
    [{ repeticion: 'semanal' as const, diasSemana: [2, 4] }, 'Te aviso los martes y jueves a las 9:00.'],
    [{ repeticion: 'mensual' as const, fecha: '2027-01-10' }, 'Te aviso el 10 de cada mes a las 9:00.'],
    [{ repeticion: 'anual' as const, avisoMinutos: 10080 }, 'Te aviso cada año, el 31 de diciembre, a las 9:00, y también 1 semana antes.'],
    [{ repeticion: 'diaria' as const, avisoMinutos: 60 }, 'Te aviso todos los días, 1 hora antes de las 9:00.'],
    [{ hora: null }, 'Te aviso mañana, jueves 31, cerca de las 11.'],
    [{ hora: null, avisarDiasAntes: 30, fecha: '2027-03-01' }, 'Te aviso todos los días desde 1 mes antes, cerca de las 11.'],
    [{ hora: null, fecha: '2026-12-30' }, 'Te aviso hoy cerca de las 11.'],
    [{ fecha: '2026-12-29' }, ''],
    [{ fecha: '' }, ''],
  ])('%j', (v, texto) => expect(resumenAviso({ ...base, ...v }, AHORA)).toBe(texto))
  it('hoy sin hora, después de las 11: lo dice', () => {
    expect(resumenAviso({ ...base, hora: null, fecha: '2026-12-30' }, t('2026-12-30 15:00'))).toBe('Los avisos sin hora de hoy ya salieron. Si querés que te avise, elegí una hora.')
  })
})

describe('entradaFecha', () => {
  const inicial = { dia: '12-25', repeticion: 'anual' as const }
  it('sin tocar la fecha ni la repetición manda lo que tenía (sin inventar el año)', () => {
    expect(entradaFecha('2026-12-25', 'anual', { ...inicial, fechaMostrada: '2026-12-25' })).toEqual({ dia: 25, mes: 12, anio: null })
  })
  it('si la cambia, o pasa a una sola vez, manda el año', () => {
    expect(entradaFecha('2027-01-10', 'anual', { ...inicial, fechaMostrada: '2026-12-25' })).toEqual({ dia: 10, mes: 1, anio: 2027 })
    expect(entradaFecha('2026-12-25', 'nunca', { ...inicial, fechaMostrada: '2026-12-25' })).toEqual({ dia: 25, mes: 12, anio: 2026 })
  })
  it('vacía: sin fecha', () => expect(entradaFecha('', 'anual', null)).toEqual({ dia: null, mes: null, anio: null }))
})

describe('avisoDias', () => {
  it('"El mismo día" es 0; "Otro" vacío no', () => {
    expect(claveAviso(0)).toBe('mismo')
    expect(diasAviso('mismo', '')).toBe(0)
    expect(diasAviso('otro', '')).toBeNaN()
  })
})
