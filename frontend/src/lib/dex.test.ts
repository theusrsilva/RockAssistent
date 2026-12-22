import { describe, expect, it } from 'vitest'
import { itemName, listGame, titleCase } from './dex'

describe('nomes de identificadores do PokeAPI', () => {
  it('titleCase separa as palavras', () => {
    expect(titleCase('oran-berry')).toBe('Oran Berry')
  })
  it('itemName tira o "--held" dos cristais Z', () => {
    expect(itemName('normalium-z--held')).toBe('Normalium Z')
    expect(itemName('sitrus-berry')).toBe('Sitrus Berry')
  })
})

describe('jogo da lista', () => {
  it('o endereço vence; sem ele, o último jogo, ou todos', () => {
    expect(listGame('e', 'sv', false)).toBe('e')
    expect(listGame('', 'sv', false)).toBe('')
    expect(listGame(null, 'sv', false)).toBe('sv')
    expect(listGame(null, 'sv', null)).toBe('sv')
    expect(listGame(null, 'sv', true)).toBe('')
    expect(listGame(null, null, null)).toBe('')
    expect(listGame('nada', 'sv', false)).toBe('sv')
  })
})
