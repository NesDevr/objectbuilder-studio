import type { AssetFormatOptions } from './types'

export type AssetFormatProfile = 'standard' | 'tibia-854'

export const TIBIA_854_V1_DAT_SIGNATURE = 0x4b1e2caa

export function assetFormatProfile(options: AssetFormatOptions): AssetFormatProfile {
  return options.profile ?? 'standard'
}

export function resolveAssetFormatOptions(signature: number, requested: AssetFormatOptions): AssetFormatOptions {
  if (signature !== TIBIA_854_V1_DAT_SIGNATURE) return { ...requested, profile: 'standard' }
  return {
    ...requested,
    profile: 'tibia-854',
    extendedSpriteIds: false,
    extendedDatCounts: false,
    transparency: false,
    improvedAnimations: false,
    frameGroups: false
  }
}

// 8.54 reserves raw flag 0x08 for charges and shifts raw flags 0x09–0x10 down one
// position relative to the 10.10+ property model used by the editor.
export function toCanonicalDatFlag(rawFlag: number, options: AssetFormatOptions): number {
  if (assetFormatProfile(options) !== 'tibia-854') return rawFlag
  if (rawFlag === 0x08) return 0xfd
  return rawFlag >= 0x09 && rawFlag <= 0x10 ? rawFlag - 1 : rawFlag
}

export function toDatWireFlag(canonicalFlag: number, options: AssetFormatOptions): number {
  if (assetFormatProfile(options) !== 'tibia-854') {
    if (canonicalFlag === 0xfd) throw new Error('The chargeable property is only supported by the Tibia 8.54 profile.')
    return canonicalFlag
  }
  if (canonicalFlag === 0xfd) return 0x08
  return canonicalFlag >= 0x08 && canonicalFlag <= 0x0f ? canonicalFlag + 1 : canonicalFlag
}

export function spriteCountForProfile(storedCount: number, options: AssetFormatOptions): number {
  if (assetFormatProfile(options) !== 'tibia-854') return storedCount
  if (storedCount < 1) throw new Error(`Tibia 8.54 SPR sprite count must be positive; received ${storedCount}.`)
  return storedCount - 1
}

export function allowsTerminalTransparentOverflow(options: AssetFormatOptions | undefined): boolean {
  return options !== undefined && assetFormatProfile(options) === 'tibia-854'
}
