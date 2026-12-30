'use client'
import { useEffect, useState } from 'react'
import { activarAvisos, revisarAvisos } from '@/avisos/suscripcion'
import { Boton } from './ui'

/** Inicio: si los avisos quedaron apagados, lo dice y deja activarlos ahí mismo. Si está todo bien, no muestra nada. */
export default function EstadoAvisos({ vapidPublica }: { vapidPublica: string }) {
  const [estado, setEstado] = useState<'bien' | 'apagados' | 'sin-permiso'>('bien')
  const [error, setError] = useState('')
  const [activando, setActivando] = useState(false)

  useEffect(() => {
    let vivo = true
    revisarAvisos(vapidPublica)
      .then((e) => { if (vivo && (e === 'apagados' || e === 'sin-permiso')) setEstado(e) })
      // sin conexión o sin soporte: no alarmar en Inicio; Ajustes muestra el detalle
      .catch((e) => console.error('[avisos] no se pudieron revisar', e))
    return () => { vivo = false }
  }, [vapidPublica])

  async function activar() {
    setActivando(true)
    setError('')
    try {
      const e = await activarAvisos(vapidPublica)
      setEstado(e === 'sin-permiso' ? e : 'bien')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron activar. Probá de nuevo.')
    } finally {
      setActivando(false)
    }
  }

  if (estado === 'bien') return null
  return (
    <section aria-label="Avisos" className="space-y-2.5 rounded-2xl bg-urg-bg p-4 text-base text-urg-tx">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">Los avisos están apagados</p>
        {estado === 'apagados' && <Boton onClick={activar} disabled={activando} className="shrink-0">{activando ? 'Activando…' : 'Activar'}</Boton>}
      </div>
      {estado === 'sin-permiso' && <p role="status">Para que te avise, en Configuración del iPhone entrá a Notificaciones, buscá la app y permitilas.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
