import { getRepo } from '@/data/getRepo'
import { ultimosGuardados } from '@/domain/ultimos'
import { ahora, hoy } from '@/domain/fechas'
import Contame from './Contame'

export const dynamic = 'force-dynamic'

export default async function Page() {
  return <Contame ultimos={await ultimosGuardados(getRepo())} hoy={hoy()} ahoraIso={ahora().toISOString()} />
}
