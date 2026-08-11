export interface AssetFormatOptions {
  extendedSpriteIds: boolean
  extendedDatCounts: boolean
  transparency: boolean
  improvedAnimations: boolean
  frameGroups: boolean
  profile?: import('./assetProfiles').AssetFormatProfile
}

export interface AssetInspectionRequest {
  directoryPath: string
  options: AssetFormatOptions
}

export interface DatHeader {
  signature: number
  items: number
  outfits: number
  effects: number
  missiles: number
  fileSize: number
  fileName: string
}

export interface SprHeader {
  signature: number
  sprites: number
  fileSize: number
  fileName: string
}

export interface AssetInspection {
  directoryPath: string
  dat: DatHeader
  spr: SprHeader
  options: AssetFormatOptions
  profile: import('./assetProfiles').AssetFormatProfile
}

export interface WorkspaceSnapshot {
  inspection: AssetInspection
  editing: EditingState
}

export interface BulkProgress {
  operation: 'objects' | 'sprites'
  completed: number
  total: number
}

export interface SpriteRequest {
  id: number
}

export interface SpriteShiftRequest extends SpriteRequest {
  deltaX: number
  deltaY: number
  wrap: boolean
}

export interface SpriteListRequest {
  offset: number
  limit: number
  hideEmpty: boolean
}

export interface SpriteListResponse {
  total: number
  ids: number[]
}

export interface DecodedSprite {
  id: number
  width: 32
  height: 32
  empty: boolean
  pixels: Uint8Array
}

export type DatCategory = 'item' | 'outfit' | 'effect' | 'missile'

export interface DatProperty {
  flag: number
  name: string
  value: unknown
}

export interface DatFrameDuration {
  minimum: number
  maximum: number
}

export interface DatFrameGroup {
  type: number
  width: number
  height: number
  exactSize: number
  layers: number
  patternX: number
  patternY: number
  patternZ: number
  frames: number
  animation?: {
    mode: number
    loopCount: number
    startFrame: number
    durations: DatFrameDuration[]
  }
  spriteIds: number[]
}

export interface ParsedThing {
  category: DatCategory
  id: number
  startOffset: number | null
  endOffset: number | null
  properties: DatProperty[]
  frameGroups: DatFrameGroup[]
}

export interface ParsedDat {
  signature: number
  items: number
  outfits: number
  effects: number
  missiles: number
  things: ParsedThing[]
  byteLength: number
}

export interface DatParseProgress {
  completed: number
  total: number
  category: DatCategory
  objectId: number
  offset: number
}

export interface ThingSummary {
  category: DatCategory
  id: number
  primarySpriteId: number | null
  spriteCount: number
  width: number
  height: number
  frames: number
  previewPatternX: number
  previewPatternY: number
  propertyCount: number
}

export interface ThingListRequest {
  category: DatCategory
  offset: number
  limit: number
  query?: string
  hideEmpty?: boolean
  anchorId?: number
}

export interface ThingListResponse {
  total: number
  offset: number
  things: ThingSummary[]
}

export interface ThingRequest {
  category: DatCategory
  id: number
}

export interface ThingPropertyMutationRequest extends ThingRequest {
  propertyIndex?: number
  addFlag?: number
  value?: unknown
  remove?: true
}

export interface ThingCompositionMutationRequest extends ThingRequest {
  frameGroups: DatFrameGroup[]
}

export interface EditingState {
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  revision: number
}

export interface ThingMutationResponse {
  thing: ParsedThing
  editing: EditingState
}

export interface ThingCreateRequest {
  category: DatCategory
}

export interface ThingOperationResponse {
  thing: ParsedThing | null
  editing: EditingState
}

export interface SpriteImportResult {
  sprite: DecodedSprite
  editing: EditingState
}

export interface BulkSpriteImportResult {
  count: number
  editing: EditingState
}

export interface AssetExportResult {
  directoryPath: string
  datPath: string
  sprPath: string
  editing: EditingState
}

export interface ThingPreviewRequest extends ThingRequest {
  group: number
  layer: number
  patternX: number
  patternY: number
  patternZ: number
  frame: number
  outfitColors?: OutfitColors
}

export interface OutfitColors {
  head: number
  body: number
  legs: number
  feet: number
}

export interface DecodedThingPreview {
  category: DatCategory
  id: number
  width: number
  height: number
  spriteIds: number[]
  pixels: Uint8Array
}

export interface ObjectBuilderApi {
  chooseAssetsFolder(): Promise<string | null>
  getWorkspaceSnapshot(): Promise<WorkspaceSnapshot | null>
  preflightAssets(request: AssetInspectionRequest): Promise<AssetInspection>
  inspectAssets(request: AssetInspectionRequest): Promise<AssetInspection>
  readSprite(request: SpriteRequest): Promise<DecodedSprite>
  listSpriteIds(request: SpriteListRequest): Promise<SpriteListResponse>
  listThings(request: ThingListRequest): Promise<ThingListResponse>
  readThing(request: ThingRequest): Promise<ParsedThing>
  readThingPreview(request: ThingPreviewRequest): Promise<DecodedThingPreview>
  onDatProgress(listener: (progress: DatParseProgress) => void): () => void
  onBulkProgress(listener: (progress: BulkProgress) => void): () => void
  getEditingState(): Promise<EditingState>
  mutateThingProperty(request: ThingPropertyMutationRequest): Promise<ThingMutationResponse>
  mutateThingComposition(request: ThingCompositionMutationRequest): Promise<ThingMutationResponse>
  undo(): Promise<EditingState>
  redo(): Promise<EditingState>
  createThing(request: ThingCreateRequest): Promise<ThingOperationResponse>
  duplicateThing(request: ThingRequest): Promise<ThingOperationResponse>
  removeThing(request: ThingRequest): Promise<ThingOperationResponse>
  exportAssets(): Promise<AssetExportResult | null>
  quickSaveAssets(): Promise<AssetExportResult>
  importSpritePng(request: SpriteRequest): Promise<SpriteImportResult | null>
  exportSpritePng(request: SpriteRequest): Promise<string | null>
  shiftSprite(request: SpriteShiftRequest): Promise<SpriteImportResult>
  importObjectBundle(): Promise<ThingOperationResponse | null>
  exportObjectBundle(request: ThingRequest): Promise<string | null>
  importThingSpriteSheet(request: ThingRequest): Promise<EditingState | null>
  exportThingSpriteSheet(request: ThingRequest): Promise<string | null>
  bulkImportSpritePng(): Promise<BulkSpriteImportResult | null>
  exportAllObjects(): Promise<string | null>
  exportAllSprites(): Promise<string | null>
}
