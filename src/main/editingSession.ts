import type { DatCategory, DatProperty, EditingState, ParsedThing, ThingPropertyMutationRequest } from '../shared/types'
import { validatedDatProperty } from './propertyValidation'

interface HistoryEntry {
  undo: () => void
  redo: () => void
  beforeRevision: number
  afterRevision: number
}

const EDIT_HISTORY_LIMIT = 100

function cloneProperties(properties: DatProperty[]): DatProperty[] {
  return structuredClone(properties)
}

export class EditingSession {
  private readonly undoHistory: HistoryEntry[] = []
  private readonly redoHistory: HistoryEntry[] = []
  private currentRevision = 0
  private nextRevision = 1
  private cleanRevision = 0

  constructor(private readonly findThing: (category: DatCategory, id: number) => ParsedThing) {}

  get state(): EditingState {
    return {
      dirty: this.currentRevision !== this.cleanRevision,
      canUndo: this.undoHistory.length > 0,
      canRedo: this.redoHistory.length > 0,
      revision: this.currentRevision
    }
  }

  reset(): void {
    this.undoHistory.length = 0
    this.redoHistory.length = 0
    this.currentRevision = 0
    this.nextRevision = 1
    this.cleanRevision = 0
  }

  markClean(): EditingState { this.cleanRevision = this.currentRevision; return this.state }

  mutateProperty(request: ThingPropertyMutationRequest): ParsedThing {
    const thing = this.findThing(request.category, request.id)
    const before = cloneProperties(thing.properties)
    if (request.addFlag !== undefined) {
      if (request.propertyIndex !== undefined || request.remove === true || request.value === undefined) throw new Error('An add-property mutation requires only addFlag and value.')
      if (thing.properties.some((property) => property.flag === request.addFlag)) throw new Error(`Property flag 0x${request.addFlag.toString(16).toUpperCase()} already exists.`)
      thing.properties.push(validatedDatProperty(request.addFlag, request.value))
      thing.properties.sort((left, right) => left.flag - right.flag)
    } else {
      if (!Number.isInteger(request.propertyIndex) || request.propertyIndex! < 0 || request.propertyIndex! >= thing.properties.length) {
        throw new Error(`Property index must be an integer from 0 to ${thing.properties.length - 1}; received ${request.propertyIndex}.`)
      }
      if (request.remove !== true && request.value === undefined) throw new Error('A property mutation must remove the property or provide a value.')
      if (request.remove === true && request.value !== undefined) throw new Error('A property mutation cannot remove and update a property simultaneously.')
      const property = thing.properties[request.propertyIndex!]!
      if (request.remove === true) thing.properties.splice(request.propertyIndex!, 1)
      else thing.properties[request.propertyIndex!] = validatedDatProperty(property.flag, request.value)
    }
    const after = cloneProperties(thing.properties)
    this.recordAppliedChange(
      () => { this.findThing(thing.category, thing.id).properties = cloneProperties(before) },
      () => { this.findThing(thing.category, thing.id).properties = cloneProperties(after) }
    )
    return thing
  }

  recordAppliedChange(undo: () => void, redo: () => void): EditingState {
    const entry: HistoryEntry = { undo, redo, beforeRevision: this.currentRevision, afterRevision: this.nextRevision++ }
    this.undoHistory.push(entry)
    if (this.undoHistory.length > EDIT_HISTORY_LIMIT) this.undoHistory.shift()
    this.redoHistory.length = 0
    this.currentRevision = entry.afterRevision
    return this.state
  }

  undo(): EditingState {
    const entry = this.undoHistory.pop()
    if (!entry) throw new Error('There is no edit to undo.')
    entry.undo()
    this.redoHistory.push(entry)
    this.currentRevision = entry.beforeRevision
    return this.state
  }

  redo(): EditingState {
    const entry = this.redoHistory.pop()
    if (!entry) throw new Error('There is no edit to redo.')
    entry.redo()
    this.undoHistory.push(entry)
    this.currentRevision = entry.afterRevision
    return this.state
  }
}
