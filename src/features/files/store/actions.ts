import { today } from '../domain/format'
import { copyName, descendantsOf, fileNameTaken, folderNameTaken, freeName } from '../domain/listing'
import { bumpVersion, templateInfo, utf8Size } from '../domain/docs'
import type { DocTemplate, FileArea, FileItem } from '../domain/types'
import { releaseBlob } from './blobStore'
import { getFileStore } from './fileStore'
import type { User } from '../../../types'
import { can, canDeleteFolder } from '../domain/permissions'
import { folderExists } from '../domain/listing'

/** 存放位置的資料夾已被刪除（例如保持開著的上傳頁籤） */
export const MISSING_FOLDER = '存放位置的資料夾已不存在，請重新選擇存放位置'

/** 動作結果：驗證錯誤顯示在欄位下；saveFailed 表示 localStorage 寫入失敗 */
export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string; saveFailed?: boolean }

export const SAVE_FAILED = '儲存失敗：瀏覽器儲存空間不足或已停用，變更未儲存。'

let counter = 0
export function newId(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 6)}`
}

function commit<T>(next: FileItem[], value: T): ActionResult<T> {
  return getFileStore().commit(next) ? { ok: true, value } : { ok: false, error: SAVE_FAILED, saveFailed: true }
}

const items = () => getFileStore().getSnapshot()

export function createFolder(area: FileArea, parentId: string | null, rawName: string, userId: number): ActionResult<FileItem> {
  const name = rawName.trim()
  if (!name) return { ok: false, error: '請輸入資料夾名稱' }
  if (folderNameTaken(items(), area, parentId, name)) return { ok: false, error: '此位置已有同名資料夾，請改用其他名稱' }
  const folder: FileItem = {
    id: newId('folder'),
    kind: 'folder',
    area,
    parentId,
    name,
    ext: '',
    category: '資料夾',
    version: '',
    date: today(),
    size: 0,
    uploaderId: userId,
    confidential: false,
  }
  return commit([...items(), folder], folder)
}

export function renameItem(id: string, rawName: string): ActionResult<FileItem> {
  const target = items().find((item) => item.id === id)
  if (!target) return { ok: false, error: '找不到此項目' }
  const name = rawName.trim()
  if (!name) return { ok: false, error: target.kind === 'folder' ? '請輸入資料夾名稱' : '請輸入檔案名稱' }
  const taken =
    target.kind === 'folder'
      ? folderNameTaken(items(), target.area, target.parentId, name, id)
      : fileNameTaken(items(), target.area, target.parentId, name, target.ext, id)
  if (taken) return { ok: false, error: target.kind === 'folder' ? '此位置已有同名資料夾，請改用其他名稱' : '檔名已存在，請改用其他名稱' }
  // 文件（DOCS）的標題與檔名一致：編輯頁、預覽、列印、Word 都讀標題
  const renamed = { ...target, name, doc: target.doc ? { ...target.doc, title: name } : undefined }
  return commit(
    items().map((item) => (item.id === id ? renamed : item)),
    renamed,
  )
}

export function copyItem(id: string, userId: number): ActionResult<FileItem> {
  const target = items().find((item) => item.id === id)
  if (!target || target.kind === 'folder') return { ok: false, error: '找不到此檔案' }
  const name = copyName(items(), target.area, target.parentId, target.name, target.ext)
  const copy: FileItem = {
    ...target,
    id: newId('file'),
    name,
    date: today(),
    uploaderId: userId,
    doc: target.doc ? { ...target.doc, title: name } : undefined,
  }
  return commit([...items(), copy], copy)
}

/** 刪除項目（資料夾連同所有內容，裡面每個項目都要有刪除權限）；回傳刪除的項目數（含本身） */
export function deleteItem(id: string, user: User): ActionResult<number> {
  const target = items().find((item) => item.id === id)
  if (!target) return { ok: false, error: '找不到此項目' }
  const permission = target.kind === 'folder' ? canDeleteFolder(user, items(), target) : can(user, 'delete', target.area, target)
  if (!permission.allowed) return { ok: false, error: permission.reason }
  const removed = new Set([id, ...(target.kind === 'folder' ? descendantsOf(items(), id).map((item) => item.id) : [])])
  const removedItems = items().filter((item) => removed.has(item.id))
  const remaining = items().filter((item) => !removed.has(item.id))
  const result = commit(remaining, removed.size)
  if (result.ok) {
    for (const key of new Set(removedItems.map((item) => item.blobKey).filter((key): key is string => !!key))) {
      void releaseBlob(key, remaining)
    }
  }
  return result
}

/**
 * 新增檔案：寫入前用當下資料再檢查一次同名（含同一批內），表單驗證後才出現的同名檔案（例如其他分頁剛上傳）不會被寫入，
 * 放在 conflicts 回傳。
 */
export function addItems(newItems: FileItem[]): ActionResult<{ added: FileItem[]; conflicts: FileItem[] }> {
  const current = items()
  if (newItems.some((item) => !folderExists(current, item.area, item.parentId))) return { ok: false, error: MISSING_FOLDER }
  const added: FileItem[] = []
  const conflicts: FileItem[] = []
  for (const item of newItems) {
    const taken = item.kind !== 'folder' && fileNameTaken([...current, ...added], item.area, item.parentId, item.name, item.ext)
    if (taken) conflicts.push(item)
    else added.push(item)
  }
  if (added.length === 0) return { ok: true, value: { added, conflicts } }
  return commit([...current, ...added], { added, conflicts })
}

export function updateItem(updated: FileItem): ActionResult<FileItem> {
  if (!items().some((item) => item.id === updated.id)) return { ok: false, error: '找不到此項目' }
  return commit(
    items().map((item) => (item.id === updated.id ? updated : item)),
    updated,
  )
}

/** 派發：把檔案複製到每位對象的個人檔案區根目錄，同名時套用副本規則；上傳者維持派發者 */
export function dispatchFiles(fileIds: readonly string[], recipientIds: readonly number[], senderId: number): ActionResult<FileItem[]> {
  const sources = fileIds
    .map((id) => items().find((item) => item.id === id))
    .filter((item): item is FileItem => !!item && item.kind !== 'folder')
  const next = [...items()]
  const created: FileItem[] = []
  for (const recipientId of recipientIds) {
    const area: FileArea = { type: 'personal', ownerId: recipientId }
    for (const source of sources) {
      const name = freeName(next, area, null, source.name, source.ext)
      const copy: FileItem = {
        ...source,
        id: newId('file'),
        area,
        parentId: null,
        name,
        date: today(),
        uploaderId: senderId,
        confidential: false,
        doc: source.doc ? { ...source.doc, title: name } : undefined,
      }
      next.push(copy)
      created.push(copy)
    }
  }
  return commit(next, created)
}

export interface DocumentInput {
  template: DocTemplate
  title: string
  date: string
  body: string
}

/** 文件表單驗證：主題名稱、日期必填 */
export function validateDocument(input: DocumentInput): { title?: string; date?: string } {
  const errors: { title?: string; date?: string } = {}
  if (!input.title.trim()) errors.title = '請輸入主題名稱'
  if (!input.date) errors.date = '請選擇日期'
  return errors
}

/** 新增文件：建立 .docx 的 DOCS 項目，分類為模板名稱、版本 v1.0、大小為內文 UTF-8 位元組數 */
export function createDocument(area: FileArea, parentId: string | null, input: DocumentInput, userId: number): ActionResult<FileItem> {
  const title = input.title.trim()
  if (!folderExists(items(), area, parentId)) return { ok: false, error: MISSING_FOLDER }
  if (fileNameTaken(items(), area, parentId, title, '.docx')) return { ok: false, error: '檔名已存在，請改用其他名稱' }
  const doc: FileItem = {
    id: newId('doc'),
    kind: 'doc',
    area,
    parentId,
    name: title,
    ext: '.docx',
    category: templateInfo(input.template).category,
    version: 'v1.0',
    date: input.date,
    size: utf8Size(input.body),
    uploaderId: userId,
    confidential: false,
    doc: { template: input.template, title, date: input.date, body: input.body },
  }
  return commit([...items(), doc], doc)
}

/** 編輯文件：同一項目、版本次號 +1、日期改為今天 */
export function saveDocumentEdit(id: string, input: DocumentInput): ActionResult<FileItem> {
  const target = items().find((item) => item.id === id)
  if (!target || target.kind !== 'doc') return { ok: false, error: '找不到此文件' }
  const title = input.title.trim()
  if (fileNameTaken(items(), target.area, target.parentId, title, '.docx', id)) return { ok: false, error: '檔名已存在，請改用其他名稱' }
  const updated: FileItem = {
    ...target,
    name: title,
    version: bumpVersion(target.version),
    date: today(),
    size: utf8Size(input.body),
    doc: { template: input.template, title, date: input.date, body: input.body },
  }
  return updateItem(updated)
}
