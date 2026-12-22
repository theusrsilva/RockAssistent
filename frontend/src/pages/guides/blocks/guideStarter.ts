import { useEffect, useState } from 'react'
import { api } from '../../../lib/api'
import { getPreference, setPreference, usePreference } from '../../../lib/preferences'
import type { StarterInfo } from '../../nuzlocke/nuzlocke'

// Inicial escolhido nas abas "Se você escolheu X" dos guias: um por jogo, o mesmo para todos os chefes da página (e
// lembrado na conta). A lista de iniciais é pedida uma vez por jogo.

/** A escolha guardada do jogo. */
export const readGuideStarter = (game: string): string | null => getPreference(`guides.starter.${game}`)

/** Guarda a escolha do jogo; todas as tabelas e cartões abertos mudam juntos. */
export const chooseGuideStarter = (game: string, starter: string) => void setPreference(`guides.starter.${game}`, starter)

/** O inicial escolhido para os guias do jogo (null = nenhum ainda: vale a primeira variante de cada chefe). */
export function useGuideStarter(game: string): [string | null, (starter: string) => void] {
  return [usePreference(`guides.starter.${game}`), (starter) => chooseGuideStarter(game, starter)]
}

const starterLists = new Map<string, Promise<StarterInfo[]>>()

/** Iniciais do jogo, pedidos uma vez por jogo (vazio enquanto carrega, com erro ou com <enabled> falso). */
export function useGuideStarters(game: string, enabled: boolean): StarterInfo[] {
  const [loaded, setLoaded] = useState<{ game: string; list: StarterInfo[] } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let current = true
    let request = starterLists.get(game)
    if (!request) {
      request = api.get<StarterInfo[]>(`/api/data/${encodeURIComponent(game)}/starters`)
      request.catch(() => starterLists.delete(game))
      starterLists.set(game, request)
    }
    request.then((list) => current && setLoaded({ game, list })).catch(() => undefined)
    return () => {
      current = false
    }
  }, [game, enabled])
  return enabled && loaded?.game === game ? loaded.list : []
}
