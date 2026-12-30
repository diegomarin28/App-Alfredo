'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Boton, Sheet, clasesFechaHora } from '@/components/ui'
import { Icono } from '@/components/iconos'
import type { CuantoHora } from '@/domain/avisoHora'
import { OPCIONES_POSPONER, posponerMarcado } from '@/domain/posponer'
import type { Antes } from '@/domain/recordatorios'
import { cantidad } from '@/domain/cantidades'

export interface ItemActivo {
  id: string; titulo: string; fecha: string; dias: number; posponerDias: number
  /** con hora: cuándo es ("Hoy a las 9:00") y, si lo pospuso, cuándo vuelve a avisar */
  hora?: { cuando: string; vuelve?: string }
}

type Posponer = { dias: number } | { hasta: string } | { cuanto: CuantoHora }

/** "2026-12-20" -> "20 de diciembre" */
function diaLargo(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1]}`
}

/**
 * "Posponer": hoja chica para elegir cuánto, siempre de menor a mayor: 1 día · 3 días · 1 semana · 15 días · 1 mes ·
 * Elegir fecha. La opción por defecto del recordatorio aparece marcada en su lugar (ronda 5).
 */
function HojaPosponer({ item, onCerrar, onElegir }: { item: ItemActivo | null; onCerrar: () => void; onElegir: (p: Posponer) => void }) {
  const [eleccion, setEleccion] = useState<string>('')
  const [fecha, setFecha] = useState('')
  const actual = eleccion || String(posponerMarcado(item?.posponerDias ?? 15, item?.dias ?? 0))
  return (
    <Sheet abierto={item !== null} onCerrar={() => { setEleccion(''); onCerrar() }} titulo={`Posponer ${item?.titulo ?? ''}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onElegir(actual === 'fecha' ? { hasta: fecha } : { dias: Number(actual) })
          setEleccion('')
        }}
      >
        <div role="radiogroup" aria-label="¿Cuánto?" className="overflow-hidden rounded-2xl border border-borde">
          {[...OPCIONES_POSPONER.map(([d, t]) => [String(d), t] as const), ['fecha', 'Elegir fecha'] as const].map(([v, t]) => (
            <label key={v} className="flex min-h-12 cursor-pointer items-center gap-3 px-4 text-base [&:not(:first-child)]:border-t [&:not(:first-child)]:border-borde">
              <input type="radio" name="cuanto" value={v} checked={actual === v} onChange={() => setEleccion(v)} className="size-5 accent-azul" />
              {t}
            </label>
          ))}
        </div>
        {actual === 'fecha' && (
          <input type="date" aria-label="Hasta" value={fecha} onChange={(e) => setFecha(e.target.value)} className={clasesFechaHora} />
        )}
        <Boton type="submit" className="w-full" disabled={actual === 'fecha' && !fecha}>Posponer</Boton>
      </form>
    </Sheet>
  )
}

const CUANTO_HORA: readonly (readonly [CuantoHora, string])[] = [['10min', '10 minutos'], ['1hora', '1 hora'], ['manana', 'Mañana a la misma hora']]

/** Lo que contesta la app: cómo estaba y cómo quedó, para Deshacer. */
interface Respuesta { antes: Antes; despues: Antes; vuelve?: string; sinAvisoALaHora?: boolean }

/** Con hora: se abre sola al tocar la notificación. Un toque alcanza. */
function HojaHora({ item, onCerrar, onListo, onElegir }: {
  item: ItemActivo | null; onCerrar: () => void; onListo: () => void; onElegir: (c: CuantoHora) => void
}) {
  return (
    <Sheet abierto={item !== null} onCerrar={onCerrar} titulo={item?.titulo ?? ''}>
      <div className="space-y-5">
        <p className="text-base text-texto-2">{item?.hora?.cuando}</p>
        <Boton className="w-full" onClick={onListo}><Icono nombre="tilde" tamano={18} trazo={2.2} />Listo</Boton>
        <div role="group" aria-label="Recordámelo de nuevo en" className="space-y-2.5">
          <p aria-hidden="true" className="text-base font-semibold text-texto">Recordámelo de nuevo en</p>
          {CUANTO_HORA.map(([v, t]) => <Boton key={v} variante="blanco" className="w-full border border-borde" onClick={() => onElegir(v)}>{t}</Boton>)}
        </div>
      </div>
    </Sheet>
  )
}

/** Tarjetas activas. El aviso de confirmación vive acá (no en la tarjeta) para sobrevivir al refresh del servidor. */
/** abrir: id del recordatorio con hora de la notificación que tocó. */
export default function ListaActivos({ items, abrir }: { items: ItemActivo[]; abrir?: string }) {
  const router = useRouter()
  const [avisos, setAvisos] = useState<Array<{ id: string; msg: string; antes: Antes; despues: Antes }>>([])
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [posponiendo, setPosponiendo] = useState<ItemActivo | null>(() => items.find((i) => i.id === abrir && i.hora) ?? null)

  // que al recargar no se vuelva a abrir
  useEffect(() => {
    if (abrir) window.history.replaceState(null, '', '/recordatorios')
  }, [abrir])

  async function pedir(id: string, cuerpo: object): Promise<Respuesta | null> {
    const res = await fetch(`/api/recordatorios/${encodeURIComponent(id)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo),
    })
    const j = (await res.json().catch(() => null)) as (Respuesta & { error?: string }) | null
    if (res.ok && j) return j
    // 409: cambió después; ya no hay qué deshacer
    if (res.status === 409) { setAvisos((v) => v.filter((a) => a.id !== id)); router.refresh() }
    setError(j?.error ?? 'No se pudo guardar. Probá de nuevo.')
    return null
  }

  async function deshacer(id: string, antes: Antes, despues: Antes) {
    setEnviando(true)
    setError('')
    try {
      if (!(await pedir(id, { accion: 'restaurar', antes, despues }))) return
      setAvisos((v) => v.filter((a) => a.id !== id))
      router.refresh()
    } catch {
      setError('No se pudo deshacer. Probá de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  async function accion(id: string, a: 'posponer' | 'resolver', cuanto?: Posponer) {
    setEnviando(true)
    setError('')
    try {
      const r = await pedir(id, { accion: a, ...cuanto })
      if (!r) return
      const msg = a === 'resolver'
        ? r.sinAvisoALaHora ? '¡Listo! Ya no te aviso a la hora.' : '¡Listo!'
        : cuanto && 'cuanto' in cuanto
          ? `Te lo recuerdo de nuevo ${(r.vuelve ?? '').replace(/^./, (l) => l.toLowerCase())}.`
          : cuanto && 'hasta' in cuanto
            ? `Te lo recuerdo de nuevo el ${diaLargo(cuanto.hasta)}.`
            : `Te lo recuerdo de nuevo en ${cantidad(cuanto?.dias ?? 0, 'día')}.`
      setAvisos((v) => [...v, { id, msg, antes: r.antes, despues: r.despues }])
      router.refresh()
    } catch {
      setError('No se pudo guardar. Probá de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  const hechos = new Set(avisos.map((a) => a.id))
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl bg-urg-bg p-3 text-base text-urg-tx">{error}</p>}
      {avisos.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-3 rounded-2xl bg-tinte py-2 pr-2 pl-4 text-base font-semibold text-azul motion-safe:animate-entrar">
          <p role="status">{a.msg}</p>
          <button type="button" disabled={enviando} onClick={() => deshacer(a.id, a.antes, a.despues)} className="min-h-11 shrink-0 rounded-xl px-3 font-semibold text-azul underline underline-offset-4">Deshacer</button>
        </div>
      ))}
      {items.filter((r) => !hechos.has(r.id)).map((r) => (
        <div key={r.id} role="article" aria-label={r.titulo} className="space-y-3 rounded-[20px] bg-tinte p-3.5">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-azul">
              <Icono nombre="campana" tamano={20} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-texto">{r.titulo}</h3>
              <p className={`text-base ${r.dias <= 7 ? 'text-urg-tx' : 'text-texto-2'}`}>
                {r.hora
                  ? [r.hora.cuando, r.hora.vuelve && `vuelvo a avisarte ${r.hora.vuelve}`].filter(Boolean).join(' · ')
                  : r.dias < 0 ? `Era el ${r.fecha}`
                    : `${r.fecha} · ${r.dias === 0 ? 'es hoy' : r.dias === 1 ? 'falta 1 día' : `faltan ${cantidad(r.dias, 'día')}`}`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Boton variante="blanco" className="whitespace-nowrap" disabled={enviando} onClick={() => setPosponiendo(r)}>Posponer</Boton>
            <Boton className="whitespace-nowrap" disabled={enviando} onClick={() => accion(r.id, 'resolver')}><Icono nombre="tilde" tamano={18} trazo={2.2} />{r.hora ? 'Listo' : 'Resuelto'}</Boton>
          </div>
        </div>
      ))}
      <HojaPosponer
        item={posponiendo?.hora ? null : posponiendo}
        onCerrar={() => setPosponiendo(null)}
        onElegir={(p) => { const id = posponiendo!.id; setPosponiendo(null); void accion(id, 'posponer', p) }}
      />
      <HojaHora
        item={posponiendo?.hora ? posponiendo : null}
        onCerrar={() => setPosponiendo(null)}
        onListo={() => { const id = posponiendo!.id; setPosponiendo(null); void accion(id, 'resolver') }}
        onElegir={(cuanto) => { const id = posponiendo!.id; setPosponiendo(null); void accion(id, 'posponer', { cuanto }) }}
      />
    </div>
  )
}
