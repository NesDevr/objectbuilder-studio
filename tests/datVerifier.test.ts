import { expect, it } from 'vitest'
import type { ParsedDat } from '../src/shared/types'
import { assertDatEquivalent } from '../src/main/parser/datVerifier'

const dat: ParsedDat = { signature: 1, items: 100, outfits: 0, effects: 0, missiles: 0, byteLength: 12, things: [{ category: 'item', id: 100, startOffset: 20, endOffset: 30, properties: [], frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 1, patternY: 1, patternZ: 1, frames: 1, spriteIds: [1] }] }] }

it('compares DAT models semantically while ignoring byte offsets', () => {
  const equivalent = structuredClone(dat); equivalent.byteLength = 99; equivalent.things[0]!.startOffset = null
  expect(() => assertDatEquivalent(dat, equivalent)).not.toThrow()
  equivalent.things[0]!.frameGroups[0]!.spriteIds[0] = 2
  expect(() => assertDatEquivalent(dat, equivalent)).toThrow('item 100')
})
