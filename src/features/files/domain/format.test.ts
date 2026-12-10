import { describe, expect, it } from 'vitest'
import { formatDate, formatMonthDay, formatSize, formatSizeCompact, fullName, sameName, splitFileName, today } from './format'

describe('File table with pagination: size formatting', () => {
  it.each([
    [90_112, '88 KB'],
    [319_488, '312 KB'],
    [2_516_582, '2.4 MB'],
    [13_107_200, '12.5 MB'],
    [9_017_754, '8.6 MB'],
  ])('%i bytes → %s', (bytes, shown) => {
    expect(formatSize(bytes)).toBe(shown)
  })

  it('compact size for error messages', () => {
    expect(formatSizeCompact(128 * 1024 * 1024)).toBe('128MB')
  })
})

describe('dates and names', () => {
  it('formats dates', () => {
    expect(formatDate('2026-11-20')).toBe('2026/11/20')
    expect(formatMonthDay('2026-11-24')).toBe('11/24')
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('splits and joins file names', () => {
    expect(splitFileName('報告.v2.pdf')).toEqual({ name: '報告.v2', ext: '.pdf' })
    expect(splitFileName('README')).toEqual({ name: 'README', ext: '' })
    expect(fullName({ name: 'Q4_行銷企劃_v2', ext: '.pptx' })).toBe('Q4_行銷企劃_v2.pptx')
  })

  it('compares names ignoring case and surrounding spaces', () => {
    expect(sameName(' Report ', 'report')).toBe(true)
    expect(sameName('a', 'b')).toBe(false)
  })
})
