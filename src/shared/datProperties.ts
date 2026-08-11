export type DatPropertyKind = 'boolean' | 'uint16' | 'light' | 'offset' | 'market' | 'bones'

export interface DatPropertyDefinition {
  flag: number
  name: string
  kind: DatPropertyKind
}

const BOOLEAN_NAMES = [
  'groundBorder', 'onBottom', 'onTop', 'container', 'stackable', 'forceUse', 'multiUse',
  'fluidContainer', 'fluid', 'unpassable', 'unmoveable', 'blockMissile', 'blockPathfind',
  'noMoveAnimation', 'pickupable', 'hangable', 'vertical', 'horizontal', 'rotatable',
  'dontHide', 'translucent', 'lyingObject', 'animateAlways', 'fullGround', 'ignoreLook',
  'wrappable', 'unwrappable', 'topEffect'
] as const

export const DAT_PROPERTY_DEFINITIONS = ([
  { flag: 0x00, name: 'ground', kind: 'uint16' },
  ...BOOLEAN_NAMES.slice(0, 7).map((name, index) => ({ flag: index + 1, name, kind: 'boolean' as const })),
  { flag: 0x08, name: 'writable', kind: 'uint16' },
  { flag: 0x09, name: 'writableOnce', kind: 'uint16' },
  ...BOOLEAN_NAMES.slice(7, 19).map((name, index) => ({ flag: index + 0x0a, name, kind: 'boolean' as const })),
  { flag: 0x16, name: 'light', kind: 'light' },
  ...BOOLEAN_NAMES.slice(19, 21).map((name, index) => ({ flag: index + 0x17, name, kind: 'boolean' as const })),
  { flag: 0x19, name: 'offset', kind: 'offset' },
  { flag: 0x1a, name: 'elevation', kind: 'uint16' },
  ...BOOLEAN_NAMES.slice(21, 23).map((name, index) => ({ flag: index + 0x1b, name, kind: 'boolean' as const })),
  { flag: 0x1d, name: 'minimap', kind: 'uint16' },
  { flag: 0x1e, name: 'lensHelp', kind: 'uint16' },
  ...BOOLEAN_NAMES.slice(23, 25).map((name, index) => ({ flag: index + 0x1f, name, kind: 'boolean' as const })),
  { flag: 0x21, name: 'cloth', kind: 'uint16' },
  { flag: 0x22, name: 'market', kind: 'market' },
  { flag: 0x23, name: 'defaultAction', kind: 'uint16' },
  ...BOOLEAN_NAMES.slice(25).map((name, index) => ({ flag: index + 0x24, name, kind: 'boolean' as const })),
  { flag: 0x27, name: 'bones', kind: 'bones' },
  { flag: 0xfd, name: 'chargeable', kind: 'boolean' },
  { flag: 0xfe, name: 'usable', kind: 'boolean' }
] satisfies DatPropertyDefinition[]).sort((left, right) => left.flag - right.flag)

const DEFINITIONS_BY_FLAG = new Map(DAT_PROPERTY_DEFINITIONS.map((definition) => [definition.flag, definition]))

export function getDatPropertyDefinition(flag: number): DatPropertyDefinition | undefined {
  return DEFINITIONS_BY_FLAG.get(flag)
}

export function defaultDatPropertyValue(kind: DatPropertyKind): unknown {
  switch (kind) {
    case 'boolean': return true
    case 'uint16': return 0
    case 'light': return { level: 0, color: 0 }
    case 'offset': return { x: 0, y: 0 }
    case 'market': return { category: 0, tradeAs: 0, showAs: 0, name: '', restrictProfession: 0, requiredLevel: 0 }
    case 'bones': return {
      north: { x: 0, y: 0 }, south: { x: 0, y: 0 }, east: { x: 0, y: 0 }, west: { x: 0, y: 0 }
    }
  }
}
