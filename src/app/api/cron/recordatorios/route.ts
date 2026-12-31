import { NextResponse } from 'next/server'
import { autorizadoReloj, manejarCronPorHora } from '@/avisos/cron'
import { getPush } from '@/avisos/push'
import { getRepo } from '@/data/getRepo'
import { ahora } from '@/domain/fechas'

export const dynamic = 'force-dynamic'

/** Lo llama cada minuto el reloj de Supabase (migración 0012), solo si hay algo para mandar. */
export async function GET(req: Request) {
  const repo = getRepo()
  if (!(await autorizadoReloj(req, repo))) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  let push
  try {
    push = getPush()
  } catch (e) {
    console.error('[avisos] push no configurado', e)
    return NextResponse.json({ error: 'Push no configurado.' }, { status: 500 })
  }
  return manejarCronPorHora(req, { repo, push, ahora: ahora() })
}
