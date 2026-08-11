import { copyFile, open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import type { AssetFormatOptions, DecodedSprite, SprHeader } from '../../shared/types'
import { allowsTerminalTransparentOverflow, spriteCountForProfile } from '../../shared/assetProfiles'

const SPRITE_SIZE = 32
const PIXEL_COUNT = SPRITE_SIZE * SPRITE_SIZE
const BYTES_PER_PIXEL = 4
const OFFSET_SIZE = 4
const SPRITE_RECORD_HEADER_SIZE = 5

export interface SpriteCacheLimits {
  maxEntries: number
  maxBytes: number
}

export const SPRITE_CACHE_LIMITS: SpriteCacheLimits = {
  maxEntries: 256,
  maxBytes: 1024 * 1024
}

export function parseSprHeader(buffer: Buffer, extendedSpriteIds: boolean, options?: AssetFormatOptions): Omit<SprHeader, 'fileName' | 'fileSize'> {
  const requiredSize = extendedSpriteIds ? 8 : 6
  if (buffer.length < requiredSize) {
    throw new Error(`SPR header requires ${requiredSize} bytes.`)
  }

  const storedCount = extendedSpriteIds ? buffer.readUInt32LE(4) : buffer.readUInt16LE(4)
  return {
    signature: buffer.readUInt32LE(0),
    sprites: options ? spriteCountForProfile(storedCount, options) : storedCount
  }
}

async function readExactly(handle: FileHandle, length: number, position: number, context: string): Promise<Buffer> {
  const buffer = Buffer.alloc(length)
  let totalRead = 0
  while (totalRead < length) {
    const { bytesRead } = await handle.read(buffer, totalRead, length - totalRead, position + totalRead)
    if (bytesRead === 0) {
      throw new Error(`${context} is truncated at byte ${position}: expected ${length} bytes, read ${totalRead}.`)
    }
    totalRead += bytesRead
  }
  return buffer
}

export function decodeSpritePixels(compressed: Buffer, transparency: boolean, spriteId: number, allowTerminalTransparentOverflow = false): Uint8Array {
  const pixels = new Uint8Array(PIXEL_COUNT * BYTES_PER_PIXEL)
  const channels = transparency ? 4 : 3
  let read = 0
  let pixel = 0

  while (read < compressed.length) {
    if (compressed.length - read < 4) {
      throw new Error(`Sprite ${spriteId} has a truncated run header at payload byte ${read}.`)
    }

    const transparentPixels = compressed.readUInt16LE(read)
    const coloredPixels = compressed.readUInt16LE(read + 2)
    read += 4

    if (transparentPixels === 0 && coloredPixels === 0) {
      throw new Error(`Sprite ${spriteId} has an empty pixel run at payload byte ${read - 4}.`)
    }
    if (pixel + transparentPixels + coloredPixels > PIXEL_COUNT) {
      if (allowTerminalTransparentOverflow && coloredPixels === 0 && read === compressed.length) {
        pixel = PIXEL_COUNT
        break
      }
      throw new Error(`Sprite ${spriteId} pixel runs exceed ${PIXEL_COUNT} pixels at payload byte ${read - 4}.`)
    }

    pixel += transparentPixels
    const coloredByteLength = coloredPixels * channels
    if (compressed.length - read < coloredByteLength) {
      throw new Error(`Sprite ${spriteId} has truncated color data at payload byte ${read}.`)
    }

    for (let index = 0; index < coloredPixels; index++) {
      const target = pixel * BYTES_PER_PIXEL
      pixels[target] = compressed[read]!
      pixels[target + 1] = compressed[read + 1]!
      pixels[target + 2] = compressed[read + 2]!
      pixels[target + 3] = transparency ? compressed[read + 3]! : 0xff
      read += channels
      pixel++
    }
  }

  return pixels
}

export function encodeSpritePixels(pixels: Uint8Array, transparency: boolean, spriteId: number): Buffer {
  if (pixels.length !== PIXEL_COUNT * BYTES_PER_PIXEL) throw new Error(`Sprite ${spriteId} must contain ${PIXEL_COUNT * BYTES_PER_PIXEL} RGBA bytes.`)
  if (!pixels.some((value, index) => index % 4 === 3 && value !== 0)) return Buffer.alloc(0)
  const chunks: Buffer[] = []
  let pixel = 0
  while (pixel < PIXEL_COUNT) {
    const transparentStart = pixel
    while (pixel < PIXEL_COUNT && pixels[pixel * 4 + 3] === 0) pixel++
    const transparent = pixel - transparentStart
    const coloredStart = pixel
    while (pixel < PIXEL_COUNT && pixels[pixel * 4 + 3] !== 0) pixel++
    const colored = pixel - coloredStart
    const channels = transparency ? 4 : 3
    const chunk = Buffer.allocUnsafe(4 + colored * channels)
    chunk.writeUInt16LE(transparent, 0)
    chunk.writeUInt16LE(colored, 2)
    let write = 4
    for (let index = coloredStart; index < coloredStart + colored; index++) {
      chunk[write++] = pixels[index * 4]!
      chunk[write++] = pixels[index * 4 + 1]!
      chunk[write++] = pixels[index * 4 + 2]!
      if (transparency) chunk[write++] = pixels[index * 4 + 3]!
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function shiftSpritePixels(pixels: Uint8Array, deltaX: number, deltaY: number, spriteId: number, wrap = false): Uint8Array {
  if (pixels.length !== PIXEL_COUNT * BYTES_PER_PIXEL) throw new Error(`Sprite ${spriteId} must contain ${PIXEL_COUNT * BYTES_PER_PIXEL} RGBA bytes.`)
  if (!Number.isInteger(deltaX) || !Number.isInteger(deltaY) || Math.abs(deltaX) > 31 || Math.abs(deltaY) > 31 || (deltaX === 0 && deltaY === 0)) {
    throw new Error('Sprite shift must use integer X/Y offsets from -31 to 31 and move at least one axis.')
  }
  const shifted = new Uint8Array(pixels.length)
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const source = (y * SPRITE_SIZE + x) * BYTES_PER_PIXEL
      if (pixels[source + 3] === 0) continue
      let targetX = x + deltaX
      let targetY = y + deltaY
      if (targetX < 0 || targetX >= SPRITE_SIZE || targetY < 0 || targetY >= SPRITE_SIZE) {
        if (!wrap) continue
        targetX = ((targetX % SPRITE_SIZE) + SPRITE_SIZE) % SPRITE_SIZE
        targetY = ((targetY % SPRITE_SIZE) + SPRITE_SIZE) % SPRITE_SIZE
      }
      shifted.set(pixels.subarray(source, source + BYTES_PER_PIXEL), (targetY * SPRITE_SIZE + targetX) * BYTES_PER_PIXEL)
    }
  }
  return shifted
}

function emptySprite(id: number): DecodedSprite {
  return { id, width: SPRITE_SIZE, height: SPRITE_SIZE, empty: true, pixels: new Uint8Array(PIXEL_COUNT * BYTES_PER_PIXEL) }
}

export class SprReader {
  private nonEmptySpriteIds: Uint32Array | null = null
  private constructor(
    private readonly filePath: string,
    private readonly handle: FileHandle,
    private readonly fileSize: number,
    readonly signature: number,
    readonly spriteCount: number,
    private readonly transparency: boolean,
    private readonly allowTerminalTransparentOverflow: boolean,
    private readonly headerSize: number,
    private readonly offsets: Buffer,
    private readonly cacheLimits: Readonly<SpriteCacheLimits>,
    private readonly cache = new Map<number, DecodedSprite>(),
    private readonly pending = new Map<number, Promise<DecodedSprite>>(),
    private cacheBytes = 0,
    private closed = false
  ) {}

  static async open(
    filePath: string,
    extendedSpriteIds: boolean,
    transparency: boolean,
    cacheLimits: SpriteCacheLimits,
    options?: AssetFormatOptions
  ): Promise<SprReader> {
    if (!Number.isInteger(cacheLimits.maxEntries) || cacheLimits.maxEntries < 1) {
      throw new Error(`Sprite cache maxEntries must be a positive integer; received ${cacheLimits.maxEntries}.`)
    }
    if (!Number.isInteger(cacheLimits.maxBytes) || cacheLimits.maxBytes < 1) {
      throw new Error(`Sprite cache maxBytes must be a positive integer; received ${cacheLimits.maxBytes}.`)
    }

    const handle = await open(filePath, 'r')
    try {
      const { size: fileSize } = await handle.stat()
      const headerSize = extendedSpriteIds ? 8 : 6
      const header = await readExactly(handle, headerSize, 0, 'SPR header')
      const { signature, sprites: spriteCount } = parseSprHeader(header, extendedSpriteIds, options)
      const tableSize = spriteCount * OFFSET_SIZE
      const tableEnd = headerSize + tableSize

      if (tableEnd > fileSize) {
        throw new Error(`SPR offset table ends at byte ${tableEnd}, beyond file size ${fileSize}.`)
      }

      const table = await readExactly(handle, tableSize, headerSize, 'SPR offset table')
      for (let index = 0; index < spriteCount; index++) {
        const offset = table.readUInt32LE(index * OFFSET_SIZE)
        if (offset !== 0 && (offset < tableEnd || offset + SPRITE_RECORD_HEADER_SIZE > fileSize)) {
          throw new Error(`Sprite ${index + 1} has invalid file offset ${offset}.`)
        }
      }

      return new SprReader(filePath, handle, fileSize, signature, spriteCount, transparency, allowsTerminalTransparentOverflow(options), headerSize, table, { ...cacheLimits })
    } catch (error) {
      await handle.close()
      throw error
    }
  }

  async readSprite(id: number): Promise<DecodedSprite> {
    if (this.closed) throw new Error('Cannot read sprites after the SPR reader is closed.')
    if (!Number.isInteger(id) || id < 1 || id > this.spriteCount) {
      throw new Error(`Sprite ID must be an integer from 1 to ${this.spriteCount}; received ${id}.`)
    }

    const cached = this.cache.get(id)
    if (cached) {
      this.cache.delete(id)
      this.cache.set(id, cached)
      return cached
    }

    const pending = this.pending.get(id)
    if (pending) return pending

    const request = this.readUncachedSprite(id)
    this.pending.set(id, request)
    try {
      return await request
    } finally {
      this.pending.delete(id)
    }
  }

  listSpriteIds(offset: number, limit: number, hideEmpty: boolean): { total: number; ids: number[] } {
    if (this.closed) throw new Error('Cannot list sprites after the SPR reader is closed.')
    if (!Number.isInteger(offset) || offset < 0) throw new Error('Sprite list offset must be a non-negative integer.')
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('Sprite list limit must be an integer from 1 to 500.')
    if (!hideEmpty) {
      const first = Math.min(offset, this.spriteCount)
      const last = Math.min(first + limit, this.spriteCount)
      return { total: this.spriteCount, ids: Array.from({ length: last - first }, (_, index) => first + index + 1) }
    }
    if (!this.nonEmptySpriteIds) {
      let count = 0
      for (let index = 0; index < this.spriteCount; index++) if (this.offsets.readUInt32LE(index * OFFSET_SIZE) !== 0) count++
      const ids = new Uint32Array(count)
      let write = 0
      for (let index = 0; index < this.spriteCount; index++) if (this.offsets.readUInt32LE(index * OFFSET_SIZE) !== 0) ids[write++] = index + 1
      this.nonEmptySpriteIds = ids
    }
    const first = Math.min(offset, this.nonEmptySpriteIds.length)
    return { total: this.nonEmptySpriteIds.length, ids: Array.from(this.nonEmptySpriteIds.subarray(first, Math.min(first + limit, this.nonEmptySpriteIds.length))) }
  }

  private async readUncachedSprite(id: number): Promise<DecodedSprite> {
    const offset = this.offsets.readUInt32LE((id - 1) * OFFSET_SIZE)
    if (offset === 0) {
      return this.cacheSprite(emptySprite(id))
    }

    const recordHeader = await readExactly(this.handle, SPRITE_RECORD_HEADER_SIZE, offset, `Sprite ${id} record`)
    const payloadLength = recordHeader.readUInt16LE(3)
    const payloadOffset = offset + SPRITE_RECORD_HEADER_SIZE
    if (payloadOffset + payloadLength > this.fileSize) {
      throw new Error(`Sprite ${id} payload ends at byte ${payloadOffset + payloadLength}, beyond file size ${this.fileSize}.`)
    }
    if (payloadLength === 0) {
      return this.cacheSprite(emptySprite(id))
    }

    const compressed = await readExactly(this.handle, payloadLength, payloadOffset, `Sprite ${id} payload`)
    return this.cacheSprite({
      id,
      width: SPRITE_SIZE,
      height: SPRITE_SIZE,
      empty: false,
      pixels: decodeSpritePixels(compressed, this.transparency, id, this.allowTerminalTransparentOverflow)
    })
  }

  get cachedSpriteCount(): number {
    return this.cache.size
  }

  get cachedByteSize(): number {
    return this.cacheBytes
  }

  async writeWithReplacements(destinationPath: string, replacements: ReadonlyMap<number, DecodedSprite>): Promise<void> {
    if (this.closed) throw new Error('Cannot export sprites after the SPR reader is closed.')
    await copyFile(this.filePath, destinationPath)
    if (replacements.size === 0) return
    const output = await open(destinationPath, 'r+')
    try {
      let appendOffset = (await output.stat()).size
      for (const [id, sprite] of [...replacements].sort(([left], [right]) => left - right)) {
        if (!Number.isInteger(id) || id < 1 || id > this.spriteCount || sprite.id !== id) throw new Error(`Invalid replacement sprite ${id}.`)
        const payload = encodeSpritePixels(sprite.pixels, this.transparency, id)
        const tablePosition = this.headerSize + (id - 1) * OFFSET_SIZE
        if (payload.length === 0) {
          await output.write(Buffer.alloc(4), 0, 4, tablePosition)
          continue
        }
        const record = Buffer.allocUnsafe(SPRITE_RECORD_HEADER_SIZE + payload.length)
        record.fill(0, 0, 3)
        record.writeUInt16LE(payload.length, 3)
        payload.copy(record, 5)
        if (appendOffset > 0xffffffff) throw new Error(`SPR replacement offset ${appendOffset} exceeds uint32 capacity.`)
        await output.write(record, 0, record.length, appendOffset)
        const offsetBytes = Buffer.allocUnsafe(4)
        offsetBytes.writeUInt32LE(appendOffset)
        await output.write(offsetBytes, 0, 4, tablePosition)
        appendOffset += record.length
      }
    } finally { await output.close() }
  }

  clearCache(): void {
    this.cache.clear()
    this.cacheBytes = 0
  }

  private cacheSprite(sprite: DecodedSprite): DecodedSprite {
    if (this.closed) return sprite
    this.cache.set(sprite.id, sprite)
    this.cacheBytes += sprite.pixels.byteLength

    while (this.cache.size > this.cacheLimits.maxEntries || this.cacheBytes > this.cacheLimits.maxBytes) {
      const oldestId = this.cache.keys().next().value as number
      const oldest = this.cache.get(oldestId)!
      this.cache.delete(oldestId)
      this.cacheBytes -= oldest.pixels.byteLength
    }

    return sprite
  }

  async close(): Promise<void> {
    this.closed = true
    this.clearCache()
    this.nonEmptySpriteIds = null
    await this.handle.close()
  }
}
