import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  Boxes,
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CircleAlert,
  Copy,
  FileArchive,
  FileDown,
  FileUp,
  FolderOpen,
  Grid3X3,
  Layers3,
  List,
  LoaderCircle,
  Redo2,
  PackageCheck,
  Pause,
  Play,
  Plus,
  ScanSearch,
  Save,
  Trash2,
  Undo2,
  WandSparkles
} from 'lucide-react'
import type { AssetFormatOptions, AssetInspection, BulkProgress, DatCategory, DatParseProgress, DecodedSprite, DecodedThingPreview, EditingState, OutfitColors, ParsedThing, ThingSummary } from '../../shared/types'
import { DAT_PROPERTY_DEFINITIONS, defaultDatPropertyValue } from '../../shared/datProperties'
import { visibleSpriteRows } from './virtualization'

const DEFAULT_OPTIONS: AssetFormatOptions = {
  extendedSpriteIds: true,
  extendedDatCounts: true,
  transparency: true,
  improvedAnimations: false,
  frameGroups: false
}

const CATEGORY_KEYS: Record<string, DatCategory> = { Items: 'item', Outfits: 'outfit', Effects: 'effect', Missiles: 'missile' }
const OBJECT_PAGE_SIZE = 100
const EMPTY_PREVIEW_SELECTION = { group: 0, layer: 0, patternX: 0, patternY: 0, patternZ: 0, frame: 0 }
const DEFAULT_OUTFIT_COLORS: OutfitColors = { head: 0xf0c541, body: 0xd9534f, legs: 0x55a868, feet: 0x4c78a8 }

function initialPreviewSelection(thing: ParsedThing): typeof EMPTY_PREVIEW_SELECTION {
  const group = thing.frameGroups[0]
  if (thing.category === 'outfit' && (group?.patternX ?? 0) >= 3) return { ...EMPTY_PREVIEW_SELECTION, patternX: 2 }
  if (thing.category === 'missile' && (group?.patternX ?? 0) >= 2 && (group?.patternY ?? 0) >= 3) return { ...EMPTY_PREVIEW_SELECTION, patternX: 1, patternY: 2 }
  return { ...EMPTY_PREVIEW_SELECTION }
}

function hex(value: number | undefined): string {
  return value === undefined ? '—' : `0x${value.toString(16).toUpperCase().padStart(8, '0')}`
}

function formatBytes(value: number | undefined): string {
  if (value === undefined) return '—'
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`
  return `${(value / 1024 ** 2).toFixed(2)} MB`
}

function formatNumber(value: number | undefined): string {
  return value === undefined ? '—' : new Intl.NumberFormat('en-US').format(value)
}

function compactDirectoryPath(path: string): string {
  if (path === '/' || /^[A-Za-z]:[\\/]$/.test(path)) return path
  const folder = path.split(/[\\/]/).filter(Boolean).at(-1)!
  return `…${path.includes('\\') ? '\\' : '/'}${folder}`
}

type FormatToggleKey = Exclude<keyof AssetFormatOptions, 'profile'>

function clientFormatLabel(options: AssetFormatOptions): string {
  if (options.profile === 'tibia-854') return 'Tibia 8.54'
  if (options.extendedSpriteIds && options.extendedDatCounts) return 'Extended Open Tibia / OTCv8'
  if (!options.extendedSpriteIds && !options.extendedDatCounts) return 'Classic Open Tibia'
  return 'Custom Open Tibia'
}

function Toggle({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <button
        type="button"
        className={`toggle ${checked ? 'is-on' : ''}`}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </label>
  )
}

function SpritePixels({ sprite, className, style }: { sprite: DecodedSprite | null; className: string; style?: CSSProperties }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, 32, 32)
    if (sprite) {
      context.putImageData(new ImageData(new Uint8ClampedArray(sprite.pixels), sprite.width, sprite.height), 0, 0)
    }
  }, [sprite])

  return <canvas ref={canvasRef} className={className} style={style} width={32} height={32} aria-label={sprite ? `Sprite ${sprite.id}` : 'No decoded sprite'} />
}

function ThingPreviewPixels({ preview, zoom, fitSize }: { preview: DecodedThingPreview; zoom: number; fitSize?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    canvasRef.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(preview.pixels), preview.width, preview.height), 0, 0)
  }, [preview])
  const scale = fitSize === undefined ? zoom : fitSize / Math.max(preview.width, preview.height)
  return <canvas ref={canvasRef} className={fitSize === undefined ? 'composed-preview' : 'object-card-canvas'} width={preview.width} height={preview.height} style={{ width: preview.width * scale, height: preview.height * scale }} aria-label={`${preview.category} ${preview.id} composed preview`} />
}

function FrameThumbnail({ thing, group, layer, patternX, patternY, patternZ, frame, outfitColors, selected, onSelect }: { thing: ParsedThing; group: number; layer: number; patternX: number; patternY: number; patternZ: number; frame: number; outfitColors: OutfitColors; selected: boolean; onSelect: (frame: number) => void }) {
  const [preview, setPreview] = useState<DecodedThingPreview | null>(null)
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    let ignore = false
    setPreview(null); setLoadError('')
    void window.objectBuilder.readThingPreview({ category: thing.category, id: thing.id, group, layer, patternX, patternY, patternZ, frame, outfitColors: thing.category === 'outfit' ? outfitColors : undefined })
      .then((value) => { if (!ignore) setPreview(value) })
      .catch((reason) => { if (!ignore) setLoadError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { ignore = true }
  }, [thing.category, thing.id, group, layer, patternX, patternY, patternZ, frame, outfitColors])
  return <button className={`film-frame ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(frame)} title={loadError || `Frame ${frame + 1}`}><span>{preview ? <ThingPreviewPixels preview={preview} zoom={1} /> : loadError ? '!' : '…'}</span><small>{frame + 1}</small></button>
}

function SpriteThumbnail({ id, selected, onSelect }: { id: number; selected: boolean; onSelect: (id: number) => void }) {
  const [sprite, setSprite] = useState<DecodedSprite | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let ignore = false
    setSprite(null)
    setLoadError('')

    async function load(): Promise<void> {
      try {
        const decoded = await window.objectBuilder.readSprite({ id })
        if (!ignore) setSprite(decoded)
      } catch (reason) {
        if (!ignore) setLoadError(reason instanceof Error ? reason.message : String(reason))
      }
    }

    void load()
    return () => { ignore = true }
  }, [id])

  return (
    <button className={`sprite-thumbnail ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(id)} title={loadError || `Sprite ${id}`}>
      <span className="sprite-thumb-image">
        <SpritePixels sprite={sprite} className="thumbnail-canvas" />
        {!sprite && !loadError && <i className="thumbnail-loading" />}
        {sprite?.empty && <small>∅</small>}
        {loadError && <small className="thumbnail-error">!</small>}
      </span>
      <strong>{id}</strong>
    </button>
  )
}

function ObjectCard({ thing, selected, compact, onSelect }: { thing: ThingSummary; selected: boolean; compact: boolean; onSelect: (thing: ThingSummary) => void }) {
  const [sprite, setSprite] = useState<DecodedSprite | null>(null)
  const [preview, setPreview] = useState<DecodedThingPreview | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let ignore = false
    setSprite(null)
    setPreview(null)
    setLoadError('')
    if (thing.primarySpriteId === null) return () => { ignore = true }
    const directional = thing.category === 'outfit' || thing.category === 'missile'
    const request = directional
      ? window.objectBuilder.readThingPreview({ category: thing.category, id: thing.id, ...EMPTY_PREVIEW_SELECTION, patternX: thing.previewPatternX, patternY: thing.previewPatternY, outfitColors: thing.category === 'outfit' ? DEFAULT_OUTFIT_COLORS : undefined })
      : window.objectBuilder.readSprite({ id: thing.primarySpriteId })
    void request.then((decoded) => {
      if (ignore) return
      if (directional) setPreview(decoded as DecodedThingPreview)
      else setSprite(decoded as DecodedSprite)
    }).catch((reason) => { if (!ignore) setLoadError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { ignore = true }
  }, [thing.category, thing.id, thing.primarySpriteId, thing.previewPatternX, thing.previewPatternY])

  return (
    <button className={`object-card ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(thing)} title={loadError || `${thing.category} ${thing.id} · ${thing.spriteCount} sprites`}>
      {preview ? <ThingPreviewPixels preview={preview} zoom={1} fitSize={compact ? 38 : 46} /> : <SpritePixels sprite={sprite} className="object-card-canvas" style={{ width: compact ? 38 : 46, height: compact ? 38 : 46 }} />}
      {loadError && <span className="object-card-error">!</span>}
      <small>{thing.id}</small>
    </button>
  )
}

function ScalarPropertyEditor({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return <input className="property-number" type="number" min={0} max={65535} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => { const next = Number(draft); if (Number.isInteger(next) && next !== value) onCommit(next) }} />
}

function JsonPropertyEditor({ value, onCommit }: { value: unknown; onCommit: (value: unknown) => void }) {
  const serialized = JSON.stringify(value)
  const [draft, setDraft] = useState(serialized)
  const [validationError, setValidationError] = useState('')
  useEffect(() => { setDraft(serialized); setValidationError('') }, [serialized])
  function commit(): void {
    if (draft === serialized) return
    try {
      onCommit(JSON.parse(draft))
      setValidationError('')
    } catch (reason) {
      setValidationError(reason instanceof Error ? reason.message : String(reason))
    }
  }
  return <span className="property-json-editor"><textarea className={`property-json ${validationError ? 'is-invalid' : ''}`} value={draft} onChange={(event) => { setDraft(event.target.value); setValidationError('') }} onBlur={commit} aria-invalid={Boolean(validationError)} />{validationError && <small>{validationError}</small>}</span>
}

function SpriteBrowser({ count, selectedId, onSelect }: { count: number; selectedId: number; onSelect: (id: number) => void }) {
  const [mode, setMode] = useState<'list' | 'grid'>('list')
  const [hideEmpty, setHideEmpty] = useState(false)
  const [filteredTotal, setFilteredTotal] = useState(count)
  const [visibleIds, setVisibleIds] = useState<number[]>([])
  const [visibleOffset, setVisibleOffset] = useState(0)
  const [listError, setListError] = useState('')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(400)
  const [jumpValue, setJumpValue] = useState(String(selectedId))
  const viewportRef = useRef<HTMLDivElement>(null)
  const columns = mode === 'grid' ? 3 : 1
  const rowHeight = mode === 'grid' ? 76 : 46
  const { firstRow, lastRow, rowCount } = visibleSpriteRows(filteredTotal, columns, rowHeight, scrollTop, viewportHeight, 2)

  useEffect(() => setFilteredTotal(count), [count])

  useEffect(() => {
    let ignore = false
    const offset = firstRow * columns
    const limit = Math.max(1, (lastRow - firstRow) * columns)
    void window.objectBuilder.listSpriteIds({ offset, limit, hideEmpty }).then((response) => {
      if (ignore) return
      setListError(''); setFilteredTotal(response.total); setVisibleOffset(offset); setVisibleIds(response.ids)
    }).catch((reason) => { if (!ignore) { setListError(reason instanceof Error ? reason.message : String(reason)); setVisibleIds([]); setVisibleOffset(offset) } })
    return () => { ignore = true }
  }, [firstRow, lastRow, columns, hideEmpty])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const observer = new ResizeObserver(() => setViewportHeight(viewport.clientHeight))
    observer.observe(viewport)
    setViewportHeight(viewport.clientHeight)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    setJumpValue(String(selectedId))
    const viewport = viewportRef.current
    if (!viewport) return
    if (hideEmpty) return
    const selectedRow = Math.floor((selectedId - 1) / columns)
    const selectedTop = selectedRow * rowHeight
    const selectedBottom = selectedTop + rowHeight
    if (selectedTop < viewport.scrollTop || selectedBottom > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTop = selectedTop
      setScrollTop(selectedTop)
    }
  }, [selectedId, columns, rowHeight, hideEmpty])

  const rows = []
  for (let row = firstRow; row < lastRow; row++) {
    const thumbnails = []
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column
      const id = visibleIds[index - visibleOffset]
      if (id !== undefined) thumbnails.push(<SpriteThumbnail key={id} id={id} selected={id === selectedId} onSelect={onSelect} />)
    }
    rows.push(
      <div key={row} className={`sprite-virtual-row is-${mode}`} style={{ transform: `translateY(${row * rowHeight}px)` }}>
        {thumbnails}
      </div>
    )
  }

  return (
    <aside className="sprite-browser panel">
      <div className="panel-heading compact">
        <div><p className="section-index">04</p><h2>Sprites</h2></div>
        <div className="view-switch" aria-label="Sprite browser view">
          <button className={mode === 'list' ? 'is-active' : ''} onClick={() => setMode('list')} title="List view"><List size={15} /></button>
          <button className={mode === 'grid' ? 'is-active' : ''} onClick={() => setMode('grid')} title="Grid view"><Grid3X3 size={15} /></button>
        </div>
      </div>
      <div className="sprite-browser-meta"><span title={listError}>{listError ? 'FILTER ERROR' : `${formatNumber(filteredTotal)} shown`}</span><button className={hideEmpty ? 'is-active' : ''} onClick={() => { setHideEmpty((value) => !value); setScrollTop(0); if (viewportRef.current) viewportRef.current.scrollTop = 0 }}>{hideEmpty ? 'Empty hidden' : 'Hide empty'}</button></div>
      <div ref={viewportRef} className="sprite-viewport" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
        <div className="sprite-virtual-space" style={{ height: rowCount * rowHeight }}>{rows}</div>
      </div>
      <form className="sprite-jump" onSubmit={(event) => { event.preventDefault(); onSelect(Number(jumpValue)) }}>
        <label htmlFor="sprite-id">Sprite ID</label>
        <input id="sprite-id" type="number" min={1} max={count} required value={jumpValue} onChange={(event) => setJumpValue(event.target.value)} />
        <button type="submit">Go</button>
      </form>
    </aside>
  )
}

function App() {
  const [directoryPath, setDirectoryPath] = useState('')
  const [options, setOptions] = useState(DEFAULT_OPTIONS)
  const [inspection, setInspection] = useState<AssetInspection | null>(null)
  const [pendingInspection, setPendingInspection] = useState<AssetInspection | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [isPreflighting, setIsPreflighting] = useState(false)
  const [preflightError, setPreflightError] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [parseProgress, setParseProgress] = useState<DatParseProgress | null>(null)
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null)
  const [activeCategory, setActiveCategory] = useState('Items')
  const [things, setThings] = useState<ThingSummary[]>([])
  const [thingOffset, setThingOffset] = useState(0)
  const [thingTotal, setThingTotal] = useState(0)
  const [objectQuery, setObjectQuery] = useState('')
  const [hideEmptyObjects, setHideEmptyObjects] = useState(false)
  const [objectView, setObjectView] = useState<'list' | 'grid'>('grid')
  const [pageDraft, setPageDraft] = useState('1')
  const [selectedThing, setSelectedThing] = useState<ParsedThing | null>(null)
  const [thingPreview, setThingPreview] = useState<DecodedThingPreview | null>(null)
  const [previewSelection, setPreviewSelection] = useState(EMPTY_PREVIEW_SELECTION)
  const [activeEditorTab, setActiveEditorTab] = useState<'texture' | 'properties' | 'attributes'>('texture')
  const [outfitColors, setOutfitColors] = useState(DEFAULT_OUTFIT_COLORS)
  const [editing, setEditing] = useState<EditingState>({ dirty: false, canUndo: false, canRedo: false, revision: 0 })
  const [propertyToAdd, setPropertyToAdd] = useState('')
  const [logs, setLogs] = useState<string[]>(['Ready. Select a DAT/SPR directory to begin.'])
  const [sprite, setSprite] = useState<DecodedSprite | null>(null)
  const objectGridRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(4)
  const [showGrid, setShowGrid] = useState(false)
  const [editPixels, setEditPixels] = useState(false)
  const [wrapPixels, setWrapPixels] = useState(false)
  const [showFilmRoll, setShowFilmRoll] = useState(false)
  const [animationPlaying, setAnimationPlaying] = useState(false)
  const [animationSpeed, setAnimationSpeed] = useState(1)
  const spriteId = thingPreview?.spriteIds.find((id) => id > 0) ?? sprite?.id ?? 1
  const objectPage = Math.floor(thingOffset / OBJECT_PAGE_SIZE) + 1
  const objectPageCount = Math.max(1, Math.ceil(thingTotal / OBJECT_PAGE_SIZE))

  const counts = useMemo(
    () => [
      ['Items', inspection?.dat.items],
      ['Outfits', inspection?.dat.outfits],
      ['Effects', inspection?.dat.effects],
      ['Missiles', inspection?.dat.missiles]
    ] as const,
    [inspection]
  )

  useEffect(() => window.objectBuilder.onDatProgress(setParseProgress), [])
  useEffect(() => window.objectBuilder.onBulkProgress(setBulkProgress), [])
  useEffect(() => setPageDraft(String(objectPage)), [objectPage])
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => objectGridRef.current?.querySelector('.object-card.is-selected')?.scrollIntoView({ block: 'nearest' }))
    return () => window.cancelAnimationFrame(frame)
  }, [things, selectedThing?.id, selectedThing?.category])

  useEffect(() => {
    if (!animationPlaying || !selectedThing) return
    const group = selectedThing.frameGroups[previewSelection.group]
    if (!group || group.frames < 2) return
    const duration = group.animation?.durations[previewSelection.frame]
    const delay = Math.min(60_000, Math.max(16, ((duration ? (duration.minimum + duration.maximum) / 2 : 500) / animationSpeed)))
    let canceled = false
    const timer = window.setTimeout(() => {
      const next = { ...previewSelection, frame: (previewSelection.frame + 1) % group.frames }
      void window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...next, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined })
        .then((preview) => { if (!canceled) { setThingPreview(preview); setPreviewSelection(next) } })
        .catch((reason) => { if (!canceled) { setAnimationPlaying(false); setError(reason instanceof Error ? reason.message : String(reason)) } })
    }, delay)
    return () => { canceled = true; window.clearTimeout(timer) }
  }, [animationPlaying, animationSpeed, selectedThing, previewSelection, outfitColors])

  function setOption(key: FormatToggleKey, value: boolean): void {
    if (editing.dirty) {
      setError('Undo the current edits or reload and discard them before changing format options.')
      return
    }
    setOptions((current) => ({ ...current, [key]: value }))
    setInspection(null)
    setSprite(null)
    setThings([])
    setThingOffset(0)
      setThingTotal(0)
      setObjectQuery('')
    setSelectedThing(null)
    setThingPreview(null)
    setPreviewSelection(EMPTY_PREVIEW_SELECTION)
  }

  async function preflightFolder(path: string, nextOptions: AssetFormatOptions): Promise<void> {
    setIsPreflighting(true)
    setPreflightError('')
    setPendingInspection(null)
    try {
      setPendingInspection(await window.objectBuilder.preflightAssets({ directoryPath: path, options: nextOptions }))
    } catch (reason) {
      setPreflightError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setIsPreflighting(false)
    }
  }

  async function chooseFolder(): Promise<void> {
    setError('')
    try {
      const selectedPath = await window.objectBuilder.chooseAssetsFolder()
      if (selectedPath) {
        setDirectoryPath(selectedPath)
        setInspection(null)
        setSprite(null)
        setThings([])
        setThingOffset(0)
        setThingTotal(0)
        setObjectQuery('')
        setSelectedThing(null)
        setThingPreview(null)
        setPreviewSelection(EMPTY_PREVIEW_SELECTION)
        setReviewOpen(true)
        await preflightFolder(selectedPath, options)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  function changePreflightOption(key: FormatToggleKey, value: boolean): void {
    const nextOptions = { ...options, [key]: value }
    setOptions(nextOptions)
    if (directoryPath) void preflightFolder(directoryPath, nextOptions)
  }

  function cancelPreflight(): void {
    setReviewOpen(false)
    setPendingInspection(null)
    setPreflightError('')
    if (!inspection) setDirectoryPath('')
  }

  async function inspect(): Promise<void> {
    if (!directoryPath) {
      setError('Choose a client folder containing one DAT and one SPR file.')
      return
    }

    setIsLoading(true)
    setParseProgress(null)
    setError('')
    setPreflightError('')
    try {
      const nextInspection = await window.objectBuilder.inspectAssets({ directoryPath, options })
      setOptions(nextInspection.options)
      setObjectQuery('')
      setInspection(nextInspection)
      setPendingInspection(null)
      setReviewOpen(false)
      setEditing(await window.objectBuilder.getEditingState())
      setLogs((current) => [...current, `DAT parsed: ${formatNumber((nextInspection.dat.items - 99) + nextInspection.dat.outfits + nextInspection.dat.effects + nextInspection.dat.missiles)} objects.`, `SPR indexed: ${formatNumber(nextInspection.spr.sprites)} sprites.`])
      try {
        const list = await window.objectBuilder.listThings({ category: CATEGORY_KEYS[activeCategory]!, offset: 0, limit: OBJECT_PAGE_SIZE, hideEmpty: hideEmptyObjects })
        setThings(list.things)
        setThingOffset(list.offset)
        setThingTotal(list.total)
        if (list.things[0]) await selectThing(list.things[0], nextInspection)
      } catch (reason) {
        setSprite(null)
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      if (!editing.dirty) {
        setInspection(null)
        setSprite(null)
        setThings([])
        setThingOffset(0)
        setThingTotal(0)
        setSelectedThing(null)
        setThingPreview(null)
        setPreviewSelection(EMPTY_PREVIEW_SELECTION)
      }
      setError(message)
      setPreflightError(message)
      setLogs((current) => [...current, `ERROR: ${message}`])
    } finally {
      setIsLoading(false)
      setParseProgress(null)
    }
  }

  async function changeCategory(label: string): Promise<void> {
    setActiveCategory(label)
    if (!inspection) return
    setError('')
    try {
      const list = await window.objectBuilder.listThings({ category: CATEGORY_KEYS[label]!, offset: 0, limit: OBJECT_PAGE_SIZE, query: objectQuery, hideEmpty: hideEmptyObjects })
      setThings(list.things)
      setThingOffset(list.offset)
      setThingTotal(list.total)
      if (list.things[0]) await selectThing(list.things[0])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function changeObjectPage(offset: number): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      const list = await window.objectBuilder.listThings({ category: CATEGORY_KEYS[activeCategory]!, offset, limit: OBJECT_PAGE_SIZE, query: objectQuery, hideEmpty: hideEmptyObjects })
      setThings(list.things)
      setThingOffset(list.offset)
      setThingTotal(list.total)
      if (list.things[0]) await selectThing(list.things[0])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  function goToObjectPage(page: number): void {
    const normalized = Math.min(objectPageCount, Math.max(1, Math.trunc(page)))
    setPageDraft(String(normalized))
    void changeObjectPage((normalized - 1) * OBJECT_PAGE_SIZE)
  }

  async function searchObjects(hideEmpty = hideEmptyObjects): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      const category = CATEGORY_KEYS[activeCategory]!
      const anchorId = selectedThing?.category === category ? selectedThing.id : undefined
      const list = await window.objectBuilder.listThings({ category, offset: thingOffset, limit: OBJECT_PAGE_SIZE, query: objectQuery, hideEmpty, anchorId })
      setThings(list.things)
      setThingOffset(list.offset)
      setThingTotal(list.total)
      if (anchorId !== undefined && list.things.some((thing) => thing.id === anchorId)) return
      if (list.things[0]) await selectThing(list.things[0])
      else { setSelectedThing(null); setThingPreview(null) }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function selectThing(summary: ThingSummary, availableInspection: AssetInspection | null = inspection): Promise<void> {
    if (!availableInspection) return
    const request = { category: summary.category, id: summary.id }
    const [thing, primarySprite] = await Promise.all([
      window.objectBuilder.readThing(request),
      summary.primarySpriteId === null ? Promise.resolve(null) : window.objectBuilder.readSprite({ id: summary.primarySpriteId })
    ])
    const nextSelection = initialPreviewSelection(thing)
    const preview = await window.objectBuilder.readThingPreview({ ...request, ...nextSelection, outfitColors: summary.category === 'outfit' ? outfitColors : undefined })
    setSelectedThing(thing)
    setThingPreview(preview)
    setPreviewSelection(nextSelection)
      setAnimationPlaying((thing.frameGroups[0]?.frames ?? 1) > 1)
    setSprite(primarySprite)
    setLogs((current) => [...current.slice(-49), `Selected ${summary.category} ${summary.id}: ${summary.spriteCount} sprite references, ${summary.propertyCount} properties.`])
  }

  async function changePreviewSelection(key: keyof typeof EMPTY_PREVIEW_SELECTION, value: number): Promise<void> {
    if (!selectedThing) return
    const next = { ...previewSelection, [key]: value }
    if (key === 'group') {
      const group = selectedThing.frameGroups[value]
      Object.assign(next, { layer: 0, patternX: selectedThing.category === 'outfit' && (group?.patternX ?? 0) >= 3 ? 2 : selectedThing.category === 'missile' && (group?.patternX ?? 0) >= 2 ? 1 : 0, patternY: selectedThing.category === 'missile' && (group?.patternY ?? 0) >= 3 ? 2 : 0, patternZ: 0, frame: 0 })
      setAnimationPlaying((selectedThing.frameGroups[value]?.frames ?? 1) > 1)
    }
    setPreviewSelection(next)
    try {
      setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...next, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function changeDirection(patternX: number, patternY: number): Promise<void> {
    if (!selectedThing) return
    const next = { ...previewSelection, patternX, patternY }
    setPreviewSelection(next)
    setError('')
    try {
      setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...next, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function changeOutfitColor(key: keyof OutfitColors, value: string): Promise<void> {
    if (!selectedThing || selectedThing.category !== 'outfit') return
    const nextColors = { ...outfitColors, [key]: Number.parseInt(value.slice(1), 16) }
    setOutfitColors(nextColors)
    try {
      setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...previewSelection, outfitColors: nextColors }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function selectThingFromGrid(summary: ThingSummary): Promise<void> {
    setError('')
    try {
      await selectThing(summary)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(message)
      setLogs((current) => [...current.slice(-49), `ERROR: ${message}`])
    }
  }

  async function selectSprite(id: number): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      setSprite(await window.objectBuilder.readSprite({ id }))
      setThingPreview(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function mutateProperty(propertyIndex: number | undefined, value?: unknown, remove?: true, addFlag?: number): Promise<void> {
    if (!selectedThing) return
    setError('')
    try {
      const response = await window.objectBuilder.mutateThingProperty({ category: selectedThing.category, id: selectedThing.id, propertyIndex, value, remove, addFlag })
      setSelectedThing(response.thing)
      setEditing(response.editing)
      setThings((current) => current.map((thing) => thing.category === response.thing.category && thing.id === response.thing.id ? { ...thing, propertyCount: response.thing.properties.length } : thing))
      setLogs((current) => [...current.slice(-49), `Modified ${response.thing.category} ${response.thing.id}; revision ${response.editing.revision}.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }


  async function addProperty(): Promise<void> {
    if (!propertyToAdd) return
    const definition = DAT_PROPERTY_DEFINITIONS.find((candidate) => candidate.flag === Number(propertyToAdd))!
    await mutateProperty(undefined, defaultDatPropertyValue(definition.kind), undefined, definition.flag)
    setPropertyToAdd('')
  }

  async function mutateFrameGroup(index: number, value: unknown): Promise<void> {
    if (!selectedThing) return
    setError('')
    try {
      const frameGroups = structuredClone(selectedThing.frameGroups)
      frameGroups[index] = value as typeof frameGroups[number]
      const response = await window.objectBuilder.mutateThingComposition({ category: selectedThing.category, id: selectedThing.id, frameGroups })
      setSelectedThing(response.thing); setEditing(response.editing); setPreviewSelection(EMPTY_PREVIEW_SELECTION)
      setThingPreview(await window.objectBuilder.readThingPreview({ category: response.thing.category, id: response.thing.id, ...EMPTY_PREVIEW_SELECTION, outfitColors: response.thing.category === 'outfit' ? outfitColors : undefined }))
      setLogs((current) => [...current.slice(-49), `Updated frame group ${index + 1} for ${response.thing.category} ${response.thing.id}.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function moveHistory(direction: 'undo' | 'redo'): Promise<void> {
    setError('')
    try {
      const nextEditing = await window.objectBuilder[direction]()
      setEditing(nextEditing)
      await reloadObjectPage(selectedThing?.id)
      setLogs((current) => [...current.slice(-49), `${direction === 'undo' ? 'Undo' : 'Redo'} applied; revision ${nextEditing.revision}.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function reloadObjectPage(preferredId?: number): Promise<void> {
    const category = CATEGORY_KEYS[activeCategory]!
    const probe = await window.objectBuilder.listThings({ category, offset: thingOffset, limit: OBJECT_PAGE_SIZE })
    const offset = probe.total === 0 ? 0 : Math.min(thingOffset, Math.floor((probe.total - 1) / OBJECT_PAGE_SIZE) * OBJECT_PAGE_SIZE)
    const list = offset === thingOffset ? probe : await window.objectBuilder.listThings({ category, offset, limit: OBJECT_PAGE_SIZE })
    setThings(list.things)
    setThingOffset(list.offset)
    setThingTotal(list.total)
    const selected = list.things.find((thing) => thing.id === preferredId) ?? list.things[0]
    if (selected) await selectThing(selected)
    else { setSelectedThing(null); setThingPreview(null); setSprite(null) }
  }

  async function operateThing(operation: 'create' | 'duplicate' | 'remove'): Promise<void> {
    const category = CATEGORY_KEYS[activeCategory]!
    if (operation !== 'create' && !selectedThing) return
    setError('')
    setObjectQuery('')
    setHideEmptyObjects(false)
    try {
      const response = operation === 'create'
        ? await window.objectBuilder.createThing({ category })
        : operation === 'duplicate'
          ? await window.objectBuilder.duplicateThing({ category: selectedThing!.category, id: selectedThing!.id })
          : await window.objectBuilder.removeThing({ category: selectedThing!.category, id: selectedThing!.id })
      setEditing(response.editing)
      setInspection((current) => {
        if (!current) return current
        const key = category === 'item' ? 'items' : category === 'outfit' ? 'outfits' : category === 'effect' ? 'effects' : 'missiles'
        const delta = operation === 'remove' ? -1 : 1
        return { ...current, dat: { ...current.dat, [key]: current.dat[key] + delta } }
      })
      const targetId = response.thing?.id
      if (operation === 'remove') await reloadObjectPage(targetId)
      else {
        const newOffset = Math.floor((response.thing!.id - (category === 'item' ? 100 : 1)) / OBJECT_PAGE_SIZE) * OBJECT_PAGE_SIZE
        const list = await window.objectBuilder.listThings({ category, offset: newOffset, limit: OBJECT_PAGE_SIZE })
        setThings(list.things); setThingOffset(list.offset); setThingTotal(list.total)
        const summary = list.things.find((thing) => thing.id === targetId)!
        await selectThing(summary)
      }
      setLogs((current) => [...current.slice(-49), `${operation} ${category} completed.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function importObjectBundle(): Promise<void> {
    setError('')
    setHideEmptyObjects(false)
    try {
      const response = await window.objectBuilder.importObjectBundle()
      if (!response?.thing) return
      const thing = response.thing
      const label = Object.entries(CATEGORY_KEYS).find(([, category]) => category === thing.category)![0]
      const firstId = thing.category === 'item' ? 100 : 1
      const offset = Math.floor((thing.id - firstId) / OBJECT_PAGE_SIZE) * OBJECT_PAGE_SIZE
      const list = await window.objectBuilder.listThings({ category: thing.category, offset, limit: OBJECT_PAGE_SIZE })
      setActiveCategory(label); setObjectQuery(''); setThings(list.things); setThingOffset(list.offset); setThingTotal(list.total); setEditing(response.editing)
      const summary = list.things.find((candidate) => candidate.id === thing.id)!
      await selectThing(summary)
      setLogs((current) => [...current.slice(-49), `Imported ${thing.category} ${thing.id} from object bundle.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function exportObjectBundle(): Promise<void> {
    if (!selectedThing) return
    setError('')
    try {
      const filePath = await window.objectBuilder.exportObjectBundle({ category: selectedThing.category, id: selectedThing.id })
      if (filePath) setLogs((current) => [...current.slice(-49), `Object bundle exported: ${filePath}`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function exportAssets(quick = false): Promise<void> {
    setError('')
    setIsLoading(true)
    try {
      const result = quick ? await window.objectBuilder.quickSaveAssets() : await window.objectBuilder.exportAssets()
      if (result) {
        setEditing(result.editing)
        setLogs((current) => [...current.slice(-49), `Export verified: ${result.directoryPath}`])
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally { setIsLoading(false) }
  }

  async function importSprite(): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      const result = await window.objectBuilder.importSpritePng({ id: spriteId })
      if (!result) return
      setSprite(result.sprite)
      setEditing(result.editing)
      if (selectedThing) {
        setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...previewSelection, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
      }
      setLogs((current) => [...current.slice(-49), `Sprite ${spriteId} replaced from PNG.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function exportSprite(): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      const filePath = await window.objectBuilder.exportSpritePng({ id: spriteId })
      if (filePath) setLogs((current) => [...current.slice(-49), `Sprite ${spriteId} exported: ${filePath}`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function shiftSprite(deltaX: number, deltaY: number): Promise<void> {
    if (!inspection) return
    setError('')
    try {
      const result = await window.objectBuilder.shiftSprite({ id: spriteId, deltaX, deltaY, wrap: wrapPixels })
      setSprite(result.sprite); setEditing(result.editing)
      if (selectedThing) setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...previewSelection, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
      setLogs((current) => [...current.slice(-49), `Shifted sprite ${spriteId} by (${deltaX}, ${deltaY}).`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function importThingSpriteSheet(): Promise<void> {
    if (!selectedThing) return
    setError('')
    try {
      const nextEditing = await window.objectBuilder.importThingSpriteSheet({ category: selectedThing.category, id: selectedThing.id })
      if (!nextEditing) return
      setEditing(nextEditing)
      setSprite(await window.objectBuilder.readSprite({ id: spriteId }))
      setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...previewSelection, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
      setLogs((current) => [...current.slice(-49), `Imported sprite sheet for ${selectedThing.category} ${selectedThing.id}.`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function exportThingSpriteSheet(): Promise<void> {
    if (!selectedThing) return
    setError('')
    try {
      const filePath = await window.objectBuilder.exportThingSpriteSheet({ category: selectedThing.category, id: selectedThing.id })
      if (filePath) setLogs((current) => [...current.slice(-49), `Sprite sheet exported: ${filePath}`])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function bulkImportSprites(): Promise<void> {
    setError('')
    try {
      const result = await window.objectBuilder.bulkImportSpritePng()
      if (!result) return
      setEditing(result.editing)
      if (inspection) setSprite(await window.objectBuilder.readSprite({ id: spriteId }))
      if (selectedThing) setThingPreview(await window.objectBuilder.readThingPreview({ category: selectedThing.category, id: selectedThing.id, ...previewSelection, outfitColors: selectedThing.category === 'outfit' ? outfitColors : undefined }))
      setLogs((current) => [...current.slice(-49), `Bulk replaced ${result.count} sprites.`])
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }

  async function exportAll(kind: 'objects' | 'sprites'): Promise<void> {
    setError(''); setIsLoading(true); setBulkProgress(null)
    try {
      const directory = kind === 'objects' ? await window.objectBuilder.exportAllObjects() : await window.objectBuilder.exportAllSprites()
      if (directory) setLogs((current) => [...current.slice(-49), `Exported all ${kind}: ${directory}`])
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setIsLoading(false); setBulkProgress(null) }
  }

  return (
    <main className="app-shell">
      <section className="workspace">
        <header className="topbar">
          <div className="toolbar-group" aria-label="Primary toolbar">
            <div className="brand-mark"><Boxes size={19} strokeWidth={1.8} /></div>
            <button className="toolbar-button" onClick={chooseFolder} title="Open asset directory"><FolderOpen size={17} /></button>
            <button className="toolbar-button" onClick={() => { setReviewOpen(true); void preflightFolder(directoryPath, options) }} disabled={!directoryPath || isLoading || isPreflighting} title="Review DAT and SPR before loading"><ScanSearch size={17} /></button>
            <span className="toolbar-separator" />
            <button className={`toolbar-button ${objectView === 'list' ? 'is-active' : ''}`} onClick={() => setObjectView('list')} title="Object list"><List size={17} /></button>
            <button className={`toolbar-button ${objectView === 'grid' ? 'is-active' : ''}`} onClick={() => setObjectView('grid')} title="Object grid"><Grid3X3 size={17} /></button>
            <span className="toolbar-separator" />
            <button className="toolbar-button" disabled={!editing.canUndo} onClick={() => void moveHistory('undo')} title="Undo"><Undo2 size={17} /></button>
            <button className="toolbar-button" disabled={!editing.canRedo} onClick={() => void moveHistory('redo')} title="Redo"><Redo2 size={17} /></button>
            <button className="toolbar-button" disabled={!inspection || isLoading} onClick={() => void exportAssets(true)} title="Quick Save to the last approved destination"><Save size={17} /></button>
            <button className="toolbar-button" disabled={!inspection || isLoading} onClick={() => void exportAssets(false)} title="Save As verified DAT and SPR"><FileDown size={17} /></button>
          </div>
          <h1>ObjectBuilder <span>Studio</span></h1>
          <div className="top-actions">
            <div className={`status-pill ${inspection ? 'is-ready' : ''}`}>
              <span /> {bulkProgress ? `${bulkProgress.operation} ${Math.floor(bulkProgress.completed / bulkProgress.total * 100)}%` : editing.dirty ? 'Modified' : inspection ? 'Assets loaded' : 'Awaiting assets'}
            </div>
            <button className="icon-button" disabled={!inspection || isLoading} title="Export all object bundles" onClick={() => void exportAll('objects')}><FileArchive size={18} /></button>
            <button className="icon-button" disabled={!inspection || isLoading} title="Export all sprite PNG files" onClick={() => void exportAll('sprites')}><FileDown size={18} /></button>
            <button className="icon-button" disabled={!inspection || isLoading} title="Bulk replace sprite-ID.png files" onClick={() => void bulkImportSprites()}><WandSparkles size={18} /></button>
          </div>
        </header>

        {directoryPath && <div className="path-strip">
          <button className="folder-button" onClick={chooseFolder}><FolderOpen size={19} /> Browse</button>
          <div className="path-value">
            <span>CLIENT ROOT</span>
            <strong title={directoryPath}>{directoryPath ? compactDirectoryPath(directoryPath) : 'No folder selected'}</strong>
          </div>
          <button className="inspect-button" onClick={() => { setReviewOpen(true); void preflightFolder(directoryPath, options) }} disabled={isLoading || isPreflighting}>
            {isPreflighting ? <LoaderCircle className="spin" size={19} /> : <ScanSearch size={19} />}
            {isPreflighting ? 'Reading' : 'Review files'}
          </button>
        </div>}

        {error && <div className="error-banner"><CircleAlert size={18} /><span>{error}</span></div>}

        {inspection ? <div className="work-grid">
          <section className="object-browser panel">
            <div className="panel-heading">
              <div><p className="section-index">01</p><h2>Object index</h2></div>
              <div className="object-actions"><button onClick={() => void importObjectBundle()} title="Import object bundle"><FileUp size={14} /></button><button disabled={!selectedThing} onClick={() => void exportObjectBundle()} title="Export object bundle"><FileDown size={14} /></button><button onClick={() => void operateThing('create')} title="Add object"><Plus size={14} /></button><button disabled={!selectedThing} onClick={() => void operateThing('duplicate')} title="Duplicate object"><Copy size={14} /></button><button disabled={!selectedThing} onClick={() => void operateThing('remove')} title="Remove object"><Trash2 size={14} /></button></div>
            </div>
            <div className="category-tabs">
              {counts.map(([label, count]) => (
                <button key={label} className={activeCategory === label ? 'is-active' : ''} onClick={() => void changeCategory(label)}>
                  <span>{label}</span><strong>{formatNumber(count)}</strong>
                </button>
              ))}
            </div>
            <form className="object-search" onSubmit={(event) => { event.preventDefault(); void searchObjects() }}>
              <ScanSearch size={14} />
              <input value={objectQuery} maxLength={80} onChange={(event) => setObjectQuery(event.target.value)} placeholder="ID, property, or sprite:123" aria-label="Search objects" />
              <button type="submit">Find</button>
              <button type="button" className={hideEmptyObjects ? 'is-active' : ''} onClick={() => { const next = !hideEmptyObjects; setHideEmptyObjects(next); void searchObjects(next) }}>{hideEmptyObjects ? 'Empty hidden' : 'Hide empty'}</button>
            </form>
            <div ref={objectGridRef} className={`object-grid is-${objectView}`}>
              {things.map((thing) => <ObjectCard key={thing.id} thing={thing} compact={objectView === 'list'} selected={selectedThing?.category === thing.category && selectedThing.id === thing.id} onSelect={(next) => void selectThingFromGrid(next)} />)}
            </div>
            <div className="browser-foot">
              <button disabled={objectPage === 1} onClick={() => goToObjectPage(1)} title="First page">|‹</button>
              <button disabled={objectPage === 1} onClick={() => goToObjectPage(objectPage - 1)} title="Previous page">‹</button>
              <form onSubmit={(event) => { event.preventDefault(); goToObjectPage(Number(pageDraft)) }}><span>Page</span><input type="number" min={1} max={objectPageCount} value={pageDraft} onChange={(event) => setPageDraft(event.target.value)} /><span>/ {objectPageCount}</span></form>
              <button disabled={objectPage === objectPageCount} onClick={() => goToObjectPage(objectPage + 1)} title="Next page">›</button>
              <button disabled={objectPage === objectPageCount} onClick={() => goToObjectPage(objectPageCount)} title="Last page">›|</button>
            </div>
          </section>

          <section className="canvas-panel panel">
            <div className="panel-heading">
              <div><p className="section-index">02</p><h2>Object editor</h2></div>
              <div className="zoom-control"><button disabled={zoom <= 1} onClick={() => setZoom((value) => Math.max(1, value - 1))}>−</button><span>{zoom * 100}%</span><button disabled={zoom >= 16} onClick={() => setZoom((value) => Math.min(16, value + 1))}>+</button></div>
            </div>
            <div className="editor-tabs">
              {(['texture', 'properties', 'attributes'] as const).map((tab) => <button key={tab} className={activeEditorTab === tab ? 'is-active' : ''} onClick={() => setActiveEditorTab(tab)}>{tab}</button>)}
            </div>
            {activeEditorTab === 'texture' && selectedThing && (() => {
              const group = selectedThing.frameGroups[previewSelection.group]!
              const control = (label: string, key: keyof typeof EMPTY_PREVIEW_SELECTION, count: number) => <label><span>{label}</span><select value={previewSelection[key]} onChange={(event) => void changePreviewSelection(key, Number(event.target.value))}>{Array.from({ length: count }, (_, index) => <option key={index} value={index}>{index + 1}</option>)}</select></label>
              return <div className="pattern-controls">{control('Group', 'group', selectedThing.frameGroups.length)}{control('Layer', 'layer', group.layers)}{control('X', 'patternX', group.patternX)}{control('Y', 'patternY', group.patternY)}{control('Z', 'patternZ', group.patternZ)}{control('Frame', 'frame', group.frames)}{selectedThing.category === 'outfit' && previewSelection.layer === 0 && group.layers > 1 && (Object.keys(outfitColors) as Array<keyof OutfitColors>).map((key) => <label className="color-control" key={key}><span>{key}</span><input type="color" value={`#${outfitColors[key].toString(16).padStart(6, '0')}`} onChange={(event) => void changeOutfitColor(key, event.target.value)} /></label>)}</div>
            })()}
            {activeEditorTab === 'texture' && <div className={`sprite-canvas ${showGrid || editPixels ? 'show-grid' : ''} ${editPixels ? 'edit-pixels' : ''}`} style={{ '--pixel-zoom': `${zoom}px`, '--preview-width': `${(thingPreview?.width ?? 32) * zoom}px`, '--preview-height': `${(thingPreview?.height ?? 32) * zoom}px` } as CSSProperties}>
              <div className="crosshair horizontal" /><div className="crosshair vertical" />
              {thingPreview ? <ThingPreviewPixels preview={thingPreview} zoom={zoom} /> : <SpritePixels sprite={sprite} className="decoded-sprite" style={{ width: 32 * zoom, height: 32 * zoom }} />}
              {editPixels && <div className="pixel-nudge" aria-label="Shift sprite pixels">
                <button className="nudge-up" onClick={() => void shiftSprite(0, -1)} title="Shift pixels up"><ArrowUp size={13} /></button>
                <button className="nudge-right" onClick={() => void shiftSprite(1, 0)} title="Shift pixels right"><ArrowRight size={13} /></button>
                <button className="nudge-down" onClick={() => void shiftSprite(0, 1)} title="Shift pixels down"><ArrowDown size={13} /></button>
                <button className="nudge-left" onClick={() => void shiftSprite(-1, 0)} title="Shift pixels left"><ArrowLeft size={13} /></button>
              </div>}
              <div className="canvas-label"><span>{selectedThing ? `${selectedThing.category.toUpperCase()} #${selectedThing.id}` : 'SPRITE'}</span><strong>#{spriteId}</strong></div>
              {sprite?.empty && <div className="empty-sprite-label">EMPTY SPRITE</div>}
            </div>}
            {activeEditorTab === 'texture' && <div className="timeline">
              <button disabled={!inspection || spriteId <= 1} onClick={() => void selectSprite(spriteId - 1)}>Previous</button>
              <span>{selectedThing ? `Frame ${previewSelection.frame + 1} / ${selectedThing.frameGroups[previewSelection.group]?.frames ?? 1}` : inspection ? `${formatNumber(spriteId)} / ${formatNumber(inspection.spr.sprites)}` : 'Inspect assets to decode sprites'}</span>
              <div className="sprite-file-actions">
                <button disabled={!selectedThing || (selectedThing.frameGroups[previewSelection.group]?.frames ?? 1) < 2} className={animationPlaying ? 'is-active' : ''} onClick={() => setAnimationPlaying((value) => !value)} title={animationPlaying ? 'Pause animation' : 'Play animation'}>{animationPlaying ? <Pause size={13} /> : <Play size={13} />}</button>
                <select value={animationSpeed} onChange={(event) => setAnimationSpeed(Number(event.target.value))} title="Animation speed"><option value={0.25}>¼×</option><option value={0.5}>½×</option><option value={1}>1×</option><option value={2}>2×</option></select>
                <button className={showFilmRoll ? 'is-active' : ''} disabled={!selectedThing} onClick={() => setShowFilmRoll((value) => !value)}>Film</button>
                <button className={showGrid ? 'is-active' : ''} onClick={() => setShowGrid((value) => !value)}>Grid</button>
                {selectedThing && (selectedThing.category === 'outfit' || selectedThing.category === 'missile') && (() => {
                  const outfit = selectedThing.category === 'outfit'
                  const group = selectedThing.frameGroups[previewSelection.group]!
                  const directions = (outfit
                    ? [{ label: 'North', x: 0, y: 0, icon: ArrowUp }, { label: 'East', x: 1, y: 0, icon: ArrowRight }, { label: 'South', x: 2, y: 0, icon: ArrowDown }, { label: 'West', x: 3, y: 0, icon: ArrowLeft }]
                    : [{ label: 'Northwest', x: 0, y: 0, icon: ArrowUpLeft }, { label: 'North', x: 1, y: 0, icon: ArrowUp }, { label: 'Northeast', x: 2, y: 0, icon: ArrowUpRight }, { label: 'East', x: 2, y: 1, icon: ArrowRight }, { label: 'Southeast', x: 2, y: 2, icon: ArrowDownRight }, { label: 'South', x: 1, y: 2, icon: ArrowDown }, { label: 'Southwest', x: 0, y: 2, icon: ArrowDownLeft }, { label: 'West', x: 0, y: 1, icon: ArrowLeft }])
                    .filter(({ x, y }) => x < group.patternX && y < group.patternY)
                  if (directions.length < 2) return null
                  const current = directions.find(({ x, y }) => x === previewSelection.patternX && y === previewSelection.patternY)
                  return <span className="direction-picker" aria-label="Preview direction">{directions.map(({ label, x, y, icon: Icon }) => <button key={label} className={current?.label === label ? 'is-active' : ''} onClick={() => void changeDirection(x, y)} title={label}><Icon size={12} /></button>)}<strong>{current?.label ?? 'Direction'}</strong></span>
                })()}
                <button className={editPixels ? 'is-active' : ''} onClick={() => setEditPixels((value) => !value)}>Edit Pixels</button>
                <button className={wrapPixels ? 'is-active' : ''} disabled={!editPixels} onClick={() => setWrapPixels((value) => !value)} title="Wrap shifted pixels across the opposite edge">Wrap</button>
                <button disabled={!selectedThing} onClick={() => void importThingSpriteSheet()} title="Cut and import this object's sprite sheet"><FileUp size={13} /> Sheet</button>
                <button disabled={!selectedThing} onClick={() => void exportThingSpriteSheet()} title="Export this object as a sprite sheet"><FileDown size={13} /> Sheet</button>
                <button disabled={!inspection} onClick={() => void importSprite()} title="Replace this sprite from a 32×32 PNG"><FileUp size={13} /> PNG</button>
                <button disabled={!inspection} onClick={() => void exportSprite()} title="Export this sprite as PNG"><FileDown size={13} /> PNG</button>
                <button disabled={!inspection || spriteId >= inspection.spr.sprites} onClick={() => void selectSprite(spriteId + 1)}>Next</button>
              </div>
            </div>}
            {activeEditorTab === 'texture' && showFilmRoll && selectedThing && (() => {
              const group = selectedThing.frameGroups[previewSelection.group]!
              const first = Math.max(0, Math.min(group.frames - 21, previewSelection.frame - 10))
              const frames = Array.from({ length: Math.min(21, group.frames) }, (_, index) => first + index)
              return <div className="film-roll"><strong>Film roll</strong><div>{frames.map((frame) => <FrameThumbnail key={frame} thing={selectedThing} group={previewSelection.group} layer={previewSelection.layer} patternX={previewSelection.patternX} patternY={previewSelection.patternY} patternZ={previewSelection.patternZ} frame={frame} outfitColors={outfitColors} selected={frame === previewSelection.frame} onSelect={(next) => void changePreviewSelection('frame', next)} />)}</div></div>
            })()}
            {activeEditorTab === 'properties' && <div className="editor-detail">
              <div className="detail-heading"><strong>Parsed properties</strong><span>{selectedThing?.properties.length ?? 0} flags</span></div>
              {selectedThing?.properties.length ? selectedThing.properties.map((property, index) => <div className="detail-row" key={`${property.flag}:${index}`}><code>0x{property.flag.toString(16).toUpperCase().padStart(2, '0')}</code><strong>{property.name}</strong><span className="property-editor">{typeof property.value === 'number' ? <ScalarPropertyEditor value={property.value} onCommit={(value) => void mutateProperty(index, value)} /> : property.value === true ? <em>enabled</em> : <JsonPropertyEditor value={property.value} onCommit={(value) => void mutateProperty(index, value)} />}<button className="remove-property" onClick={() => void mutateProperty(index, undefined, true)}>Remove</button></span></div>) : <p className="detail-empty">The selected object has no property flags.</p>}
              {selectedThing && <div className="add-property"><select value={propertyToAdd} onChange={(event) => setPropertyToAdd(event.target.value)}><option value="">Add property…</option>{DAT_PROPERTY_DEFINITIONS.filter((definition) => !selectedThing.properties.some((property) => property.flag === definition.flag)).map((definition) => <option key={definition.flag} value={definition.flag}>{definition.name} (0x{definition.flag.toString(16).toUpperCase()})</option>)}</select><button disabled={!propertyToAdd} onClick={() => void addProperty()}>Add</button></div>}
            </div>}
            {activeEditorTab === 'attributes' && <div className="editor-detail">
              <div className="detail-heading"><strong>Binary composition</strong><span>bytes {selectedThing?.startOffset ?? '—'}–{selectedThing?.endOffset ?? '—'}</span></div>
              {selectedThing?.frameGroups.map((group, index) => <div className="attribute-card" key={index}><strong>Group {index + 1}</strong><dl><div><dt>Size</dt><dd>{group.width} × {group.height}</dd></div><div><dt>Layers</dt><dd>{group.layers}</dd></div><div><dt>Patterns</dt><dd>{group.patternX} × {group.patternY} × {group.patternZ}</dd></div><div><dt>Frames</dt><dd>{group.frames}</dd></div><div><dt>Sprite refs</dt><dd>{group.spriteIds.length}</dd></div></dl><div className="composition-json"><JsonPropertyEditor value={group} onCommit={(value) => void mutateFrameGroup(index, value)} /></div></div>) ?? <p className="detail-empty">Select an object to inspect its composition.</p>}
            </div>}
          </section>

          <aside className="inspector panel">
            <div className="panel-heading compact">
              <div><p className="section-index">03</p><h2>Properties</h2></div>
              <Layers3 size={18} />
            </div>

            {selectedThing && <div className="signature-block thing-composition">
              <p className="block-title">{selectedThing.category} #{selectedThing.id}</p>
              <dl>
                <div><dt>Properties</dt><dd>{selectedThing.properties.length}</dd></div>
                <div><dt>Frame groups</dt><dd>{selectedThing.frameGroups.length}</dd></div>
                <div><dt>Dimensions</dt><dd>{selectedThing.frameGroups[0]?.width} × {selectedThing.frameGroups[0]?.height}</dd></div>
                <div><dt>Patterns</dt><dd>{selectedThing.frameGroups[0]?.patternX} × {selectedThing.frameGroups[0]?.patternY} × {selectedThing.frameGroups[0]?.patternZ}</dd></div>
              </dl>
            </div>}

            <div className="format-block">
              <p className="block-title">Client format</p>
              <strong className="format-name">{clientFormatLabel(options)}</strong>
              <Toggle label="Extended sprite IDs" checked={options.extendedSpriteIds} disabled onChange={(value) => setOption('extendedSpriteIds', value)} />
              <Toggle label="32-bit DAT counts" checked={options.extendedDatCounts} disabled onChange={(value) => setOption('extendedDatCounts', value)} />
              <Toggle label="Transparency" checked={options.transparency} disabled onChange={(value) => setOption('transparency', value)} />
              <Toggle label="Improved animations" checked={options.improvedAnimations} disabled onChange={(value) => setOption('improvedAnimations', value)} />
              <Toggle label="Frame groups" checked={options.frameGroups} disabled onChange={(value) => setOption('frameGroups', value)} />
            </div>

            <div className="signature-block">
              <p className="block-title">DAT / {inspection?.dat.fileName ?? '—'}</p>
              <dl>
                <div><dt>Signature</dt><dd>{hex(inspection?.dat.signature)}</dd></div>
                <div><dt>File size</dt><dd>{formatBytes(inspection?.dat.fileSize)}</dd></div>
                <div><dt>Header</dt><dd>{options.extendedDatCounts ? '20 bytes' : '12 bytes'}</dd></div>
              </dl>
            </div>

            <div className="signature-block">
              <p className="block-title">SPR / {inspection?.spr.fileName ?? '—'}</p>
              <dl>
                <div><dt>Signature</dt><dd>{hex(inspection?.spr.signature)}</dd></div>
                <div><dt>Sprites</dt><dd>{formatNumber(inspection?.spr.sprites)}</dd></div>
                <div><dt>File size</dt><dd>{formatBytes(inspection?.spr.fileSize)}</dd></div>
              </dl>
            </div>

            <div className={`verification-card ${inspection ? 'is-ready' : ''}`}>
              {inspection ? <PackageCheck size={20} /> : <FileArchive size={20} />}
              <div><strong>{inspection ? 'Asset pair ready' : 'Select an asset pair'}</strong><span>{inspection ? 'Parser boundary validated' : 'DAT + SPR required'}</span></div>
            </div>
          </aside>

          {inspection ? <SpriteBrowser
            key={`${inspection.directoryPath}:${inspection.spr.fileName}:${inspection.spr.signature}:${inspection.options.extendedSpriteIds}:${inspection.options.transparency}`}
            count={inspection.spr.sprites}
            selectedId={spriteId}
            onSelect={(id) => void selectSprite(id)}
          /> : <aside className="sprite-browser panel empty-sprite-browser"><div className="panel-heading compact"><div><p className="section-index">04</p><h2>Sprites</h2></div><Grid3X3 size={15} /></div><p>Load an SPR file to browse indexed sprites.</p></aside>}

          <section className="log-panel panel" aria-label="Activity log">
            <div className="log-heading"><strong>Log</strong><span>{logs.length} messages</span></div>
            <div className="log-lines">{logs.slice(-6).map((line, index) => <p key={`${index}:${line}`}><span>›</span>{line}</p>)}</div>
          </section>
        </div> : <section className="welcome-workspace">
          <div className="welcome-card">
            <div className="welcome-icon"><FileArchive size={32} /></div>
            <p className="eyebrow">Open Tibia asset editor</p>
            <h2>Open a client asset folder</h2>
            <p>Select the folder containing exactly one <strong>DAT</strong> file and one <strong>SPR</strong> file. Nothing is parsed or edited until you review the detected headers and press Load.</p>
            <button onClick={() => void chooseFolder()}><FolderOpen size={18} /> Choose DAT/SPR folder</button>
            <small>Source files are opened read-only. Saving always asks for an explicit destination.</small>
          </div>
        </section>}

        {reviewOpen && <div className="asset-review-backdrop" role="presentation">
          <section className="asset-review" role="dialog" aria-modal="true" aria-labelledby="asset-review-title">
            <header><div><p className="eyebrow">Pre-load inspection</p><h2 id="asset-review-title">Open Asset Files</h2></div><button onClick={cancelPreflight} aria-label="Close asset review">×</button></header>
            <div className="review-folder"><span>Client folder</span><strong>{directoryPath}</strong><button onClick={() => void chooseFolder()} disabled={isLoading}>Browse</button></div>
            <div className="review-profile"><span>Client format</span><strong>{clientFormatLabel(pendingInspection?.options ?? options)}</strong><small>32×32 sprites · custom Open Tibia signatures supported</small></div>
            <div className="review-body">
              <div className="review-options">
                <h3>Format settings</h3>
                <Toggle label="Extended sprite IDs" checked={pendingInspection?.options.extendedSpriteIds ?? options.extendedSpriteIds} disabled={isPreflighting || isLoading || pendingInspection?.profile === 'tibia-854'} onChange={(value) => changePreflightOption('extendedSpriteIds', value)} />
                <Toggle label="32-bit DAT counts" checked={pendingInspection?.options.extendedDatCounts ?? options.extendedDatCounts} disabled={isPreflighting || isLoading || pendingInspection?.profile === 'tibia-854'} onChange={(value) => changePreflightOption('extendedDatCounts', value)} />
                <Toggle label="Transparency" checked={pendingInspection?.options.transparency ?? options.transparency} disabled={isPreflighting || isLoading || pendingInspection?.profile === 'tibia-854'} onChange={(value) => changePreflightOption('transparency', value)} />
                <Toggle label="Improved animations" checked={pendingInspection?.options.improvedAnimations ?? options.improvedAnimations} disabled={isPreflighting || isLoading || pendingInspection?.profile === 'tibia-854'} onChange={(value) => changePreflightOption('improvedAnimations', value)} />
                <Toggle label="Frame groups" checked={pendingInspection?.options.frameGroups ?? options.frameGroups} disabled={isPreflighting || isLoading || pendingInspection?.profile === 'tibia-854'} onChange={(value) => changePreflightOption('frameGroups', value)} />
              </div>
              <div className="review-detected">
                <h3>Detected headers</h3>
                {isPreflighting ? <div className="review-loading"><LoaderCircle className="spin" size={22} /> Reading DAT and SPR headers…</div> : preflightError ? <div className="review-error"><CircleAlert size={17} />{preflightError}</div> : pendingInspection && <>
                  <div className="review-file"><strong>DAT · {pendingInspection.dat.fileName}</strong><span>{hex(pendingInspection.dat.signature)}</span><dl><div><dt>Items</dt><dd>{formatNumber(pendingInspection.dat.items)}</dd></div><div><dt>Outfits</dt><dd>{formatNumber(pendingInspection.dat.outfits)}</dd></div><div><dt>Effects</dt><dd>{formatNumber(pendingInspection.dat.effects)}</dd></div><div><dt>Missiles</dt><dd>{formatNumber(pendingInspection.dat.missiles)}</dd></div></dl></div>
                  <div className="review-file"><strong>SPR · {pendingInspection.spr.fileName}</strong><span>{hex(pendingInspection.spr.signature)}</span><dl><div><dt>Sprites</dt><dd>{formatNumber(pendingInspection.spr.sprites)}</dd></div><div><dt>File size</dt><dd>{formatBytes(pendingInspection.spr.fileSize)}</dd></div></dl></div>
                </>}
              </div>
            </div>
            <footer><p>Review these settings before parsing. Incorrect format settings fail explicitly and do not modify the source files.</p><div><button onClick={cancelPreflight} disabled={isLoading}>Cancel</button><button className="load-assets" onClick={() => void inspect()} disabled={!pendingInspection || isPreflighting || isLoading}>{isLoading ? <LoaderCircle className="spin" size={16} /> : <PackageCheck size={16} />}{isLoading ? parseProgress ? `Parsing ${Math.floor(parseProgress.completed / parseProgress.total * 100)}%` : 'Loading' : 'Load assets'}</button></div></footer>
          </section>
        </div>}
      </section>
    </main>
  )
}

export default App
