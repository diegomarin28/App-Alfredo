/** Permiso y suscripción a los avisos, del lado del teléfono. Lo usan Inicio y Ajustes. */
export type EstadoAvisos = 'no-instalada' | 'apagados' | 'sin-permiso' | 'activados'

function aBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const instalada = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

function exigirSoporte(vapidPublica: string): void {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !vapidPublica) {
    throw new Error('Este teléfono no permite avisos o falta configurarlos. Avisale a Diego.')
  }
}

function mismaClave(actual: ArrayBuffer | null | undefined, clave: Uint8Array): boolean {
  if (!actual) return true // no lo dice: se deja como está
  const a = new Uint8Array(actual)
  return a.length === clave.length && a.every((b, i) => b === clave[i])
}

/** Con el permiso dado: deja una suscripción que sirva y la guarda en el servidor. */
async function suscribir(vapidPublica: string): Promise<'activados'> {
  const clave = aBytes(vapidPublica)
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (sub && !mismaClave(sub.options?.applicationServerKey, clave)) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave })
  const res = await fetch('/api/push/suscribir', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub.toJSON()),
  })
  if (!res.ok) throw new Error('No se pudo guardar. Probá de nuevo.')
  return 'activados'
}

/** Al abrir la app: mira cómo están y, si ya había permiso, renueva la suscripción. Nunca pregunta. */
export async function revisarAvisos(vapidPublica: string): Promise<EstadoAvisos> {
  if (!instalada()) return 'no-instalada'
  exigirSoporte(vapidPublica)
  if (Notification.permission === 'denied') return 'sin-permiso'
  if (Notification.permission !== 'granted') return 'apagados'
  return suscribir(vapidPublica)
}

/** Desde un toque (iOS lo exige para pedir el permiso). */
export async function activarAvisos(vapidPublica: string): Promise<EstadoAvisos> {
  if (!instalada()) return 'no-instalada'
  exigirSoporte(vapidPublica)
  if ((await Notification.requestPermission()) !== 'granted') return 'sin-permiso'
  return suscribir(vapidPublica)
}
