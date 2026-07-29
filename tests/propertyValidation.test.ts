import { describe, expect, it } from 'vitest'
import { validatedDatProperty } from '../src/main/propertyValidation'

describe('DAT property validation', () => {
  it('validates every structured payload shape', () => {
    expect(validatedDatProperty(0x16, { level: 5, color: 215 })).toMatchObject({ name: 'light' })
    expect(validatedDatProperty(0x19, { x: -8, y: 12 })).toMatchObject({ name: 'offset' })
    expect(validatedDatProperty(0x22, { category: 1, tradeAs: 2, showAs: 3, name: 'Potion', restrictProfession: 4, requiredLevel: 5 })).toMatchObject({ name: 'market' })
    expect(validatedDatProperty(0x27, { north: { x: 1, y: 2 }, south: { x: 3, y: 4 }, east: { x: 5, y: 6 }, west: { x: 7, y: 8 } })).toMatchObject({ name: 'bones' })
  })

  it('rejects invalid ranges, strings, and boolean values', () => {
    expect(() => validatedDatProperty(0x00, 65536)).toThrow('0 to 65535')
    expect(() => validatedDatProperty(0x01, false)).toThrow('enabled or removed')
    expect(() => validatedDatProperty(0x19, { x: -32769, y: 0 })).toThrow('-32768 to 32767')
    expect(() => validatedDatProperty(0x22, { category: 0, tradeAs: 0, showAs: 0, name: 'Ā', restrictProfession: 0, requiredLevel: 0 })).toThrow('Latin-1')
  })
})
