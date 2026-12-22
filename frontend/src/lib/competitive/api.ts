// Dados da aba Competitivo pela API, guardados enquanto o app está aberto (não mudam).

import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Catalog, Format, Kit, SavedBuild, Setup, SpeciesRow } from './types'

const root = '/api/dex/competitive'
const cache = new Map<string, Promise<unknown>>()
const MAX_CACHED = 24

function cached<T>(path: string): Promise<T> {
  let request = cache.get(path) as Promise<T> | undefined
  if (!request) {
    request = api.get<T>(path)
    cache.set(path, request)
    request.catch(() => cache.delete(path))
    const oldest = cache.keys().next().value
    if (cache.size > MAX_CACHED && oldest) cache.delete(oldest)
  }
  return request
}

/** Os kits que já chegaram: trocar de formato não pisca "Carregando". */
const ready = new Map<string, Kit>()
export const loadKit = (species: number, format: string) =>
  cached<Kit>(`${root}/${species}?format=${format}`).then((kit) => {
    if (ready.size >= MAX_CACHED) ready.clear()
    ready.set(`${species} ${format}`, kit)
    return kit
  })
export const loadFormats = (species: number) => cached<Format[]>(`${root}/${species}/formats`)
export const loadCatalog = (format: string) => cached<Catalog>(`${root}/catalog?format=${format}`)
/** Todo Pokémon do formato. */
export const loadSpecies = (format: string) => cached<SpeciesRow[]>(`${root}/species?format=${format}`)

/** O kit de um formato (null enquanto carrega ou sem formato). */
export function useKit(species: number, format: string | null): Kit | null {
  const [state, setState] = useState<Kit | null>(null)
  useEffect(() => {
    if (!format) return
    let current = true
    loadKit(species, format).then((k) => current && setState(k), () => undefined)
    return () => {
      current = false
    }
  }, [species, format])
  return state && state.format === format && state.speciesId === species ? state : (ready.get(`${species} ${format}`) ?? null)
}

const known = (kit: Kit, setup: Setup) =>
  setup.build.moves.every((id) => !id || kit.moves.some((m) => m.id === id)) &&
  (setup.build.ability === null || kit.abilities.some((a) => a.id === setup.build.ability))

/** O catálogo do formato, só quando a montagem tem golpe ou habilidade de fora da lista da espécie. */
export function useExtra(kit: Kit | null, setup: Setup | null): Catalog | null {
  const format = kit && setup && !known(kit, setup) ? kit.format : null
  const [state, setState] = useState<{ format: string; catalog: Catalog } | null>(null)
  useEffect(() => {
    if (!format) return
    let current = true
    loadCatalog(format).then((catalog) => current && setState({ format, catalog }), () => undefined)
    return () => {
      current = false
    }
  }, [format])
  return format && state?.format === format ? state.catalog : null
}

const body = (name: string, { format, formId, build }: Setup) => ({ name, format, formId, build: { ...build, nickname: build.nickname?.trim() || null } })

export const listBuilds = (species: number) => api.get<SavedBuild[]>(`${root}/${species}/builds`)
/** As montagens salvas de qualquer espécie num formato. */
export const listFormatBuilds = (format: string) => api.get<SavedBuild[]>(`${root}/builds?format=${format}`)
export const createBuild = (species: number, name: string, setup: Setup) => api.post<SavedBuild>(`${root}/${species}/builds`, body(name, setup))
export const updateBuild = (id: string, name: string, setup: Setup) => api.put<SavedBuild>(`${root}/builds/${id}`, body(name, setup))
export const deleteBuild = (id: string) => api.delete<void>(`${root}/builds/${id}`)
