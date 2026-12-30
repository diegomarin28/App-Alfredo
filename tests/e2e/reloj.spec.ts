import { expect, test } from '@playwright/test'
import { entrarComo, resetear } from './helpers'
import { ENTORNO_E2E } from './entorno'

/** De punta a punta: se crea hablando, el reloj lo manda una sola vez, él toca la notificación y pone "Listo". */
test('el reloj manda una sola vez lo que ya toca, y queda esperando "Listo"', async ({ page }) => {
  const avisarEn = '2026-12-30T13:20:00.000Z'
  await resetear(page, {
    ahora: avisarEn, sinSeed: true,
    datos: { recordatorios: [{ id: 'h1', titulo: 'Llamar al médico', dia: '12-30', anio: 2026, repeticion: 'nunca', avisarDiasAntes: 0, hora: '10:20', avisoMinutos: 0, avisarEn, ocurrencia: avisarEn }] },
  })
  await entrarComo(page, 'owner')
  const alta = await page.request.post('/api/push/suscribir', { data: { endpoint: 'https://push.example/iphone', keys: { p256dh: 'p', auth: 'a' } } })
  expect(alta.status()).toBe(200)
  const reloj = (secreto: string) => page.request.get('/api/cron/recordatorios', { headers: { authorization: `Bearer ${secreto}` } })
  expect((await reloj('otro')).status()).toBe(401)
  const vueltas = await Promise.all([reloj(ENTORNO_E2E.CRON_SECRET), reloj(ENTORNO_E2E.CRON_SECRET)])
  const cuerpos = await Promise.all(vueltas.map((r) => r.json()))
  expect(cuerpos.reduce((n, c) => n + c.enviados, 0)).toBe(1)
  expect((await (await reloj(ENTORNO_E2E.CRON_SECRET)).json()).enviados).toBe(0)
  await page.goto('/recordatorios?id=h1')
  await page.getByRole('dialog', { name: 'Llamar al médico' }).getByRole('button', { name: 'Listo' }).click()
  await expect(page.getByText('¡Listo!')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Para gestionar ahora' }).getByRole('article')).toHaveCount(0)
})
