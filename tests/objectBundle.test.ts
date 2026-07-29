import { describe, expect, it } from 'vitest'
import { createObjectBundle, parseObjectBundle } from '../src/main/objectBundle'
import type { ParsedThing } from '../src/shared/types'

const thing: ParsedThing = {
  category: 'item', id: 100, startOffset: 20, endOffset: 32,
  properties: [{ flag: 0x16, name: 'light', value: { level: 7, color: 215 } }],
  frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 1, patternY: 1, patternZ: 1, frames: 1, spriteIds: [12] }]
}

describe('object bundle schema', () => {
  it('round-trips the portable fields without retaining source offsets or ID', () => {
    const parsed = parseObjectBundle(JSON.parse(JSON.stringify(createObjectBundle(thing))), 100)
    expect(parsed.category).toBe('item')
    expect(parsed.properties).toEqual(thing.properties)
    expect(parsed.frameGroups).toEqual(thing.frameGroups)
    expect(parsed).not.toHaveProperty('id')
  })

  it('rejects unsupported versions and malformed compositions', () => {
    const bundle = createObjectBundle(thing)
    expect(() => parseObjectBundle({ ...bundle, schemaVersion: 2 }, 100)).toThrow('Unsupported object bundle schema version 2.')
    expect(() => parseObjectBundle({ ...bundle, frameGroups: [{ ...bundle.frameGroups[0], spriteIds: [] }] }, 100)).toThrow('requires 1 sprite IDs')
  })

  it('rejects sprite references outside the loaded SPR', () => {
    expect(() => parseObjectBundle(createObjectBundle(thing), 11)).toThrow('Sprite ID 12 exceeds the loaded SPR maximum 11.')
  })
})
