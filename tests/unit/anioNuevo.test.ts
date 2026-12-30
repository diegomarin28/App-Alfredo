import { describe, expect, it } from 'vitest'
import { conAnioDeInicio, diaDeSemana, diasMarcados, proximaDeFecha, proximaDeRecordatorio } from '@/domain/repeticion'
import { avisosDelDia } from '@/avisos/calcular'

// Sin año y con la fecha más adelante en el año, el 1/1 saltaban a diciembre.
describe('repeticiones sin año al cambiar de año', () => {
  it('diaria: sigue todos los días', () => {
    for (const hoy of ['2026-12-31', '2027-01-01', '2027-01-02', '2027-12-09']) {
      expect(proximaDeRecordatorio({ dia: '12-10', repeticion: 'diaria' }, hoy)).toBe(hoy)
    }
  })
  it('mensual: sigue todos los meses', () => {
    expect(proximaDeRecordatorio({ dia: '12-10', repeticion: 'mensual' }, '2027-01-01')).toBe('2027-01-10')
    expect(proximaDeRecordatorio({ dia: '12-31', repeticion: 'mensual' }, '2027-02-01')).toBe('2027-02-28')
  })
  it('semanal sin días: cae dentro de la semana, el mismo día que muestra el formulario', () => {
    const r = { dia: '12-10', repeticion: 'semanal' as const }
    const proxima = proximaDeRecordatorio(r, '2027-01-01')!
    expect(proxima >= '2027-01-01' && proxima <= '2027-01-07').toBe(true)
    expect([diaDeSemana(proxima)]).toEqual(diasMarcados(r, '2027-01-01'))
  })
  it('Calendario: igual', () => {
    expect(proximaDeFecha({ tipo: 'otra', dia: '12-10', repeticion: 'diaria' }, '2027-01-01')).toBe('2027-01-01')
  })
  it('el aviso diario sale el 1 de enero', () => {
    const avisos = avisosDelDia({ fechas: [], vencimientos: [], recordatorios: [{ id: 'r', titulo: 'Pastilla', dia: '12-10', repeticion: 'diaria', avisarDiasAntes: 1 }] }, '2027-01-01')
    expect(avisos.map((a) => a.titulo)).toEqual(['Pastilla'])
  })
  it('con año, respeta la fecha de inicio', () => {
    expect(proximaDeRecordatorio({ dia: '12-10', anio: 2027, repeticion: 'diaria' }, '2027-01-01')).toBe('2027-12-10')
  })
  it('anual sin año: no cambia', () => {
    expect(proximaDeRecordatorio({ dia: '12-10', repeticion: 'anual' }, '2027-01-01')).toBe('2027-12-10')
  })
})

describe('conAnioDeInicio (qué año se guarda)', () => {
  it('nuevo sin año: guarda el año actual, así una fecha futura es el inicio', () => {
    expect(conAnioDeInicio({ dia: '12-10', repeticion: 'diaria' }, null, '2026-12-01')).toBe(2026)
  })
  it('respeta el año escrito', () => {
    expect(conAnioDeInicio({ dia: '12-10', repeticion: 'mensual', anio: 2028 }, null, '2026-12-01')).toBe(2028)
  })
  it('anual o sin fecha: sin año', () => {
    expect(conAnioDeInicio({ dia: '12-10', repeticion: 'anual' }, null, '2026-12-01')).toBeUndefined()
    expect(conAnioDeInicio({ dia: null, repeticion: 'diaria' }, null, '2026-12-01')).toBeUndefined()
  })
  it('editar solo el título de uno viejo sin año no lo manda a diciembre', () => {
    const viejo = { dia: '12-10', repeticion: 'diaria' as const }
    expect(conAnioDeInicio(viejo, viejo, '2027-01-05')).toBeUndefined()
  })
  it('editar la fecha de uno viejo guarda el año', () => {
    expect(conAnioDeInicio({ dia: '02-10', repeticion: 'diaria' }, { dia: '12-10', repeticion: 'diaria' }, '2027-01-05')).toBe(2027)
  })
})
