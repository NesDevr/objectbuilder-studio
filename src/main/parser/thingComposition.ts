import type { DatFrameGroup } from '../../shared/types'

export interface CompositionSelection {
  layer: number
  patternX: number
  patternY: number
  patternZ: number
  frame: number
}

export function getSpriteIndex(group: DatFrameGroup, selection: CompositionSelection, tileX: number, tileY: number): number {
  return (((((selection.frame * group.patternZ + selection.patternZ) * group.patternY + selection.patternY) * group.patternX + selection.patternX) * group.layers + selection.layer) * group.height + tileY) * group.width + tileX
}
