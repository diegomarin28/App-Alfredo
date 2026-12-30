'use server'
import { revalidatePath } from 'next/cache'
import { requerirRol, SinPermiso } from '@/auth/session'
import { getRepo } from '@/data/getRepo'
import { ahora, hoy } from '@/domain/fechas'
import { conAnioDeInicio } from '@/domain/repeticion'
import { validarId } from '@/domain/ids'
import { agendaAlGuardar, cambioEdicion, validarMomento, validarRecordatorio, type EntradaRecordatorio } from '@/domain/recordatorios'

type Res = { ok: true } | { ok: false; error: string }

async function permitido(): Promise<Res> {
  try {
    await requerirRol('owner', 'familia') // R20
    return { ok: true }
  } catch (e) {
    if (e instanceof SinPermiso) return { ok: false, error: e.message }
    throw e
  }
}

export async function guardarRecordatorio(id: string | null, entrada: EntradaRecordatorio): Promise<Res> {
  const p = await permitido()
  if (!p.ok) return p
  const repo = await getRepo()
  const actual = id === null ? null : await repo.recordatorios.get(id)
  if (id !== null && !actual) return { ok: false, error: 'No existe ese recordatorio.' }
  // Semanal con días: guarda como inicio hoy, o el que ya tenía si ya era semanal con días.
  const desde = actual?.diasSemana?.length && actual.dia ? `${actual.anio ?? hoy().slice(0, 4)}-${actual.dia}` : hoy()
  const r = validarRecordatorio(entrada, actual !== null && actual.dia === null, desde)
  if (!r.ok) return r
  const anio = conAnioDeInicio(r.valor, actual, hoy())
  const valor = { ...r.valor, ...(anio !== undefined ? { anio } : {}) }
  const m = validarMomento(valor, actual, ahora())
  if (!m.ok) return m
  if (valor.hora && !(await repo.soportaHoras())) return { ok: false, error: 'Todavía no se puede elegir la hora.' }
  const agenda = agendaAlGuardar(valor, actual, ahora())
  if (actual) await repo.recordatorios.update(actual.id, { ...cambioEdicion(actual, valor), ...agenda })
  else await repo.recordatorios.create({ ...valor, ...(agenda.avisarEn && agenda.ocurrencia ? { avisarEn: agenda.avisarEn, ocurrencia: agenda.ocurrencia } : {}) })
  revalidatePath('/recordatorios')
  revalidatePath('/')
  return { ok: true }
}

export async function borrarRecordatorio(id: string): Promise<Res> {
  const p = await permitido()
  if (!p.ok) return p
  const repo = getRepo()
  if (!validarId(id) || !(await repo.recordatorios.get(id))) return { ok: false, error: 'Ese recordatorio ya no está.' }
  await repo.recordatorios.remove(id)
  revalidatePath('/recordatorios')
  revalidatePath('/')
  return { ok: true }
}
