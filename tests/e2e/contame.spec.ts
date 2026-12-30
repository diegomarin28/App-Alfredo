import { expect, test } from '@playwright/test'
import { decir, entrarComo, guion, instalarVozFalsa, resetear } from './helpers'

test.beforeEach(async ({ page }) => {
  await resetear(page, {
    hoy: '2026-11-22',
    datos: {
      personasCasa: [
        { casa: 'portofino', nombre: 'Simón', rol: 'Jardinero' },
        { casa: 'malibu', nombre: 'Raúl', rol: 'Jardinero' },
      ],
    },
  })
  await entrarComo(page, 'owner')
})

test('dictar, corregir, responder la pregunta, guardar en la casa y deshacer', async ({ page, context }) => {
  await page.addInitScript(instalarVozFalsa)
  await guion(page, [
    {
      texto: '',
      toolName: 'preguntar',
      toolInput: {
        pregunta: '¿Es en Portofino, en Malibú, o es otra cosa?',
        opciones: [{ etiqueta: 'Portofino', respuesta: 'Es en Portofino' }, { etiqueta: 'Malibú', respuesta: 'Es en Malibú' }],
      },
    },
    {
      texto: '',
      toolName: 'guardar',
      toolInput: { acciones: [{ tipo: 'eventoCasa', casa: 'malibu', que: 'Le pagué al jardinero 2000 pesos', cuando: '2026-11-21' }] },
    },
  ])
  await page.goto('/contame')
  await expect(page.getByRole('heading', { name: 'Contame' })).toBeVisible()

  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await expect(page.getByRole('button', { name: 'Tocá para terminar' })).toBeVisible()
  await decir(page, 'Ayer le pagué', false)
  await expect(page.getByText('Ayer le pagué')).toBeVisible()
  await decir(page, 'Ayer le pagué al jardinero')
  // corte de Safari en la pausa: se reinicia solo y sigue acumulando
  await page.evaluate(() => (window as unknown as { __voz: { cortar(): void } }).__voz.cortar())
  expect(await page.evaluate(() => (window as unknown as { __voz: { starts(): number } }).__voz.starts())).toBe(2)
  await decir(page, 'dos mil pesos')
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()

  const caja = page.getByLabel('Lo que querés guardar')
  await expect(caja).toHaveValue('Ayer le pagué al jardinero dos mil pesos')
  await caja.fill('Ayer le pagué al jardinero 2000 pesos')
  await expect(page.getByRole('button', { name: 'Repetir' })).toBeVisible()
  await page.getByRole('button', { name: 'Listo', exact: true }).click()

  await expect(page.getByText('¿Es en Portofino, en Malibú, o es otra cosa?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Otra cosa · guardar en Tareas pendientes' })).toBeVisible()
  await page.getByRole('button', { name: 'Malibú', exact: true }).click()

  // ronda 6: primero "Esto es lo que entendí"; nada se guarda hasta "Guardar todo"
  await expect(page.getByRole('heading', { name: 'Esto es lo que entendí' })).toBeVisible()
  await expect(page.locator('[data-fila]')).toContainText(['Le pagué al jardinero 2000 pesos (21 de noviembre)Historial de Malibú'])
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Listo, lo guardé:')).toBeVisible()
  await expect(page.getByText('Historial de Malibú: Le pagué al jardinero 2000 pesos (21 de noviembre)')).toBeVisible()

  const llamadas = (await (await page.request.get('/api/test/ai-llamadas')).json()).llamadas
  expect(llamadas).toHaveLength(2)
  expect(llamadas[0].mensajes[0].texto).toContain('<dictado>Ayer le pagué al jardinero 2000 pesos</dictado>')
  expect(llamadas[1].mensajes[0].texto).toContain('<respuesta>Es en Malibú</respuesta>')

  // aparece en la casa
  const casas = await context.newPage()
  await casas.goto('/casas?casa=malibu')
  await expect(casas.getByText('Le pagué al jardinero 2000 pesos')).toBeVisible()

  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByText('Listo, lo deshice.')).toBeVisible()
  await casas.reload()
  await expect(casas.getByRole('heading', { name: 'Historial' })).toBeVisible()
  await expect(casas.getByText('Le pagué al jardinero 2000 pesos')).toHaveCount(0)

  await page.getByRole('button', { name: 'Contar otra cosa' }).click()
  await expect(page.getByRole('button', { name: 'Tocá para hablar' })).toBeVisible()
})

test('"Otra cosa" guarda en Tareas pendientes sin otra llamada a la IA', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await guion(page, [{
    texto: '',
    toolName: 'preguntar',
    toolInput: { pregunta: '¿Es en Portofino, en Malibú, o es otra cosa?', opciones: [{ etiqueta: 'Portofino', respuesta: 'Es en Portofino' }] },
  }])
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Prefiero escribir' }).click()
  await page.getByLabel('Lo que querés guardar').fill('Arreglar la canilla')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await page.getByRole('button', { name: 'Otra cosa · guardar en Tareas pendientes' }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Tareas pendientes: Arreglar la canilla')).toBeVisible()
  const llamadas = (await (await page.request.get('/api/test/ai-llamadas')).json()).llamadas
  expect(llamadas).toHaveLength(1)
  // como Alfredo, por el menú: lo guardado tiene que estar (no lo de antes de guardar)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Inicio' }).click()
  await page.getByRole('navigation', { name: 'Accesos directos' }).getByRole('link', { name: 'Tareas pendientes' }).click()
  await expect(page.getByText('Arreglar la canilla')).toBeVisible()
})

test('sin reconocimiento de voz: se puede escribir o pegar', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    delete (window as unknown as Record<string, unknown>).SpeechRecognition
  })
  await guion(page, [{ texto: '', toolName: 'guardar', toolInput: { acciones: [{ tipo: 'pendiente', texto: 'Comprar pilas' }] } }])
  await page.goto('/contame')
  await expect(page.getByRole('button', { name: 'Tocá para hablar' })).toHaveCount(0)
  await page.getByLabel('Lo que querés guardar').fill('Comprar pilas')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Tareas pendientes: Comprar pilas')).toBeVisible()
})

test('permiso de micrófono denegado: aviso claro, sin perder lo dictado', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'Comprar pilas')
  await page.evaluate(() => (window as unknown as { __voz: { error(c: string): void } }).__voz.error('not-allowed'))
  // ronda 11: pasa al teclado con lo dictado y explica cómo activar el permiso
  await expect(page.getByRole('alert').filter({ hasText: 'Falta el permiso del micrófono' })).toBeVisible()
  await expect(page.getByLabel('Lo que querés guardar')).toHaveValue('Comprar pilas')
})

test('sin conexión: deja de escuchar, avisa y sigue en el teclado (no se queda reiniciando)', async ({ page, context }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await context.setOffline(true)
  await page.evaluate(() => (window as unknown as { __voz: { error(c: string): void } }).__voz.error('network'))
  await expect(page.getByRole('alert').filter({ hasText: 'No pude escuchar. Revisá la conexión y probá de nuevo.' })).toBeVisible()
  await expect(page.getByLabel('Lo que querés guardar')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __voz: { starts(): number } }).__voz.starts())).toBe(1)
  await context.setOffline(false)
})

test('respuesta de la IA cortada: propone todo como nota y lo avisa', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await guion(page, [{
    texto: '',
    toolName: 'guardar',
    toolInput: { acciones: [{ tipo: 'eventoCasa', casa: 'portofino', que: 'Primera cosa', cuando: '2026-11-22' }] },
    stopReason: 'max_tokens',
  }])
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Prefiero escribir' }).click()
  await page.getByLabel('Lo que querés guardar').fill('Primera cosa en Portofino. Segunda cosa en Malibú.')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'nota' })).toContainText('revis')
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Listo, lo guardé:')).toBeVisible()
  await expect(page.getByText('Notas: Primera cosa en Portofino. Segunda cosa en Malibú.')).toBeVisible()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Casas' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Casas' })).toBeVisible()
  await expect(page.getByText('Primera cosa', { exact: true })).toHaveCount(0)
})

test('sin saldo: mensaje amable', async ({ page }) => {
  await resetear(page, { hoy: '2026-11-22', datos: { usoIa: [{ tokensIn: 0, tokensOut: 0, costoUsd: 25 }] } })
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Prefiero escribir' }).click()
  await page.getByLabel('Lo que querés guardar').fill('Hola')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Se terminó el saldo de la IA, avisale a Diego.' })).toBeVisible()
})

test('APIs: familia 403, validación 400, deshacer con lote inválido 400', async ({ page }) => {
  let r = await page.request.post('/api/ai/contame', { data: { texto: '' } })
  expect(r.status()).toBe(400)
  r = await page.request.post('/api/ai/contame', { data: { texto: 'x'.repeat(8001) } })
  expect(r.status()).toBe(400)
  r = await page.request.post('/api/ai/contame', { data: { texto: 'hola', respuestas: ['a', 'b', 'c', 'd'] } })
  expect(r.status()).toBe(400)
  r = await page.request.post('/api/contame/deshacer', { data: { loteId: 'no-es-uuid' } })
  expect(r.status()).toBe(400)
  // ronda 6: "Guardar todo" valida de nuevo lo que llega del teléfono
  r = await page.request.post('/api/contame/guardar', { data: { acciones: 'no' } })
  expect(r.status()).toBe(400)
  r = await page.request.post('/api/contame/guardar', { data: { acciones: [{ tipo: 'vencimiento', titulo: 'X', ambito: 'empresa', fecha: 'mal' }] } })
  expect(r.status()).toBe(400)
  await entrarComo(page, 'familia')
  r = await page.request.post('/api/contame/guardar', { data: { acciones: [{ tipo: 'pendiente', texto: 'x' }] } })
  expect(r.status()).toBe(403)
  r = await page.request.post('/api/ai/contame', { data: { texto: 'hola' } })
  expect(r.status()).toBe(403)
  r = await page.request.post('/api/contame/deshacer', { data: { loteId: crypto.randomUUID() } })
  expect(r.status()).toBe(403)
})

type Voz = { __voz: { trabar(siempre?: boolean): void; error(c: string): void; starts(): number; instancias(): number } }
const starts = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as Voz).__voz.starts())

test('ronda 11: la primera grabación usa el dictado web; después, Repetir y el micrófono abren el teclado', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(instalarVozFalsa, { ios: true })
  const propuesta = { texto: '', toolName: 'guardar', toolInput: { acciones: [{ tipo: 'eventoCasa', casa: 'malibu', que: 'Vino el jardinero', cuando: '2026-11-22' }] } }
  await guion(page, Array.from({ length: 10 }, () => propuesta))
  await page.goto('/contame')
  const caja = page.getByLabel('Lo que querés guardar')

  // 1ª: dictado web
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'Vino el jardinero', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  // al terminar: modo teclado, la caja enfocada con lo dictado y el aviso del 🎤
  await expect(caja).toHaveValue('Vino el jardinero')
  await expect(caja).toBeFocused()
  await expect(page.getByText('Tocá el 🎤 del teclado (abajo a la derecha) y hablá')).toBeVisible()
  // Repetir: caja vacía y enfocada, sin volver al dictado web
  await page.getByRole('button', { name: 'Repetir' }).click()
  await expect(caja).toHaveValue('')
  await expect(caja).toBeFocused()
  await caja.pressSequentially('Vino el jardinero a Malibú') // lo que escribe el dictado del teclado
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await page.getByRole('button', { name: 'Cancelar' }).click()

  for (let vez = 1; vez <= 10; vez++) {
    // el micrófono grande ya no prueba el dictado web: va directo al teclado
    await page.getByRole('button', { name: 'Tocá para hablar' }).click()
    await expect(caja).toBeFocused()
    await expect(caja).toHaveValue('')
    await caja.fill(`cosa ${vez}`)
    await page.getByRole('button', { name: 'Listo', exact: true }).click()
    await page.getByRole('button', { name: 'Cancelar' }).click()
  }
  expect(await starts(page)).toBe(1)
  expect(await page.evaluate(() => (window as unknown as Voz).__voz.instancias())).toBe(1)
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0)
})

test('sordo (audiostart pero 3 s sin voz) pasa al teclado, sin recargar', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.evaluate(() => { (window as unknown as { __marca: number }).__marca = 1 })
  await page.evaluate(() => (window as unknown as Voz).__voz.trabar())
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await expect(page.getByRole('button', { name: 'Tocá para terminar' })).toBeVisible()
  await expect(page.getByText('Seguí con el 🎤 del teclado (abajo a la derecha)')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByLabel('Lo que querés guardar')).toBeFocused()
  // la misma página: no recargó
  expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBe(1)
  expect(await starts(page)).toBe(1)
})

test('ronda 11: un error del micrófono pasa al teclado con lo dictado', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await guion(page, [{ texto: '', toolName: 'guardar', toolInput: { acciones: [{ tipo: 'pendiente', texto: 'Comprar pilas y leche' }] } }])
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'Comprar pilas', false)
  await page.evaluate(() => (window as unknown as Voz).__voz.error('audio-capture'))
  const caja = page.getByLabel('Lo que querés guardar')
  await expect(caja).toHaveValue('Comprar pilas')
  await caja.press('End')
  await caja.pressSequentially(' y leche')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Tareas pendientes: Comprar pilas y leche')).toBeVisible()
})

test('ronda 11: "Prefiero escribir" usa la misma caja, y ahí se puede probar el micrófono si no se usó', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Prefiero escribir' }).click()
  const caja = page.getByLabel('Lo que querés guardar')
  await expect(caja).toBeFocused()
  await expect(page.getByText('Tocá el 🎤 del teclado (abajo a la derecha) y hablá')).toBeVisible()
  await page.getByRole('button', { name: 'Usar el micrófono' }).click()
  await decir(page, 'hola', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  await expect(caja).toHaveValue('hola')
  // ya se usó: no se ofrece de nuevo
  await expect(page.getByRole('button', { name: 'Usar el micrófono' })).toHaveCount(0)
})

test('ronda 11: en la misma apertura, volver a Contame va directo al teclado', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'hola', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Inicio' }).click()
  // ronda 12: el micrófono del menú, si el dictado web ya se usó, lleva directo a la caja
  await page.getByRole('link', { name: 'Hablar con el asistente' }).click()
  await expect(page).toHaveURL(/\/contame$/)
  await expect(page.getByLabel('Lo que querés guardar')).toBeFocused()
  await expect(page.getByText('Tocá el 🎤 del teclado (abajo a la derecha) y hablá')).toBeVisible()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Inicio' }).click()
  await page.getByRole('link', { name: 'Hablar con el asistente' }).click()
  await page.getByRole('button', { name: 'Listo', exact: true }).waitFor()
  await expect(page.getByLabel('Lo que querés guardar')).toBeFocused()
  expect(await starts(page)).toBe(1)
})

test('ronda 12: un solo toque en el micrófono del menú y ya escucha; llega a Contame con "Te escucho"', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await guion(page, [{ texto: '', toolName: 'guardar', toolInput: { acciones: [{ tipo: 'pendiente', texto: 'Comprar pilas' }] } }])
  await page.goto('/calendario')
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Hablar con el asistente' }).click()
  await expect(page).toHaveURL(/\/contame$/)
  await expect(page.getByText(/Te escucho/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tocá para terminar' })).toBeVisible()
  expect(await starts(page)).toBe(1)
  await decir(page, 'Comprar pilas', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  const caja = page.getByLabel('Lo que querés guardar')
  await expect(caja).toHaveValue('Comprar pilas')
  await expect(caja).toBeFocused()
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Tareas pendientes: Comprar pilas')).toBeVisible()
})

test('ronda 12: desde el menú y sordo: a la caja con "Seguí con el 🎤 del teclado", sin recargar', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/')
  await page.evaluate(() => { (window as unknown as { __marca: number }).__marca = 1 })
  await page.evaluate(() => (window as unknown as Voz).__voz.trabar())
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Hablar con el asistente' }).click()
  await expect(page.getByText('Seguí con el 🎤 del teclado (abajo a la derecha)')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByLabel('Lo que querés guardar')).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBe(1)
})

test('ronda 12: el círculo grande sigue igual', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'hola', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  await expect(page.getByLabel('Lo que querés guardar')).toHaveValue('hola')
  expect(await starts(page)).toBe(1)
})

test('ronda 13: sin el registro de diagnóstico', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await decir(page, 'hola', false)
  await page.getByRole('button', { name: 'Tocá para terminar' }).click()
  await expect(page.getByRole('button', { name: /registro/i })).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('alfredo:')))).toEqual([])
})

test('ronda 12: si salgo de Contame mientras escucha, deja de escuchar', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Tocá para hablar' }).click()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Casas' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Casas' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __voz: { escuchando(): boolean } }).__voz.escuchando())).toBe(false)
})

test('ronda 12: con el permiso en "prompt", el aviso de cómo no darlo cada vez aparece una vez', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: async () => ({ state: 'prompt', addEventListener() {}, removeEventListener() {} }) },
    })
  })
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  const aviso = page.getByText('Para no tener que dar permiso cada vez: Ajustes → Apps → Safari → Micrófono → Permitir')
  await expect(aviso).toBeVisible()
  // ya se mostró en esta apertura: al volver a Contame no aparece
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Inicio' }).click()
  await expect(aviso).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Hablar con el asistente' }).click()
  await expect(page.getByRole('button', { name: 'Tocá para terminar' })).toBeVisible()
  await expect(aviso).toHaveCount(0)
})

test('ronda 12: sin el cartel de "¿No ves el 🎤 en el teclado?"', async ({ page }) => {
  await page.addInitScript(instalarVozFalsa)
  await page.goto('/contame')
  await page.getByRole('button', { name: 'Prefiero escribir' }).click()
  await expect(page.getByText('Tocá el 🎤 del teclado (abajo a la derecha) y hablá')).toBeVisible()
  await expect(page.getByText(/No ves el 🎤/)).toHaveCount(0)
})

test('"Recordame…": se revisa con día y hora, se corrige y se guarda en Recordatorios', async ({ page }) => {
  await resetear(page, { ahora: '2026-12-30T13:20:00.000Z', sinSeed: true })
  await entrarComo(page, 'owner')
  await guion(page, [{
    texto: '', toolName: 'guardar',
    toolInput: { acciones: [
      { tipo: 'recordatorioUna', titulo: 'Llamar al médico', fecha: '2026-12-31', hora: '09:00' },
      { tipo: 'pendiente', texto: 'Comprar pilas' },
    ] },
  }])
  await page.goto('/contame')
  await page.getByRole('button', { name: /Prefiero escribir/ }).click()
  await page.getByLabel('Lo que querés guardar').fill('Recordame mañana a las 9 llamar al médico')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  const lista = page.getByRole('list', { name: 'Lo que voy a guardar' })
  await expect(lista.getByRole('listitem').filter({ hasText: 'Llamar al médico' })).toContainText('Llamar al médico (jueves 31/12, 9:00)')
  // la tarea pasa a recordatorio: arranca hoy, a la próxima hora en punto
  await lista.getByRole('button', { name: 'Corregir: Comprar pilas' }).click()
  const hoja = page.getByRole('dialog', { name: 'Corregir' })
  await hoja.getByLabel('Va en').selectOption('recordatorioUna')
  await expect(hoja.getByLabel('Fecha')).toHaveValue('2026-12-30')
  await expect(hoja.getByLabel('Hora')).toHaveValue('11:00')
  await hoja.getByLabel('Hora').fill('08:00')
  await hoja.getByRole('button', { name: 'Listo' }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByText('Esa hora ya pasó. Corregí «Comprar pilas».')).toBeVisible()
  await lista.getByRole('button', { name: /Corregir: Comprar pilas/ }).click()
  await hoja.getByLabel('Hora').fill('18:00')
  await hoja.getByRole('button', { name: 'Listo' }).click()
  await page.getByRole('button', { name: 'Guardar todo' }).click()
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeVisible()
  // tocando, como él: un goto acá pisa la recarga de datos de la pantalla
  await page.getByRole('link', { name: 'Inicio' }).last().click()
  await page.getByRole('main').getByRole('link', { name: /^Recordatorios/ }).click()
  const todos = page.getByRole('region', { name: 'Todos los recordatorios' })
  await expect(todos.getByRole('listitem').filter({ hasText: 'Llamar al médico' })).toContainText('mañana · 9:00 · una vez')
  await expect(todos.getByRole('listitem').filter({ hasText: 'Comprar pilas' })).toContainText('hoy · 18:00 · una vez')
})
