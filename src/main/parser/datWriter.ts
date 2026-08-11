import type { AssetFormatOptions, DatFrameGroup, DatProperty, ParsedDat, ParsedThing } from '../../shared/types'
import { validatedDatProperty } from '../propertyValidation'
import { toDatWireFlag } from '../../shared/assetProfiles'
import { BinaryWriter } from './binaryWriter'

function objectValue(value: unknown): Record<string, any> { return value as Record<string, any> }

function writeProperty(writer: BinaryWriter, property: DatProperty, options: AssetFormatOptions): void {
  const validated = validatedDatProperty(property.flag, property.value)
  writer.writeUInt8(toDatWireFlag(validated.flag, options))
  const value = validated.value
  switch (validated.flag) {
    case 0x00: case 0x08: case 0x09: case 0x1a: case 0x1d: case 0x1e: case 0x21: case 0x23:
      writer.writeUInt16LE(value as number); break
    case 0x16: {
      const data = objectValue(value); writer.writeUInt16LE(data.level); writer.writeUInt16LE(data.color); break
    }
    case 0x19: {
      const data = objectValue(value); writer.writeInt16LE(data.x); writer.writeInt16LE(data.y); break
    }
    case 0x22: {
      const data = objectValue(value)
      writer.writeUInt16LE(data.category); writer.writeUInt16LE(data.tradeAs); writer.writeUInt16LE(data.showAs)
      writer.writeUInt16LE(data.name.length); writer.writeLatin1(data.name)
      writer.writeUInt16LE(data.restrictProfession); writer.writeUInt16LE(data.requiredLevel); break
    }
    case 0x27: {
      const data = objectValue(value)
      for (const direction of ['north', 'south', 'east', 'west']) {
        writer.writeInt16LE(data[direction].x); writer.writeInt16LE(data[direction].y)
      }
    }
  }
}

function byte(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) throw new Error(`${name} must be an integer from 0 to 255; received ${value}.`)
  return value
}

function writeFrameGroup(writer: BinaryWriter, group: DatFrameGroup, options: AssetFormatOptions, includeType: boolean): void {
  if (includeType) writer.writeUInt8(byte(group.type, 'Frame-group type'))
  writer.writeUInt8(byte(group.width, 'Width')); writer.writeUInt8(byte(group.height, 'Height'))
  if (group.width > 1 || group.height > 1) writer.writeUInt8(byte(group.exactSize, 'Exact size'))
  for (const [name, value] of [['Layers', group.layers], ['Pattern X', group.patternX], ['Pattern Y', group.patternY], ['Pattern Z', group.patternZ], ['Frames', group.frames]] as const) writer.writeUInt8(byte(value, name))
  if (group.frames > 1 && options.improvedAnimations) {
    if (!group.animation || group.animation.durations.length !== group.frames) throw new Error(`Improved animation requires ${group.frames} frame durations.`)
    writer.writeUInt8(byte(group.animation.mode, 'Animation mode'))
    writer.writeInt32LE(group.animation.loopCount); writer.writeInt8(group.animation.startFrame)
    for (const duration of group.animation.durations) { writer.writeUInt32LE(duration.minimum); writer.writeUInt32LE(duration.maximum) }
  }
  const expected = group.width * group.height * group.layers * group.patternX * group.patternY * group.patternZ * group.frames
  if (group.spriteIds.length !== expected) throw new Error(`Frame group declares ${expected} sprites but contains ${group.spriteIds.length}.`)
  for (const spriteId of group.spriteIds) {
    if (options.extendedSpriteIds) writer.writeUInt32LE(spriteId)
    else writer.writeUInt16LE(spriteId)
  }
}

function writeThing(writer: BinaryWriter, thing: ParsedThing, options: AssetFormatOptions): void {
  for (const property of thing.properties) writeProperty(writer, property, options)
  writer.writeUInt8(0xff)
  const hasGroups = options.frameGroups && thing.category === 'outfit'
  if (hasGroups) writer.writeUInt8(byte(thing.frameGroups.length, 'Frame-group count'))
  else if (thing.frameGroups.length !== 1) throw new Error(`${thing.category} ${thing.id} must contain exactly one frame group for the active format.`)
  for (const group of thing.frameGroups) writeFrameGroup(writer, group, options, hasGroups)
}

export function serializeDat(dat: ParsedDat, options: AssetFormatOptions): Buffer {
  const writer = new BinaryWriter()
  writer.writeUInt32LE(dat.signature)
  for (const count of [dat.items, dat.outfits, dat.effects, dat.missiles]) {
    if (options.extendedDatCounts) writer.writeUInt32LE(count)
    else writer.writeUInt16LE(count)
  }
  const expectedThings = dat.items - 99 + dat.outfits + dat.effects + dat.missiles
  if (dat.things.length !== expectedThings) throw new Error(`DAT headers declare ${expectedThings} objects but the model contains ${dat.things.length}.`)
  let index = 0
  for (const [category, firstId, maximum] of [['item', 100, dat.items], ['outfit', 1, dat.outfits], ['effect', 1, dat.effects], ['missile', 1, dat.missiles]] as const) {
    for (let id = firstId; id <= maximum; id++) {
      const thing = dat.things[index++]!
      if (thing.category !== category || thing.id !== id) throw new Error(`Expected ${category} ${id} at model index ${index - 1}, found ${thing.category} ${thing.id}.`)
      writeThing(writer, thing, options)
    }
  }
  return writer.toBuffer()
}
