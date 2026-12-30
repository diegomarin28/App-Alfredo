import { NextResponse } from 'next/server'
import { autorizado, manejarCronPorHora } from '@/avisos/cron'
import { getPush } from '@/avisos/push'
import { getRepo } from '@/data/getRepo'
import { ahora } from '@/domain/fechas'

export const dynamic = 'force-dynamic'

/** Lo llama cada minuto el reloj de Supabase (supabase/manual/reloj_recordatorios.sql), solo si hay algo para mandar. */
export async function GET(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  let push
  try {
    push = getPush()
  } catch (e) {
    console.error('[avisos] push no configurado', e)
    return NextResponse.json({ error: 'Push no configurado.' }, { status: 500 })
  }
  return manejarCronPorHora(req, { repo: getRepo(), push, ahora: ahora() })
}
