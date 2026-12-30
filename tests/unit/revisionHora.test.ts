// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { FakePushSender } from '@/avisos/push'
import { enviarPorHora } from '@/avisos/porHora'
import { MemoryRepo } from '@/data/memoryRepo'
import { listoHora, posponerHora } from '@/domain/avisoHora'
import { agendaAlGuardar, mismoEstado, validarRecordatorio } from '@/domain/recordatorios'
import type { Recordatorio } from '@/domain/tipos'

const t = (local: string) => new Date(`${local.replace(' ', 'T')}:00-03:00`)
const iso = (local: string) => t(local).toISOString()
const diaria = (r: Partial<Recordatorio>): Recordatorio => ({
  id: 'r', titulo: 'Pastilla', dia: '12-01', anio: 2026, repeticion: 'diaria', avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0, ...r,
})

describe('posponer no se come el aviso que ya estaba agendado', () => {
  const ayerPendiente = diaria({ avisadoDe: iso('2026-12-29 09:00'), avisarEn: iso('2026-12-30 09:00'), ocurrencia: iso('2026-12-30 09:00') })
  it('todos los días a las 9: a las 8:30, "Mañana" deja el de hoy a las 9', () => {
    expect({ ...ayerPendiente, ...posponerHora(ayerPendiente, 'manana', t('2026-12-30 08:30')) })
      .toMatchObject({ avisarEn: iso('2026-12-30 09:00'), ocurrencia: iso('2026-12-30 09:00'), avisadoDe: null })
  })
  it('a las 8:30, "10 minutos" sí pospone', () => {
    expect(posponerHora(ayerPendiente, '10min', t('2026-12-30 08:30'))).toMatchObject({ avisarEn: iso('2026-12-30 08:40'), ocurrencia: iso('2026-12-29 09:00') })
  })
  it('1 hora antes: "Mañana" deja el aviso de las 8 de mañana', () => {
    const r = diaria({ avisoMinutos: 60, avisadoDe: iso('2026-12-30 09:00'), avisarEn: iso('2026-12-31 08:00'), ocurrencia: iso('2026-12-31 09:00') })
    expect({ ...r, ...posponerHora(r, 'manana', t('2026-12-30 08:05')) }).toMatchObject({ avisarEn: iso('2026-12-31 08:00'), ocurrencia: iso('2026-12-31 09:00') })
  })
  it('uno ya pospuesto se puede posponer más', () => {
    const r = diaria({ avisarEn: iso('2026-12-30 09:10'), ocurrencia: iso('2026-12-30 09:00') })
    expect(posponerHora(r, '1hora', t('2026-12-30 09:05')).avisarEn).toBe(iso('2026-12-30 10:05'))
  })
})

describe('si no se puede mandar, se sabe desde cuándo', () => {
  let repo: MemoryRepo
  let push: FakePushSender
  beforeEach(async () => {
    repo = new MemoryRepo()
    push = new FakePushSender()
    await repo.suscripciones.create({ endpoint: 'https://push/1', p256dh: 'p', auth: 'a' })
    await repo.recordatorios.create({ ...diaria({}), avisarEn: iso('2026-12-30 09:00'), ocurrencia: iso('2026-12-30 09:00') })
  })
  it('15 minutos fallando: hay un aviso atrasado; cuando sale, ya no', async () => {
    push.fallar('https://push/1', 403)
    for (let m = 0; m <= 15; m++) await enviarPorHora({ repo, push, ahora: t(`2026-12-30 09:${String(m).padStart(2, '0')}`) })
    expect(await repo.hayAvisoAtrasado(iso('2026-12-30 09:05'))).toBe(true)
    expect(await repo.hayAvisoAtrasado(iso('2026-12-30 08:59'))).toBe(false)
    push.fallar('https://push/1', 0)
    await enviarPorHora({ repo, push, ahora: t('2026-12-30 09:20') })
    expect(push.enviados).toHaveLength(1)
    expect(await repo.hayAvisoAtrasado(iso('2026-12-30 09:20'))).toBe(false)
  })
  it('el reloj no anda: también', async () => expect(await repo.hayAvisoAtrasado(iso('2026-12-30 09:00'))).toBe(true))
  it('posponer, "Listo" y cambiar la hora lo limpian', () => {
    const r = diaria({ avisarEn: iso('2026-12-30 09:12'), ocurrencia: iso('2026-12-30 09:00'), demoradoDesde: iso('2026-12-30 09:00') })
    const ahora = t('2026-12-30 09:11')
    const { ok, valor } = validarRecordatorio({ titulo: 'x', dia: 1, mes: 12, anio: 2026, repeticion: 'diaria', avisarDiasAntes: 0, hora: '15:00', avisoMinutos: 0 }) as { ok: true; valor: never }
    expect(ok).toBe(true)
    for (const c of [posponerHora(r, '10min', ahora), listoHora(r, ahora), agendaAlGuardar(valor, r, ahora)]) expect(c).toMatchObject({ demoradoDesde: null })
  })
})

describe('mismoEstado: Deshacer solo si nada cambió', () => {
  const e = { resueltoAnio: null, pospuestoHasta: null, avisarEn: '2026-12-31T12:00:00.000Z', ocurrencia: null, avisadoDe: null }
  it('compara instantes, no cómo están escritos', () => expect(mismoEstado(e, { ...e, avisarEn: '2026-12-31T12:00:00+00:00' })).toBe(true))
  it.each([[{ avisarEn: null }], [{ resueltoAnio: 2026 }], [{ pospuestoHasta: '2027-01-01' }], [{ avisadoDe: '2026-12-31T12:00:00Z' }]])('%j es otro', (x) => {
    expect(mismoEstado(e, { ...e, ...x })).toBe(false)
  })
})

it('una hora sin fecha no se pierde en silencio', () => {
  expect(validarRecordatorio({ titulo: 'x', dia: null, mes: null, avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0 }, true)).toEqual({ ok: false, error: 'Elegí el día.' })
})
