'use client'
import { useId, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Boton, BotonMas, CampoSelect, Chip, Field, Sheet, clasesFechaHora, clasesInput, clasesSelect } from '@/components/ui'
import { CampoDias } from '@/components/controles'
import CuandoCampo from '@/components/CuandoCampo'
import AvisoChips, { claveAviso, diasAviso, otroDesdeDias } from '@/components/AvisoChips'
import type { UnidadAviso } from '@/domain/avisoDias'
import { hoyMontevideo } from '@/domain/fechas'
import { AVISOS_HORA, entradaFecha, resumenAviso, valoresIniciales } from '@/domain/formRecordatorio'
import { REPETICIONES, diaDeSemana, diasMarcados, proximaDeRecordatorio } from '@/domain/repeticion'
import type { Repeticion } from '@/domain/tipos'
import { guardarRecordatorio } from './actions'

export interface Inicial {
  id: string; titulo: string; dia: string | null; avisarDiasAntes: number
  repeticion?: Repeticion; anio?: number; posponerDias?: number; diasSemana?: number[]; hora?: string; avisoMinutos?: number
}

interface Campos {
  titulo: string; fecha: string; hora: string; avisoMinutos: number; repeticion: Repeticion; dias: number[]
  aviso: string; otro: string; unidad: UnidadAviso
}

/** Fecha que se muestra al editar: la próxima vez (o la que tenía, si ya pasó). Vacía si no tiene. */
function fechaDe(r: Inicial, hoy: string): string {
  if (r.dia === null) return ''
  if (r.repeticion === 'semanal') return hoy
  return proximaDeRecordatorio(r, hoy) ?? `${r.anio ?? hoy.slice(0, 4)}-${r.dia}`
}

/** Un recordatorio viejo con "1 mes antes" conserva esa anticipación si le ponen hora. */
function minutosDe(r: Inicial): number {
  const m = r.avisoMinutos ?? r.avisarDiasAntes * 1440
  return AVISOS_HORA.some(([v]) => v === m) ? m : 0
}

/** Al abrir: uno nuevo es para hoy, una sola vez, a la próxima hora en punto. */
function campos(inicial: Inicial | undefined, ahora: Date, conHoras: boolean): Campos {
  const hoy = hoyMontevideo(ahora)
  if (!inicial) {
    const v = valoresIniciales(ahora)
    return { titulo: '', fecha: conHoras ? v.fecha : hoy, hora: conHoras ? v.hora : '', avisoMinutos: 0, repeticion: 'nunca', dias: [diaDeSemana(hoy)], aviso: 'mismo', otro: '', unidad: 'dias' }
  }
  const clave = claveAviso(inicial.avisarDiasAntes)
  return {
    titulo: inicial.titulo, fecha: fechaDe(inicial, hoy), hora: inicial.hora?.slice(0, 5) ?? '', avisoMinutos: minutosDe(inicial),
    repeticion: inicial.repeticion ?? 'anual',
    dias: inicial.repeticion === 'semanal' ? diasMarcados(inicial, hoy) : [diaDeSemana(hoy)],
    aviso: clave, ...(clave === 'otro' ? otroDesdeDias(inicial.avisarDiasAntes) : { otro: '', unidad: 'dias' as UnidadAviso }),
  }
}

/**
 * ahoraIso: hora del servidor al dibujar la pantalla. conHoras: false mientras la base no tenga las columnas de hora
 * (no se ofrece). Con `children` (ronda 6), la fila entera es el botón que abre la edición.
 */
export default function FormRecordatorio({ inicial, etiqueta, ahoraIso, conHoras, children, className = '' }: {
  inicial?: Inicial; etiqueta: string; ahoraIso: string; conHoras: boolean; children?: ReactNode; className?: string
}) {
  const router = useRouter()
  const idForm = useId()
  // la pantalla puede quedar abierta horas: se suma lo que pasó desde que se dibujó
  // (y desde que se volvió a pedir, si se recargó)
  const [base, setBase] = useState(() => ({ iso: ahoraIso, en: Date.now() }))
  if (base.iso !== ahoraIso) setBase({ iso: ahoraIso, en: Date.now() })
  const ahora = () => new Date(Date.parse(base.iso) + Date.now() - base.en)
  const [abierto, setAbierto] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [c, setC] = useState<Campos>(() => campos(inicial, new Date(ahoraIso), conHoras))
  const horaTocada = useRef(false)
  const cambiar = (x: Partial<Campos>) => { setError(''); setC((v) => ({ ...v, ...x })) }

  function abrir() {
    setError('')
    horaTocada.current = !!inicial
    setC(campos(inicial, ahora(), conHoras))
    setAbierto(true)
  }

  /** Mientras no haya tocado la hora: hoy va la próxima en punto; otro día, las 9. */
  function setFecha(fecha: string) {
    const v = valoresIniciales(ahora())
    cambiar({ fecha, ...(horaTocada.current || !c.hora ? {} : { hora: fecha !== hoyMontevideo(ahora()) ? '09:00' : v.fecha === fecha ? v.hora : '23:59' }) })
  }

  function setHora(hora: string) {
    horaTocada.current = true
    cambiar({ hora })
  }

  const semanal = c.repeticion === 'semanal'

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const mostrada = inicial ? { ...inicial, fechaMostrada: fechaDe(inicial, hoyMontevideo(ahora())) } : null
      const r = await guardarRecordatorio(inicial?.id ?? null, {
        titulo: c.titulo, ...entradaFecha(c.fecha, c.repeticion, mostrada), repeticion: c.repeticion,
        avisarDiasAntes: c.hora ? 0 : semanal ? 0 : diasAviso(c.aviso, c.otro, c.unidad),
        posponerDias: inicial?.posponerDias ?? 15,
        ...(semanal ? { diasSemana: c.dias } : {}),
        ...(c.hora ? { hora: c.hora, avisoMinutos: c.avisoMinutos } : {}),
      })
      if (!r.ok) { setError(r.error); return }
      setAbierto(false)
      router.refresh()
    } catch {
      setError('No se pudo guardar. Probá de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  const hoy = abierto ? hoyMontevideo(ahora()) : ''
  const resumen = abierto
    ? resumenAviso({ ...c, hora: c.hora || null, avisarDiasAntes: diasAviso(c.aviso, c.otro, c.unidad), diasSemana: c.dias }, ahora())
    : ''
  // uno viejo que ya pasó tiene que poder mostrar su fecha
  const min = c.repeticion === 'nunca' && !(inicial && c.fecha && c.fecha < hoy) ? hoy : undefined

  return (
    <>
      {children
        ? <button type="button" aria-label={etiqueta} data-editar onClick={abrir} className={`min-w-0 flex-1 text-left ${className}`}>{children}</button>
        : <BotonMas nombre={etiqueta} onClick={abrir} />}
      <Sheet abierto={abierto} onCerrar={() => setAbierto(false)} titulo={inicial ? 'Editar recordatorio' : 'Agregar recordatorio'}>
        <form onSubmit={guardar} className="space-y-4" noValidate>
          <Field label="¿Qué te recuerdo?">
            <input value={c.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} maxLength={80} className={clasesInput} autoComplete="off" />
          </Field>
          {semanal
            ? <CampoDias dias={c.dias} setDias={(dias) => cambiar({ dias })} />
            : <CuandoCampo etiqueta={c.repeticion === 'diaria' ? '¿Desde cuándo?' : '¿Cuándo?'} fecha={c.fecha} setFecha={setFecha} hoy={hoy} min={min} />}
          {conHoras && (
            <div role="group" aria-label="¿A qué hora?">
              <span aria-hidden="true" className="mb-1.5 block text-base font-semibold text-texto">¿A qué hora?</span>
              <div className="flex items-center gap-2.5">
                <div className="min-w-0 flex-1">
                  <input type="time" aria-label="Hora" value={c.hora} onChange={(e) => setHora(e.target.value)} className={clasesFechaHora} />
                </div>
                <Chip activo={!c.hora} aria-pressed={!c.hora} onClick={() => setHora(c.hora ? '' : '09:00')}>Sin hora</Chip>
              </div>
            </div>
          )}
          {c.hora ? (
            <CampoSelect id={`${idForm}-aviso`} label="Avisarme">
              {(p) => (
                <select {...p} value={c.avisoMinutos} onChange={(e) => cambiar({ avisoMinutos: Number(e.target.value) })} className={clasesSelect}>
                  {AVISOS_HORA.map(([m, t]) => <option key={m} value={m}>{t}</option>)}
                </select>
              )}
            </CampoSelect>
          ) : !semanal && (
            <AvisoChips
              mismoDia aviso={c.aviso} setAviso={(aviso) => cambiar({ aviso })} otro={c.otro} setOtro={(otro) => cambiar({ otro })}
              unidad={c.unidad} setUnidad={(unidad) => cambiar({ unidad })}
            />
          )}
          <CampoSelect id={`${idForm}-repite`} label="Se repite">
            {(p) => (
              <select {...p} value={c.repeticion} onChange={(e) => cambiar({ repeticion: e.target.value as Repeticion })} className={clasesSelect}>
                {REPETICIONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            )}
          </CampoSelect>
          {resumen && !error && <p data-resumen className="rounded-xl bg-tinte p-3 text-base font-semibold text-azul">{resumen}</p>}
          {error && <p role="alert" className="rounded-xl bg-urg-bg p-3 text-base text-urg-tx">{error}</p>}
          <Boton type="submit" disabled={enviando} className="w-full">Guardar</Boton>
        </form>
      </Sheet>
    </>
  )
}
