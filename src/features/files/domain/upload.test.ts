import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { createDemoItems } from './demoData'
import { canUseProjectArea, fileProjects } from './projects'
import { storageLocations } from './locations'
import {
  addSelected,
  canGoNext,
  countError,
  firstErrorPage,
  initialForm,
  oversizeMessage,
  validateForms,
  validVersion,
  type UploadForm,
} from './upload'

const MB = 1024 * 1024
const files = (count: number, size = MB) => Array.from({ length: count }, (_, index) => ({ name: `f${index}.pdf`, size }))
/** 檔案管理的 6 個示範專案（示範檔案掛在這些 id 底下）；清單和名稱來自專案管理，用管理員身分才看得到全部 */
const DEMO_PROJECT_IDS = ['q4-campaign', 'eip-revamp', 'budget-2027', 'alpha-launch', 'cs-system', 'office-move']
const demoProjects = fileProjects(mockUsers.find((candidate) => candidate.role === 'admin')!).filter((project) =>
  DEMO_PROJECT_IDS.includes(project.id),
)

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!

// spectra-scenario: file-upload / Limits
// spectra-scenario: file-upload / Limits / selection outcomes
describe('Choose files with size and count limits', () => {
  it('1 file of 12.4 MB is listed and next is enabled', () => {
    const { selected, oversized } = addSelected([], [{ name: 'a.pptx', size: 12.4 * MB }])
    expect(selected).toHaveLength(1)
    expect(oversized).toEqual([])
    expect(canGoNext(selected.length)).toBe(true)
  })

  it('1 file of 128 MB is not listed and shows the size', () => {
    const { selected, oversized } = addSelected([], [{ name: 'big.mov', size: 128 * MB }])
    expect(selected).toEqual([])
    expect(oversizeMessage(oversized[0].size)).toContain('此檔案為 128MB')
  })

  it('12 files of 1 MB: error asks to remove 2 and next is disabled', () => {
    const { selected } = addSelected([], files(12))
    expect(countError(selected.length)).toContain('請移除 2 個檔案後再繼續')
    expect(canGoNext(selected.length)).toBe(false)
  })

  it('10 files of 1 MB: next enabled', () => {
    expect(countError(10)).toBeNull()
    expect(canGoNext(10)).toBe(true)
  })

  it('0 files: next disabled', () => {
    expect(canGoNext(0)).toBe(false)
  })

  it('exactly 50MB is accepted', () => {
    expect(addSelected([], [{ name: 'edge.zip', size: 52_428_800 }]).selected).toHaveLength(1)
    expect(addSelected([], [{ name: 'edge.zip', size: 52_428_801 }]).selected).toHaveLength(0)
  })
})

describe('Fill in information per file', () => {
  const items = createDemoItems()
  const locations = storageLocations(user(9), items, demoProjects, null)
  const personal = locations[0].key

  // 規格「version values」範例表：留白可上傳，有填才檢查 v主.次
  it.each([
    ['', true],
    ['v1.0', true],
    ['v12.3', true],
    ['1.0', false],
    ['v1', false],
    ['v1.0.2', false],
  ])('version %j accepted: %s', (version, accepted) => {
    const form = { ...initialForm('a.pdf', personal, '2026-12-06'), category: '報告', version }
    expect(validateForms([form], ['a.pdf'], items, locations)[0].version === undefined).toBe(accepted)
  })

  it.each([
    ['v1.0', true],
    ['v12.3', true],
    ['1.0', false],
    ['v1', false],
    ['v1.0.2', false],
  ])('version %s valid: %s', (input, valid) => {
    expect(validVersion(input)).toBe(valid)
  })

  it('card 5 of 10 with an empty category jumps to page 2', () => {
    const names = files(10).map((file) => file.name)
    const forms: UploadForm[] = names.map((name) => ({ ...initialForm(name, personal, '2026-12-06'), category: '報告' }))
    forms[4] = { ...forms[4], category: '' }
    const errors = validateForms(forms, names, items, locations)
    expect(errors[4]).toEqual({ category: '請選擇分類' })
    expect(firstErrorPage(errors)).toBe(2)
  })

  it('an empty version is accepted; a malformed one is not', () => {
    const base = { ...initialForm('a.pdf', personal, '2026-12-06'), category: '報告' }
    expect(validateForms([{ ...base, version: '' }], ['a.pdf'], items, locations)[0]).toEqual({})
    expect(validateForms([{ ...base, version: '1.0' }], ['a.pdf'], items, locations)[0].version).toBeDefined()
  })

  // 審查（#152 zxc 建議 2）：後端的上限先在前端檢查，不顯示英文的驗證訊息
  it.each([
    ['v9999.9999', true],
    ['v10000.0', false],
    ['v1.10000', false],
  ])('version %s within the backend limit of 4 digits per part: %s', (input, valid) => {
    expect(validVersion(input)).toBe(valid)
  })

  it('a name over 100 characters and a date outside 1900–2100 are rejected with the limit', () => {
    const base = { ...initialForm('a.pdf', personal, '2026-12-06'), category: '報告' }
    expect(validateForms([{ ...base, name: 'a'.repeat(100) }], ['a.pdf'], items, locations)[0]).toEqual({})
    expect(validateForms([{ ...base, name: 'a'.repeat(101) }], ['a.pdf'], items, locations)[0].name).toBe('名稱最多 100 字')
    expect(validateForms([{ ...base, date: '1899-12-31' }], ['a.pdf'], items, locations)[0].date).toBe(
      '日期需介於 1900-01-01 到 2100-12-31',
    )
    expect(validateForms([{ ...base, date: '2101-01-01' }], ['a.pdf'], items, locations)[0].date).toBe(
      '日期需介於 1900-01-01 到 2100-12-31',
    )
    expect(validateForms([{ ...base, date: '2100-12-31' }], ['a.pdf'], items, locations)[0]).toEqual({})
  })

  it('a name existing in the chosen location is rejected', () => {
    const forms = [{ ...initialForm('年度企劃書_草稿.docx', personal, '2026-12-06'), category: '企劃' }]
    expect(validateForms(forms, ['年度企劃書_草稿.docx'], items, locations)[0].name).toBe('檔名已存在，請改用其他名稱')
  })

  it('admin location options list every department', () => {
    const admin = mockUsers.find((candidate) => candidate.role === 'admin')!
    const labels = storageLocations(admin, items, demoProjects, null).map((location) => location.label)
    expect(labels.slice(7)).toEqual(['人資部檔案區', '財務部檔案區', '業務部檔案區', '行銷部檔案區', '資訊部檔案區'])
  })

  it('location options: personal, the projects the user may upload to, and the department', () => {
    // 傳入全部示範專案時，只列出使用者能上傳的專案（成員才可以）
    const own = demoProjects.filter((project) => canUseProjectArea(user(9), { type: 'project', projectId: project.id }))
    expect(own.length).toBeLessThan(demoProjects.length)
    expect(locations.map((location) => location.label)).toEqual([
      '個人檔案區',
      ...own.map((project) => `專案檔案區／${project.name}`),
      '業務部檔案區',
    ])
    expect(demoProjects.map((project) => project.id)).toEqual(DEMO_PROJECT_IDS)
    expect(storageLocations(user(1), items, demoProjects, null)).toHaveLength(12)
  })
})
