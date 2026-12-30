// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRepo } from '@/data/memoryRepo'
import { setAhoraDePrueba } from '@/domain/fechas'
import type { EntradaRecordatorio } from '@/domain/recordatorios'

let sesion: { rol: 'owner' | 'familia' } | null = null
let repo = new MemoryRepo()
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/data/getRepo', () => ({ getRepo: () => repo }))
vi.mock('@/auth/session', async (orig) => {
  const real = await orig<typeof import('@/auth/session')>()
  return {
    ...real,
    requerirRol: async (...roles: ('owner' | 'familia')[]) => {
      if (!sesion) throw new real.SinPermiso(401)
      if (!roles.includes(sesion.rol)) throw new real.SinPermiso(403)
      return sesion
    },
  }
})
const { guardarRecordatorio, borrarRecordatorio } = await import('@/app/(app)/recordatorios/actions')

const iso = (local: string) => new Date(`${local.replace(' ', 'T')}:00-03:00`).toISOString()
const medico: EntradaRecordatorio = { titulo: 'Llamar al médico', dia: 31, mes: 12, anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0 }
const unico = async () => (await repo.recordatorios.list())[0]

beforeEach(() => {
  repo = new MemoryRepo()
  sesion = { rol: 'owner' }
  setAhoraDePrueba(iso('2026-12-30 10:20'))
})
afterEach(() => setAhoraDePrueba(null))

describe('guardarRecordatorio con hora', () => {
  it('nuevo: guarda la hora y agenda el aviso', async () => {
    expect(await guardarRecordatorio(null, medico)).toEqual({ ok: true })
    expect(await unico()).toMatchObject({ dia: '12-31', anio: 2026, repeticion: 'nunca', hora: '09:00', avisoMinutos: 0, avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00') })
  })
  it('semanal con hora', async () => {
    await guardarRecordatorio(null, { ...medico, dia: null, mes: null, anio: null, repeticion: 'semanal', diasSemana: [2, 4] })
    expect(await unico()).toMatchObject({ hora: '09:00', diasSemana: [2, 4], avisarEn: iso('2026-12-31 09:00') })
  })
  it('fecha u hora pasada, y 29/2 que no existe: lo dice y no guarda', async () => {
    const error = async (e: Partial<EntradaRecordatorio>) => { const r = await guardarRecordatorio(null, { ...medico, ...e }); return r.ok ? null : r.error }
    expect(await error({ dia: 29 })).toBe('Esa fecha ya pasó.')
    expect(await error({ dia: 29, hora: null })).toBe('Esa fecha ya pasó.')
    expect(await error({ dia: 30, hora: '10:20' })).toBe('Esa hora ya pasó.')
    expect(await error({ dia: 29, mes: 2, anio: 2027 })).toBe('Febrero de 2027 no tiene 29 días.')
    expect(await error({ hora: '25:00' })).toBe('Revisá la hora.')
    expect(await error({ avisoMinutos: -1 })).toBe('Elegí cuándo avisarte.')
    expect(await repo.recordatorios.list()).toEqual([])
  })
  it('cambiar solo el título no toca lo agendado ni lo avisado', async () => {
    await repo.recordatorios.create({ titulo: 'Medico', dia: '12-30', anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, posponerDias: 15, hora: '09:00:00', avisoMinutos: 0, avisadoDe: iso('2026-12-30 09:00') })
    const antes = await unico()
    expect(await guardarRecordatorio(antes.id, { ...medico, dia: 30 })).toEqual({ ok: true })
    expect(await unico()).toEqual({ ...antes, titulo: 'Llamar al médico', hora: '09:00' })
  })
  it('cambiar la hora vuelve a agendar y cierra lo avisado', async () => {
    await guardarRecordatorio(null, medico)
    const { id } = await unico()
    await repo.recordatorios.update(id, { avisadoDe: iso('2026-12-30 09:00') })
    await guardarRecordatorio(id, { ...medico, hora: '15:30' })
    expect(await unico()).toMatchObject({ hora: '15:30', avisarEn: iso('2026-12-31 15:30') })
    expect(await unico()).not.toHaveProperty('avisadoDe')
  })
  it('sacarle la hora borra todo lo de la hora', async () => {
    await guardarRecordatorio(null, medico)
    await guardarRecordatorio((await unico()).id, { ...medico, hora: null })
    for (const k of ['hora', 'avisoMinutos', 'avisarEn', 'ocurrencia', 'avisadoDe']) expect(await unico()).not.toHaveProperty(k)
  })
})

describe('guardarRecordatorio sin hora: como siempre', () => {
  it('editar el título de uno que ya pasó, o de uno sin fecha, se puede', async () => {
    const viejo = await repo.recordatorios.create({ titulo: 'Viejo', dia: '11-20', anio: 2026, repeticion: 'nunca', avisarDiasAntes: 7 })
    expect(await guardarRecordatorio(viejo.id, { titulo: 'Viejo 2', dia: 20, mes: 11, anio: 2026, repeticion: 'nunca', avisarDiasAntes: 7 })).toEqual({ ok: true })
    const sinFecha = await repo.recordatorios.create({ titulo: 'Pasajes', dia: null, avisarDiasAntes: 60 })
    expect(await guardarRecordatorio(sinFecha.id, { titulo: 'Pasajes 2', dia: null, mes: null, avisarDiasAntes: 60 })).toEqual({ ok: true })
  })
  it('base sin la migración: guarda sin mandar columnas nuevas, y con hora avisa que no se puede', async () => {
    repo.conHoras = false
    const crear = vi.spyOn(repo.recordatorios, 'create')
    expect(await guardarRecordatorio(null, { ...medico, hora: null })).toEqual({ ok: true })
    for (const k of ['hora', 'avisoMinutos', 'avisarEn', 'ocurrencia', 'avisadoDe']) expect(crear.mock.calls[0][0]).not.toHaveProperty(k)
    expect(await guardarRecordatorio(null, medico)).toEqual({ ok: false, error: 'Todavía no se puede elegir la hora.' })
  })
})

describe('borrarRecordatorio', () => {
  it.each(['owner', 'familia'] as const)('%s puede', async (rol) => {
    sesion = { rol }
    const r = await repo.recordatorios.create({ titulo: 'X', dia: '12-31', avisarDiasAntes: 1 })
    expect(await borrarRecordatorio(r.id)).toEqual({ ok: true })
    expect(await repo.recordatorios.list()).toEqual([])
  })
  it('sin sesión no; uno que no está, tampoco', async () => {
    const r = await repo.recordatorios.create({ titulo: 'X', dia: '12-31', avisarDiasAntes: 1 })
    expect(await borrarRecordatorio('c0ffee00-0000-4000-8000-000000000000')).toEqual({ ok: false, error: 'Ese recordatorio ya no está.' })
    sesion = null
    expect((await borrarRecordatorio(r.id)).ok).toBe(false)
    expect(await repo.recordatorios.list()).toHaveLength(1)
  })
})
