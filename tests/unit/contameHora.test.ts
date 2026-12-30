// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aplicarEdicion, describir, edicionDe, seccionDe, validarAccion } from '@/ai/acciones'
import { FakeAiClient } from '@/ai/client'
import { contame, contextoContame, deshacerLote, guardarPropuesta } from '@/ai/contame'
import { construirSistema, construirUsuario } from '@/ai/contamePrompt'
import { FakeEmailSender } from '@/ai/email'
import { MemoryRepo } from '@/data/memoryRepo'
import { setAhoraDePrueba } from '@/domain/fechas'

const HOY = '2026-12-30'
const DICHO = { tipo: 'recordatorioUna', titulo: 'Llamar al médico', fecha: '2026-12-31', hora: '09:00' }
const ACCION = { tipo: 'recordatorio', titulo: 'Llamar al médico', dia: '12-31', avisarDiasAntes: 0, repeticion: 'nunca', anio: 2026, hora: '09:00', avisoMinutos: 0 } as const
let repo: MemoryRepo

beforeEach(() => { repo = new MemoryRepo(); setAhoraDePrueba('2026-12-30T13:20:00.000Z') }) // 10:20
afterEach(() => setAhoraDePrueba(null))

const proponer = async (acciones: unknown[]) => {
  const r = await contame(repo, new FakeAiClient([{ texto: '', toolName: 'guardar', toolInput: { acciones } }]), new FakeEmailSender(), { texto: 'Recordame algo' })
  if (!('propuesta' in r)) throw new Error('preguntó')
  return r.propuesta
}

describe('recordatorio de una vez, con hora', () => {
  it('se entiende, se muestra y vuelve igual del teléfono', () => {
    const a = validarAccion(DICHO, HOY)
    expect(a).toEqual(ACCION)
    expect(describir(a!)).toBe('Recordatorios: Llamar al médico (jueves 31/12, 9:00)')
    expect(validarAccion(JSON.parse(JSON.stringify(a)), HOY)).toEqual(ACCION)
  })
  it('sin hora: 9:00; "9:30" también vale', () => {
    expect(validarAccion({ ...DICHO, hora: undefined }, HOY)).toMatchObject({ hora: '09:00' })
    expect(validarAccion({ ...DICHO, hora: '9:30' }, HOY)).toMatchObject({ hora: '09:30' })
  })
  it.each([[{ hora: '25:00' }], [{ fecha: 'mañana' }], [{ fecha: '2026-02-30' }], [{ titulo: '' }]])('%j no sirve', (x) => {
    expect(validarAccion({ ...DICHO, ...x }, HOY)).toBeNull()
  })
  it('para hoy sin hora y ya pasaron las 9: la próxima en punto', async () => {
    expect((await proponer([{ ...DICHO, fecha: HOY, hora: undefined }])).acciones[0]).toMatchObject({ dia: '12-30', hora: '11:00' })
  })
  it('se guarda con su aviso, y Deshacer lo saca', async () => {
    const r = await guardarPropuesta(repo, [ACCION], HOY)
    if ('error' in r) throw new Error(r.error)
    expect((await repo.recordatorios.list())[0]).toMatchObject({ titulo: 'Llamar al médico', hora: '09:00', avisarEn: '2026-12-31T12:00:00.000Z', loteId: r.loteId })
    expect(await deshacerLote(repo, r.loteId)).toBe(1)
    expect(await repo.recordatorios.list()).toEqual([])
  })
  it('una hora que ya pasó no se guarda, ni nada de lo demás', async () => {
    const r = await guardarPropuesta(repo, [{ tipo: 'nota', texto: 'Idea' }, { ...ACCION, dia: '12-30', hora: '10:00' }], HOY)
    expect(r).toEqual({ error: 'Esa hora ya pasó. Corregí «Llamar al médico».' })
    expect(await repo.notas.list()).toEqual([])
  })
  it('base sin la migración: va al Calendario con su hora, y así se ve antes de guardar', async () => {
    repo.conHoras = false
    const { acciones } = await proponer([DICHO])
    expect(describir(acciones[0])).toBe('Calendario: Llamar al médico (jueves 31/12, 09:00)')
    const r = await guardarPropuesta(repo, [ACCION], HOY)
    if ('error' in r) throw new Error(r.error)
    expect(await repo.recordatorios.list()).toEqual([])
    expect((await repo.fechas.list())[0]).toMatchObject({ nombre: 'Llamar al médico', dia: '12-31', anioEvento: 2026, repeticion: 'nunca', hora: '09:00' })
  })
})

describe('corregir en la revisión', () => {
  it('muestra la fecha y la hora que tenía', () => {
    expect(seccionDe(ACCION)).toBe('recordatorioUna')
    expect(edicionDe(ACCION, HOY)).toEqual({ seccion: 'recordatorioUna', texto: 'Llamar al médico', fecha: { anio: 2026, mes: 12, dia: 31 }, hora: '09:00' })
  })
  it('una tarea sin fecha pasa a "una vez" para hoy', () => {
    const r = aplicarEdicion({ tipo: 'pendiente', texto: 'Pagar' }, { seccion: 'recordatorioUna', texto: 'Pagar', fecha: null, hora: '18:00' }, HOY)
    expect(r).toMatchObject({ ok: true, accion: { tipo: 'recordatorio', dia: '12-30', anio: 2026, hora: '18:00' } })
  })
  it('de "una vez" a "todos los años" pierde el año y la hora', () => {
    const r = aplicarEdicion(ACCION, { ...edicionDe(ACCION, HOY), seccion: 'recordatorio' }, HOY)
    expect(r).toEqual({ ok: true, accion: { tipo: 'recordatorio', titulo: 'Llamar al médico', dia: '12-31', avisarDiasAntes: 30 } })
  })
  it('hora mal escrita', () => {
    expect(aplicarEdicion(ACCION, { ...edicionDe(ACCION, HOY), hora: '99:00' }, HOY)).toEqual({ ok: false, error: 'Revisá la hora.' })
  })
})

describe('prompt', () => {
  it('lleva la hora de ahora y manda "recordame" a recordatorioUna', async () => {
    expect(construirUsuario('x', [], await contextoContame(repo))).toContain('Hoy es miércoles 2026-12-30 y son las 10:20 (Montevideo).')
    expect(construirSistema()).toMatch(/"recordame", "avisame" o "haceme acordar".*`recordatorioUna`/)
  })
})
