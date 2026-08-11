import { describe, expect, it } from 'vitest'
import { DAT_PROPERTY_DEFINITIONS, getDatPropertyDefinition } from '../src/shared/datProperties'

describe('DAT property definitions', () => {
  it('defines every supported flag once in ascending order', () => {
    expect(DAT_PROPERTY_DEFINITIONS).toHaveLength(42)
    expect(new Set(DAT_PROPERTY_DEFINITIONS.map((definition) => definition.flag)).size).toBe(42)
    expect(DAT_PROPERTY_DEFINITIONS.map((definition) => definition.flag)).toEqual(
      [...DAT_PROPERTY_DEFINITIONS].map((definition) => definition.flag).sort((left, right) => left - right)
    )
  })

  it('maps payload-bearing and terminal-range flags to canonical kinds', () => {
    expect(getDatPropertyDefinition(0x00)).toMatchObject({ name: 'ground', kind: 'uint16' })
    expect(getDatPropertyDefinition(0x16)).toMatchObject({ name: 'light', kind: 'light' })
    expect(getDatPropertyDefinition(0x22)).toMatchObject({ name: 'market', kind: 'market' })
    expect(getDatPropertyDefinition(0x27)).toMatchObject({ name: 'bones', kind: 'bones' })
    expect(getDatPropertyDefinition(0xfd)).toMatchObject({ name: 'chargeable', kind: 'boolean' })
    expect(getDatPropertyDefinition(0xfe)).toMatchObject({ name: 'usable', kind: 'boolean' })
    expect(getDatPropertyDefinition(0xcd)).toBeUndefined()
  })
})
