import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { AssetInspection, AssetInspectionRequest, DatHeader } from '../../shared/types'
import { assetFormatProfile, resolveAssetFormatOptions } from '../../shared/assetProfiles'
import { parseSprHeader } from './sprReader'

export { parseSprHeader } from './sprReader'

const STANDARD_DAT_HEADER_SIZE = 12
const EXTENDED_DAT_HEADER_SIZE = 20

function requireFileName(entries: string[], extension: '.dat' | '.spr'): string {
  const matching = entries.filter((entry) => entry.toLowerCase().endsWith(extension))
  if (matching.length !== 1) {
    throw new Error(`Expected exactly one ${extension.toUpperCase()} file, found ${matching.length}.`)
  }
  return matching[0]!
}

async function readPrefix(filePath: string, length: number): Promise<Buffer> {
  const handle = await open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    if (bytesRead !== length) {
      throw new Error(`Asset header is truncated: expected ${length} bytes, read ${bytesRead}.`)
    }
    return buffer
  } finally {
    await handle.close()
  }
}

export function parseDatHeader(buffer: Buffer, extendedDatCounts: boolean): Omit<DatHeader, 'fileName' | 'fileSize'> {
  const requiredSize = extendedDatCounts ? EXTENDED_DAT_HEADER_SIZE : STANDARD_DAT_HEADER_SIZE
  if (buffer.length < requiredSize) {
    throw new Error(`DAT header requires ${requiredSize} bytes.`)
  }

  const readCount = extendedDatCounts
    ? (offset: number): number => buffer.readUInt32LE(offset)
    : (offset: number): number => buffer.readUInt16LE(offset)
  const stride = extendedDatCounts ? 4 : 2

  return {
    signature: buffer.readUInt32LE(0),
    items: readCount(4),
    outfits: readCount(4 + stride),
    effects: readCount(4 + stride * 2),
    missiles: readCount(4 + stride * 3)
  }
}

export async function inspectAssetDirectory(request: AssetInspectionRequest): Promise<AssetInspection> {
  if (!request || typeof request.directoryPath !== 'string' || !request.directoryPath.trim()) {
    throw new Error('Asset directory is required.')
  }
  for (const key of ['extendedSpriteIds', 'extendedDatCounts', 'transparency', 'improvedAnimations', 'frameGroups'] as const) {
    if (typeof request.options?.[key] !== 'boolean') throw new Error(`Asset format option ${key} must be boolean.`)
  }

  const directoryStats = await stat(request.directoryPath)
  if (!directoryStats.isDirectory()) {
    throw new Error('Selected asset path is not a directory.')
  }

  const entries = await readdir(request.directoryPath)
  const datFileName = requireFileName(entries, '.dat')
  const sprFileName = requireFileName(entries, '.spr')
  const datPath = join(request.directoryPath, datFileName)
  const sprPath = join(request.directoryPath, sprFileName)
  const signature = (await readPrefix(datPath, 4)).readUInt32LE(0)
  const options = resolveAssetFormatOptions(signature, request.options)
  const datHeaderSize = options.extendedDatCounts ? EXTENDED_DAT_HEADER_SIZE : STANDARD_DAT_HEADER_SIZE
  const sprHeaderSize = options.extendedSpriteIds ? 8 : 6
  const [datBytes, sprBytes, datStats, sprStats] = await Promise.all([
    readPrefix(datPath, datHeaderSize),
    readPrefix(sprPath, sprHeaderSize),
    stat(datPath),
    stat(sprPath)
  ])

  return {
    directoryPath: request.directoryPath,
    dat: { ...parseDatHeader(datBytes, options.extendedDatCounts), fileName: datFileName, fileSize: datStats.size },
    spr: { ...parseSprHeader(sprBytes, options.extendedSpriteIds, options), fileName: sprFileName, fileSize: sprStats.size },
    options,
    profile: assetFormatProfile(options)
  }
}
