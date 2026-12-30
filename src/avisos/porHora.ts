import 'server-only'
import type { Repo } from '@/data/repo'
import { proximoAviso, textoCuando } from '@/domain/avisoHora'
import type { Recordatorio } from '@/domain/tipos'
import { enviarATodos } from './enviar'
import type { PushSender } from './push'

/** Mientras se manda, el recordatorio queda reservado este rato; si algo se corta, se reintenta después. */
const RESERVA_MS = 2 * 60_000

/** Manda los recordatorios con hora que ya tocan. Lo llama el reloj de cada minuto y, de respaldo, el cron diario. */
export async function enviarPorHora({ repo, push, ahora }: { repo: Repo; push: PushSender; ahora: Date }): Promise<{ vencidos: number; enviados: number }> {
  if (!(await repo.soportaHoras())) return { vencidos: 0, enviados: 0 }
  const vencidos = await repo.recordatoriosPorAvisar(ahora.toISOString())
  if (vencidos.length === 0) return { vencidos: 0, enviados: 0 }
  const subs = await repo.suscripciones.list()

  async function uno(r: Recordatorio): Promise<number> {
    const reserva = new Date(ahora.getTime() + RESERVA_MS).toISOString()
    if (!(await repo.cambiarSiAvisa(r.id, r.avisarEn!, { avisarEn: reserva, demoradoDesde: r.demoradoDesde ?? r.avisarEn }))) return 0 // lo tomó otra vuelta o lo cambió él
    const vez = r.ocurrencia ?? r.avisarEn!
    const { enviados, fallidos } = await enviarATodos(repo, push, subs, {
      titulo: r.titulo, cuerpo: textoCuando(vez, ahora), url: `/recordatorios?id=${r.id}`, urgente: true,
    })
    if (enviados === 0 && fallidos > 0) return 0 // queda la reserva: se reintenta
    const sigue = proximoAviso(r, ahora)
    // si lo pospuso, editó o marcó "Listo" mientras se mandaba, la reserva ya no está y vale lo suyo
    await repo.cambiarSiAvisa(r.id, reserva, { avisadoDe: vez, avisarEn: sigue?.avisarEn ?? null, ocurrencia: sigue?.ocurrencia ?? null, demoradoDesde: null })
    return enviados
  }

  let enviados = 0
  for (const r of vencidos) {
    try {
      enviados += await uno(r)
    } catch (e) {
      console.error('[avisos] falló un recordatorio con hora', e)
    }
  }
  return { vencidos: vencidos.length, enviados }
}
