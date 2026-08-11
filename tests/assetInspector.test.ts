import { describe, expect, it } from 'vitest'
import { parseDatHeader, parseSprHeader } from '../src/main/parser/assetInspector'
import { resolveAssetFormatOptions, TIBIA_854_V1_DAT_SIGNATURE } from '../src/shared/assetProfiles'

describe('asset header parsing', () => {
  it('reads extended 32-bit DAT counts', () => {
    const bytes = Buffer.alloc(20)
    bytes.writeUInt32LE(0x42a3, 0)
    bytes.writeUInt32LE(68424, 4)
    bytes.writeUInt32LE(10986, 8)
    bytes.writeUInt32LE(6093, 12)
    bytes.writeUInt32LE(751, 16)

    expect(parseDatHeader(bytes, true)).toEqual({
      signature: 0x42a3,
      items: 68424,
      outfits: 10986,
      effects: 6093,
      missiles: 751
    })
  })

  it('reads an extended SPR count', () => {
    const bytes = Buffer.alloc(8)
    bytes.writeUInt32LE(0x57bbd603, 0)
    bytes.writeUInt32LE(948734, 4)

    expect(parseSprHeader(bytes, true)).toEqual({ signature: 0x57bbd603, sprites: 948734 })
  })

  it('rejects truncated headers', () => {
    expect(() => parseDatHeader(Buffer.alloc(12), true)).toThrow('DAT header requires 20 bytes.')
  })

  it('selects the legacy 8.54 profile from its DAT signature', () => {
    expect(resolveAssetFormatOptions(TIBIA_854_V1_DAT_SIGNATURE, { extendedSpriteIds: true, extendedDatCounts: true, transparency: true, improvedAnimations: true, frameGroups: true })).toMatchObject({
      profile: 'tibia-854', extendedSpriteIds: false, extendedDatCounts: false, transparency: false, improvedAnimations: false, frameGroups: false
    })
  })

  it('uses the 8.54 SPR table length instead of its reserved terminal count', () => {
    const bytes = Buffer.alloc(6)
    bytes.writeUInt16LE(0xffff, 4)
    const options = resolveAssetFormatOptions(TIBIA_854_V1_DAT_SIGNATURE, { extendedSpriteIds: false, extendedDatCounts: false, transparency: false, improvedAnimations: false, frameGroups: false })
    expect(parseSprHeader(bytes, false, options).sprites).toBe(65534)
  })
})
