import { getDatPropertyDefinition } from '../shared/datProperties'
import type { DatProperty } from '../shared/types'

function record(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object.`)
  return value as Record<string, unknown>
}

function uint16(value: unknown, name: string): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 0xffff) throw new Error(`${name} must be an integer from 0 to 65535.`)
  return value as number
}

function int16(value: unknown, name: string): number {
  if (!Number.isInteger(value) || (value as number) < -0x8000 || (value as number) > 0x7fff) throw new Error(`${name} must be an integer from -32768 to 32767.`)
  return value as number
}

export function validatedDatProperty(flag: number, value: unknown): DatProperty {
  const definition = getDatPropertyDefinition(flag)
  if (!definition) throw new Error(`Unsupported DAT property flag 0x${flag.toString(16).toUpperCase()}.`)
  let validated: unknown
  switch (definition.kind) {
    case 'boolean':
      if (value !== true) throw new Error(`${definition.name} must be enabled or removed.`)
      validated = true
      break
    case 'uint16':
      validated = uint16(value, definition.name)
      break
    case 'light': {
      const input = record(value, definition.name)
      validated = { level: uint16(input.level, 'light.level'), color: uint16(input.color, 'light.color') }
      break
    }
    case 'offset': {
      const input = record(value, definition.name)
      validated = { x: int16(input.x, 'offset.x'), y: int16(input.y, 'offset.y') }
      break
    }
    case 'market': {
      const input = record(value, definition.name)
      if (typeof input.name !== 'string' || input.name.length > 0xffff || [...input.name].some((character) => character.charCodeAt(0) > 0xff)) {
        throw new Error('market.name must be a Latin-1 string of at most 65535 characters.')
      }
      validated = {
        category: uint16(input.category, 'market.category'),
        tradeAs: uint16(input.tradeAs, 'market.tradeAs'),
        showAs: uint16(input.showAs, 'market.showAs'),
        name: input.name,
        restrictProfession: uint16(input.restrictProfession, 'market.restrictProfession'),
        requiredLevel: uint16(input.requiredLevel, 'market.requiredLevel')
      }
      break
    }
    case 'bones': {
      const input = record(value, definition.name)
      validated = Object.fromEntries(['north', 'south', 'east', 'west'].map((direction) => {
        const point = record(input[direction], `bones.${direction}`)
        return [direction, { x: int16(point.x, `bones.${direction}.x`), y: int16(point.y, `bones.${direction}.y`) }]
      }))
      break
    }
  }
  return { flag, name: definition.name, value: validated }
}
