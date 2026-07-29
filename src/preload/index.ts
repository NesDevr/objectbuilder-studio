import { contextBridge, ipcRenderer } from 'electron'
import type { AssetInspectionRequest, BulkProgress, DatParseProgress, ObjectBuilderApi, SpriteListRequest, SpriteRequest, SpriteShiftRequest, ThingCompositionMutationRequest, ThingCreateRequest, ThingListRequest, ThingPreviewRequest, ThingPropertyMutationRequest, ThingRequest } from '../shared/types'

const api: ObjectBuilderApi = {
  chooseAssetsFolder: () => ipcRenderer.invoke('assets:choose-folder'),
  getWorkspaceSnapshot: () => ipcRenderer.invoke('workspace:snapshot'),
  preflightAssets: (request: AssetInspectionRequest) => ipcRenderer.invoke('assets:preflight', request),
  inspectAssets: (request: AssetInspectionRequest) => ipcRenderer.invoke('assets:inspect', request),
  readSprite: (request: SpriteRequest) => ipcRenderer.invoke('sprites:read', request),
  listSpriteIds: (request: SpriteListRequest) => ipcRenderer.invoke('sprites:list-ids', request),
  listThings: (request: ThingListRequest) => ipcRenderer.invoke('things:list', request),
  readThing: (request: ThingRequest) => ipcRenderer.invoke('things:read', request),
  readThingPreview: (request: ThingPreviewRequest) => ipcRenderer.invoke('things:preview', request),
  onDatProgress: (listener: (progress: DatParseProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: DatParseProgress) => listener(progress)
    ipcRenderer.on('dat:progress', handler)
    return () => ipcRenderer.removeListener('dat:progress', handler)
  },
  onBulkProgress: (listener: (progress: BulkProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: BulkProgress) => listener(progress)
    ipcRenderer.on('bulk:progress', handler)
    return () => ipcRenderer.removeListener('bulk:progress', handler)
  },
  getEditingState: () => ipcRenderer.invoke('editing:state'),
  mutateThingProperty: (request: ThingPropertyMutationRequest) => ipcRenderer.invoke('things:mutate-property', request),
  mutateThingComposition: (request: ThingCompositionMutationRequest) => ipcRenderer.invoke('things:mutate-composition', request),
  undo: () => ipcRenderer.invoke('editing:undo'),
  redo: () => ipcRenderer.invoke('editing:redo'),
  createThing: (request: ThingCreateRequest) => ipcRenderer.invoke('things:create', request),
  duplicateThing: (request: ThingRequest) => ipcRenderer.invoke('things:duplicate', request),
  removeThing: (request: ThingRequest) => ipcRenderer.invoke('things:remove', request),
  exportAssets: () => ipcRenderer.invoke('assets:export'),
  quickSaveAssets: () => ipcRenderer.invoke('assets:quick-save'),
  importSpritePng: (request: SpriteRequest) => ipcRenderer.invoke('sprites:import-png', request),
  exportSpritePng: (request: SpriteRequest) => ipcRenderer.invoke('sprites:export-png', request),
  shiftSprite: (request: SpriteShiftRequest) => ipcRenderer.invoke('sprites:shift', request),
  importObjectBundle: () => ipcRenderer.invoke('things:import-bundle'),
  exportObjectBundle: (request: ThingRequest) => ipcRenderer.invoke('things:export-bundle', request),
  importThingSpriteSheet: (request: ThingRequest) => ipcRenderer.invoke('things:import-sprite-sheet', request),
  exportThingSpriteSheet: (request: ThingRequest) => ipcRenderer.invoke('things:export-sprite-sheet', request),
  bulkImportSpritePng: () => ipcRenderer.invoke('sprites:bulk-import-png'),
  exportAllObjects: () => ipcRenderer.invoke('objects:export-all'),
  exportAllSprites: () => ipcRenderer.invoke('sprites:export-all')
}

contextBridge.exposeInMainWorld('objectBuilder', api)
