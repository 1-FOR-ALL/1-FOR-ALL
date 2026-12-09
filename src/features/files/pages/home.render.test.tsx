import { beforeEach, describe, expect, it } from 'vitest'
import type { FileItem } from '../domain/types'
import { freshStore, mainText, renderApp } from '../test/renderApp'
import { createFolder } from '../store/actions'
import { getFileStore } from '../store/fileStore'

beforeEach(() => {
  freshStore()
})

describe('Module registration and top-bar tabs', () => {
  it('/files shows the module instead of the placeholder', () => {
    const page = mainText(renderApp('/files', 9))
    expect(page).toContain('檔案管理')
    expect(page).toContain('個人檔案區')
    expect(page).not.toContain('建置中')
  })
})

describe('Three file areas as content tabs', () => {
  it('王小明 sees 業務部檔案區 as the third tab', () => {
    expect(mainText(renderApp('/files', 9))).toContain('業務部檔案區')
  })

  it('Admin sees every department', () => {
    expect(mainText(renderApp('/files', 1))).toContain('部門檔案區')
    const cards = mainText(renderApp('/files?area=department', 1))
    for (const name of ['人資部', '財務部', '業務部', '行銷部', '資訊部']) expect(cards).toContain(name)
    expect(cards).toContain('共 5 個部門')
    const sales = mainText(renderApp('/files?area=department&dept=sales', 1))
    expect(sales).toContain('2027_人事預算.xlsx')
    expect(sales).toContain('業務部檔案區')
  })

  it('the personal area only lists the current user items', () => {
    const store = getFileStore()
    const mine: FileItem = { ...store.getSnapshot().find((item) => item.id === 'demo-u9-1')!, id: 'only-9', name: '王小明專屬檔案' }
    store.commit([...store.getSnapshot(), mine])
    expect(mainText(renderApp('/files', 9))).toContain('王小明專屬檔案')
    expect(mainText(renderApp('/files', 10))).not.toContain('王小明專屬檔案')
  })

  it('the department area lists the uploader column', () => {
    const page = mainText(renderApp('/files?area=department', 9))
    expect(page).toContain('上傳者')
    expect(page).toContain('系統維運手冊.pdf')
  })
})

describe('File table with pagination', () => {
  it('shows the columns, sizes and total', () => {
    const page = mainText(renderApp('/files', 9))
    for (const header of ['檔名', '分類', '版本', '日期', '大小', '操作']) expect(page).toContain(header)
    expect(page).toContain('Q4_行銷企劃_v2.pptx')
    expect(page).toContain('8.6 MB')
    expect(page).toContain('共 15 筆')
  })

  it('an empty folder shows the empty state', async () => {
    const result = await createFolder({ type: 'personal', ownerId: 9 }, null, '空資料夾', 9)
    if (!result.ok) throw new Error(result.error)
    expect(mainText(renderApp(`/files?folder=${result.value.id}`, 9))).toContain('這裡還沒有檔案')
  })
})

describe('Project cards', () => {
  it('lists the six projects with counts', () => {
    // 專案清單來自專案管理；管理員看得到全部未封存的專案，其中 6 個有示範檔案
    const page = mainText(renderApp('/files?area=project', 1))
    for (const name of ['Q4 行銷活動', 'EIP 入口網站改版', '2027 年度預算規劃', '新產品上市 Alpha', '客服系統導入', '辦公室搬遷']) {
      expect(page).toContain(name)
    }
    expect(page).toContain('24 個檔案・更新 11/24')
    expect(page).toContain('共 13 個專案')
  })

  it('opening a project shows its files and a way back', () => {
    // 林冠宇（10）是「Q4 行銷活動」的成員；專案檔案區只對看得到專案的人開放
    const page = mainText(renderApp('/files?area=project&project=q4-campaign', 10))
    expect(page).toContain('Q4 行銷活動_專案計畫書.docx')
    expect(page).toContain('專案檔案區')
    expect(page).toContain('共 24 筆')
  })
})

describe('Folders', () => {
  it('a nested folder shows the breadcrumb from the area root', async () => {
    const parent = await createFolder({ type: 'personal', ownerId: 9 }, null, '2026 專案資料', 9)
    if (!parent.ok) throw new Error(parent.error)
    const page = mainText(renderApp(`/files?folder=${parent.value.id}`, 9))
    expect(page).toContain('個人檔案區 / 2026 專案資料')
  })

  it('a non-manager sees 新增資料夾 disabled with the hint in the department area', () => {
    const html = renderApp('/files?area=department', 9)
    expect(html).toMatch(/title="僅負責人／主管可新增"/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>新增資料夾<\/button>/)
  })

  it('the department manager may create folders', () => {
    expect(renderApp('/files?area=department', 8)).not.toMatch(/<button[^>]*disabled=""[^>]*>新增資料夾<\/button>/)
  })
})

describe('Keyword search and category filter', () => {
  it('shows the result summary for an applied search', () => {
    const store = getFileStore()
    const base = store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    const extra = Array.from({ length: 8 }, (_, index) => ({ ...base, id: `kw-${index}`, name: `企劃_補充_${index}` }))
    store.commit([...store.getSnapshot(), ...extra])
    const page = mainText(renderApp('/files?q=企劃', 9))
    expect(page).toMatch(/找到 \d+ 筆符合「企劃」的檔案（個人檔案區）/)
    expect(page).toContain('清除搜尋')
  })

  it('finds 12 when 12 file names contain the keyword', () => {
    const store = getFileStore()
    const base = store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    const others = store.getSnapshot().filter((item) => !(item.area.type === 'personal' && item.area.ownerId === 9))
    const twelve = Array.from({ length: 12 }, (_, index) => ({ ...base, id: `kw-${index}`, name: `企劃_${index}` }))
    store.commit([...others, ...twelve])
    expect(mainText(renderApp('/files?q=企劃', 9))).toContain('找到 12 筆符合「企劃」的檔案（個人檔案區）')
  })

  it('shows the no-result screen', () => {
    const page = mainText(renderApp('/files?q=預算表2027', 9))
    expect(page).toContain('找到 0 筆符合「預算表2027」的檔案（個人檔案區）')
    expect(page).toContain('查無符合「預算表2027」的檔案')
    expect(page).toContain('請確認關鍵字是否正確，或改用其他關鍵字、調整分類篩選。')
  })
})
