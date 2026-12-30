'use client'
import { useState } from 'react'
import { Segmentado } from '@/components/controles'
import { clasesFechaHora } from '@/components/ui'
import { diaSiguienteDe } from '@/domain/formRecordatorio'

type Cuando = 'hoy' | 'manana' | 'otro'
const OPCIONES = [['hoy', 'Hoy'], ['manana', 'Mañana'], ['otro', 'Otro día']] as const

/** "¿Cuándo?": Hoy, Mañana u Otro día (abre el calendario del teléfono). fecha: YYYY-MM-DD, vacía = sin elegir. */
export default function CuandoCampo({ etiqueta, fecha, setFecha, hoy, min }: {
  etiqueta: string; fecha: string; setFecha: (f: string) => void; hoy: string; min?: string
}) {
  const manana = diaSiguienteDe(hoy)
  const [otro, setOtro] = useState(fecha !== hoy && fecha !== manana)
  const valor: Cuando = otro ? 'otro' : fecha === hoy ? 'hoy' : 'manana'
  return (
    <div className="space-y-2.5">
      <div>
        <span aria-hidden="true" className="mb-1.5 block text-base font-semibold text-texto">{etiqueta}</span>
        <Segmentado
          etiqueta={etiqueta} opciones={OPCIONES} valor={valor}
          onCambio={(v) => { setOtro(v === 'otro'); if (v !== 'otro') setFecha(v === 'hoy' ? hoy : manana) }}
        />
      </div>
      {otro && <input type="date" aria-label="Fecha" value={fecha} min={min} onChange={(e) => setFecha(e.target.value)} className={clasesFechaHora} />}
    </div>
  )
}
