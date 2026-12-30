'use client'
import { useEffect, useState } from 'react'
import { activarAvisos, revisarAvisos, type EstadoAvisos } from '@/avisos/suscripcion'
import { Boton, IconoTile } from '@/components/ui'

type Estado = 'cargando' | 'activando' | 'error' | EstadoAvisos

export default function Avisos({ vapidPublica }: { vapidPublica: string }) {
  const [estado, setEstado] = useState<Estado>('cargando')
  const [error, setError] = useState('')

  async function pasar(p: Promise<EstadoAvisos>) {
    try {
      setEstado(await p)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron activar los avisos. Probá de nuevo.')
      setEstado('error')
    }
  }

  useEffect(() => { void pasar(revisarAvisos(vapidPublica)) }, [vapidPublica])

  function activar() {
    setEstado('activando')
    void pasar(activarAvisos(vapidPublica))
  }

  if (estado === 'cargando') return null
  const detalle = {
    'no-instalada': 'Para recibirlos, instalá la app: en Safari tocá Compartir › Agregar a inicio, y abrila desde el ícono.',
    apagados: 'Te aviso de vencimientos, recordatorios y cumpleaños.',
    activando: 'Activando…',
    activados: 'Activados. Lo que tiene hora te llega a esa hora; el resto, cerca de las 11.',
    'sin-permiso': 'No diste permiso. Podés activarlo en Configuración del iPhone.',
    error,
  }[estado]
  return (
    <div className="space-y-3 rounded-2xl border border-borde bg-white p-4">
      <div className="flex items-center gap-3">
        <IconoTile nombre="campana" />
        <div className="min-w-0">
          <p className="text-base font-semibold text-texto">Avisos</p>
          <p role={estado === 'activados' ? 'status' : estado === 'sin-permiso' || estado === 'error' ? 'alert' : undefined}
            className={`text-base ${estado === 'error' ? 'text-urg-tx' : 'text-texto-2'}`}>
            {detalle}
          </p>
        </div>
      </div>
      {(estado === 'apagados' || estado === 'activando' || estado === 'error' || estado === 'sin-permiso') && (
        <Boton className="w-full" onClick={activar} disabled={estado === 'activando'}>
          {estado === 'activando' ? 'Activando…' : 'Activar avisos'}
        </Boton>
      )}
    </div>
  )
}
