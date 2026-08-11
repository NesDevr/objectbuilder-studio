import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { decodeSpritePixels, encodeSpritePixels, shiftSpritePixels, SprReader, SPRITE_CACHE_LIMITS } from '../src/main/parser/sprReader'
import { resolveAssetFormatOptions, TIBIA_854_V1_DAT_SIGNATURE } from '../src/shared/assetProfiles'

const temporaryFiles: string[] = []
const temporaryDirectories: string[] = []

async function writeTemporarySpr(bytes: Buffer): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'objectbuilder-spr-'))
  const filePath = join(directory, 'fixture.spr')
  await writeFile(filePath, bytes)
  temporaryFiles.push(filePath)
  temporaryDirectories.push(directory)
  return filePath
}

function extendedSpr(records: Array<Buffer | null>): Buffer {
  const headerSize = 8
  const tableSize = records.length * 4
  const recordStart = headerSize + tableSize
  const chunks: Buffer[] = []
  const header = Buffer.alloc(recordStart)
  header.writeUInt32LE(0x57bbd603, 0)
  header.writeUInt32LE(records.length, 4)
  let offset = recordStart

  records.forEach((record, index) => {
    if (!record) return
    header.writeUInt32LE(offset, headerSize + index * 4)
    chunks.push(record)
    offset += record.length
  })

  return Buffer.concat([header, ...chunks])
}

function spriteRecord(payload: Buffer): Buffer {
  const header = Buffer.alloc(5)
  header.writeUInt16LE(payload.length, 3)
  return Buffer.concat([header, payload])
}

afterEach(async () => {
  for (const filePath of temporaryFiles.splice(0)) await unlink(filePath)
  for (const directory of temporaryDirectories.splice(0)) await rmdir(directory)
})

describe('SPR reader', () => {
  it('reads an extended offset table and decodes one RGBA sprite on demand', async () => {
    const payload = Buffer.from([0x01, 0x00, 0x02, 0x00, 0x0a, 0x14, 0x1e, 0x28, 0x32, 0x3c, 0x46, 0x50])
    const filePath = await writeTemporarySpr(extendedSpr([null, spriteRecord(payload)]))
    const reader = await SprReader.open(filePath, true, true, SPRITE_CACHE_LIMITS)

    expect(reader.signature).toBe(0x57bbd603)
    expect(reader.spriteCount).toBe(2)
    expect(reader.listSpriteIds(0, 10, false)).toEqual({ total: 2, ids: [1, 2] })
    expect(reader.listSpriteIds(0, 10, true)).toEqual({ total: 1, ids: [2] })
    expect((await reader.readSprite(1)).empty).toBe(true)

    const sprite = await reader.readSprite(2)
    expect(sprite.empty).toBe(false)
    expect(Array.from(sprite.pixels.slice(0, 12))).toEqual([0, 0, 0, 0, 10, 20, 30, 40, 50, 60, 70, 80])
    expect(sprite.pixels.length).toBe(32 * 32 * 4)
    await reader.close()
  })

  it('decodes RGB sprites as fully opaque', () => {
    const payload = Buffer.from([0x00, 0x00, 0x01, 0x00, 0xaa, 0xbb, 0xcc])
    const pixels = decodeSpritePixels(payload, false, 7)
    expect(Array.from(pixels.slice(0, 4))).toEqual([0xaa, 0xbb, 0xcc, 0xff])
  })

  it('round-trips RGBA sprite pixels through the SPR codec', () => {
    const pixels = new Uint8Array(32 * 32 * 4)
    pixels.set([12, 34, 56, 78], 4 * 17)
    pixels.set([90, 87, 65, 43], 4 * 18)
    pixels.set([1, 2, 3, 255], 4 * 1000)
    const encoded = encodeSpritePixels(pixels, true, 9)
    expect(decodeSpritePixels(encoded, true, 9)).toEqual(pixels)
  })

  it('shifts pixels and crops or wraps pixels at the sprite boundary', () => {
    const pixels = new Uint8Array(32 * 32 * 4)
    pixels.set([10, 20, 30, 255], (3 * 32 + 4) * 4)
    const shifted = shiftSpritePixels(pixels, -2, 5, 4)
    expect(Array.from(shifted.slice((8 * 32 + 2) * 4, (8 * 32 + 2) * 4 + 4))).toEqual([10, 20, 30, 255])
    expect(shiftSpritePixels(pixels, -5, 0, 4).every((value) => value === 0)).toBe(true)

    const edgePixels = new Uint8Array(32 * 32 * 4)
    edgePixels.set([10, 20, 30, 255], 0)
    expect(shiftSpritePixels(edgePixels, -1, 0, 4).every((value) => value === 0)).toBe(true)
    expect(Array.from(shiftSpritePixels(edgePixels, -1, 0, 4, true).slice(31 * 4, 32 * 4))).toEqual([10, 20, 30, 255])
  })

  it('writes replacement records without modifying the source SPR', async () => {
    const sourcePath = await writeTemporarySpr(extendedSpr([spriteRecord(Buffer.from([0, 0, 1, 0, 1, 2, 3, 4]))]))
    const outputPath = join(temporaryDirectories[0]!, 'output.spr')
    temporaryFiles.push(outputPath)
    const pixels = new Uint8Array(32 * 32 * 4)
    pixels.set([44, 55, 66, 77], 4 * 29)
    const source = await SprReader.open(sourcePath, true, true, SPRITE_CACHE_LIMITS)
    await source.writeWithReplacements(outputPath, new Map([[1, { id: 1, width: 32, height: 32, empty: false, pixels }]]))
    await source.close()

    const original = await SprReader.open(sourcePath, true, true, SPRITE_CACHE_LIMITS)
    const written = await SprReader.open(outputPath, true, true, SPRITE_CACHE_LIMITS)
    expect(Array.from((await original.readSprite(1)).pixels.slice(0, 4))).toEqual([1, 2, 3, 4])
    expect((await written.readSprite(1)).pixels).toEqual(pixels)
    await original.close()
    await written.close()
  })

  it('rejects truncated colored pixel data', () => {
    const payload = Buffer.from([0x00, 0x00, 0x01, 0x00, 0xaa, 0xbb])
    expect(() => decodeSpritePixels(payload, false, 3)).toThrow('Sprite 3 has truncated color data at payload byte 4.')
  })

  it('rejects runs that exceed the 32x32 canvas', () => {
    const payload = Buffer.alloc(4)
    payload.writeUInt16LE(1024, 0)
    payload.writeUInt16LE(1, 2)
    expect(() => decodeSpritePixels(payload, false, 4)).toThrow('Sprite 4 pixel runs exceed 1024 pixels')
  })

  it('rejects offsets into the header or offset table', async () => {
    const bytes = extendedSpr([spriteRecord(Buffer.alloc(0))])
    bytes.writeUInt32LE(4, 8)
    const filePath = await writeTemporarySpr(bytes)
    await expect(SprReader.open(filePath, true, false, SPRITE_CACHE_LIMITS)).rejects.toThrow('Sprite 1 has invalid file offset 4.')
  })

  it('validates requested sprite IDs', async () => {
    const filePath = await writeTemporarySpr(extendedSpr([null]))
    const reader = await SprReader.open(filePath, true, false, SPRITE_CACHE_LIMITS)
    await expect(reader.readSprite(0)).rejects.toThrow('Sprite ID must be an integer from 1 to 1; received 0.')
    await reader.close()
  })

  it('pages only indexed sprite IDs when empty sprites are hidden', async () => {
    const record = spriteRecord(Buffer.from([0, 0, 1, 0, 1, 2, 3]))
    const filePath = await writeTemporarySpr(extendedSpr([null, record, null, record, record]))
    const reader = await SprReader.open(filePath, true, false, SPRITE_CACHE_LIMITS)
    expect(reader.listSpriteIds(1, 2, true)).toEqual({ total: 3, ids: [4, 5] })
    expect(() => reader.listSpriteIds(0, 501, true)).toThrow('limit must be an integer from 1 to 500')
    await reader.close()
  })

  it('evicts least-recently-used sprites at the entry limit', async () => {
    const colored = (red: number) => spriteRecord(Buffer.from([0, 0, 1, 0, red, 0, 0]))
    const filePath = await writeTemporarySpr(extendedSpr([colored(1), colored(2), colored(3)]))
    const reader = await SprReader.open(filePath, true, false, { maxEntries: 2, maxBytes: 32 * 32 * 4 * 2 })
    const first = await reader.readSprite(1)
    const second = await reader.readSprite(2)

    expect(await reader.readSprite(1)).toBe(first)
    await reader.readSprite(3)
    expect(reader.cachedSpriteCount).toBe(2)
    expect(await reader.readSprite(1)).toBe(first)
    expect(await reader.readSprite(2)).not.toBe(second)
    await reader.close()
  })

  it('enforces the byte limit and clears cached sprites when closed', async () => {
    const colored = (red: number) => spriteRecord(Buffer.from([0, 0, 1, 0, red, 0, 0]))
    const filePath = await writeTemporarySpr(extendedSpr([colored(1), colored(2)]))
    const reader = await SprReader.open(filePath, true, false, { maxEntries: 10, maxBytes: 32 * 32 * 4 })
    await reader.readSprite(1)
    await reader.readSprite(2)

    expect(reader.cachedSpriteCount).toBe(1)
    expect(reader.cachedByteSize).toBe(32 * 32 * 4)
    await reader.close()
    expect(reader.cachedSpriteCount).toBe(0)
    expect(reader.cachedByteSize).toBe(0)
  })

  it('coalesces concurrent requests and never repopulates a closed cache', async () => {
    const record = spriteRecord(Buffer.from([0, 0, 1, 0, 1, 2, 3]))
    const filePath = await writeTemporarySpr(extendedSpr([record]))
    const reader = await SprReader.open(filePath, true, false, SPRITE_CACHE_LIMITS)
    const [first, second] = await Promise.all([reader.readSprite(1), reader.readSprite(1)])

    expect(second).toBe(first)
    expect(reader.cachedSpriteCount).toBe(1)
    await reader.close()
    expect(reader.cachedSpriteCount).toBe(0)
    await expect(reader.readSprite(1)).rejects.toThrow('Cannot read sprites after the SPR reader is closed.')
  })

  it('rejects invalid cache limits before opening the file', async () => {
    await expect(SprReader.open('unused.spr', true, false, { maxEntries: 0, maxBytes: 4096 })).rejects.toThrow(
      'Sprite cache maxEntries must be a positive integer; received 0.'
    )
  })
})

const realFixturePath = process.env.OBJECT_BUILDER_SPR_PATH
it.runIf(Boolean(realFixturePath))('decodes representative sprites from the external PXG fixture', async () => {
  const reader = await SprReader.open(realFixturePath!, true, true, SPRITE_CACHE_LIMITS)
  expect(reader.spriteCount).toBe(948734)
  for (const id of [1, Math.ceil(reader.spriteCount / 2), reader.spriteCount]) {
    const sprite = await reader.readSprite(id)
    expect(sprite.pixels.length).toBe(32 * 32 * 4)
  }
  await reader.close()
})

const tibia854FixturePath = process.env.OBJECT_BUILDER_TIBIA854_SPR_PATH
it.runIf(Boolean(tibia854FixturePath))('opens the complete external Tibia 8.54 SPR fixture with its reserved count', async () => {
  const options = resolveAssetFormatOptions(TIBIA_854_V1_DAT_SIGNATURE, { extendedSpriteIds: false, extendedDatCounts: false, transparency: false, improvedAnimations: false, frameGroups: false })
  const reader = await SprReader.open(tibia854FixturePath!, false, false, SPRITE_CACHE_LIMITS, options)
  expect(reader.spriteCount).toBe(65534)
  expect((await reader.readSprite(1)).empty).toBe(true)
  expect((await reader.readSprite(2)).empty).toBe(false)
  expect((await reader.readSprite(36326)).empty).toBe(false)
  await reader.close()
})
