import { validatedDatProperty } from './propertyValidation'
import type { DatCategory, DatFrameGroup, ParsedThing } from '../shared/types'

export const OBJECT_BUNDLE_FORMAT = 'objectbuilder-studio-object'
export const OBJECT_BUNDLE_VERSION = 1

export interface ObjectBundle {
  format: typeof OBJECT_BUNDLE_FORMAT
  schemaVersion: typeof OBJECT_BUNDLE_VERSION
  category: DatCategory
  properties: ParsedThing['properties']
  frameGroups: DatFrameGroup[]
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object.`)
  return value as Record<string, unknown>
}

function byte(value: unknown, name: string, minimum = 1): number {
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > 255) throw new Error(`${name} must be an integer from ${minimum} to 255.`)
  return value as number
}

function uint32(value: unknown, name: string): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 0xffffffff) throw new Error(`${name} must be an integer from 0 to 4294967295.`)
  return value as number
}

function signed(value: unknown, name: string, minimum: number, maximum: number): number {
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) throw new Error(`${name} must be an integer from ${minimum} to ${maximum}.`)
  return value as number
}

function validateFrameGroup(value: unknown, index: number, maximumSpriteId: number): DatFrameGroup {
  const input = object(value, `frameGroups[${index}]`)
  const width = byte(input.width, `frameGroups[${index}].width`)
  const height = byte(input.height, `frameGroups[${index}].height`)
  const layers = byte(input.layers, `frameGroups[${index}].layers`)
  const patternX = byte(input.patternX, `frameGroups[${index}].patternX`)
  const patternY = byte(input.patternY, `frameGroups[${index}].patternY`)
  const patternZ = byte(input.patternZ, `frameGroups[${index}].patternZ`)
  const frames = byte(input.frames, `frameGroups[${index}].frames`)
  if (!Array.isArray(input.spriteIds)) throw new Error(`frameGroups[${index}].spriteIds must be an array.`)
  const expected = width * height * layers * patternX * patternY * patternZ * frames
  if (input.spriteIds.length !== expected) throw new Error(`frameGroups[${index}] requires ${expected} sprite IDs; received ${input.spriteIds.length}.`)
  const spriteIds = input.spriteIds.map((value, spriteIndex) => {
    const id = uint32(value, `frameGroups[${index}].spriteIds[${spriteIndex}]`)
    if (id > maximumSpriteId) throw new Error(`Sprite ID ${id} exceeds the loaded SPR maximum ${maximumSpriteId}.`)
    return id
  })
  let animation: DatFrameGroup['animation']
  if (input.animation !== undefined) {
    const source = object(input.animation, `frameGroups[${index}].animation`)
    if (!Array.isArray(source.durations) || source.durations.length !== frames) throw new Error(`frameGroups[${index}].animation.durations must contain ${frames} entries.`)
    animation = {
      mode: byte(source.mode, `frameGroups[${index}].animation.mode`, 0),
      loopCount: signed(source.loopCount, `frameGroups[${index}].animation.loopCount`, -0x80000000, 0x7fffffff),
      startFrame: signed(source.startFrame, `frameGroups[${index}].animation.startFrame`, -128, 127),
      durations: source.durations.map((duration, durationIndex) => {
        const record = object(duration, `frameGroups[${index}].animation.durations[${durationIndex}]`)
        const minimum = uint32(record.minimum, `frameGroups[${index}].animation.durations[${durationIndex}].minimum`)
        const maximum = uint32(record.maximum, `frameGroups[${index}].animation.durations[${durationIndex}].maximum`)
        if (maximum < minimum) throw new Error(`Animation duration maximum cannot be less than minimum at frame ${durationIndex}.`)
        return { minimum, maximum }
      })
    }
  }
  return {
    type: byte(input.type, `frameGroups[${index}].type`, 0), width, height,
    exactSize: byte(input.exactSize, `frameGroups[${index}].exactSize`, 0),
    layers, patternX, patternY, patternZ, frames, ...(animation ? { animation } : {}), spriteIds
  }
}

export function createObjectBundle(thing: ParsedThing): ObjectBundle {
  return { format: OBJECT_BUNDLE_FORMAT, schemaVersion: OBJECT_BUNDLE_VERSION, category: thing.category, properties: structuredClone(thing.properties), frameGroups: structuredClone(thing.frameGroups) }
}

export function validatedObjectFrameGroups(value: unknown, maximumSpriteId: number): DatFrameGroup[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 255) throw new Error('Object frameGroups must contain 1 to 255 entries.')
  return value.map((group, index) => validateFrameGroup(group, index, maximumSpriteId))
}

export function parseObjectBundle(value: unknown, maximumSpriteId: number): ObjectBundle {
  const input = object(value, 'Object bundle')
  if (input.format !== OBJECT_BUNDLE_FORMAT) throw new Error(`Object bundle format must be "${OBJECT_BUNDLE_FORMAT}".`)
  if (input.schemaVersion !== OBJECT_BUNDLE_VERSION) throw new Error(`Unsupported object bundle schema version ${String(input.schemaVersion)}.`)
  if (!['item', 'outfit', 'effect', 'missile'].includes(input.category as string)) throw new Error(`Invalid object bundle category ${String(input.category)}.`)
  if (!Array.isArray(input.properties)) throw new Error('Object bundle properties must be an array.')
  const properties = input.properties.map((value, index) => {
    const property = object(value, `properties[${index}]`)
    return validatedDatProperty(uint32(property.flag, `properties[${index}].flag`), property.value)
  })
  if (new Set(properties.map(({ flag }) => flag)).size !== properties.length) throw new Error('Object bundle contains duplicate property flags.')
  return { format: OBJECT_BUNDLE_FORMAT, schemaVersion: OBJECT_BUNDLE_VERSION, category: input.category as DatCategory, properties, frameGroups: validatedObjectFrameGroups(input.frameGroups, maximumSpriteId) }
}
