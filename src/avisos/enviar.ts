import 'server-only'
import type { Repo } from '@/data/repo'
import type { Suscripcion } from '@/domain/tipos'
import type { Aviso } from './calcular'
import type { PushSender } from './push'

export interface Resultado { enviados: number; borradas: number; fallidos: number }

/** Manda un aviso a cada suscripción de `subs`. Las muertas (404/410) se borran de la base y de `subs`. */
export async function enviarATodos(repo: Repo, push: PushSender, subs: Suscripcion[], aviso: Aviso): Promise<Resultado> {
  const r: Resultado = { enviados: 0, borradas: 0, fallidos: 0 }
  for (const sub of [...subs]) {
    try {
      await push.enviar(sub, aviso)
      r.enviados++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        await repo.suscripciones.remove(sub.id)
        subs.splice(subs.indexOf(sub), 1)
        r.borradas++
        continue
      }
      r.fallidos++
      console.error('[avisos] no se pudo enviar', status ?? e)
    }
  }
  return r
}
