import { describe, expect, it } from 'vitest'
import type { AssetFormatOptions, ParsedDat } from '../src/shared/types'
import { parseDat } from '../src/main/parser/datReader'
import { serializeDat } from '../src/main/parser/datWriter'

const options: AssetFormatOptions = { extendedSpriteIds: true, extendedDatCounts: true, transparency: true, improvedAnimations: false, frameGroups: false }

it('serializes a DAT model deterministically and reparses equivalent content', () => {
  const dat: ParsedDat = {
    signature: 0x42a3, items: 100, outfits: 0, effects: 0, missiles: 0, byteLength: 0,
    things: [{
      category: 'item', id: 100, startOffset: null, endOffset: null,
      properties: [{ flag: 0, name: 'ground', value: 150 }, { flag: 0x16, name: 'light', value: { level: 4, color: 215 } }],
      frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 2, patternY: 1, patternZ: 1, frames: 1, spriteIds: [7, 8] }]
    }]
  }
  const first = serializeDat(dat, options)
  const second = serializeDat(dat, options)
  expect(second).toEqual(first)
  const reparsed = parseDat(first, options)
  expect(reparsed.things[0]).toMatchObject({ category: 'item', id: 100, properties: dat.things[0]!.properties, frameGroups: dat.things[0]!.frameGroups })
})

describe('DAT writer validation', () => {
  it('rejects composition lengths that do not match their dimensions', () => {
    const dat: ParsedDat = { signature: 1, items: 100, outfits: 0, effects: 0, missiles: 0, byteLength: 0, things: [{ category: 'item', id: 100, startOffset: null, endOffset: null, properties: [], frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 2, patternY: 1, patternZ: 1, frames: 1, spriteIds: [1] }] }] }
    expect(() => serializeDat(dat, options)).toThrow('declares 2 sprites but contains 1')
  })
})
