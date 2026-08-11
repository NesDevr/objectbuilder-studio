import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AssetFormatOptions } from '../src/shared/types'
import { BinaryCursor } from '../src/main/parser/binaryCursor'
import { DatParseError, parseDat, readDatFile } from '../src/main/parser/datReader'
import { serializeDat } from '../src/main/parser/datWriter'
import { resolveAssetFormatOptions, TIBIA_854_V1_DAT_SIGNATURE } from '../src/shared/assetProfiles'

const options: AssetFormatOptions = {
  extendedSpriteIds: true,
  extendedDatCounts: true,
  transparency: true,
  improvedAnimations: false,
  frameGroups: false
}

function extendedDat(item: Buffer): Buffer {
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x42a3, 0)
  header.writeUInt32LE(100, 4)
  return Buffer.concat([header, item])
}

describe('BinaryCursor', () => {
  it('reads signed and unsigned little-endian values while tracking absolute offsets', () => {
    const cursor = new BinaryCursor(Buffer.from([0xfe, 0x34, 0x12, 0xff, 0xff, 0xff, 0xff]), 20)
    expect(cursor.readUInt8('byte')).toBe(0xfe)
    expect(cursor.readUInt16LE('short')).toBe(0x1234)
    expect(cursor.readInt32LE('integer')).toBe(-1)
    expect(cursor.offset).toBe(27)
    expect(cursor.remaining).toBe(0)
  })

  it('reports the absolute byte offset on a bounds failure', () => {
    const cursor = new BinaryCursor(Buffer.from([1]), 20)
    expect(() => cursor.readUInt16LE('item width')).toThrow('item width is truncated at byte 20: requires 2 bytes, 1 remain.')
  })
})

describe('DAT parsing', () => {
  it('parses item 100 from the 20-byte extended header boundary', () => {
    const composition = Buffer.from([
      0xff,
      1, 1, 1, 2, 1, 1, 1,
      1, 0, 0, 0,
      2, 0, 0, 0
    ])
    const dat = parseDat(extendedDat(composition), options)
    expect(dat.things).toHaveLength(1)
    expect(dat.things[0]).toMatchObject({
      category: 'item',
      id: 100,
      startOffset: 20,
      endOffset: 36,
      properties: [],
      frameGroups: [{ width: 1, height: 1, layers: 1, patternX: 2, patternY: 1, patternZ: 1, frames: 1, spriteIds: [1, 2] }]
    })
  })

  it('reads known property payload widths and signed offsets', () => {
    const item = Buffer.alloc(1 + 2 + 1 + 4 + 1 + 7 + 4)
    let offset = 0
    item[offset++] = 0x00
    item.writeUInt16LE(150, offset); offset += 2
    item[offset++] = 0x19
    item.writeInt16LE(-8, offset); offset += 2
    item.writeInt16LE(12, offset); offset += 2
    item[offset++] = 0xff
    item.set([1, 1, 1, 1, 1, 1, 1], offset); offset += 7
    item.writeUInt32LE(44, offset)

    expect(parseDat(extendedDat(item), options).things[0]!.properties).toEqual([
      { flag: 0, name: 'ground', value: 150 },
      { flag: 0x19, name: 'offset', value: { x: -8, y: 12 } }
    ])
  })

  it('parses the legacy 8.54 chargeable flag without desynchronizing later sprite IDs', () => {
    const header = Buffer.alloc(12)
    header.writeUInt32LE(TIBIA_854_V1_DAT_SIGNATURE, 0)
    header.writeUInt16LE(100, 4)
    const item = Buffer.from([0x07, 0x08, 0x11, 0xff, 1, 1, 1, 1, 1, 1, 1, 0x32, 0x05])
    const legacyOptions = { ...options, extendedSpriteIds: false, extendedDatCounts: false, profile: 'tibia-854' as const }
    const dat = parseDat(Buffer.concat([header, item]), legacyOptions)
    expect(dat.things[0]).toMatchObject({
      properties: [
        { flag: 0x07, name: 'multiUse', value: true },
        { flag: 0xfd, name: 'chargeable', value: true },
        { flag: 0x11, name: 'pickupable', value: true }
      ],
      frameGroups: [{ spriteIds: [0x0532] }]
    })
  })

  it('explains the legacy 0xCD header-width regression without accepting it as a flag', () => {
    const bytes = extendedDat(Buffer.alloc(0))
    bytes.writeUInt32LE(6093, 12)
    try {
      parseDat(bytes, { ...options, extendedDatCounts: false })
      expect.fail('Expected the misplaced effects-count byte to be rejected.')
    } catch (error) {
      expect(error).toBeInstanceOf(DatParseError)
      expect(error).toMatchObject({ category: 'item', objectId: 100, offset: 12, currentFlag: 0xcd, previousFlag: null })
    }
  })

  it('rejects an unknown property with structured context', () => {
    const bytes = extendedDat(Buffer.from([0x01, 0xcd]))
    expect(() => parseDat(bytes, options)).toThrowError(DatParseError)
    try {
      parseDat(bytes, options)
    } catch (error) {
      expect(error).toMatchObject({ category: 'item', objectId: 100, offset: 21, currentFlag: 0xcd, previousFlag: 1, options })
    }
  })

  it('reports structured progress while reading asynchronously', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'objectbuilder-dat-progress-'))
    const filePath = join(directory, 'sample.dat')
    const item = Buffer.from([0xff, 1, 1, 1, 1, 1, 1, 1, 7, 0, 0, 0])
    try {
      await writeFile(filePath, extendedDat(item))
      const updates: Array<{ completed: number; total: number; category: string; objectId: number }> = []
      await readDatFile(filePath, options, (progress) => updates.push(progress))
      expect(updates).toEqual([{ completed: 1, total: 1, category: 'item', objectId: 100, offset: 32 }])
    } finally {
      await rm(directory, { recursive: true })
    }
  })
})

const realFixturePath = process.env.OBJECT_BUILDER_DAT_PATH
it.runIf(Boolean(realFixturePath))('parses the complete external PXG DAT fixture to its exact boundary', async () => {
  const dat = await readDatFile(realFixturePath!, options)
  expect(dat.things).toHaveLength((68424 - 99) + 10986 + 6093 + 751)
  expect(dat.things[0]).toMatchObject({ category: 'item', id: 100, startOffset: 20, properties: [] })
  expect(dat.things[0]!.frameGroups[0]!.spriteIds).toEqual(Array.from({ length: 16 }, (_, index) => index + 1))
  expect(dat.things.at(-1)).toMatchObject({ category: 'missile', id: 751, endOffset: dat.byteLength })
})

const tibia854FixturePath = process.env.OBJECT_BUILDER_TIBIA854_DAT_PATH
it.runIf(Boolean(tibia854FixturePath))('parses the complete external Tibia 8.54 DAT fixture to its exact boundary', async () => {
  const legacyOptions = resolveAssetFormatOptions(TIBIA_854_V1_DAT_SIGNATURE, options)
  const dat = await readDatFile(tibia854FixturePath!, legacyOptions)
  expect(dat).toMatchObject({ signature: TIBIA_854_V1_DAT_SIGNATURE, items: 12681, outfits: 1867, effects: 283, missiles: 54 })
  expect(dat.things).toHaveLength((12681 - 99) + 1867 + 283 + 54)
  expect(dat.things.at(-1)).toMatchObject({ category: 'missile', id: 54, endOffset: dat.byteLength })
  expect(serializeDat(dat, legacyOptions)).toEqual(await readFile(tibia854FixturePath!))
})
