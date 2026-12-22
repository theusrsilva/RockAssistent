import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** localStorage de mentira, na ordem de inserção. */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size
    },
  }
}

/** Servidor de mentira: guarda por chave e anota cada PUT. */
function fakeServer(values: Record<string, unknown> = {}) {
  const saved = new Map(Object.entries(values))
  const puts: Record<string, unknown>[] = []
  const state = { down: false }
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    if (state.down) throw new TypeError('sem servidor')
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body as string) as Record<string, unknown>
      puts.push(body)
      for (const [k, v] of Object.entries(body)) saved.set(k, v)
      return new Response('{}')
    }
    return new Response(JSON.stringify(Object.fromEntries([...saved].map(([k, value]) => [k, { value, updatedAt: '2026-12-22T00:00:00Z' }]))))
  })
  return { saved, puts, state }
}

describe('preferências', () => {
  let p: typeof import('./preferences')
  const open = async (stored: Record<string, string> = {}) => {
    const storage = fakeStorage(stored)
    vi.stubGlobal('localStorage', storage)
    vi.resetModules()
    p = await import('./preferences')
    return storage.map
  }
  beforeEach(() => void vi.unstubAllGlobals())
  afterEach(() => vi.unstubAllGlobals())

  it('porta nova (localStorage vazio): vale o que está no servidor', async () => {
    fakeServer({ 'dex.game': 'sv', theme: 'dark' })
    const cache = await open()
    expect(p.getPreference('dex.game')).toBeNull()
    await p.loadPreferences('dono')
    expect(p.getPreference('dex.game')).toBe('sv')
    expect(cache.get('traderock.theme')).toBe('dark')
  })

  it('muda na hora e grava só a chave que mudou', async () => {
    const server = fakeServer()
    await open()
    await p.loadPreferences('dono')
    const done = p.setPreference('hunt.step.a', 5)
    expect(p.getPreference('hunt.step.a')).toBe(5)
    expect(await done).toBe(true)
    await p.setPreference('hunt.step.a', 5)
    expect(server.puts).toEqual([{ 'hunt.step.a': 5 }])
  })

  it('mudanças seguidas: a última é a que fica', async () => {
    const server = fakeServer()
    await open()
    await Promise.all([p.setPreference('theme', 'dark'), p.setPreference('theme', 'light'), p.setPreference('theme', 'dark'), p.setPreference('dex.game', 'e')])
    expect(server.saved.get('theme')).toBe('dark')
    expect(server.saved.get('dex.game')).toBe('e')
  })

  it('o que só existe no navegador sobe uma vez; o servidor vence no resto, até no que foi apagado', async () => {
    const server = fakeServer({ 'dex.game': 'sv', 'pins.dock': null })
    const cache = await open({
      'traderock.dex.game': 'e',
      'traderock.dex.countVault': '0',
      'traderock.vgc.myteam': 'Pikachu',
      'traderock.hunt.step.abc': '5',
      'traderock.pins.dock': '{"right":1,"bottom":2}',
      'traderock.language': 'pt-BR',
      'traderock.outra': 'x',
    })
    await p.loadPreferences('dono')
    await vi.waitFor(() => expect(server.puts.length).toBe(3))
    expect(Object.assign({}, ...server.puts)).toEqual({ 'dex.countVault': false, 'vgc.myTeam': 'Pikachu', 'hunt.step.abc': 5 })
    expect(p.getPreference('dex.game')).toBe('sv')
    expect(p.getPreference('pins.dock')).toBeNull()
    expect(p.getPreference('vgc.myTeam')).toBe('Pikachu')
    expect(cache.has('traderock.pins.dock')).toBe(false)
    expect(cache.get('traderock.outra')).toBe('x')
  })

  it('outra conta no mesmo celular não herda nada', async () => {
    const server = fakeServer()
    await open({ 'traderock.prefs.owner': 'ana', 'traderock.vgc.myteam': 'da Ana', 'traderock.theme': 'dark' })
    await p.loadPreferences('leo')
    expect(p.getPreference('vgc.myTeam')).toBeNull()
    expect(p.getPreference('theme')).toBeNull()
    expect(server.puts).toEqual([])
  })

  it('ao sair ficam só o tema e o idioma', async () => {
    fakeServer({ theme: 'dark', language: 'en', 'vgc.myTeam': 'Pikachu' })
    const cache = await open()
    await p.loadPreferences('ana')
    p.resetPreferences()
    expect(p.getPreference('theme')).toBe('dark')
    expect(p.getPreference('language')).toBe('en')
    expect(p.getPreference('vgc.myTeam')).toBeNull()
    expect(cache.has('traderock.vgc.myteam')).toBe(false)
  })

  it('sem servidor e sem localStorage, vale nesta visita e avisa', async () => {
    const server = fakeServer()
    server.state.down = true
    await open()
    vi.stubGlobal('localStorage', undefined)
    await p.loadPreferences('dono')
    expect(await p.setPreference('vgc.myTeam', 'Pikachu')).toBe(false)
    expect(p.getPreference('vgc.myTeam')).toBe('Pikachu')
    // Salvar de novo o mesmo texto, com o servidor de volta, grava.
    server.state.down = false
    expect(await p.setPreference('vgc.myTeam', 'Pikachu')).toBe(true)
    expect(server.saved.get('vgc.myTeam')).toBe('Pikachu')
  })
})
