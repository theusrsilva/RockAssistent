import { describe, expect, it } from 'vitest'
import { samePin } from './pins'

describe('fixados', () => {
  it('a mesma espécie em outra forma é outro fixado', () => {
    expect(samePin({ species: 88, formId: null }, { species: 88, formId: null })).toBe(true)
    expect(samePin({ species: 88, formId: 10112 }, { species: 88, formId: null })).toBe(false)
    expect(samePin({ species: 88, formId: 10112 }, { species: 89, formId: 10112 })).toBe(false)
  })
})
