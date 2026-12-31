import type { Recordatorio } from './tipos'
import { hoyMontevideo } from './fechas'
import { proximaDeRecordatorio } from './repeticion'

/** Recordatorios con hora: cuándo sale el próximo aviso y de qué vez es. Montevideo es siempre UTC-3. */

const MIN_MS = 60_000
export const MINUTOS_DIA = 1440
/** Lo máximo que se busca hacia adelante: la vez encontrada puede haber avisado ya, y la siguiente estar cerrada. */
const INTENTOS = 4

export interface Agenda { avisarEn: string; ocurrencia: string }
export type CambioAgenda = { avisarEn?: string | null; ocurrencia?: string | null; avisadoDe?: string | null; demoradoDesde?: string | null; resueltoAnio?: number }
export type CuantoHora = '10min' | '1hora' | 'manana'
export const esCuantoHora = (x: unknown): x is CuantoHora => x === '10min' || x === '1hora' || x === 'manana'

/** hora: HH:MM o HH:MM:SS (como la devuelve la base) */
export function instante(fecha: string, hora: string): Date {
  return new Date(`${fecha}T${hora.slice(0, 5)}:00-03:00`)
}

const masMinutos = (d: Date, minutos: number) => new Date(d.getTime() + minutos * MIN_MS)
const diaSiguiente = (fecha: string) => hoyMontevideo(masMinutos(instante(fecha, '12:00'), MINUTOS_DIA))

/** De 1 día en adelante avisa con esa anticipación y otra vez a la hora. */
function momentos(r: Recordatorio): number[] {
  const antes = r.avisoMinutos ?? 0
  return antes >= MINUTOS_DIA ? [0, antes] : [antes]
}

/** Primera vez cuyo aviso (`antes` minutos antes) es posterior a `ahora`, salteando las que son hasta `despuesDe`. */
function buscar(r: Recordatorio, ahora: Date, antes: number, despuesDe?: string): { aviso: Date; ocurrencia: Date } | null {
  if (!r.hora || r.dia === null) return null
  const cerrada = despuesDe ? new Date(despuesDe) : null
  const desde = masMinutos(ahora, antes)
  let dia = hoyMontevideo(cerrada && cerrada > desde ? cerrada : desde)
  for (let i = 0; i < INTENTOS; i++) {
    const fecha = proximaDeRecordatorio(r, dia)
    if (fecha === null) return null
    const ocurrencia = instante(fecha, r.hora)
    const aviso = masMinutos(ocurrencia, -antes)
    if (aviso > ahora && !(cerrada && ocurrencia <= cerrada)) return { aviso, ocurrencia }
    dia = diaSiguiente(fecha)
  }
  return null
}

const aAgenda = (x: { aviso: Date; ocurrencia: Date }): Agenda => ({ avisarEn: x.aviso.toISOString(), ocurrencia: x.ocurrencia.toISOString() })

export function proximoAviso(r: Recordatorio, ahora: Date, despuesDe?: string): Agenda | null {
  let mejor: { aviso: Date; ocurrencia: Date } | null = null
  for (const antes of momentos(r)) {
    const x = buscar(r, ahora, antes, despuesDe)
    if (x && (!mejor || x.aviso < mejor.aviso)) mejor = x
  }
  return mejor && aAgenda(mejor)
}

/** Al guardar: si la anticipación ya pasó pero todavía falta para la hora, avisa ya. */
export function agendaInicial(r: Recordatorio, ahora: Date): Agenda | null {
  const primera = buscar(r, ahora, 0)
  if (!primera) return null
  const yaPaso = momentos(r).every((antes) => masMinutos(primera.ocurrencia, -antes) <= ahora)
  return yaPaso ? aAgenda({ aviso: ahora, ocurrencia: primera.ocurrencia }) : proximoAviso(r, ahora)
}

/** Si antes de lo que pidió ya le toca otro aviso (la vez siguiente, o el de la hora), queda ese: no se pierde. */
export function posponerHora(r: Recordatorio, cuanto: CuantoHora, ahora: Date): CambioAgenda {
  const avisar = cuanto === '10min' ? masMinutos(ahora, 10)
    : cuanto === '1hora' ? masMinutos(ahora, 60)
      : instante(diaSiguiente(hoyMontevideo(ahora)), r.hora ?? '09:00')
  if (r.avisadoDe && r.avisarEn && Date.parse(r.avisarEn) > ahora.getTime() && Date.parse(r.avisarEn) <= avisar.getTime()) {
    return { avisarEn: r.avisarEn, ocurrencia: r.ocurrencia ?? r.avisarEn, avisadoDe: null }
  }
  return { avisarEn: avisar.toISOString(), ocurrencia: r.avisadoDe ?? r.ocurrencia ?? avisar.toISOString(), avisadoDe: null, demoradoDesde: null }
}

const mismoInstante = (a?: string, b?: string) => !!a && !!b && Date.parse(a) === Date.parse(b)

/** Ya salió el aviso adelantado y todavía falta, para la misma vez, el de la hora. */
export function faltaElDeLaHora(r: Recordatorio, ahora: Date): boolean {
  return mismoInstante(r.avisadoDe, r.ocurrencia) && !!r.avisarEn && Date.parse(r.avisarEn) > ahora.getTime()
}

/** "Listo": cierra la vez avisada (o la próxima, si todavía no avisó) y deja agendada la que sigue. En el aviso adelantado, igual avisa a la hora. */
export function listoHora(r: Recordatorio, ahora: Date): CambioAgenda {
  const vez = r.avisadoDe ?? r.ocurrencia
  if (faltaElDeLaHora(r, ahora)) return { avisadoDe: null }
  if ((r.repeticion ?? 'anual') === 'nunca') {
    const anio = vez ? Number(hoyMontevideo(new Date(vez)).slice(0, 4)) : r.anio
    return { avisadoDe: null, avisarEn: null, ocurrencia: null, demoradoDesde: null, ...(anio ? { resueltoAnio: anio } : {}) }
  }
  // ya avisó y lo agendado es de otra vez: eso sigue igual
  if (r.avisadoDe && r.ocurrencia && !mismoInstante(r.avisadoDe, r.ocurrencia)) return { avisadoDe: null }
  const sigue = proximoAviso(r, ahora, vez)
  return { avisadoDe: null, avisarEn: sigue?.avisarEn ?? null, ocurrencia: sigue?.ocurrencia ?? null, demoradoDesde: null }
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

/** "09:00:00" -> "9:00" */
export const horaCorta = (hora: string) => hora.slice(0, 5).replace(/^0/, '')

/** "Hoy a las 9:00", "Mañana a las 9:00", "Jueves 31/12 a las 9:00" */
export function textoCuando(ocurrencia: string, ahora: Date): string {
  const d = new Date(ocurrencia)
  const fecha = hoyMontevideo(d)
  const hoy = hoyMontevideo(ahora)
  const hora = horaCorta(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Montevideo', hour: '2-digit', minute: '2-digit' }).format(d))
  const [, m, dia] = fecha.split('-').map(Number)
  const cuando = fecha === hoy ? 'Hoy' : fecha === diaSiguiente(hoy) ? 'Mañana' : `${DIAS[instante(fecha, '12:00').getUTCDay()]} ${dia}/${m}`
  return `${cuando} a las ${hora}`
}
