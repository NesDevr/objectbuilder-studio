import type { DecodedSprite } from '../shared/types'

export const SPRITE_SHEET_COLUMNS = 16
const SPRITE_SIZE = 32
const CHANNELS = 4

export function spriteSheetDimensions(spriteCount: number): { width: number; height: number; columns: number; rows: number } {
  if (!Number.isInteger(spriteCount) || spriteCount < 1) throw new Error('Sprite sheet requires at least one sprite.')
  const columns = Math.min(SPRITE_SHEET_COLUMNS, spriteCount)
  const rows = Math.ceil(spriteCount / columns)
  return { width: columns * SPRITE_SIZE, height: rows * SPRITE_SIZE, columns, rows }
}

export function composeSpriteSheet(sprites: ReadonlyArray<DecodedSprite>): { width: number; height: number; pixels: Uint8Array } {
  const dimensions = spriteSheetDimensions(sprites.length)
  const pixels = new Uint8Array(dimensions.width * dimensions.height * CHANNELS)
  sprites.forEach((sprite, index) => {
    if (sprite.width !== SPRITE_SIZE || sprite.height !== SPRITE_SIZE || sprite.pixels.length !== SPRITE_SIZE * SPRITE_SIZE * CHANNELS) throw new Error(`Sprite ${sprite.id} is not a valid 32×32 RGBA sprite.`)
    const cellX = (index % dimensions.columns) * SPRITE_SIZE
    const cellY = Math.floor(index / dimensions.columns) * SPRITE_SIZE
    for (let y = 0; y < SPRITE_SIZE; y++) {
      const source = y * SPRITE_SIZE * CHANNELS
      const target = ((cellY + y) * dimensions.width + cellX) * CHANNELS
      pixels.set(sprite.pixels.subarray(source, source + SPRITE_SIZE * CHANNELS), target)
    }
  })
  return { width: dimensions.width, height: dimensions.height, pixels }
}

export function cutSpriteSheet(pixels: Uint8Array, width: number, height: number, spriteCount: number): Uint8Array[] {
  const expected = spriteSheetDimensions(spriteCount)
  if (width !== expected.width || height !== expected.height) throw new Error(`Sprite sheet must be ${expected.width}×${expected.height} for ${spriteCount} sprite references; received ${width}×${height}.`)
  if (pixels.length !== width * height * CHANNELS) throw new Error('Sprite sheet RGBA byte length does not match its dimensions.')
  return Array.from({ length: spriteCount }, (_, index) => {
    const sprite = new Uint8Array(SPRITE_SIZE * SPRITE_SIZE * CHANNELS)
    const cellX = (index % expected.columns) * SPRITE_SIZE
    const cellY = Math.floor(index / expected.columns) * SPRITE_SIZE
    for (let y = 0; y < SPRITE_SIZE; y++) {
      const source = ((cellY + y) * width + cellX) * CHANNELS
      sprite.set(pixels.subarray(source, source + SPRITE_SIZE * CHANNELS), y * SPRITE_SIZE * CHANNELS)
    }
    return sprite
  })
}
