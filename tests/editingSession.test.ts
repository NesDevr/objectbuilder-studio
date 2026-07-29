import { describe, expect, it } from 'vitest'
import { EditingSession } from '../src/main/editingSession'
import type { ParsedThing } from '../src/shared/types'

function createThing(): ParsedThing {
  return {
    category: 'item',
    id: 100,
    startOffset: 20,
    endOffset: 32,
    properties: [{ flag: 0x00, name: 'ground', value: 100 }, { flag: 0x01, name: 'groundBorder', value: true }],
    frameGroups: [{ type: 0, width: 1, height: 1, exactSize: 32, layers: 1, patternX: 1, patternY: 1, patternZ: 1, frames: 1, spriteIds: [1] }]
  }
}

describe('EditingSession', () => {
  it('updates scalar properties and restores them through undo and redo', () => {
    const thing = createThing()
    const session = new EditingSession(() => thing)
    session.mutateProperty({ category: 'item', id: 100, propertyIndex: 0, value: 250 })
    expect(thing.properties[0]!.value).toBe(250)
    expect(session.state).toMatchObject({ dirty: true, canUndo: true, canRedo: false })

    expect(session.undo()).toMatchObject({ dirty: false, canUndo: false, canRedo: true })
    expect(thing.properties[0]!.value).toBe(100)
    session.redo()
    expect(thing.properties[0]!.value).toBe(250)
  })

  it('removes boolean flags and can restore their original position', () => {
    const thing = createThing()
    const session = new EditingSession(() => thing)
    session.mutateProperty({ category: 'item', id: 100, propertyIndex: 1, remove: true })
    expect(thing.properties.map((property) => property.flag)).toEqual([0x00])
    session.undo()
    expect(thing.properties.map((property) => property.flag)).toEqual([0x00, 0x01])
  })

  it('rejects invalid scalar edits and unavailable history actions', () => {
    const thing = createThing()
    const session = new EditingSession(() => thing)
    expect(() => session.mutateProperty({ category: 'item', id: 100, propertyIndex: 1, value: 2 })).toThrow('enabled or removed')
    expect(() => session.mutateProperty({ category: 'item', id: 100, propertyIndex: 0, value: 65536 })).toThrow('0 to 65535')
    expect(() => session.undo()).toThrow('There is no edit to undo.')
  })

  it('adds a validated property in flag order and undoes the insertion', () => {
    const thing = createThing()
    const session = new EditingSession(() => thing)
    session.mutateProperty({ category: 'item', id: 100, addFlag: 0x16, value: { level: 4, color: 215 } })
    expect(thing.properties.map((property) => property.flag)).toEqual([0x00, 0x01, 0x16])
    expect(() => session.mutateProperty({ category: 'item', id: 100, addFlag: 0x16, value: { level: 1, color: 1 } })).toThrow('already exists')
    session.undo()
    expect(thing.properties.map((property) => property.flag)).toEqual([0x00, 0x01])
  })

  it('stays dirty when the pristine revision has fallen outside the bounded history', () => {
    const thing = createThing()
    const session = new EditingSession(() => thing)
    for (let value = 1; value <= 101; value++) {
      session.mutateProperty({ category: 'item', id: 100, propertyIndex: 0, value })
    }
    for (let count = 0; count < 100; count++) session.undo()

    expect(session.state).toMatchObject({ dirty: true, canUndo: false, canRedo: true, revision: 1 })
    expect(thing.properties[0]!.value).toBe(1)
  })
})
