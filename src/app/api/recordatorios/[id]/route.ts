import { NextResponse, type NextRequest } from 'next/server'
import { requerirRol, SinPermiso } from '@/auth/session'
import { getRepo } from '@/data/getRepo'
import { esCuantoHora, listoHora, posponerHora, textoCuando } from '@/domain/avisoHora'
import { ahora, hoy, posponer, resolver } from '@/domain/fechas'
import { antesDe, cambioResolver, destinoPosponer, mismoEstado, validarAccion, validarAntes } from '@/domain/recordatorios'

const yaCambio = () => NextResponse.json({ error: 'Ese recordatorio ya cambió, no se puede deshacer.' }, { status: 409 })

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    await requerirRol('owner', 'familia') // R20
  } catch (e) {
    if (e instanceof SinPermiso) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
  const { id } = await params
  const body = (await req.json().catch(() => null)) as { accion?: unknown; dias?: unknown; hasta?: unknown; cuanto?: unknown; antes?: unknown; despues?: unknown } | null
  const accion = validarAccion(body?.accion)
  if (!accion) return NextResponse.json({ error: 'Acción inválida.' }, { status: 400 })
  const repo = await getRepo()
  const actual = await repo.recordatorios.get(id)
  if (!actual) return NextResponse.json({ error: 'No existe ese recordatorio.' }, { status: 404 })
  let patch
  if (accion === 'restaurar') {
    const antes = validarAntes(body?.antes)
    const despues = validarAntes(body?.despues)
    if (!antes || !despues) return NextResponse.json({ error: 'No se pudo deshacer.' }, { status: 400 })
    // si lo editó, lo movió o ya volvió a avisar, deshacer pisaría eso
    if (!mismoEstado(antesDe(actual), despues)) return yaCambio()
    // sin hora no se nombran las columnas nuevas (la base puede no tenerlas)
    if (actual.hora && actual.avisarEn) {
      const cambiado = await repo.cambiarSiAvisa(id, actual.avisarEn, { ...antes, demoradoDesde: null })
      return cambiado ? NextResponse.json({ ...(await repo.recordatorios.get(id)), antes: antesDe(actual) }) : yaCambio()
    }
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
  const vez = actual.avisadoDe ?? actual.ocurrencia
  return NextResponse.json({
    ...guardado, antes: antesDe(actual), despues: antesDe(guardado),
    ...(actual.hora && accion === 'posponer' && guardado.avisarEn ? { vuelve: textoCuando(guardado.avisarEn, ahora()) } : {}),
    // "Listo" con el aviso adelantado, cuando todavía faltaba el de la hora
    ...(actual.hora && accion === 'resolver' && actual.avisadoDe && Date.parse(vez!) > ahora().getTime() ? { sinAvisoALaHora: true } : {}),
  })
}
