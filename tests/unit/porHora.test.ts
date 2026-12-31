// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { avisosDelDia } from '@/avisos/calcular'
import { manejarCron, manejarCronPorHora } from '@/avisos/cron'
import { enviarPorHora } from '@/avisos/porHora'
import { FakePushSender } from '@/avisos/push'
import { MemoryRepo } from '@/data/memoryRepo'
import type { Recordatorio } from '@/domain/tipos'

const t = (local: string) => new Date(`${local.replace(' ', 'T')}:00-03:00`)
const iso = (local: string) => t(local).toISOString()

let repo: MemoryRepo
let push: FakePushSender
const crear = (r: Partial<Recordatorio> = {}) => repo.recordatorios.create({
  titulo: 'Llamar al médico', dia: '12-31', anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, hora: '09:00', avisoMinutos: 0,
  avisarEn: iso('2026-12-31 09:00'), ocurrencia: iso('2026-12-31 09:00'), ...r,
})
const enviar = (local = '2026-12-31 09:00') => enviarPorHora({ repo, push, ahora: t(local) })

beforeEach(async () => {
  repo = new MemoryRepo()
  push = new FakePushSender()
  await repo.suscripciones.create({ endpoint: 'https://push.example/a', p256dh: 'k', auth: 'a' })
})

describe('enviarPorHora', () => {
  it('no manda antes de hora; a la hora manda uno solo y queda esperando "Listo"', async () => {
    const r = await crear()
    expect(await enviar('2026-12-31 08:59')).toEqual({ vencidos: 0, enviados: 0 })
    expect(await enviar()).toEqual({ vencidos: 1, enviados: 1 })
    expect(push.enviados.map((e) => e.payload)).toEqual([
      { titulo: 'Llamar al médico', cuerpo: 'Hoy a las 9:00', url: `/recordatorios?id=${r.id}`, urgente: true },
    ])
    const despues = (await repo.recordatorios.get(r.id))!
    expect(despues.avisadoDe).toBe(iso('2026-12-31 09:00'))
    expect(despues.avisarEn).toBeUndefined()
    await enviar('2026-12-31 09:01')
    expect(push.enviados).toHaveLength(1)
  })
  it('uno que se repite deja agendado el siguiente', async () => {
    const r = await crear({ dia: '12-01', repeticion: 'diaria' })
    await enviar()
    expect(await repo.recordatorios.get(r.id)).toMatchObject({ avisarEn: iso('2027-01-01 09:00'), ocurrencia: iso('2027-01-01 09:00') })
  })
  it('dos vueltas del reloj a la vez: un solo aviso', async () => {
    await crear()
    await Promise.all([enviar(), enviar()])
    expect(push.enviados).toHaveLength(1)
  })
  it('si falla el envío, no se da por avisado y reintenta a los 2 minutos', async () => {
    const r = await crear()
    push.fallar('https://push.example/a', 500)
    expect(await enviar()).toEqual({ vencidos: 1, enviados: 0 })
    expect((await repo.recordatorios.get(r.id))!.avisadoDe).toBeUndefined()
    push = new FakePushSender()
    await enviar('2026-12-31 09:01')
    expect(push.enviados).toHaveLength(0)
    await enviar('2026-12-31 09:02')
    expect(push.enviados).toHaveLength(1)
  })
  it('suscripción muerta: se borra y el recordatorio igual aparece en la app', async () => {
    const r = await crear()
    push.fallar('https://push.example/a', 410)
    await enviar()
    expect(await repo.suscripciones.list()).toHaveLength(0)
    expect((await repo.recordatorios.get(r.id))!.avisadoDe).toBe(iso('2026-12-31 09:00'))
  })
  it('un teléfono anda y otro falla: cuenta como avisado', async () => {
    await repo.suscripciones.create({ endpoint: 'https://push.example/b', p256dh: 'k', auth: 'a' })
    push.fallar('https://push.example/b', 500)
    await crear()
    await enviar()
    await enviar('2026-12-31 09:05')
    expect(push.enviados).toHaveLength(1)
  })
  it('si lo pospone mientras se manda, vale lo que eligió', async () => {
    const r = await crear()
    const original = push.enviar.bind(push)
    push.enviar = async (sub, a) => {
      await repo.recordatorios.update(r.id, { avisarEn: iso('2026-12-31 10:00') })
      return original(sub, a)
    }
    await enviar()
    const despues = (await repo.recordatorios.get(r.id))!
    expect(despues.avisarEn).toBe(iso('2026-12-31 10:00'))
    expect(despues.avisadoDe).toBeUndefined()
  })
  it('un error con uno no frena a los demás', async () => {
    const malo = await crear({ titulo: 'Malo', avisarEn: iso('2026-12-31 08:00') })
    await crear()
    const original = repo.cambiarSiAvisa.bind(repo)
    repo.cambiarSiAvisa = async (id, e, c) => { if (id === malo.id) throw new Error('base caída'); return original(id, e, c) }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await enviar()
    log.mockRestore()
    expect(push.enviados.map((e) => e.payload.titulo)).toEqual(['Llamar al médico'])
  })
  it('base sin la migración: no hace nada', async () => {
    await crear()
    repo.conHoras = false
    expect(await enviar()).toEqual({ vencidos: 0, enviados: 0 })
  })
})

describe('rutas del reloj', () => {
  beforeEach(() => { process.env.CRON_SECRET = 's3cret' })
  afterEach(() => { delete process.env.CRON_SECRET })
  const pedir = (auth?: string) => new Request('http://x/api/cron/recordatorios', { headers: auth ? { authorization: auth } : {} })

  it('sin el secreto o con otro: 401 y no manda', async () => {
    await crear()
    for (const auth of [undefined, 'Bearer otro']) {
      expect((await manejarCronPorHora(pedir(auth), { repo, push, ahora: t('2026-12-31 09:00') })).status).toBe(401)
    }
    expect(push.enviados).toHaveLength(0)
  })
  it('con el secreto manda', async () => {
    await crear()
    const res = await manejarCronPorHora(pedir('Bearer s3cret'), { repo, push, ahora: t('2026-12-31 09:00') })
    expect(await res.json()).toEqual({ vencidos: 1, enviados: 1 })
  })
  it('con el secreto propio de la base también manda; con uno parecido no', async () => {
    await crear()
    const propio = 'ab12'.repeat(16)
    repo.secretoReloj = propio
    const pedirCon = (s: string) => manejarCronPorHora(pedir(`Bearer ${s}`), { repo, push, ahora: t('2026-12-31 09:00') })
    expect((await pedirCon('ab13'.repeat(16))).status).toBe(401)
    expect(await (await pedirCon(propio)).json()).toEqual({ vencidos: 1, enviados: 1 })
  })
  it('lo que no tiene forma de secreto ni se consulta en la base', async () => {
    const mirar = vi.spyOn(repo, 'esSecretoReloj')
    expect((await manejarCronPorHora(pedir('Bearer otro'), { repo, push, ahora: t('2026-12-31 09:00') })).status).toBe(401)
    expect(mirar).not.toHaveBeenCalled()
  })
  it('el cron diario no repite los que tienen hora, y manda los atrasados', async () => {
    const r = await crear()
    expect(avisosDelDia({ fechas: [], vencimientos: [], recordatorios: [r] }, '2026-12-31')).toEqual([])
    await manejarCron(pedir('Bearer s3cret'), { repo, push, hoy: '2026-12-31', ahora: t('2026-12-31 11:00') })
    expect(push.enviados).toHaveLength(1)
  })
})
