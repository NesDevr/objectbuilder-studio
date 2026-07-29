import type { OutfitColors } from '../../shared/types'

function requireColor(color: number, name: string): void {
  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new Error(`${name} outfit color must be an integer from 0x000000 to 0xFFFFFF; received ${color}.`)
  }
}

export function colorizeOutfitPixels(base: Uint8Array, mask: Uint8Array, colors: OutfitColors): Uint8Array {
  if (base.length !== mask.length || base.length % 4 !== 0) {
    throw new Error(`Outfit base and mask pixels must have equal RGBA lengths; received ${base.length} and ${mask.length}.`)
  }
  requireColor(colors.head, 'Head')
  requireColor(colors.body, 'Body')
  requireColor(colors.legs, 'Legs')
  requireColor(colors.feet, 'Feet')
  const output = base.slice()

  for (let offset = 0; offset < output.length; offset += 4) {
    const red = mask[offset]!
    const green = mask[offset + 1]!
    const blue = mask[offset + 2]!
    let color: number | null = null
    if (red > 0xe5) color = green > 0xe5 ? colors.head : colors.body
    else if (green > 0xe5) color = colors.legs
    else if (blue > 0xe5) color = colors.feet
    if (color === null) continue

    output[offset] = Math.round(output[offset]! * ((color >> 16) & 0xff) / 0xff)
    output[offset + 1] = Math.round(output[offset + 1]! * ((color >> 8) & 0xff) / 0xff)
    output[offset + 2] = Math.round(output[offset + 2]! * (color & 0xff) / 0xff)
  }
  return output
}
