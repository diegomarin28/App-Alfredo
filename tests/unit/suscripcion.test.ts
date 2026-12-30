import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activarAvisos, revisarAvisos } from '@/avisos/suscripcion'

const CLAVE = 'AQID' // bytes 1, 2, 3
const OTRA = 'BAUG'
const bytes = (...n: number[]) => new Uint8Array(n).buffer

const sub = (clave: ArrayBuffer | null = bytes(1, 2, 3)) => ({
  options: { applicationServerKey: clave }, unsubscribe: vi.fn(async () => true), toJSON: () => ({ endpoint: 'https://push/1' }),
})
type Sub = ReturnType<typeof sub>

/** Un teléfono de mentira: instalada, con ese permiso y esa suscripción. */
function telefono({ instalada = true, permiso = 'granted', actual = null as Sub | null, ok = true, responde = 'granted' } = {}) {
  const subscribe = vi.fn(async (_o: unknown) => sub())
  const reg = { pushManager: { getSubscription: vi.fn(async () => actual), subscribe } }
  const pedir = vi.fn(async () => responde)
  const post = vi.fn(async (_url: string, _init: RequestInit) => ({ ok }))
  vi.stubGlobal('matchMedia', () => ({ matches: instalada }))
  vi.stubGlobal('Notification', { permission: permiso, requestPermission: pedir })
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('fetch', post)
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: vi.fn(async () => reg), ready: Promise.resolve(reg) } })
  return { subscribe, pedir, post }
}

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'serviceWorker') })

describe('revisarAvisos: al abrir la app, sin preguntar nada', () => {
  it('con permiso y suscripción: la vuelve a mandar', async () => {
    const t = telefono({ actual: sub() })
    expect(await revisarAvisos(CLAVE)).toBe('activados')
    expect(t.subscribe).not.toHaveBeenCalled()
    expect(t.post).toHaveBeenCalledWith('/api/push/suscribir', expect.objectContaining({ method: 'POST', body: JSON.stringify({ endpoint: 'https://push/1' }) }))
  })
  it('con permiso y sin suscripción: la crea y la manda', async () => {
    const t = telefono()
    expect(await revisarAvisos(CLAVE)).toBe('activados')
    expect(t.subscribe).toHaveBeenCalledOnce()
    expect(t.post).toHaveBeenCalledOnce()
    expect(t.pedir).not.toHaveBeenCalled()
  })
  it('si cambió la clave del servidor: primero da de baja la vieja', async () => {
    const vieja = sub()
    const t = telefono({ actual: vieja })
    expect(await revisarAvisos(OTRA)).toBe('activados')
    expect(vieja.unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(t.subscribe.mock.invocationCallOrder[0])
  })
  it('si el teléfono no dice qué clave usa, la deja', async () => {
    const actual = sub(null)
    telefono({ actual })
    expect(await revisarAvisos(CLAVE)).toBe('activados')
    expect(actual.unsubscribe).not.toHaveBeenCalled()
  })
  it('sin haber dado permiso: apagados, y no pregunta', async () => {
    const t = telefono({ permiso: 'default' })
    expect(await revisarAvisos(CLAVE)).toBe('apagados')
    expect(t.pedir).not.toHaveBeenCalled()
    expect(t.post).not.toHaveBeenCalled()
  })
  it('permiso negado', async () => {
    telefono({ permiso: 'denied' })
    expect(await revisarAvisos(CLAVE)).toBe('sin-permiso')
  })
  it('en Safari, sin instalar', async () => {
    telefono({ instalada: false })
    expect(await revisarAvisos(CLAVE)).toBe('no-instalada')
  })
  it('si no se pudo guardar, no dice activados', async () => {
    telefono({ actual: sub(), ok: false })
    await expect(revisarAvisos(CLAVE)).rejects.toThrow('No se pudo guardar')
  })
  it('sin la clave del servidor', async () => {
    telefono()
    await expect(revisarAvisos('')).rejects.toThrow('Avisale a Diego')
  })
})

describe('activarAvisos: desde un toque', () => {
  it('pide permiso y suscribe', async () => {
    const t = telefono({ permiso: 'default' })
    expect(await activarAvisos(CLAVE)).toBe('activados')
    expect(t.pedir).toHaveBeenCalledOnce()
  })
  it('no lo dio', async () => {
    const t = telefono({ permiso: 'default', responde: 'denied' })
    expect(await activarAvisos(CLAVE)).toBe('sin-permiso')
    expect(t.post).not.toHaveBeenCalled()
  })
})
