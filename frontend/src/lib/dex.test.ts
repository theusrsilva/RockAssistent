import { describe, expect, it } from 'vitest'
import { itemName, titleCase } from './dex'

describe('nomes de identificadores do PokeAPI', () => {
  it('titleCase separa as palavras', () => {
    expect(titleCase('oran-berry')).toBe('Oran Berry')
  })
  it('itemName tira o "--held" dos cristais Z', () => {
    expect(itemName('normalium-z--held')).toBe('Normalium Z')
    expect(itemName('sitrus-berry')).toBe('Sitrus Berry')
  })
})
