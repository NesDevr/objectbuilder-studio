import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron'
import { PNG } from 'pngjs'
import { inspectAssetDirectory } from './parser/assetInspector'
import { parseDat, readDatFile } from './parser/datReader'
import { colorizeOutfitPixels } from './parser/outfitColorizer'
import { getSpriteIndex } from './parser/thingComposition'
import { EditingSession } from './editingSession'
import { serializeDat } from './parser/datWriter'
import { assertDatEquivalent } from './parser/datVerifier'
import { shiftSpritePixels, SprReader, SPRITE_CACHE_LIMITS } from './parser/sprReader'
import { createObjectBundle, parseObjectBundle, validatedObjectFrameGroups } from './objectBundle'
import { composeSpriteSheet, cutSpriteSheet } from './spriteSheet'
import type { AssetInspectionRequest, DatCategory, DecodedThingPreview, ParsedDat, ParsedThing, SpriteRequest, SpriteShiftRequest, ThingCompositionMutationRequest, ThingCreateRequest, ThingListRequest, ThingPreviewRequest, ThingPropertyMutationRequest, ThingRequest, ThingSummary } from '../shared/types'

const IPC_CHOOSE_FOLDER = 'assets:choose-folder'
const IPC_WORKSPACE_SNAPSHOT = 'workspace:snapshot'
const IPC_PREFLIGHT = 'assets:preflight'
const IPC_INSPECT = 'assets:inspect'
const IPC_READ_SPRITE = 'sprites:read'
const IPC_LIST_SPRITES = 'sprites:list-ids'
const IPC_LIST_THINGS = 'things:list'
const IPC_READ_THING = 'things:read'
const IPC_PREVIEW_THING = 'things:preview'
const IPC_DAT_PROGRESS = 'dat:progress'
const IPC_EDITING_STATE = 'editing:state'
const IPC_MUTATE_PROPERTY = 'things:mutate-property'
const IPC_MUTATE_COMPOSITION = 'things:mutate-composition'
const IPC_UNDO = 'editing:undo'
const IPC_REDO = 'editing:redo'
const IPC_CREATE_THING = 'things:create'
const IPC_DUPLICATE_THING = 'things:duplicate'
const IPC_REMOVE_THING = 'things:remove'
const IPC_EXPORT_ASSETS = 'assets:export'
const IPC_QUICK_SAVE_ASSETS = 'assets:quick-save'
const IPC_IMPORT_SPRITE_PNG = 'sprites:import-png'
const IPC_EXPORT_SPRITE_PNG = 'sprites:export-png'
const IPC_SHIFT_SPRITE = 'sprites:shift'
const IPC_IMPORT_OBJECT_BUNDLE = 'things:import-bundle'
const IPC_EXPORT_OBJECT_BUNDLE = 'things:export-bundle'
const IPC_IMPORT_THING_SPRITE_SHEET = 'things:import-sprite-sheet'
const IPC_EXPORT_THING_SPRITE_SHEET = 'things:export-sprite-sheet'
const IPC_BULK_PROGRESS = 'bulk:progress'
const IPC_BULK_IMPORT_SPRITES = 'sprites:bulk-import-png'
const IPC_EXPORT_ALL_OBJECTS = 'objects:export-all'
const IPC_EXPORT_ALL_SPRITES = 'sprites:export-all'
const productionRendererUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href
let sprReader: SprReader | null = null
let parsedDat: ParsedDat | null = null
let currentInspection: Awaited<ReturnType<typeof inspectAssetDirectory>> | null = null
const spriteReplacements = new Map<number, import('../shared/types').DecodedSprite>()
let quickSaveDirectory: string | null = null

const DAT_CATEGORIES = new Set<DatCategory>(['item', 'outfit', 'effect', 'missile'])

function isTrustedRendererUrl(value: string): boolean {
  try {
    const actual = new URL(value)
    if (process.env.ELECTRON_RENDERER_URL) return actual.origin === new URL(process.env.ELECTRON_RENDERER_URL).origin
    return actual.href === productionRendererUrl
  } catch {
    return false
  }
}

const registerIpcHandler: typeof ipcMain.handle = (channel, listener) => {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.senderFrame !== event.sender.mainFrame || !isTrustedRendererUrl(event.senderFrame.url)) {
      throw new Error('Rejected IPC request from an untrusted renderer.')
    }
    return listener(event, ...args)
  })
}

async function closeSprReader(): Promise<void> {
  if (sprReader) {
    await sprReader.close()
    sprReader = null
  }
  parsedDat = null
  currentInspection = null
  spriteReplacements.clear()
  quickSaveDirectory = null
  editingSession.reset()
}

function requireParsedDat(): ParsedDat {
  if (!parsedDat) throw new Error('Inspect an asset pair before requesting objects.')
  return parsedDat
}

function validateCategory(category: unknown): asserts category is DatCategory {
  if (typeof category !== 'string' || !DAT_CATEGORIES.has(category as DatCategory)) {
    throw new Error(`Invalid DAT category: ${String(category)}.`)
  }
}

function summarizeThing(thing: ParsedDat['things'][number]): ThingSummary {
  const firstGroup = thing.frameGroups[0]!
  return {
    category: thing.category,
    id: thing.id,
    primarySpriteId: firstGroup.spriteIds.find((id) => id > 0) ?? null,
    spriteCount: thing.frameGroups.reduce((sum, group) => sum + group.spriteIds.length, 0),
    width: firstGroup.width,
    height: firstGroup.height,
    frames: firstGroup.frames,
    previewPatternX: thing.category === 'outfit' && firstGroup.patternX >= 3 ? 2 : thing.category === 'missile' && firstGroup.patternX >= 2 && firstGroup.patternY >= 3 ? 1 : 0,
    previewPatternY: thing.category === 'missile' && firstGroup.patternX >= 2 && firstGroup.patternY >= 3 ? 2 : 0,
    propertyCount: thing.properties.length
  }
}

function categoryRange(dat: ParsedDat, category: DatCategory): { firstId: number; start: number; total: number } {
  const itemTotal = dat.items - 99
  switch (category) {
    case 'item': return { firstId: 100, start: 0, total: itemTotal }
    case 'outfit': return { firstId: 1, start: itemTotal, total: dat.outfits }
    case 'effect': return { firstId: 1, start: itemTotal + dat.outfits, total: dat.effects }
    case 'missile': return { firstId: 1, start: itemTotal + dat.outfits + dat.effects, total: dat.missiles }
  }
}

function setCategoryMaximum(dat: ParsedDat, category: DatCategory, value: number): void {
  if (category === 'item') dat.items = value
  else if (category === 'outfit') dat.outfits = value
  else if (category === 'effect') dat.effects = value
  else dat.missiles = value
}

function appendThing(category: DatCategory, source?: ParsedThing): ParsedThing {
  const dat = requireParsedDat()
  const range = categoryRange(dat, category)
  const id = range.firstId + range.total
  const thing: ParsedThing = source ? structuredClone(source) : {
    category,
    id,
    startOffset: null,
    endOffset: null,
    properties: [],
    frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 1, patternY: 1, patternZ: 1, frames: 1, spriteIds: [0] }]
  }
  Object.assign(thing, { category, id, startOffset: null, endOffset: null })
  const insertionIndex = range.start + range.total
  const newMaximum = id
  dat.things.splice(insertionIndex, 0, thing)
  setCategoryMaximum(dat, category, newMaximum)
  editingSession.recordAppliedChange(
    () => { dat.things.splice(insertionIndex, 1); setCategoryMaximum(dat, category, newMaximum - 1) },
    () => { dat.things.splice(insertionIndex, 0, structuredClone(thing)); setCategoryMaximum(dat, category, newMaximum) }
  )
  return thing
}

function removeThing(request: ThingRequest): ParsedThing | null {
  const dat = requireParsedDat()
  const thing = findThing(request)
  const range = categoryRange(dat, thing.category)
  if (range.total <= 1) throw new Error(`Cannot remove the only ${thing.category} object.`)
  const index = range.start + thing.id - range.firstId
  const removed = structuredClone(thing)
  const oldMaximum = range.firstId + range.total - 1
  dat.things.splice(index, 1)
  for (let cursor = index; cursor < range.start + range.total - 1; cursor++) dat.things[cursor]!.id--
  setCategoryMaximum(dat, thing.category, oldMaximum - 1)
  const replacement = dat.things[index]?.category === thing.category ? dat.things[index]! : dat.things[index - 1] ?? null
  editingSession.recordAppliedChange(
    () => {
      for (let cursor = index; cursor < range.start + range.total - 1; cursor++) dat.things[cursor]!.id++
      dat.things.splice(index, 0, structuredClone(removed))
      setCategoryMaximum(dat, thing.category, oldMaximum)
    },
    () => {
      dat.things.splice(index, 1)
      for (let cursor = index; cursor < range.start + range.total - 1; cursor++) dat.things[cursor]!.id--
      setCategoryMaximum(dat, thing.category, oldMaximum - 1)
    }
  )
  return replacement
}

function findThing(request: ThingRequest): ParsedThing {
  const dat = requireParsedDat()
  validateCategory(request?.category)
  if (!Number.isInteger(request.id) || request.id < 1) throw new Error('Object ID must be a positive integer.')
  const range = categoryRange(dat, request.category)
  const index = range.start + request.id - range.firstId
  const thing = request.id < range.firstId || request.id >= range.firstId + range.total ? undefined : dat.things[index]
  if (!thing) throw new Error(`${request.category} ${request.id} does not exist.`)
  return thing
}

const editingSession = new EditingSession((category, id) => findThing({ category, id }))

function requireIndex(value: unknown, limit: number, name: string): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= limit) {
    throw new Error(`${name} must be an integer from 0 to ${limit - 1}; received ${String(value)}.`)
  }
  return value as number
}

async function renderThingPreview(thing: ParsedThing, request: ThingPreviewRequest): Promise<DecodedThingPreview> {
  if (!sprReader) throw new Error('Inspect an asset pair before requesting object previews.')
  const reader = sprReader
  const groupIndex = requireIndex(request.group, thing.frameGroups.length, 'Frame group')
  const group = thing.frameGroups[groupIndex]!
  const layer = requireIndex(request.layer, group.layers, 'Layer')
  const patternX = requireIndex(request.patternX, group.patternX, 'Pattern X')
  const patternY = requireIndex(request.patternY, group.patternY, 'Pattern Y')
  const patternZ = requireIndex(request.patternZ, group.patternZ, 'Pattern Z')
  const frame = requireIndex(request.frame, group.frames, 'Frame')
  const tileCount = group.width * group.height
  if (tileCount > 256) throw new Error(`${thing.category} ${thing.id} preview requires ${tileCount} tiles; maximum is 256.`)
  const width = group.width * 32
  const height = group.height * 32
  async function renderLayer(layerIndex: number): Promise<{ pixels: Uint8Array; spriteIds: number[] }> {
    const pixels = new Uint8Array(width * height * 4)
    const spriteIds: number[] = []
    for (let tileY = 0; tileY < group.height; tileY++) {
      for (let tileX = 0; tileX < group.width; tileX++) {
        const spriteIndex = getSpriteIndex(group, { frame, patternZ, patternY, patternX, layer: layerIndex }, tileX, tileY)
        const spriteId = group.spriteIds[spriteIndex]!
        spriteIds.push(spriteId)
        if (spriteId === 0) continue
        const sprite = spriteReplacements.get(spriteId) ?? await reader.readSprite(spriteId)
        const targetX = (group.width - tileX - 1) * 32
        const targetY = (group.height - tileY - 1) * 32
        for (let y = 0; y < 32; y++) {
          const sourceStart = y * 32 * 4
          const targetStart = ((targetY + y) * width + targetX) * 4
          pixels.set(sprite.pixels.subarray(sourceStart, sourceStart + 32 * 4), targetStart)
        }
      }
    }
    return { pixels, spriteIds }
  }

  const base = await renderLayer(layer)
  if (thing.category !== 'outfit' || layer !== 0 || group.layers < 2 || !request.outfitColors) {
    return { category: thing.category, id: thing.id, width, height, ...base }
  }
  const mask = await renderLayer(1)
  return {
    category: thing.category,
    id: thing.id,
    width,
    height,
    spriteIds: [...base.spriteIds, ...mask.spriteIds],
    pixels: colorizeOutfitPixels(base.pixels, mask.pixels, request.outfitColors)
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#11110f',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  window.on('ready-to-show', () => window.show())
  let discardApproved = false
  let closePromptOpen = false
  window.on('close', (event) => {
    if (!editingSession.state.dirty || discardApproved) return
    event.preventDefault()
    if (closePromptOpen) return
    closePromptOpen = true
    void confirmDiscardChanges(window)
      .then((discard) => {
        if (discard) {
          discardApproved = true
          window.close()
        }
      })
      .finally(() => { closePromptOpen = false })
  })
  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`Preload failed: ${preloadPath}`, error)
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function confirmDiscardChanges(window?: BrowserWindow): Promise<boolean> {
  if (!editingSession.state.dirty) return true
  const options = {
    type: 'warning' as const,
    title: 'Unsaved ObjectBuilder changes',
    message: 'Discard the current in-memory edits?',
    detail: 'DAT and SPR files have not been modified. This action only discards the current editing session.',
    buttons: ['Keep editing', 'Discard changes'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }
  const result = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
  return result.response === 1
}

async function exists(path: string): Promise<boolean> {
  try { await stat(path); return true } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function installOutputs(outputs: Array<{ tempPath: string; destinationPath: string }>): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backups = new Map<string, string>()
  const installed: string[] = []
  try {
    for (const output of outputs) {
      if (!await exists(output.destinationPath)) continue
      const backupPath = `${output.destinationPath}.${stamp}.bak`
      await rename(output.destinationPath, backupPath)
      backups.set(output.destinationPath, backupPath)
    }
    for (const output of outputs) {
      await rename(output.tempPath, output.destinationPath)
      installed.push(output.destinationPath)
    }
  } catch (error) {
    for (const destinationPath of installed) await rm(destinationPath, { force: true })
    for (const [destinationPath, backupPath] of backups) await rename(backupPath, destinationPath)
    throw error
  }
}

async function exportAssets(window: BrowserWindow, approvedDirectory?: string): Promise<import('../shared/types').AssetExportResult | null> {
  const dat = requireParsedDat()
  if (!currentInspection) throw new Error('Inspect an asset pair before exporting.')
  const choice = approvedDirectory ? null : await dialog.showOpenDialog(window, { title: 'Choose output directory', properties: ['openDirectory', 'createDirectory'] })
  if (choice?.canceled) return null
  const directoryPath = approvedDirectory ?? choice!.filePaths[0]!
  if (directoryPath.toLowerCase() === currentInspection.directoryPath.toLowerCase()) throw new Error('Choose a different output directory; source assets are never overwritten directly.')
  const datPath = join(directoryPath, currentInspection.dat.fileName)
  const sprPath = join(directoryPath, currentInspection.spr.fileName)
  if (!approvedDirectory && (await exists(datPath) || await exists(sprPath))) {
    const confirmation = await dialog.showMessageBox(window, { type: 'warning', title: 'Replace output assets?', message: 'The output directory already contains matching asset files.', detail: 'Existing files will be moved to timestamped .bak files before replacement.', buttons: ['Cancel', 'Replace with backups'], defaultId: 0, cancelId: 0, noLink: true })
    if (confirmation.response !== 1) return null
  }

  const suffix = `${process.pid}-${Date.now()}.tmp`
  const tempDatPath = join(directoryPath, `.${currentInspection.dat.fileName}.${suffix}`)
  const tempSprPath = join(directoryPath, `.${currentInspection.spr.fileName}.${suffix}`)
  try {
    const datBytes = serializeDat(dat, currentInspection.options)
    assertDatEquivalent(dat, parseDat(datBytes, currentInspection.options))
    await writeFile(tempDatPath, datBytes, { flag: 'wx' })
    if (!sprReader) throw new Error('SPR reader is not available for export.')
    await sprReader.writeWithReplacements(tempSprPath, spriteReplacements)
    const verificationReader = await SprReader.open(tempSprPath, currentInspection.options.extendedSpriteIds, currentInspection.options.transparency, SPRITE_CACHE_LIMITS, currentInspection.options)
    try {
      if (verificationReader.signature !== currentInspection.spr.signature || verificationReader.spriteCount !== currentInspection.spr.sprites) throw new Error('SPR verification failed after export.')
    } finally { await verificationReader.close() }
    await installOutputs([{ tempPath: tempDatPath, destinationPath: datPath }, { tempPath: tempSprPath, destinationPath: sprPath }])
  } finally {
    await rm(tempDatPath, { force: true })
    await rm(tempSprPath, { force: true })
  }
  quickSaveDirectory = directoryPath
  return { directoryPath, datPath, sprPath, editing: editingSession.markClean() }
}

app.whenReady().then(() => {
  if (process.argv.includes('--smoke-test')) {
    app.quit()
    return
  }
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))

  registerIpcHandler(IPC_CHOOSE_FOLDER, async () => {
    if (!await confirmDiscardChanges(BrowserWindow.getFocusedWindow() ?? undefined)) return null
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (result.canceled) return null
    await closeSprReader()
    return result.filePaths[0]
  })

  registerIpcHandler(IPC_WORKSPACE_SNAPSHOT, () => currentInspection ? { inspection: currentInspection, editing: editingSession.state } : null)
  registerIpcHandler(IPC_PREFLIGHT, (_event, request: AssetInspectionRequest) => inspectAssetDirectory(request))

  registerIpcHandler(IPC_INSPECT, async (event, request: AssetInspectionRequest) => {
    if (!await confirmDiscardChanges(BrowserWindow.fromWebContents(event.sender) ?? undefined)) {
      throw new Error('Reload canceled; the current editing session was kept.')
    }
    const inspection = await inspectAssetDirectory(request)
    await closeSprReader()
    parsedDat = await readDatFile(
      join(inspection.directoryPath, inspection.dat.fileName),
      inspection.options,
      (progress) => event.sender.send(IPC_DAT_PROGRESS, progress)
    )
    sprReader = await SprReader.open(
      join(inspection.directoryPath, inspection.spr.fileName),
      inspection.options.extendedSpriteIds,
      inspection.options.transparency,
      SPRITE_CACHE_LIMITS,
      inspection.options
    )
    currentInspection = inspection
    return inspection
  })

  registerIpcHandler(IPC_LIST_THINGS, (_event, request: ThingListRequest) => {
    const dat = requireParsedDat()
    validateCategory(request?.category)
    if (!Number.isInteger(request.offset) || request.offset < 0) throw new Error('Object list offset must be a non-negative integer.')
    if (!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 200) throw new Error('Object list limit must be an integer from 1 to 200.')
    const range = categoryRange(dat, request.category)
    if (request.query !== undefined && typeof request.query !== 'string') throw new Error('Object search query must be a string.')
    if (request.hideEmpty !== undefined && typeof request.hideEmpty !== 'boolean') throw new Error('Object hideEmpty must be boolean.')
    if (request.anchorId !== undefined && (!Number.isInteger(request.anchorId) || request.anchorId < 1)) throw new Error('Object anchorId must be a positive integer.')
    const query = request.query?.trim().toLowerCase() ?? ''
    if (query.length > 80) throw new Error('Object search query cannot exceed 80 characters.')
    if (!query && !request.hideEmpty && request.anchorId === undefined) {
      const first = range.start + Math.min(request.offset, range.total)
      return { total: range.total, offset: first - range.start, things: dat.things.slice(first, Math.min(first + request.limit, range.start + range.total)).map(summarizeThing) }
    }
    const categoryThings = dat.things.slice(range.start, range.start + range.total)
    const spriteQuery = query.match(/^sprite:(\d+)$/)?.[1]
    const matches = categoryThings.filter((thing) => {
      if (request.hideEmpty && !thing.frameGroups.some((group) => group.spriteIds.some((id) => id > 0))) return false
      return !query || String(thing.id).includes(query) ||
        thing.properties.some((property) => property.name.toLowerCase().includes(query)) ||
        (spriteQuery !== undefined && thing.frameGroups.some((group) => group.spriteIds.includes(Number(spriteQuery))))
    })
    const anchorIndex = request.anchorId === undefined ? -1 : matches.findIndex((thing) => thing.id === request.anchorId)
    const first = anchorIndex >= 0 ? Math.floor(anchorIndex / request.limit) * request.limit : Math.min(request.offset, matches.length)
    return { total: matches.length, offset: first, things: matches.slice(first, first + request.limit).map(summarizeThing) }
  })

  registerIpcHandler(IPC_READ_THING, (_event, request: ThingRequest) => {
    return findThing(request)
  })

  registerIpcHandler(IPC_PREVIEW_THING, async (_event, request: ThingPreviewRequest) => renderThingPreview(findThing(request), request))

  registerIpcHandler(IPC_EDITING_STATE, () => editingSession.state)

  registerIpcHandler(IPC_MUTATE_PROPERTY, (_event, request: ThingPropertyMutationRequest) => ({
    thing: editingSession.mutateProperty(request),
    editing: editingSession.state
  }))

  registerIpcHandler(IPC_MUTATE_COMPOSITION, (_event, request: ThingCompositionMutationRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before editing object compositions.')
    const thing = findThing(request)
    const previous = structuredClone(thing.frameGroups)
    const next = validatedObjectFrameGroups(request.frameGroups, sprReader.spriteCount)
    thing.frameGroups = next
    editingSession.recordAppliedChange(
      () => { thing.frameGroups = structuredClone(previous) },
      () => { thing.frameGroups = structuredClone(next) }
    )
    return { thing, editing: editingSession.state }
  })

  registerIpcHandler(IPC_UNDO, () => editingSession.undo())

  registerIpcHandler(IPC_REDO, () => editingSession.redo())

  registerIpcHandler(IPC_CREATE_THING, (_event, request: ThingCreateRequest) => {
    validateCategory(request?.category)
    return { thing: appendThing(request.category), editing: editingSession.state }
  })

  registerIpcHandler(IPC_DUPLICATE_THING, (_event, request: ThingRequest) => ({
    thing: appendThing(request.category, findThing(request)),
    editing: editingSession.state
  }))

  registerIpcHandler(IPC_REMOVE_THING, (_event, request: ThingRequest) => ({
    thing: removeThing(request),
    editing: editingSession.state
  }))

  registerIpcHandler(IPC_EXPORT_ASSETS, async (event) => exportAssets(BrowserWindow.fromWebContents(event.sender)!))

  registerIpcHandler(IPC_QUICK_SAVE_ASSETS, async (event) => {
    if (!quickSaveDirectory) throw new Error('Quick Save has no approved destination. Use Save As once first.')
    return exportAssets(BrowserWindow.fromWebContents(event.sender)!, quickSaveDirectory)
  })

  registerIpcHandler(IPC_READ_SPRITE, async (_event, request: SpriteRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before requesting sprites.')
    if (!request || typeof request.id !== 'number') throw new Error('A numeric sprite ID is required.')
    return spriteReplacements.get(request.id) ?? sprReader.readSprite(request.id)
  })

  registerIpcHandler(IPC_LIST_SPRITES, (_event, request: import('../shared/types').SpriteListRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before listing sprites.')
    if (typeof request?.hideEmpty !== 'boolean') throw new Error('Sprite hideEmpty must be boolean.')
    return sprReader.listSpriteIds(request.offset, request.limit, request.hideEmpty)
  })

  registerIpcHandler(IPC_IMPORT_SPRITE_PNG, async (event, request: SpriteRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before importing sprites.')
    if (!Number.isInteger(request?.id) || request.id < 1 || request.id > sprReader.spriteCount) throw new Error(`Invalid sprite ID ${request?.id}.`)
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { title: `Import sprite ${request.id}`, properties: ['openFile'], filters: [{ name: 'PNG image', extensions: ['png'] }] })
    if (choice.canceled) return null
    const png = PNG.sync.read(await readFile(choice.filePaths[0]!))
    if (png.width !== 32 || png.height !== 32) throw new Error(`Imported sprite must be 32×32 pixels; received ${png.width}×${png.height}.`)
    const previous = spriteReplacements.get(request.id)
    const sprite = { id: request.id, width: 32 as const, height: 32 as const, empty: !png.data.some((value, index) => index % 4 === 3 && value !== 0), pixels: new Uint8Array(png.data) }
    spriteReplacements.set(request.id, sprite)
    editingSession.recordAppliedChange(
      () => { if (previous) spriteReplacements.set(request.id, previous); else spriteReplacements.delete(request.id) },
      () => { spriteReplacements.set(request.id, sprite) }
    )
    return { sprite, editing: editingSession.state }
  })

  registerIpcHandler(IPC_EXPORT_SPRITE_PNG, async (event, request: SpriteRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before exporting sprites.')
    const sprite = spriteReplacements.get(request.id) ?? await sprReader.readSprite(request.id)
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, { title: `Export sprite ${request.id}`, defaultPath: `sprite-${request.id}.png`, filters: [{ name: 'PNG image', extensions: ['png'] }] })
    if (choice.canceled || !choice.filePath) return null
    if (await exists(choice.filePath)) throw new Error('Choose a new PNG path; existing files are not overwritten by sprite export.')
    const png = new PNG({ width: 32, height: 32 })
    png.data = Buffer.from(sprite.pixels)
    await writeFile(choice.filePath, PNG.sync.write(png), { flag: 'wx' })
    return choice.filePath
  })

  registerIpcHandler(IPC_SHIFT_SPRITE, async (_event, request: SpriteShiftRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before editing sprites.')
    if (!Number.isInteger(request?.id) || request.id < 1 || request.id > sprReader.spriteCount) throw new Error(`Invalid sprite ID ${request?.id}.`)
    const previous = spriteReplacements.get(request.id)
    const source = previous ?? await sprReader.readSprite(request.id)
    if (typeof request.wrap !== 'boolean') throw new Error('Sprite shift wrap must be a boolean.')
    const pixels = shiftSpritePixels(source.pixels, request.deltaX, request.deltaY, request.id, request.wrap)
    const sprite = { ...source, empty: !pixels.some((value, index) => index % 4 === 3 && value !== 0), pixels }
    spriteReplacements.set(request.id, sprite)
    editingSession.recordAppliedChange(
      () => { if (previous) spriteReplacements.set(request.id, previous); else spriteReplacements.delete(request.id) },
      () => { spriteReplacements.set(request.id, sprite) }
    )
    return { sprite, editing: editingSession.state }
  })

  registerIpcHandler(IPC_IMPORT_OBJECT_BUNDLE, async (event) => {
    if (!sprReader) throw new Error('Inspect an asset pair before importing an object bundle.')
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { title: 'Import ObjectBuilder object', properties: ['openFile'], filters: [{ name: 'ObjectBuilder object', extensions: ['obs-object.json'] }, { name: 'JSON', extensions: ['json'] }] })
    if (choice.canceled) return null
    const bundle = parseObjectBundle(JSON.parse(await readFile(choice.filePaths[0]!, 'utf8')), sprReader.spriteCount)
    const thing = appendThing(bundle.category, { category: bundle.category, id: 0, startOffset: null, endOffset: null, properties: bundle.properties, frameGroups: bundle.frameGroups })
    return { thing, editing: editingSession.state }
  })

  registerIpcHandler(IPC_EXPORT_OBJECT_BUNDLE, async (event, request: ThingRequest) => {
    const thing = findThing(request)
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, { title: `Export ${thing.category} ${thing.id}`, defaultPath: `${thing.category}-${thing.id}.obs-object.json`, filters: [{ name: 'ObjectBuilder object', extensions: ['obs-object.json'] }] })
    if (choice.canceled || !choice.filePath) return null
    if (await exists(choice.filePath)) throw new Error('Choose a new object bundle path; existing files are not overwritten.')
    await writeFile(choice.filePath, `${JSON.stringify(createObjectBundle(thing), null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
    return choice.filePath
  })

  registerIpcHandler(IPC_EXPORT_THING_SPRITE_SHEET, async (event, request: ThingRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before exporting sprite sheets.')
    const thing = findThing(request)
    const spriteIds = thing.frameGroups.flatMap((group) => group.spriteIds)
    if (spriteIds.length === 0) throw new Error(`${thing.category} ${thing.id} has no sprite references.`)
    const sprites = await Promise.all(spriteIds.map((id) => id === 0 ? Promise.resolve({ id: 0, width: 32 as const, height: 32 as const, empty: true, pixels: new Uint8Array(4096) }) : Promise.resolve(spriteReplacements.get(id) ?? sprReader!.readSprite(id))))
    const sheet = composeSpriteSheet(sprites)
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, { title: `Export ${thing.category} ${thing.id} sprite sheet`, defaultPath: `${thing.category}-${thing.id}-sprites.png`, filters: [{ name: 'PNG image', extensions: ['png'] }] })
    if (choice.canceled || !choice.filePath) return null
    if (await exists(choice.filePath)) throw new Error('Choose a new sprite-sheet path; existing files are not overwritten.')
    const png = new PNG({ width: sheet.width, height: sheet.height }); png.data = Buffer.from(sheet.pixels)
    await writeFile(choice.filePath, PNG.sync.write(png), { flag: 'wx' })
    return choice.filePath
  })

  registerIpcHandler(IPC_IMPORT_THING_SPRITE_SHEET, async (event, request: ThingRequest) => {
    if (!sprReader) throw new Error('Inspect an asset pair before importing sprite sheets.')
    const thing = findThing(request)
    const spriteIds = thing.frameGroups.flatMap((group) => group.spriteIds)
    if (spriteIds.length === 0) throw new Error(`${thing.category} ${thing.id} has no sprite references.`)
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { title: `Import ${thing.category} ${thing.id} sprite sheet`, properties: ['openFile'], filters: [{ name: 'PNG image', extensions: ['png'] }] })
    if (choice.canceled) return null
    const png = PNG.sync.read(await readFile(choice.filePaths[0]!))
    const cells = cutSpriteSheet(new Uint8Array(png.data), png.width, png.height, spriteIds.length)
    const replacements = new Map<number, import('../shared/types').DecodedSprite>()
    cells.forEach((pixels, index) => {
      const id = spriteIds[index]!
      const empty = !pixels.some((value, byte) => byte % 4 === 3 && value !== 0)
      if (id === 0) {
        if (!empty) throw new Error(`Sprite-sheet cell ${index + 1} targets empty sprite ID 0 and must remain transparent.`)
        return
      }
      const existing = replacements.get(id)
      if (existing && !Buffer.from(existing.pixels).equals(Buffer.from(pixels))) throw new Error(`Sprite ID ${id} appears more than once with different imported pixels.`)
      replacements.set(id, { id, width: 32, height: 32, empty, pixels })
    })
    if (replacements.size === 0) throw new Error(`${thing.category} ${thing.id} has no replaceable sprite IDs.`)
    const previous = new Map([...replacements.keys()].map((id) => [id, spriteReplacements.get(id)]))
    for (const [id, sprite] of replacements) spriteReplacements.set(id, sprite)
    editingSession.recordAppliedChange(
      () => { for (const [id, sprite] of previous) { if (sprite) spriteReplacements.set(id, sprite); else spriteReplacements.delete(id) } },
      () => { for (const [id, sprite] of replacements) spriteReplacements.set(id, sprite) }
    )
    return editingSession.state
  })

  registerIpcHandler(IPC_BULK_IMPORT_SPRITES, async (event) => {
    if (!sprReader) throw new Error('Inspect an asset pair before bulk sprite import.')
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { title: 'Bulk replace sprites from PNG files', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PNG images named sprite-ID.png', extensions: ['png'] }] })
    if (choice.canceled) return null
    const replacements = new Map<number, import('../shared/types').DecodedSprite>()
    for (const filePath of choice.filePaths) {
      const match = basename(filePath).match(/^(?:sprite-)?(\d+)\.png$/i)
      if (!match) throw new Error(`Bulk sprite filename must be sprite-ID.png or ID.png: ${basename(filePath)}.`)
      const id = Number(match[1])
      if (id < 1 || id > sprReader.spriteCount) throw new Error(`Sprite ID ${id} from ${basename(filePath)} is outside 1–${sprReader.spriteCount}.`)
      if (replacements.has(id)) throw new Error(`Bulk sprite import contains duplicate ID ${id}.`)
      const png = PNG.sync.read(await readFile(filePath))
      if (png.width !== 32 || png.height !== 32) throw new Error(`${basename(filePath)} must be 32×32; received ${png.width}×${png.height}.`)
      const pixels = new Uint8Array(png.data)
      replacements.set(id, { id, width: 32, height: 32, empty: !pixels.some((value, index) => index % 4 === 3 && value !== 0), pixels })
    }
    const previous = new Map([...replacements.keys()].map((id) => [id, spriteReplacements.get(id)]))
    for (const [id, sprite] of replacements) spriteReplacements.set(id, sprite)
    editingSession.recordAppliedChange(
      () => { for (const [id, sprite] of previous) { if (sprite) spriteReplacements.set(id, sprite); else spriteReplacements.delete(id) } },
      () => { for (const [id, sprite] of replacements) spriteReplacements.set(id, sprite) }
    )
    return { count: replacements.size, editing: editingSession.state }
  })

  registerIpcHandler(IPC_EXPORT_ALL_OBJECTS, async (event) => {
    const dat = requireParsedDat()
    const window = BrowserWindow.fromWebContents(event.sender)!
    const choice = await dialog.showOpenDialog(window, { title: 'Choose parent directory for all object bundles', properties: ['openDirectory', 'createDirectory'] })
    if (choice.canceled) return null
    const directoryPath = join(choice.filePaths[0]!, `objectbuilder-objects-${Date.now()}`)
    await mkdir(directoryPath)
    try {
      for (let index = 0; index < dat.things.length; index++) {
        const thing = dat.things[index]!
        await writeFile(join(directoryPath, `${thing.category}-${thing.id}.obs-object.json`), `${JSON.stringify(createObjectBundle(thing))}\n`, { flag: 'wx' })
        if (index % 250 === 0 || index + 1 === dat.things.length) event.sender.send(IPC_BULK_PROGRESS, { operation: 'objects', completed: index + 1, total: dat.things.length })
      }
    } catch (reason) { throw new Error(`Object export failed; partial output remains at ${directoryPath}. ${reason instanceof Error ? reason.message : String(reason)}`) }
    return directoryPath
  })

  registerIpcHandler(IPC_EXPORT_ALL_SPRITES, async (event) => {
    if (!sprReader) throw new Error('Inspect an asset pair before exporting sprites.')
    const window = BrowserWindow.fromWebContents(event.sender)!
    const confirmation = await dialog.showMessageBox(window, { type: 'warning', title: 'Export every sprite?', message: `This will create ${sprReader.spriteCount.toLocaleString()} PNG files and can take substantial time and disk space.`, buttons: ['Cancel', 'Export all sprites'], defaultId: 0, cancelId: 0, noLink: true })
    if (confirmation.response !== 1) return null
    const choice = await dialog.showOpenDialog(window, { title: 'Choose parent directory for all sprite PNGs', properties: ['openDirectory', 'createDirectory'] })
    if (choice.canceled) return null
    const directoryPath = join(choice.filePaths[0]!, `objectbuilder-sprites-${Date.now()}`)
    await mkdir(directoryPath)
    try {
      for (let id = 1; id <= sprReader.spriteCount; id++) {
        const sprite = spriteReplacements.get(id) ?? await sprReader.readSprite(id)
        const png = new PNG({ width: 32, height: 32 }); png.data = Buffer.from(sprite.pixels)
        await writeFile(join(directoryPath, `sprite-${id}.png`), PNG.sync.write(png), { flag: 'wx' })
        if (id % 250 === 0 || id === sprReader.spriteCount) event.sender.send(IPC_BULK_PROGRESS, { operation: 'sprites', completed: id, total: sprReader.spriteCount })
      }
    } catch (reason) { throw new Error(`Sprite export failed; partial output remains at ${directoryPath}. ${reason instanceof Error ? reason.message : String(reason)}`) }
    return directoryPath
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void closeSprReader()
})
