import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { createDemoItems } from './demoData'
import { availability, BACKEND_UNSUPPORTED } from './availability'
import { menuEntries } from './menu'
import type { FileItem } from './types'

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const items = createDemoItems()
const summary = (entries: ReturnType<typeof menuEntries>) =>
  entries.map((entry) => `${entry.label}${entry.disabledReason ? ' (disabled)' : ''}`)

describe('Row action menu', () => {
  it('王小明 on a 業務部 file uploaded by 林冠宇', () => {
    const file = items.find((item) => item.area.type === 'department' && item.area.department === 'sales' && item.uploaderId === 10)!
    expect(summary(menuEntries(user(9), file.area, file))).toEqual([
      '預覽',
      '下載',
      '重新命名 (disabled)',
      '複製',
      '列印',
      '刪除檔案 (disabled)',
    ])
  })

  it('a DOCS item starts with 編輯 and download has Word and PDF', () => {
    const doc: FileItem = { ...items.find((item) => item.id === 'demo-u9-1')!, kind: 'doc', ext: '.docx' }
    const entries = menuEntries(user(9), doc.area, doc)
    expect(entries.map((entry) => entry.label)).toEqual(['編輯', '預覽', '下載', '重新命名', '複製', '列印', '刪除檔案'])
    expect(entries[2].submenu?.map((entry) => entry.label)).toEqual(['Word (.docx)', 'PDF'])
  })

  it('a folder has only rename and delete folder', () => {
    const folder = items.find((item) => item.id === 'demo-u9-meetings')!
    expect(summary(menuEntries(user(9), folder.area, folder))).toEqual(['重新命名', '刪除資料夾'])
  })

  it('availability adds reasons that are not about permission', () => {
    const file = items.find((item) => item.id === 'demo-u9-1')!
    const entries = menuEntries(user(9), file.area, file, (action) => (action === 'download' ? '示範資料，無實際檔案' : null))
    expect(entries.find((entry) => entry.action === 'download')?.disabledReason).toBe('示範資料，無實際檔案')
  })

  it('confidential file: 王小明 cannot preview, 陳志豪 can', () => {
    const secret = items.find((item) => item.id === 'demo-sales-3')!
    expect(menuEntries(user(9), secret.area, secret).find((entry) => entry.action === 'preview')?.disabledReason).not.toBeNull()
    expect(menuEntries(user(8), secret.area, secret).find((entry) => entry.action === 'preview')?.disabledReason).toBeNull()
  })
})

describe('Copy in backend mode', () => {
  // spectra-scenario: file-operations / Copy in backend mode
  it('後端的項目「複製」停用，原因為後端尚未支援', () => {
    const file: FileItem = { ...items.find((item) => item.id === 'demo-u9-1')!, remote: true }
    const copy = menuEntries(user(9), file.area, file, (action) => availability(file, action)).find((entry) => entry.action === 'copy')
    expect(copy?.disabledReason).toBe(BACKEND_UNSUPPORTED)
  })

  it('示範資料的「複製」不受影響', () => {
    const file = items.find((item) => item.id === 'demo-u9-1')!
    const copy = menuEntries(user(9), file.area, file, (action) => availability(file, action)).find((entry) => entry.action === 'copy')
    expect(copy?.disabledReason).toBeNull()
  })
})
