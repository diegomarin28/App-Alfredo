import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(app)/recordatorios/actions', () => ({ guardarRecordatorio: vi.fn() }))
import FormRecordatorio from '@/app/(app)/recordatorios/FormRecordatorio'

afterEach(() => vi.useRealTimers())

it('abierta dos horas y recargada: "Hoy" sigue siendo hoy', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-30T23:00:00Z')) // 20:00
  const form = (iso: string) => <FormRecordatorio etiqueta="Agregar" ahoraIso={iso} conHoras />
  const { rerender } = render(form('2026-12-30T23:00:00.000Z'))
  vi.setSystemTime(new Date('2026-12-31T01:05:00Z')) // 22:05
  rerender(form('2026-12-31T01:05:00.000Z'))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
  expect((screen.getByLabelText('Hora') as HTMLInputElement).value).toBe('23:00')
  expect(screen.getByText('Te aviso hoy a las 23:00.')).toBeTruthy()
})
