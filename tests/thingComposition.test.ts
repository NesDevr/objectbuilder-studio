import { describe, expect, it } from 'vitest'
import type { DatFrameGroup } from '../src/shared/types'
import { getSpriteIndex } from '../src/main/parser/thingComposition'

const group: DatFrameGroup = {
  type: 0,
  width: 2,
  height: 3,
  exactSize: 64,
  layers: 2,
  patternX: 4,
  patternY: 2,
  patternZ: 3,
  frames: 5,
  spriteIds: []
}

describe('thing composition indexing', () => {
  it('stores tile X as the innermost dimension followed by Y and layer', () => {
    const selection = { frame: 0, patternZ: 0, patternY: 0, patternX: 0, layer: 0 }
    expect(getSpriteIndex(group, selection, 0, 0)).toBe(0)
    expect(getSpriteIndex(group, selection, 1, 0)).toBe(1)
    expect(getSpriteIndex(group, selection, 0, 1)).toBe(2)
    expect(getSpriteIndex(group, { ...selection, layer: 1 }, 0, 0)).toBe(6)
  })

  it('orders patterns Z/Y/X and frame exactly like Object Builder', () => {
    const selection = { frame: 2, patternZ: 1, patternY: 1, patternX: 3, layer: 1 }
    const expected = (((((2 * 3 + 1) * 2 + 1) * 4 + 3) * 2 + 1) * 3 + 2) * 2 + 1
    expect(getSpriteIndex(group, selection, 1, 2)).toBe(expected)
  })
})
