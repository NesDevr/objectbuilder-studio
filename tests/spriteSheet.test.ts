import { describe, expect, it } from 'vitest'
import { composeSpriteSheet, cutSpriteSheet, spriteSheetDimensions } from '../src/main/spriteSheet'

function sprite(id: number, red: number) {
  const pixels = new Uint8Array(4096); pixels.set([red, 2, 3, 255], 0)
  return { id, width: 32 as const, height: 32 as const, empty: false, pixels }
}

describe('object sprite sheets', () => {
  it('uses sixteen columns and cuts composed cells back losslessly', () => {
    const sprites = Array.from({ length: 18 }, (_, index) => sprite(index + 1, index + 1))
    expect(spriteSheetDimensions(18)).toEqual({ width: 512, height: 64, columns: 16, rows: 2 })
    const sheet = composeSpriteSheet(sprites)
    const cells = cutSpriteSheet(sheet.pixels, sheet.width, sheet.height, sprites.length)
    expect(cells).toEqual(sprites.map(({ pixels }) => pixels))
  })

  it('rejects dimensions that cannot represent the expected references', () => {
    expect(() => cutSpriteSheet(new Uint8Array(4096), 32, 32, 2)).toThrow('must be 64×32')
  })
})
