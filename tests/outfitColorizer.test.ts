import { describe, expect, it } from 'vitest'
import { colorizeOutfitPixels } from '../src/main/parser/outfitColorizer'

const colors = { head: 0xffcc00, body: 0xff0000, legs: 0x00ff00, feet: 0x0000ff }

describe('outfit colorization', () => {
  it('maps yellow, red, green, and blue masks to head, body, legs, and feet', () => {
    const base = new Uint8Array([
      100, 100, 100, 255,
      120, 120, 120, 200,
      140, 140, 140, 150,
      160, 160, 160, 100
    ])
    const mask = new Uint8Array([
      255, 255, 0, 255,
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255
    ])

    expect(Array.from(colorizeOutfitPixels(base, mask, colors))).toEqual([
      100, 80, 0, 255,
      120, 0, 0, 200,
      0, 140, 0, 150,
      0, 0, 160, 100
    ])
  })

  it('leaves pixels unchanged when the mask has no recognized channel', () => {
    const base = new Uint8Array([10, 20, 30, 40])
    expect(colorizeOutfitPixels(base, new Uint8Array([100, 100, 100, 255]), colors)).toEqual(base)
  })

  it('rejects mismatched buffers and invalid colors', () => {
    expect(() => colorizeOutfitPixels(new Uint8Array(4), new Uint8Array(8), colors)).toThrow('equal RGBA lengths')
    expect(() => colorizeOutfitPixels(new Uint8Array(4), new Uint8Array(4), { ...colors, head: -1 })).toThrow('Head outfit color')
  })
})
