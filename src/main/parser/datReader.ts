import { readFile } from 'node:fs/promises'
import type { AssetFormatOptions, DatCategory, DatFrameGroup, DatParseProgress, DatProperty, ParsedDat, ParsedThing } from '../../shared/types'
import { getDatPropertyDefinition } from '../../shared/datProperties'
import { toCanonicalDatFlag } from '../../shared/assetProfiles'
import { BinaryCursor } from './binaryCursor'

const LAST_FLAG = 0xff
const USABLE_FLAG = 0xfe
// The verified PXG DAT contains a 4,480-sprite item, above Object Builder's legacy 4,096 ceiling.
const MAX_SPRITES_PER_GROUP = 65_536

const CATEGORY_RANGES: ReadonlyArray<{ category: DatCategory; firstId: number; countKey: keyof Pick<ParsedDat, 'items' | 'outfits' | 'effects' | 'missiles'> }> = [
  { category: 'item', firstId: 100, countKey: 'items' },
  { category: 'outfit', firstId: 1, countKey: 'outfits' },
  { category: 'effect', firstId: 1, countKey: 'effects' },
  { category: 'missile', firstId: 1, countKey: 'missiles' }
]

export class DatParseError extends Error {
  constructor(
    message: string,
    readonly category: DatCategory,
    readonly objectId: number,
    readonly offset: number,
    readonly currentFlag: number | null,
    readonly previousFlag: number | null,
    readonly options: Readonly<AssetFormatOptions>,
    optionsCause?: unknown
  ) {
    super(message, optionsCause === undefined ? undefined : { cause: optionsCause })
    this.name = 'DatParseError'
  }
}

function readPropertyValue(flag: number, cursor: BinaryCursor): unknown {
  switch (flag) {
    case 0x00:
    case 0x08:
    case 0x09:
    case 0x1a:
    case 0x1d:
    case 0x1e:
    case 0x21:
    case 0x23:
      return cursor.readUInt16LE(`${getDatPropertyDefinition(flag)!.name} property`)
    case 0x16:
      return {
        level: cursor.readUInt16LE('light level'),
        color: cursor.readUInt16LE('light color')
      }
    case 0x19:
      return {
        x: cursor.readInt16LE('offset x'),
        y: cursor.readInt16LE('offset y')
      }
    case 0x22: {
      const category = cursor.readUInt16LE('market category')
      const tradeAs = cursor.readUInt16LE('market trade-as ID')
      const showAs = cursor.readUInt16LE('market show-as ID')
      const nameLength = cursor.readUInt16LE('market name length')
      const name = cursor.readLatin1(nameLength, 'market name')
      return {
        category,
        tradeAs,
        showAs,
        name,
        restrictProfession: cursor.readUInt16LE('market profession restriction'),
        requiredLevel: cursor.readUInt16LE('market required level')
      }
    }
    case 0x27:
      return {
        north: { x: cursor.readInt16LE('north bone x'), y: cursor.readInt16LE('north bone y') },
        south: { x: cursor.readInt16LE('south bone x'), y: cursor.readInt16LE('south bone y') },
        east: { x: cursor.readInt16LE('east bone x'), y: cursor.readInt16LE('east bone y') },
        west: { x: cursor.readInt16LE('west bone x'), y: cursor.readInt16LE('west bone y') }
      }
    default:
      return true
  }
}

function parseProperties(cursor: BinaryCursor, context: Omit<ParsedThing, 'properties' | 'frameGroups' | 'endOffset'>, options: AssetFormatOptions): DatProperty[] {
  const properties: DatProperty[] = []
  let previousFlag: number | null = null

  while (true) {
    const flagOffset = cursor.offset
    const flag = cursor.readUInt8(`${context.category} ${context.id} property flag`)
    if (flag === LAST_FLAG) return properties
    const canonicalFlag = toCanonicalDatFlag(flag, options)
    const definition = getDatPropertyDefinition(canonicalFlag)
    if (!definition) {
      throw new DatParseError(
        `Unknown DAT flag 0x${flag.toString(16).toUpperCase()} at byte ${flagOffset} for ${context.category} ${context.id}; previous flag ${previousFlag === null ? 'none' : `0x${previousFlag.toString(16).toUpperCase()}`}.`,
        context.category,
        context.id,
        flagOffset,
        flag,
        previousFlag,
        options
      )
    }

    const name = definition.name
    try {
      properties.push({ flag: canonicalFlag, name, value: readPropertyValue(canonicalFlag, cursor) })
    } catch (error) {
      throw new DatParseError(
        `Failed to read DAT property ${name} for ${context.category} ${context.id} at byte ${flagOffset}.`,
        context.category,
        context.id,
        flagOffset,
        flag,
        previousFlag,
        options,
        error
      )
    }
    previousFlag = flag
  }
}

function parseFrameGroup(cursor: BinaryCursor, context: Omit<ParsedThing, 'properties' | 'frameGroups' | 'endOffset'>, options: AssetFormatOptions, includeType: boolean): DatFrameGroup {
  const startOffset = cursor.offset
  const type = includeType ? cursor.readUInt8(`${context.category} ${context.id} frame-group type`) : 0
  const width = cursor.readUInt8(`${context.category} ${context.id} width`)
  const height = cursor.readUInt8(`${context.category} ${context.id} height`)
  if (width === 0 || height === 0) throw new Error(`Sprite dimensions must be nonzero at byte ${startOffset}.`)
  const exactSize = width > 1 || height > 1 ? cursor.readUInt8(`${context.category} ${context.id} exact size`) : 32
  const layers = cursor.readUInt8(`${context.category} ${context.id} layers`)
  const patternX = cursor.readUInt8(`${context.category} ${context.id} pattern x`)
  const patternY = cursor.readUInt8(`${context.category} ${context.id} pattern y`)
  const patternZ = cursor.readUInt8(`${context.category} ${context.id} pattern z`)
  const frames = cursor.readUInt8(`${context.category} ${context.id} frames`)
  const factors = [layers, patternX, patternY, patternZ, frames]
  if (factors.some((value) => value === 0)) throw new Error(`Composition factors must be nonzero at byte ${startOffset}.`)

  let animation: DatFrameGroup['animation']
  if (frames > 1 && options.improvedAnimations) {
    const mode = cursor.readUInt8(`${context.category} ${context.id} animation mode`)
    const loopCount = cursor.readInt32LE(`${context.category} ${context.id} animation loop count`)
    const startFrame = cursor.readInt8(`${context.category} ${context.id} animation start frame`)
    const durations = Array.from({ length: frames }, () => ({
      minimum: cursor.readUInt32LE(`${context.category} ${context.id} minimum frame duration`),
      maximum: cursor.readUInt32LE(`${context.category} ${context.id} maximum frame duration`)
    }))
    animation = { mode, loopCount, startFrame, durations }
  }

  const spriteCount = width * height * layers * patternX * patternY * patternZ * frames
  if (!Number.isSafeInteger(spriteCount) || spriteCount > MAX_SPRITES_PER_GROUP) {
    throw new Error(`Composition at byte ${startOffset} declares ${spriteCount} sprites; maximum is ${MAX_SPRITES_PER_GROUP}.`)
  }
  const spriteIds = Array.from({ length: spriteCount }, () => options.extendedSpriteIds
    ? cursor.readUInt32LE(`${context.category} ${context.id} sprite ID`)
    : cursor.readUInt16LE(`${context.category} ${context.id} sprite ID`))

  return { type, width, height, exactSize, layers, patternX, patternY, patternZ, frames, animation, spriteIds }
}

function parseThing(cursor: BinaryCursor, category: DatCategory, id: number, options: AssetFormatOptions): ParsedThing {
  const context = { category, id, startOffset: cursor.offset }
  try {
    const properties = parseProperties(cursor, context, options)
    const groupCount = options.frameGroups && category === 'outfit'
      ? cursor.readUInt8(`${category} ${id} frame-group count`)
      : 1
    if (groupCount < 1) throw new Error(`Frame-group count must be nonzero at byte ${cursor.offset - 1}.`)
    const frameGroups = Array.from({ length: groupCount }, () => parseFrameGroup(cursor, context, options, options.frameGroups && category === 'outfit'))
    return { ...context, properties, frameGroups, endOffset: cursor.offset }
  } catch (error) {
    if (error instanceof DatParseError) throw error
    throw new DatParseError(
      `Failed to parse ${category} ${id} at byte ${cursor.offset}: ${error instanceof Error ? error.message : String(error)}`,
      category,
      id,
      cursor.offset,
      null,
      null,
      options,
      error
    )
  }
}

function * parseDatSteps(buffer: Buffer, options: AssetFormatOptions, batchSize: number): Generator<DatParseProgress, ParsedDat> {
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error(`DAT parser batch size must be a positive integer; received ${batchSize}.`)
  const cursor = new BinaryCursor(buffer)
  const signature = cursor.readUInt32LE('DAT signature')
  const readCount = (name: string): number => options.extendedDatCounts
    ? cursor.readUInt32LE(`${name} count`)
    : cursor.readUInt16LE(`${name} count`)
  const parsed: ParsedDat = {
    signature,
    items: readCount('item'),
    outfits: readCount('outfit'),
    effects: readCount('effect'),
    missiles: readCount('missile'),
    things: [],
    byteLength: buffer.length
  }

  const total = CATEGORY_RANGES.reduce((sum, range) => sum + parsed[range.countKey] - range.firstId + 1, 0)
  let completed = 0

  for (const range of CATEGORY_RANGES) {
    const lastId = parsed[range.countKey]
    if (lastId < range.firstId - 1) {
      throw new Error(`${range.category} maximum ID ${lastId} is below its first valid ID ${range.firstId}.`)
    }
    for (let id = range.firstId; id <= lastId; id++) {
      parsed.things.push(parseThing(cursor, range.category, id, options))
      completed++
      if (completed % batchSize === 0 || completed === total) {
        yield { completed, total, category: range.category, objectId: id, offset: cursor.offset }
      }
    }
  }
  if (cursor.remaining !== 0) {
    throw new Error(`DAT parsing ended at byte ${cursor.offset} with ${cursor.remaining} unexplained bytes.`)
  }
  return parsed
}

export function parseDat(buffer: Buffer, options: AssetFormatOptions): ParsedDat {
  const steps = parseDatSteps(buffer, options, Number.MAX_SAFE_INTEGER)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

export async function readDatFile(filePath: string, options: AssetFormatOptions, onProgress?: (progress: DatParseProgress) => void): Promise<ParsedDat> {
  const steps = parseDatSteps(await readFile(filePath), options, 1000)
  while (true) {
    const step = steps.next()
    if (step.done) return step.value
    onProgress?.(step.value)
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}
