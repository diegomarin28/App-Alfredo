/**
 * Opciones de "Posponer" (en días), siempre de menor a mayor; después va "Elegir fecha". La por defecto de cada
 * recordatorio se muestra marcada en su lugar del orden, no primera (ronda 5).
 */
export const OPCIONES_POSPONER: readonly (readonly [number, string])[] = [
  [1, '1 día'], [3, '3 días'], [7, '1 semana'], [15, '15 días'], [30, '1 mes'],
]

/** La que viene marcada: la más larga hasta la por defecto que no se pase de la fecha (faltan `dias`); mínimo 1 día. */
export function posponerMarcado(porDefecto: number, dias: number): number {
  return OPCIONES_POSPONER.map(([d]) => d).filter((d) => d <= porDefecto && d <= dias).pop() ?? 1
}
