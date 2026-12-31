// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SupabaseRepo } from '@/data/supabaseRepo'

type Error = { code?: string; message: string } | null

/** SupabaseRepo con un cliente falso que responde, en orden, lo que se le da. */
function repoCon(errores: Error[]) {
  const repo = new SupabaseRepo('http://localhost:1', 'clave')
  let pedidos = 0
  const b = { select: () => b, limit: async () => ({ data: [], error: errores[Math.min(pedidos++, errores.length - 1)] }) }
  Object.assign(repo, { db: { from: () => b } })
  return { repo, pedidos: () => pedidos }
}

describe('esSecretoReloj (migración 0012)', () => {
  const con = (r: { data?: unknown; error: Error }) => {
    const repo = new SupabaseRepo('http://localhost:1', 'clave')
    Object.assign(repo, { db: { rpc: async () => ({ data: null, ...r }) } })
    return repo
  }
  it('solo vale un sí de la base', async () => {
    expect(await con({ data: true, error: null }).esSecretoReloj('x')).toBe(true)
    expect(await con({ data: false, error: null }).esSecretoReloj('x')).toBe(false)
    expect(await con({ error: null }).esSecretoReloj('x')).toBe(false)
  })
  it('sin la migración: no; otro error se ve', async () => {
    expect(await con({ error: { code: 'PGRST202', message: 'no está' } }).esSecretoReloj('x')).toBe(false)
    await expect(con({ error: { message: 'fetch failed' } }).esSecretoReloj('x')).rejects.toThrow('fetch failed')
  })
})

describe('soportaHoras (migración 0011)', () => {
  it.each(['42703', 'PGRST204'])('falta la columna (%s): false, y se vuelve a mirar por si ya se aplicó', async (code) => {
    const { repo } = repoCon([{ code, message: 'column recordatorios.hora does not exist' }, null])
    expect(await repo.soportaHoras()).toBe(false)
    expect(await repo.soportaHoras()).toBe(true)
  })
  it('con las columnas: true, y no vuelve a preguntar', async () => {
    const { repo, pedidos } = repoCon([null])
    await repo.soportaHoras()
    expect(await repo.soportaHoras()).toBe(true)
    expect(pedidos()).toBe(1)
  })
  it('otro error no se confunde con que falta la columna', async () => {
    await expect(repoCon([{ message: 'fetch failed' }]).repo.soportaHoras()).rejects.toThrow('fetch failed')
  })
})
