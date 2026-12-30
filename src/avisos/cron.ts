import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { Repo } from '@/data/repo'
import { avisosDelDia } from './calcular'
import { enviarATodos } from './enviar'
import { enviarPorHora } from './porHora'
import type { PushSender } from './push'

function igualesConstante(a: string, b: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(a), h(b))
}

/** R29: sin CRON_SECRET configurado, siempre 401 (falla cerrado). */
export function autorizado(req: Request): boolean {
  const secreto = process.env.CRON_SECRET
  if (!secreto) return false
  return igualesConstante(req.headers.get('authorization') ?? '', `Bearer ${secreto}`)
}

/** Con `ahora`, además manda los recordatorios con hora atrasados (respaldo si el reloj de cada minuto no anda). */
export async function manejarCron(req: Request, deps: { repo: Repo; push: PushSender; hoy: string; ahora?: Date }) {
  if (!autorizado(req)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  const { repo, push, hoy, ahora } = deps
  const [fechas, recordatorios, vencimientos, subs] = await Promise.all([
    repo.fechas.list(), repo.recordatorios.list(), repo.vencimientos.list(), repo.suscripciones.list(),
  ])
  const avisos = avisosDelDia({ fechas, recordatorios, vencimientos }, hoy)
  let enviados = 0
  let borradas = 0
  for (const aviso of avisos) {
    const r = await enviarATodos(repo, push, subs, aviso)
    enviados += r.enviados
    borradas += r.borradas
  }
  if (ahora) {
    try {
      await enviarPorHora({ repo, push, ahora })
    } catch (e) {
      console.error('[avisos] fallaron los recordatorios con hora', e)
    }
  }
  return NextResponse.json({ avisos: avisos.length, enviados, borradas })
}

export async function manejarCronPorHora(req: Request, deps: { repo: Repo; push: PushSender; ahora: Date }) {
  if (!autorizado(req)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  return NextResponse.json(await enviarPorHora(deps))
}
