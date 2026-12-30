import { agendaInicial, horaCorta, instante, MINUTOS_DIA } from './avisoHora'
import { hoyMontevideo } from './fechas'
import { DIAS_SEMANA } from './repeticion'
import type { Repeticion } from './tipos'
import { chipAviso } from './recordatorios'
import { MESES } from './validarFecha'

/** Lo que muestra y manda el formulario de Recordatorios. Puro, para probarlo sin pantalla. */

/** "Avisarme", con hora: minutos antes y cómo se dice. */
export const AVISOS_HORA: readonly (readonly [number, string])[] = [
  [0, 'A esa hora'], [60, '1 hora antes'], [1440, '1 día antes'], [4320, '3 días antes'], [10080, '1 semana antes'],
  [43200, '1 mes antes'], [86400, '2 meses antes'],
]
const HORA_DEL_CRON = 11

export const diaSiguienteDe = (fecha: string) => hoyMontevideo(new Date(instante(fecha, '12:00').getTime() + MINUTOS_DIA * 60_000))

/** Hoy a la próxima hora en punto; desde las 23, mañana a las 9. */
export function valoresIniciales(ahora: Date): { fecha: string; hora: string } {
  const hoy = hoyMontevideo(ahora)
  const h = horaDe(ahora) + 1
  return h > 23 ? { fecha: diaSiguienteDe(hoy), hora: '09:00' } : { fecha: hoy, hora: `${String(h).padStart(2, '0')}:00` }
}

function horaDe(d: Date): number {
  return Number(hhmm(d).slice(0, 2))
}
const hhmm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Montevideo', hour: '2-digit', minute: '2-digit' }).format(d)

function diaTexto(fecha: string, hoy: string): string {
  if (fecha === hoy) return 'hoy'
  const [a, m, d] = fecha.split('-').map(Number)
  const nombre = DIAS_SEMANA[(instante(fecha, '12:00').getUTCDay() + 6) % 7][2]
  if (fecha === diaSiguienteDe(hoy)) return `mañana, ${nombre} ${d},`
  const lejos = instante(fecha, '12:00').getTime() - instante(hoy, '12:00').getTime() > 330 * MINUTOS_DIA * 60_000
  return `el ${nombre} ${d} de ${MESES[m - 1].toLowerCase()}${lejos ? ` de ${a}` : ''}`
}

function dias(ds: number[]): string {
  const n = ds.map((d) => { const nombre = DIAS_SEMANA[d - 1][2]; return nombre.endsWith('s') ? nombre : `${nombre}s` })
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}

function cada(rep: Repeticion, fecha: string, diasSemana: number[]): string {
  const [, m, d] = fecha.split('-').map(Number)
  if (rep === 'diaria' || (rep === 'semanal' && diasSemana.length === 7)) return 'todos los días'
  if (rep === 'semanal') return `los ${dias(diasSemana)}`
  if (rep === 'mensual') return `el ${d} de cada mes`
  return `cada año, el ${d} de ${MESES[m - 1].toLowerCase()},`
}

export interface DatosResumen {
  fecha: string; hora: string | null; avisoMinutos: number; avisarDiasAntes: number; repeticion: Repeticion; diasSemana?: number[]
}

/** "Te aviso mañana, jueves 31, a las 9:00." Vacío si todavía falta un dato o ya pasó. */
export function resumenAviso(v: DatosResumen, ahora: Date): string {
  const hoy = hoyMontevideo(ahora)
  const semanal = v.repeticion === 'semanal'
  if (!v.fecha && !semanal) return ''
  const fecha = v.fecha || hoy
  const ds = v.diasSemana ?? []
  if (semanal && ds.length === 0) return ''
  if (v.hora === null) {
    const n = semanal ? 0 : v.avisarDiasAntes
    if (Number.isNaN(n) || (v.repeticion === 'nunca' && fecha < hoy)) return ''
    if (n > 0) return `Te aviso todos los días desde ${chipAviso(n)}, cerca de las 11.`
    if (v.repeticion !== 'nunca') return `Te aviso ${cada(v.repeticion, fecha, ds)} cerca de las 11.`
    if (fecha === hoy && horaDe(ahora) >= HORA_DEL_CRON) return 'Los avisos sin hora de hoy ya salieron. Si querés que te avise, elegí una hora.'
    return `Te aviso ${diaTexto(fecha, hoy)} cerca de las 11.`
  }
  const antes = AVISOS_HORA.find(([m]) => m === v.avisoMinutos)?.[1] ?? ''
  const hora = horaCorta(v.hora)
  if (v.repeticion !== 'nunca') {
    const c = cada(v.repeticion, fecha, ds)
    if (v.avisoMinutos === 0) return `Te aviso ${c} a las ${hora}.`
    if (v.avisoMinutos < MINUTOS_DIA) return `Te aviso ${c.replace(/,$/, '')}, ${antes} de las ${hora}.`
    return `Te aviso ${c} a las ${hora}, y también ${antes}.`
  }
  const a = agendaInicial({
    id: '', titulo: '', dia: fecha.slice(5), anio: Number(fecha.slice(0, 4)), repeticion: 'nunca', avisarDiasAntes: 0, hora: v.hora, avisoMinutos: v.avisoMinutos,
  }, ahora)
  if (!a) return ''
  const aviso = new Date(a.avisarEn)
  if (aviso.getTime() <= ahora.getTime()) return `Te aviso apenas lo guardes, porque falta menos de ${antes.replace(' antes', '')}.`
  const cuando = `Te aviso ${diaTexto(hoyMontevideo(aviso), hoy)} a las ${horaCorta(hhmm(aviso))}`
  if (a.avisarEn === a.ocurrencia) return `${cuando}.`
  return `${cuando} (${antes})${v.avisoMinutos >= MINUTOS_DIA ? ' y otra vez a la hora' : ''}.`
}

export interface FechaInicial { dia: string | null; anio?: number; repeticion?: Repeticion; fechaMostrada: string }

/** Día, mes y año a mandar. Al editar sin tocar la fecha va lo que ya tenía: así uno anual sigue sin año. */
export function entradaFecha(fecha: string, repeticion: Repeticion, inicial: FechaInicial | null): { dia: number | null; mes: number | null; anio: number | null } {
  if (!fecha) return { dia: null, mes: null, anio: null }
  const [anio, mes, dia] = fecha.split('-').map(Number)
  if (inicial?.dia && fecha === inicial.fechaMostrada && repeticion === (inicial.repeticion ?? 'anual')) {
    const [m, d] = inicial.dia.split('-').map(Number)
    return { dia: d, mes: m, anio: inicial.anio ?? null }
  }
  return { dia, mes, anio }
}
