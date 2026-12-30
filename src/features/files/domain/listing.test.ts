import { describe, expect, it } from 'vitest'
import { fullName } from './format'
import {
  ALL_CATEGORIES,
  areaLabel,
  copyName,
  descendantsOf,
  fileNameTaken,
  folderNameTaken,
  folderPath,
  freeName,
  itemsIn,
  pageSlice,
  projectStats,
  searchItems,
} from './listing'
import type { FileArea, FileItem } from './types'

const area: FileArea = { type: 'personal', ownerId: 9 }

let seq = 0
function make(partial: Partial<FileItem> & Pick<FileItem, 'name'>): FileItem {
  seq += 1
  return {
    id: `i${seq}`,
    kind: 'file',
    area,
    parentId: null,
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-11-01',
    size: 1000,
    uploaderId: 9,
    confidential: false,
    ...partial,
  }
}

describe('File table with pagination', () => {
  it('lists the folder first, then files by date descending', () => {
    const items = [
      make({ name: 'b', size: 319_488, date: '2026-11-18', ext: '.docx' }),
      make({ name: 'a', size: 9_017_754, date: '2026-11-20', ext: '.pptx' }),
      make({ name: '資料夾', kind: 'folder', ext: '', date: '2026-01-01' }),
    ]
    expect(itemsIn(items, area, null).map((item) => item.name)).toEqual(['資料夾', 'a', 'b'])
  })

  it('page 2 of 15 items shows items 11–15', () => {
    const list = Array.from({ length: 15 }, (_, index) => index + 1)
    expect(pageSlice(list, 2)).toEqual([11, 12, 13, 14, 15])
    expect(pageSlice(list, 9)).toEqual([11, 12, 13, 14, 15])
  })

  it('only lists items of the same area', () => {
    const other = make({ name: 'other', area: { type: 'personal', ownerId: 10 } })
    expect(itemsIn([other], area, null)).toEqual([])
  })
})

describe('Project cards', () => {
  it('counts files and finds the latest date', () => {
    const projectArea: FileArea = { type: 'project', projectId: 'q4' }
    const items = Array.from({ length: 24 }, (_, index) =>
      make({ name: `f${index}`, area: projectArea, date: index === 5 ? '2026-11-24' : '2026-10-01' }),
    )
    expect(projectStats(items, 'q4')).toEqual({ count: 24, latest: '2026-11-24' })
  })
})

describe('Folders', () => {
  it('rejects a duplicate folder name in the same place regardless of case', () => {
    const items = [make({ name: '會議資料', kind: 'folder', ext: '' }), make({ name: 'Docs', kind: 'folder', ext: '' })]
    expect(folderNameTaken(items, area, null, '會議資料')).toBe(true)
    expect(folderNameTaken(items, area, null, ' docs ')).toBe(true)
    expect(folderNameTaken(items, area, 'elsewhere', '會議資料')).toBe(false)
  })

  it('builds the path of nested folders and finds descendants', () => {
    const root = make({ name: '2026 專案資料', kind: 'folder', ext: '' })
    const child = make({ name: 'Q1', kind: 'folder', ext: '', parentId: root.id })
    const file = make({ name: 'x', parentId: child.id })
    const items = [root, child, file]
    expect(folderPath(items, child.area, child.id).map((item) => item.name)).toEqual(['2026 專案資料', 'Q1'])
    expect(descendantsOf(items, root.id).map((item) => item.id)).toEqual([child.id, file.id])
  })

  it('a folder link from another file area resolves to the root of the current area', () => {
    const theirs = make({ name: '前一個帳號的資料夾', kind: 'folder', ext: '', area: { type: 'personal', ownerId: 8 } })
    expect(folderPath([theirs], { type: 'personal', ownerId: 9 }, theirs.id)).toEqual([])
    expect(folderPath([theirs], null, theirs.id)).toEqual([])
  })
})

describe('Keyword search and category filter', () => {
  const items = [
    make({ name: 'Q4_行銷企劃_v2', ext: '.pptx', category: '企劃' }),
    make({ name: '團隊預算追蹤', ext: '.xlsx', category: '報表' }),
    make({ name: '子資料夾企劃', kind: 'folder', ext: '' }),
  ]
  items.push(make({ name: '企劃書範本', ext: '.docx', category: '範本', parentId: items[2].id }))

  it.each([
    ['企劃', ALL_CATEGORIES, ['Q4_行銷企劃_v2.pptx', '企劃書範本.docx']],
    ['PPTX', ALL_CATEGORIES, ['Q4_行銷企劃_v2.pptx']],
    ['企劃', '報表', []],
    ['', '報表', ['團隊預算追蹤.xlsx']],
  ])('keyword %s, category %s', (keyword, category, expected) => {
    expect(searchItems(items, area, keyword, category).map(fullName).sort()).toEqual([...expected].sort())
  })

  it('finds 12 matches when 12 file names contain the keyword', () => {
    const many = Array.from({ length: 12 }, (_, index) => make({ name: `企劃_${index}` }))
    expect(searchItems(many, area, '企劃', ALL_CATEGORIES)).toHaveLength(12)
  })
})

describe('names', () => {
  it('detects a taken file name with the same extension only', () => {
    const items = [make({ name: '年度企劃書_草稿', ext: '.docx' })]
    expect(fileNameTaken(items, area, null, '年度企劃書_草稿', '.docx')).toBe(true)
    expect(fileNameTaken(items, area, null, '年度企劃書_草稿', '.pdf')).toBe(false)
  })

  // spectra-scenario: file-operations / Copy names
  // spectra-scenario: file-operations / Copy names / copy naming
  it.each([
    [['報告'], '報告 (副本)'],
    [['報告', '報告 (副本)'], '報告 (副本 2)'],
    [['報告', '報告 (副本)', '報告 (副本 2)'], '報告 (副本 3)'],
  ])('copy naming with %j', (existing, expected) => {
    const items = existing.map((name) => make({ name }))
    expect(copyName(items, area, null, '報告', '.pdf')).toBe(expected)
  })

  it('freeName keeps the name when free', () => {
    expect(freeName([], area, null, '報告', '.pdf')).toBe('報告')
  })

  it('area labels', () => {
    expect(areaLabel(area, [])).toBe('個人檔案區')
    expect(areaLabel({ type: 'department', department: 'sales' }, [])).toBe('業務部檔案區')
    expect(areaLabel({ type: 'project', projectId: 'q4' }, [{ id: 'q4', name: 'Q4 行銷活動' }])).toBe('專案檔案區／Q4 行銷活動')
  })
})
