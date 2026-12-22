import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  formatIsoDate,
  formatPercent,
  importPasteToBoxes,
  internetErrorKey,
  isPokepasteUrl,
  isTeamWeakness,
  loadMyTeam,
  pasteBytes,
  saveMyTeam,
  uncovered,
  type TeamReport,
} from './vgc'

/** localStorage em memória (os testes rodam no Node). */
function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  }
}

describe('vgc', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('fraqueza do time: 3 fracos, ou 2 sem ninguém que resista', () => {
    expect(isTeamWeakness({ type: 'ice', weak: 3, resist: 2, immune: 0, factors: [] })).toBe(true)
    expect(isTeamWeakness({ type: 'ice', weak: 2, resist: 0, immune: 0, factors: [] })).toBe(true)
    expect(isTeamWeakness({ type: 'ice', weak: 2, resist: 0, immune: 1, factors: [] })).toBe(false)
    expect(isTeamWeakness({ type: 'ice', weak: 1, resist: 0, immune: 0, factors: [] })).toBe(false)
  })

  it('tipos sem cobertura super efetiva', () => {
    const report = { coverage: [{ type: 'fire', best: 2, superEffectiveBy: ['water'] }, { type: 'steel', best: 0.5, superEffectiveBy: [] }] } as unknown as TeamReport
    expect(uncovered(report)).toEqual(['steel'])
  })

  it('conta os bytes em UTF-8', () => {
    expect(pasteBytes('é')).toBe(2)
  })

  it('Minha equipe: vazio apaga e avisa quando não gravou', async () => {
    const puts: unknown[] = []
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      puts.push(JSON.parse(init.body as string))
      return new Response('{}')
    })
    expect(loadMyTeam()).toBe('')
    expect(await saveMyTeam('Pikachu')).toBe(true)
    expect(loadMyTeam()).toBe('Pikachu')
    await saveMyTeam('  ')
    expect(loadMyTeam()).toBe('')
    expect(puts).toEqual([{ 'vgc.myTeam': 'Pikachu' }, { 'vgc.myTeam': null }])
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('sem servidor')
    })
    expect(await saveMyTeam('x')).toBe(false)
  })

  it('importa para o cofre: showdown → generate → save, e lista os que falharam', async () => {
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      calls.push(url)
      const body =
        url.endsWith('/showdown')
          ? [
              { spec: { species: 25 }, problems: [], text: 'Pikachu @ Light Ball\n- Thunderbolt' },
              { spec: null, problems: ['species_not_in_game'], text: 'Floette-Eternal @ Floettite' },
            ]
          : url.endsWith('/generate')
            ? { data: 'AAAA', errors: [] }
            : { created: true }
      return new Response(JSON.stringify(body), { status: 200 })
    })
    const outcome = await importPasteToBoxes('...', 'pt-BR')
    expect(outcome).toEqual({ saved: 1, failed: ['Floette-Eternal @ Floettite'] })
    expect(calls).toEqual(['/api/builder/showdown', '/api/builder/generate', '/api/builder/save'])
  })
})

describe('internet opcional', () => {
  it('aceita só links https do pokepast.es', () => {
    expect(isPokepasteUrl('https://pokepast.es/abc123')).toBe(true)
    expect(isPokepasteUrl(' https://pokepast.es/abc123/raw ')).toBe(true)
    expect(isPokepasteUrl('https://pokepast.es/abc123/')).toBe(true)
    expect(isPokepasteUrl('http://pokepast.es/abc123')).toBe(false)
    expect(isPokepasteUrl('https://evil.example/x')).toBe(false)
    expect(isPokepasteUrl('https://pokepast.es.evil.example/abc')).toBe(false)
    expect(isPokepasteUrl('https://pokepast.es:8443/abc')).toBe(false)
    expect(isPokepasteUrl('https://u@pokepast.es/abc')).toBe(false)
    expect(isPokepasteUrl('https://pokepast.es/')).toBe(false)
    expect(isPokepasteUrl('https://pokepast.es/a/b')).toBe(false)
    expect(isPokepasteUrl('pokepast.es/abc')).toBe(false)
  })

  it('traduz os erros pelo código e o resto vira erro de rede', () => {
    expect(internetErrorKey(new ApiError(400, 'internet_disabled', []))).toBe('internet_disabled')
    expect(internetErrorKey(new ApiError(400, 'paste_host_not_allowed', []))).toBe('paste_host_not_allowed')
    expect(internetErrorKey(new ApiError(502, 'network_error', [], null, 'http_500'))).toBe('network')
    expect(internetErrorKey(new ApiError(502, 'network_error', [], null, 'write_failed'))).toBe('write_failed')
    expect(internetErrorKey(new Error('x'))).toBe('network')
  })

  it('formata o percentual', () => {
    expect(formatPercent(49.95, 'en')).toBe('50%')
    expect(formatPercent(9.876, 'en')).toBe('9.88%')
    expect(formatPercent(12.34, 'pt-BR')).toBe('12,3%')
  })
})

describe('formatIsoDate', () => {
  it('mostra a data ISO no formato do idioma sem voltar um dia', () => {
    expect(formatIsoDate('2026-09-01', 'pt-BR')).toBe('01/09/2026')
    expect(formatIsoDate('2026-09-01', 'en-US')).toBe('9/1/2026')
    expect(formatIsoDate('sem data', 'pt-BR')).toBe('sem data')
  })
})
