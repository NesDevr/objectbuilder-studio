import type { ParsedDat } from '../../shared/types'

export function assertDatEquivalent(expected: ParsedDat, actual: ParsedDat): void {
  for (const key of ['signature', 'items', 'outfits', 'effects', 'missiles'] as const) {
    if (expected[key] !== actual[key]) throw new Error(`DAT verification failed: ${key} changed from ${expected[key]} to ${actual[key]}.`)
  }
  if (expected.things.length !== actual.things.length) throw new Error(`DAT verification failed: expected ${expected.things.length} objects, reparsed ${actual.things.length}.`)
  for (let index = 0; index < expected.things.length; index++) {
    const left = expected.things[index]!
    const right = actual.things[index]!
    if (left.category !== right.category || left.id !== right.id || JSON.stringify(left.properties) !== JSON.stringify(right.properties) || JSON.stringify(left.frameGroups) !== JSON.stringify(right.frameGroups)) {
      throw new Error(`DAT verification failed at ${left.category} ${left.id}.`)
    }
  }
}
