import { describe, expect, it } from 'vitest'
import { visibleSpriteRows } from '../src/renderer/src/virtualization'

describe('sprite browser virtualization', () => {
  it('renders only a small visible list slice from the 948,734-sprite fixture', () => {
    const range = visibleSpriteRows(948734, 1, 46, 10_000_000, 600, 2)
    expect(range.rowCount).toBe(948734)
    expect(range.lastRow - range.firstRow).toBeLessThanOrEqual(18)
  })

  it('renders only visible grid rows and clamps the final row', () => {
    const middle = visibleSpriteRows(948734, 3, 76, 5_000_000, 600, 2)
    expect((middle.lastRow - middle.firstRow) * 3).toBeLessThanOrEqual(39)

    const end = visibleSpriteRows(948734, 3, 76, Number.MAX_SAFE_INTEGER, 600, 2)
    expect(end.firstRow).toBe(end.rowCount)
    expect(end.lastRow).toBe(Math.ceil(948734 / 3))
  })
})
