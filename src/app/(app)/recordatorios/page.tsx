import { getRepo } from '@/data/getRepo'
import { ahora, hoy, recordatoriosActivos } from '@/domain/fechas'
import { chipAviso, ordenarAnuales } from '@/domain/recordatorios'
import { MESES } from '@/domain/validarFecha'
import { rotuloDiasSemana, rotuloRepeticion } from '@/domain/repeticion'
import { EmptyState, Lista, Seccion, Titulo, Volver, clasesFila } from '@/components/ui'
import { Icono } from '@/components/iconos'
import ListaActivos from './Activo'
import BotonBorrar from '@/components/Borrar'
import { horaCorta, textoCuando } from '@/domain/avisoHora'
import { AVISOS_HORA, diaSiguienteDe } from '@/domain/formRecordatorio'
import type { Recordatorio } from '@/domain/tipos'
import { borrarRecordatorio } from './actions'
import FormRecordatorio from './FormRecordatorio'

export const dynamic = 'force-dynamic'

/** "12-24" -> "24 dic"; sin fecha -> "fecha a cargar". */
function diaCorto(dia: string | null): string {
  if (dia === null) return 'fecha a cargar'
  const [m, d] = dia.split('-').map(Number)
  return `${d} ${MESES[m - 1].slice(0, 3).toLowerCase()}`
}

/** "12-25" -> "25 de diciembre". */
function diaLargo(dia: string | null): string {
  if (dia === null) return 'Fecha a cargar'
  const [m, d] = dia.split('-').map(Number)
  return `${d} de ${MESES[m - 1].toLowerCase()}`
}

/** Cuándo es y cuándo avisa: "mañana · 9:00 · una vez", "25 dic · aviso 2 meses antes". */
function detalleFila(r: Recordatorio, hoyStr: string): string {
  const rep = r.repeticion ?? 'anual'
  const semanal = rep === 'semanal'
  const dias = semanal && r.diasSemana?.length ? `cada semana: ${rotuloDiasSemana(r.diasSemana)}` : ''
  const fecha = rep === 'nunca' && r.dia && r.anio ? `${r.anio}-${r.dia}` : ''
  const cuando = dias || (r.hora && fecha === hoyStr ? 'hoy' : r.hora && fecha === diaSiguienteDe(hoyStr) ? 'mañana' : `${diaCorto(r.dia)}${fecha ? ` ${r.anio}` : ''}`)
  const cada = !dias && rep !== 'anual' ? rotuloRepeticion(rep) : ''
  if (!r.hora) return [cuando, cada, semanal ? 'aviso ese día' : `aviso ${chipAviso(r.avisarDiasAntes)}`].filter(Boolean).join(' · ')
  const antes = r.avisoMinutos ? `aviso ${AVISOS_HORA.find(([m]) => m === r.avisoMinutos)?.[1] ?? 'antes'}` : ''
  return [rep === 'diaria' ? '' : cuando, horaCorta(r.hora), cada, antes].filter(Boolean).join(' · ')
}

/** Con hora: cuándo es, y a qué hora vuelve si lo pospuso. */
function horaActiva(r: Recordatorio, ahoraD: Date): { cuando: string; vuelve?: string } | undefined {
  const vez = r.avisadoDe ?? r.ocurrencia
  if (!r.hora || !vez) return undefined
  // más tarde que la vez a la que corresponde: lo pospuso
  const pospuesto = !r.avisadoDe && !r.demoradoDesde && r.avisarEn && Date.parse(r.avisarEn) > Date.parse(vez)
  return { cuando: textoCuando(vez, ahoraD), ...(pospuesto ? { vuelve: textoCuando(r.avisarEn!, ahoraD).replace(/^./, (l) => l.toLowerCase()) } : {}) }
}

export default async function Recordatorios({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id: abrir } = await searchParams
  const hoyStr = hoy()
  const ahoraIso = ahora().toISOString()
  const repo = getRepo()
  const [lista, conHoras] = await Promise.all([repo.recordatorios.list(), repo.soportaHoras()])
  const todos = ordenarAnuales(lista, hoyStr)
  const activos = recordatoriosActivos(todos, hoyStr).sort((a, b) => a.dias - b.dias)

  return (
    <main className="space-y-5">
      <Volver />
      <Titulo accion={<FormRecordatorio etiqueta="Agregar recordatorio" ahoraIso={ahoraIso} conHoras={conHoras} />}>Recordatorios</Titulo>

      <Seccion id="ahora" titulo="Para gestionar ahora">
        {activos.length === 0 && <EmptyState>Nada para gestionar por ahora. Quedate tranquilo.</EmptyState>}
        <ListaActivos items={activos.map((r) => ({ id: r.id, titulo: r.titulo, fecha: diaLargo(r.proxima.slice(5)), dias: r.dias, posponerDias: r.posponerDias ?? 15, hora: horaActiva(r, new Date(ahoraIso)) }))} abrir={typeof abrir === 'string' ? abrir : undefined} />
      </Seccion>

      <Seccion id="anual" titulo="Todos los recordatorios">
        <Lista>
          {todos.map((r) => (
            <li key={r.id} data-fila className={clasesFila}>
              {/* ronda 6: tocar la fila abre la edición */}
              <FormRecordatorio
                inicial={{ id: r.id, titulo: r.titulo, dia: r.dia, avisarDiasAntes: r.avisarDiasAntes, repeticion: r.repeticion, anio: r.anio, posponerDias: r.posponerDias, diasSemana: r.diasSemana, hora: r.hora, avisoMinutos: r.avisoMinutos }}
                etiqueta={`Editar ${r.titulo}`} ahoraIso={ahoraIso} conHoras={conHoras} className="flex items-center gap-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-texto">{r.titulo}</span>
                  <span className="block text-base text-texto-2">
                    {detalleFila(r, hoyStr)}
                  </span>
                </span>
                <Icono nombre="lapiz" tamano={18} className="text-texto-2" />
              </FormRecordatorio>
              <BotonBorrar nombre={r.titulo} accion={borrarRecordatorio.bind(null, r.id)} />
            </li>
          ))}
        </Lista>
      </Seccion>
    </main>
  )
}
