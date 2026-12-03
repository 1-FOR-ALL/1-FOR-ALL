import { describe, expect, it } from 'vitest'
import { clampPage, pageCount, pageSlice } from './paging'

describe('pagination', () => {
  it('keeps the page within range when the row count shrinks', () => {
    expect(clampPage(2, 16)).toBe(2)
    expect(clampPage(2, 3)).toBe(1) // 例如從 16 筆的身分切換到 3 筆
    expect(clampPage(5, 0)).toBe(1)
  })

  it('slices 10 rows per page', () => {
    const rows = Array.from({ length: 16 }, (_, index) => index)
    expect(pageCount(rows.length)).toBe(2)
    expect(pageSlice(rows, 2)).toEqual([10, 11, 12, 13, 14, 15])
  })
})
