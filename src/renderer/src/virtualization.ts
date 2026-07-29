export function visibleSpriteRows(
  count: number,
  columns: number,
  rowHeight: number,
  scrollTop: number,
  viewportHeight: number,
  overscanRows: number
): { firstRow: number; lastRow: number; rowCount: number } {
  const rowCount = Math.ceil(count / columns)
  return {
    firstRow: Math.min(rowCount, Math.max(0, Math.floor(scrollTop / rowHeight) - overscanRows)),
    lastRow: Math.min(rowCount, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscanRows),
    rowCount
  }
}
