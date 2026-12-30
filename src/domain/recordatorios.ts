import { cantidad } from './cantidades'
import type { Recordatorio, Repeticion } from './tipos'
import { posponerPor, proximaDeRecordatorio, validarDiasSemana } from './repeticion'
import { agendaInicial, instante } from './avisoHora'
import { hoyMontevideo } from './fechas'
import { MESES, validarDiaMes } from './validarFecha'

export function chipAviso(dias: number): string {
  if (dias === 0) return 'ese día'
  if (dias >= 30 && dias % 30 === 0) return `${cantidad(dias / 30, 'mes')} antes`
  if (dias >= 7 && dias % 7 === 0) return `${cantidad(dias / 7, 'semana')} antes`
  return `${cantidad(dias, 'día')} antes`
}

/** "12-25" -> "25 de diciembre"; null -> "Fecha a cargar". */
export function fechaLarga(dia: string | null): string {
  if (dia === null) return 'Fecha a cargar'
  const [m, d] = dia.split('-').map(Number)
  return `${d} de ${MESES[m - 1].toLowerCase()}`
}

export function validarAccion(x: unknown): 'posponer' | 'resolver' | 'restaurar' | null {
  return x === 'posponer' || x === 'resolver' || x === 'restaurar' ? x : null
}

export const MAX_TITULO = 80

export interface EntradaRecordatorio {
  titulo: string; dia: number | null; mes: number | null; avisarDiasAntes: number
  /** falta = todos los años */
  repeticion?: Repeticion
  /** obligatorio si no se repite */
  anio?: number | null
  /** "Posponer" por defecto (días); falta = 15 */
  posponerDias?: number
  /** semanal: días marcados (1 = lunes … 7 = domingo); con días no se piden día, mes ni año y avisa ese mismo día */
  diasSemana?: number[] | null
  /** HH:MM; vacía = sin hora (aviso diario de las 11) */
  hora?: string | null
  /** con hora: minutos antes (falta = a esa hora) */
  avisoMinutos?: number
}
export interface ValorRecordatorio {
  titulo: string; dia: string | null; avisarDiasAntes: number; repeticion: Repeticion; anio?: number; posponerDias: number
  diasSemana?: number[]
  hora?: string
  avisoMinutos?: number
}
export type ResultadoRecordatorio = { ok: true; valor: ValorRecordatorio } | { ok: false; error: string }

export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const MAX_AVISO_MINUTOS = 525_600

/** La hora y cuánto antes avisar; sin hora, nada. */
function validarHora(e: EntradaRecordatorio): { ok: true; valor: { hora?: string; avisoMinutos?: number } } | { ok: false; error: string } {
  const hora = (e.hora ?? '').trim()
  if (!hora) return { ok: true, valor: {} }
  if (!HORA.test(hora)) return { ok: false, error: 'Revisá la hora.' }
  const n = e.avisoMinutos ?? 0
  if (!Number.isInteger(n) || n < 0 || n > MAX_AVISO_MINUTOS) return { ok: false, error: 'Elegí cuándo avisarte.' }
  return { ok: true, valor: { hora, avisoMinutos: n } }
}

const REPS: Repeticion[] = ['nunca', 'diaria', 'semanal', 'mensual', 'anual']

/**
 * permitirSinFecha: solo al editar un recordatorio que todavía no tiene fecha (dia null).
 * desde (YYYY-MM-DD): fecha de inicio que guardan los semanales con días marcados (hoy, o la que ya tenían).
 */
export function validarRecordatorio(e: EntradaRecordatorio, permitirSinFecha = false, desde?: string): ResultadoRecordatorio {
  const titulo = typeof e.titulo === 'string' ? e.titulo.trim() : ''
  if (!titulo) return { ok: false, error: 'Escribí el título.' }
  if (titulo.length > MAX_TITULO) return { ok: false, error: `El título puede tener hasta ${MAX_TITULO} letras.` }
  const h = validarHora(e)
  if (!h.ok) return h
  if (e.repeticion === 'semanal' && e.diasSemana != null && desde) {
    const ds = validarDiasSemana(e.diasSemana)
    if (!ds.ok) return ds
    const posponerDias = e.posponerDias ?? 15
    if (!Number.isInteger(posponerDias) || posponerDias < 1 || posponerDias > 365) return { ok: false, error: 'Elegí cuánto posponer.' }
    return {
      ok: true,
      valor: { titulo, dia: desde.slice(5), avisarDiasAntes: 0, repeticion: 'semanal', anio: Number(desde.slice(0, 4)), posponerDias, diasSemana: ds.valor, ...h.valor },
    }
  }
  let dia: string | null = null
  if (e.dia === null && e.mes === null) {
    if (h.valor.hora) return { ok: false, error: 'Elegí el día.' }
    if (!permitirSinFecha) return { ok: false, error: 'Elegí el día y el mes.' }
  } else if (e.dia === null || e.mes === null) {
    return { ok: false, error: 'Elegí el día y el mes.' }
  } else {
    const dm = validarDiaMes(e.dia, e.mes)
    if (!dm.ok) return dm
    dia = dm.valor
  }
  const n = e.avisarDiasAntes
  if (!Number.isInteger(n) || n < 0 || n > 365) return { ok: false, error: 'Los días de aviso tienen que ser entre 0 y 365.' }
  const repeticion = e.repeticion ?? 'anual'
  if (!REPS.includes(repeticion)) return { ok: false, error: 'Elegí si se repite.' }
  const anio = e.anio != null && !Number.isNaN(e.anio) ? e.anio : null
  if (repeticion === 'nunca' && dia !== null && anio === null) return { ok: false, error: 'Elegí el año.' }
  if (anio !== null && (!Number.isInteger(anio) || anio < 1900 || anio > 2200)) return { ok: false, error: 'Revisá el año.' }
  const bisiesto = anio !== null && ((anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0)
  if (dia === '02-29' && anio !== null && !bisiesto && repeticion === 'nunca') return { ok: false, error: `Febrero de ${anio} no tiene 29 días.` }
  const posponerDias = e.posponerDias ?? 15
  if (!Number.isInteger(posponerDias) || posponerDias < 1 || posponerDias > 365) return { ok: false, error: 'Elegí cuánto posponer.' }
  return { ok: true, valor: { titulo, dia, avisarDiasAntes: n, repeticion, ...(anio !== null ? { anio } : {}), posponerDias, ...(dia !== null ? h.valor : {}) } }
}

const conHoraCorta = (hora?: string) => (hora ? hora.slice(0, 5) : '')

/** Si cambia cuándo es (fecha, repetición u hora), sin mirar con cuánta anticipación avisa. */
function cambiaCuando(v: Partial<ValorRecordatorio>, actual: Recordatorio): boolean {
  return (v.dia ?? null) !== actual.dia || (v.repeticion ?? 'anual') !== (actual.repeticion ?? 'anual') || (v.anio ?? null) !== (actual.anio ?? null)
    || (v.diasSemana ?? []).join() !== (actual.diasSemana ?? []).join() || conHoraCorta(v.hora) !== conHoraCorta(actual.hora)
}

/** Lo que es una sola vez no puede ser en el pasado; al editar uno viejo sin moverlo, sí. */
export function validarMomento(v: ValorRecordatorio, actual: Recordatorio | null, ahora: Date): { ok: true } | { ok: false; error: string } {
  if (v.repeticion !== 'nunca' || v.dia === null || (actual && !cambiaCuando(v, actual))) return { ok: true }
  const fecha = `${v.anio}-${v.dia}`
  if (fecha < hoyMontevideo(ahora)) return { ok: false, error: 'Esa fecha ya pasó.' }
  if (v.hora && instante(fecha, v.hora) <= ahora) return { ok: false, error: 'Esa hora ya pasó.' }
  return { ok: true }
}

/**
 * Lo agendado que hay que guardar junto con `v`. Vacío si nunca tuvo hora (así no se nombra ninguna columna nueva) o si
 * no cambió nada de cuándo avisar.
 */
export function agendaAlGuardar(v: ValorRecordatorio, actual: Recordatorio | null, ahora: Date) {
  if (!v.hora) return actual?.hora ? { hora: null, avisoMinutos: null, avisarEn: null, ocurrencia: null, avisadoDe: null, demoradoDesde: null } : {}
  if (actual?.hora && !cambiaCuando(v, actual) && (v.avisoMinutos ?? 0) === (actual.avisoMinutos ?? 0)) return {}
  const a = agendaInicial({ id: '', ...v }, ahora)
  return { avisarEn: a?.avisarEn ?? null, ocurrencia: a?.ocurrencia ?? null, ...(actual ? { avisadoDe: null, demoradoDesde: null } : {}) }
}

/** Hasta cuándo posponer: N días desde hoy, o una fecha elegida (que sea después de hoy). */
export function destinoPosponer(p: { dias?: unknown; hasta?: unknown }, hoyStr: string): { ok: true; hasta: string } | { ok: false; error: string } {
  if (typeof p.hasta === 'string') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.hasta) || p.hasta <= hoyStr) return { ok: false, error: 'Elegí una fecha después de hoy.' }
    return { ok: true, hasta: p.hasta }
  }
  if (typeof p.dias === 'number' && Number.isInteger(p.dias) && p.dias >= 1 && p.dias <= 365) {
    return { ok: true, hasta: posponerPor({ id: '', titulo: '', dia: null, avisarDiasAntes: 1 }, hoyStr, p.dias).pospuestoHasta! }
  }
  return { ok: false, error: 'Elegí cuánto posponer.' }
}

/** Cambio a guardar al editar: si cambia la fecha o el aviso, se limpia lo resuelto/pospuesto. */
export function cambioEdicion(actual: Recordatorio, v: { titulo: string; dia: string | null; avisarDiasAntes: number } & Partial<ValorRecordatorio>) {
  const cambia = v.dia !== actual.dia || v.avisarDiasAntes !== actual.avisarDiasAntes
    || (v.repeticion ?? 'anual') !== (actual.repeticion ?? 'anual') || (v.anio ?? null) !== (actual.anio ?? null)
    || (v.diasSemana ?? []).join() !== (actual.diasSemana ?? []).join()
    || conHoraCorta(v.hora) !== conHoraCorta(actual.hora)
  // sin año (no "nunca"): borrar el que tenía; sin días marcados: borrar los que tenía
  const anio = v.repeticion && v.anio === undefined && actual.anio !== undefined ? { anio: null } : {}
  const dias = v.diasSemana === undefined && actual.diasSemana !== undefined ? { diasSemana: null } : {}
  return { ...v, ...anio, ...dias, ...(cambia ? { pospuestoHasta: null, resueltoAnio: null } : {}) }
}

/** Cambio a guardar al resolver: marca el año y borra cualquier posposición vieja. */
export function cambioResolver(resuelto: Recordatorio) {
  return { resueltoAnio: resuelto.resueltoAnio ?? null, pospuestoHasta: resuelto.pospuestoHasta ?? null }
}

/** "Se repiten todos los años": por próxima ocurrencia desde hoy, los sin fecha al final, empate por título. */
export function ordenarAnuales<R extends Pick<Recordatorio, 'titulo' | 'dia' | 'repeticion' | 'anio'>>(rs: R[], hoyStr: string): R[] {
  const clave = (r: R) => proximaDeRecordatorio(r, hoyStr) ?? (r.dia === null ? '9999-99-99' : '9999-99-98')
  return [...rs].sort((a, b) => clave(a).localeCompare(clave(b)) || a.titulo.localeCompare(b.titulo, 'es'))
}

/** Lo que cambian "Listo" y "Posponer": lo que hay que reponer para deshacerlos. */
export interface Antes {
  resueltoAnio: number | null; pospuestoHasta: string | null; avisarEn: string | null; ocurrencia: string | null; avisadoDe: string | null
}

export function antesDe(r: Recordatorio): Antes {
  return {
    resueltoAnio: r.resueltoAnio ?? null, pospuestoHasta: r.pospuestoHasta ?? null,
    avisarEn: r.avisarEn ?? null, ocurrencia: r.ocurrencia ?? null, avisadoDe: r.avisadoDe ?? null,
  }
}

/** Si el recordatorio sigue como lo dejó la acción que se quiere deshacer (la base escribe los instantes distinto). */
export function mismoEstado(a: Antes, b: Antes): boolean {
  const ms = (x: string | null) => (x === null ? null : Date.parse(x))
  return a.resueltoAnio === b.resueltoAnio && a.pospuestoHasta === b.pospuestoHasta
    && ms(a.avisarEn) === ms(b.avisarEn) && ms(a.ocurrencia) === ms(b.ocurrencia) && ms(a.avisadoDe) === ms(b.avisadoDe)
}

/** Valida lo que vuelve del teléfono para deshacer; solo deja pasar esos campos. */
export function validarAntes(x: unknown): Antes | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const dia = (v: unknown) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))
  const inst = (v: unknown) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)))
  if (!(o.resueltoAnio === null || Number.isInteger(o.resueltoAnio)) || !dia(o.pospuestoHasta)) return null
  if (!inst(o.avisarEn) || !inst(o.ocurrencia) || !inst(o.avisadoDe)) return null
  return { resueltoAnio: o.resueltoAnio, pospuestoHasta: o.pospuestoHasta, avisarEn: o.avisarEn, ocurrencia: o.ocurrencia, avisadoDe: o.avisadoDe } as Antes
}
