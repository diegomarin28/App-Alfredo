import { NextResponse, type NextRequest } from 'next/server'
import { requerirRol, SinPermiso } from '@/auth/session'
import { getRepo } from '@/data/getRepo'
import { esCuantoHora, listoHora, posponerHora } from '@/domain/avisoHora'
import { ahora, hoy, posponer, resolver } from '@/domain/fechas'
import { antesDe, cambioResolver, destinoPosponer, validarAccion, validarAntes } from '@/domain/recordatorios'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    await requerirRol('owner', 'familia') // R20
  } catch (e) {
    if (e instanceof SinPermiso) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
  const { id } = await params
  const body = (await req.json().catch(() => null)) as { accion?: unknown; dias?: unknown; hasta?: unknown; cuanto?: unknown; antes?: unknown } | null
  const accion = validarAccion(body?.accion)
  if (!accion) return NextResponse.json({ error: 'Acción inválida.' }, { status: 400 })
  const repo = await getRepo()
  const actual = await repo.recordatorios.get(id)
  if (!actual) return NextResponse.json({ error: 'No existe ese recordatorio.' }, { status: 404 })
  let patch
  if (accion === 'restaurar') {
    const antes = validarAntes(body?.antes)
    if (!antes) return NextResponse.json({ error: 'No se pudo deshacer.' }, { status: 400 })
    // sin hora no se nombran las columnas nuevas (la base puede no tenerlas)
    patch = actual.hora ? antes : { resueltoAnio: antes.resueltoAnio, pospuestoHasta: antes.pospuestoHasta }
  } else if (actual.hora) {
    if (accion === 'posponer') {
      if (!esCuantoHora(body?.cuanto)) return NextResponse.json({ error: 'Elegí cuánto posponer.' }, { status: 400 })
      patch = posponerHora(actual, body.cuanto, ahora())
    } else {
      patch = listoHora(actual, ahora())
    }
  } else if (accion === 'posponer') {
    // cuánto: lo que eligió (días o una fecha); si no dice, su "posponer por defecto"
    const d = body?.dias === undefined && body?.hasta === undefined
      ? { ok: true as const, hasta: posponer(actual, hoy()).pospuestoHasta! }
      : destinoPosponer({ dias: body?.dias, hasta: body?.hasta }, hoy())
    if (!d.ok) return NextResponse.json({ error: d.error }, { status: 400 })
    patch = { pospuestoHasta: d.hasta }
  } else {
    patch = cambioResolver(resolver(actual, hoy()))
  }
  const guardado = await repo.recordatorios.update(id, patch)
  return NextResponse.json({ ...guardado, antes: antesDe(actual) })
}
