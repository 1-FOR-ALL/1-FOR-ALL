import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import type { FileArea } from '../domain/types'
import { fileItemOf, type FileItemDto } from './apiFiles'

const personal: FileArea = { type: 'personal', ownerId: 3 }

/** 後端 GET /api/files 的一個項目；各案例只覆寫要測的欄位 */
function dto(overrides: Partial<Record<keyof FileItemDto, unknown>> = {}): FileItemDto {
  return {
    id: '12',
    kind: 'file',
    area: 'personal',
    department_id: null,
    project_id: null,
    parent_id: null,
    name: '報告',
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-12-01',
    size: 2048,
    mime_type: 'application/pdf',
    template: null,
    confidential: false,
    uploader_id: '3',
    uploader_name: '王小明',
    created_at: '2026-12-01T02:00:00.000Z',
    updated_at: '2026-12-01T02:00:00.000Z',
    ...overrides,
  } as FileItemDto
}

describe('fileItemOf', () => {
  // spectra-scenario: file-backend / Field conversion
  // spectra-scenario: file-backend / Field conversion / field conversion
  it.each([
    ['id 與 parent_id', { id: '12', parent_id: null }, { id: '12', parentId: null }],
    ['文件一律顯示 .docx', { kind: 'doc', ext: '' }, { kind: 'doc', ext: '.docx' }],
    [
      '資料夾日期用台北時間的建立時間',
      { kind: 'folder', ext: '', category: null, date: null, created_at: '2026-12-30T17:30:00Z' },
      { category: '資料夾', date: '2026-12-31' },
    ],
    ['null 的版本與大小', { version: null, size: null }, { version: '', size: 0 }],
    ['上傳者 id 轉數字', { uploader_id: '7', uploader_name: '陳志豪' }, { uploaderId: 7 }],
    ['MIME type', { mime_type: 'application/pdf' }, { mimeType: 'application/pdf' }],
  ])('%s', (_label, input, expected) => {
    const { item } = fileItemOf(dto(input), personal)
    expect(item).toMatchObject(expected)
    expect(item.remote).toBe(true)
    expect(item.area).toEqual(personal)
  })

  // spectra-scenario: file-backend / Field conversion / field conversion
  it('回傳上傳者姓名', () => {
    expect(fileItemOf(dto({ uploader_id: '7', uploader_name: '陳志豪' }), personal).uploaderName).toBe('陳志豪')
  })

  it('子資料夾的 parent_id 保留為字串', () => {
    expect(fileItemOf(dto({ parent_id: '5' }), personal).item.parentId).toBe('5')
  })

  it('沒有 MIME type 時不帶 mimeType', () => {
    expect(fileItemOf(dto({ mime_type: null }), personal).item.mimeType).toBeUndefined()
  })

  it('一般檔案沒有分類時為空字串', () => {
    expect(fileItemOf(dto({ category: null }), personal).item.category).toBe('')
  })

  it.each([
    ['缺 id', { id: undefined }],
    ['uploader_id 是物件', { uploader_id: { id: 7 } }],
    ['kind 不認得', { kind: 'link' }],
    ['uploader_id 不是正整數', { uploader_id: '0' }],
    ['資料夾沒有建立時間', { kind: 'folder', date: null, created_at: 'yesterday' }],
  ])('%s時丟出格式錯誤', (_label, input) => {
    let caught: unknown
    try {
      fileItemOf(dto(input), personal)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(0)
    expect((caught as ApiError).message).toBe('伺服器回應的格式不正確')
  })
})

describe('fileItemOf: backend permission flags', () => {
  // spectra-scenario: file-backend / Field conversion / field conversion
  it('keeps can_open, can_edit and can_dispatch with the item', () => {
    const { item } = fileItemOf(dto({ can_open: false, can_edit: false, can_dispatch: true }), personal)
    expect(item.access).toEqual({ open: false, edit: false, dispatch: true })
  })

  it('a missing flag counts as allowed', () => {
    expect(fileItemOf(dto(), personal).item.access).toEqual({ open: true, edit: true, dispatch: true })
  })

  it('a flag that is present but not a boolean counts as denied', () => {
    expect(fileItemOf(dto({ can_open: null, can_edit: 0, can_dispatch: 'false' }), personal).item.access).toEqual({
      open: false,
      edit: false,
      dispatch: false,
    })
    expect(fileItemOf(dto({ can_open: 'true', can_edit: 1, can_dispatch: true }), personal).item.access).toEqual({
      open: false,
      edit: false,
      dispatch: true,
    })
  })
})
