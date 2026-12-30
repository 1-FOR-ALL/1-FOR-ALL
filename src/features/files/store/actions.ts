import { dateOutOfRange, DATE_OUT_OF_RANGE, DOC_BODY_MAX, DOC_BODY_TOO_LONG, NAME_TOO_LONG, nameTooLong } from '../domain/limits'
import { today } from '../domain/format'
import { copyName, descendantsOf, fileNameTaken, folderNameTaken, freeName } from '../domain/listing'
import { bumpVersion, templateInfo, utf8Size } from '../domain/docs'
import type { DocTemplate, FileArea, FileItem } from '../domain/types'
import { releaseBlob } from './blobStore'
import { getApiFileStore, getFileStore } from './fileStore'
import {
  remoteCopy,
  remoteCreateDocument,
  remoteCreateFolder,
  remoteDelete,
  remoteDispatch,
  remoteRename,
  remoteSaveDocument,
} from './apiActions'
import type { User } from '../../../types'
import { NOT_PROJECT_MEMBER, can, canDeleteFolder } from '../domain/permissions'
import { folderExists } from '../domain/listing'
import { areaArchived, canUseProjectArea } from '../domain/projects'
import { findUser } from '../domain/users'
import { DOC_CONFLICT, FILE_NAME_TAKEN, FOLDER_NAME_TAKEN, MISSING_FOLDER, MISSING_SOURCE, PROJECT_ARCHIVED } from '../domain/messages'

export { DOC_CONFLICT, MISSING_FOLDER, MISSING_SOURCE, PROJECT_ARCHIVED }

/** 動作結果：驗證錯誤顯示在欄位下；saveFailed 表示 localStorage 寫入失敗 */
export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string; saveFailed?: boolean }

export const SAVE_FAILED = '儲存失敗：瀏覽器儲存空間不足或已停用，變更未儲存。'

let counter = 0
export function newId(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 6)}`
}

/** 一次動作的結果：驗證失敗回傳錯誤不寫入；next 為要寫入的完整清單，null 代表不必寫入 */
type Plan<T> = { ok: false; error: string } | { ok: true; next: FileItem[] | null; value: T }

/**
 * 在寫入交易裡執行動作：plan 拿到的是 localStorage 的最新清單（含其他分頁剛存的資料），
 * 驗證與產生新清單都用這份資料，不會用這個分頁的舊清單覆蓋其他分頁的變更。
 */
async function change<T>(plan: (items: readonly FileItem[]) => Plan<T>): Promise<ActionResult<T>> {
  const outcome = await getFileStore().transact((current) => {
    const planned = plan(current)
    return { next: planned.ok ? planned.next : null, result: planned }
  })
  if (!outcome.saved) return { ok: false, error: SAVE_FAILED, saveFailed: true }
  const planned = outcome.result
  return planned.ok ? { ok: true, value: planned.value } : { ok: false, error: planned.error }
}

function save<T>(next: FileItem[], value: T): Plan<T> {
  return { ok: true, next, value }
}

/**
 * 封存的專案只能檢視：每個寫入動作在交易裡用專案的最新狀態檢查它會動到的檔案區
 * （新增的目的地、被改名／刪除／複製／派發的項目所在的檔案區），畫面開著時專案在別處被封存也擋得住。
 */
const archivedWrite = { ok: false as const, error: PROJECT_ARCHIVED }
function writesArchived(...areas: readonly FileArea[]): boolean {
  return areas.some(areaArchived)
}

/**
 * 專案檔案區只有專案成員和管理員能寫入：同樣在交易裡用專案目前的成員檢查，
 * 頁面或對話框開著時被移出專案也擋得住。個人、部門檔案區不在這裡判斷。
 */
const outsiderWrite = { ok: false as const, error: NOT_PROJECT_MEMBER }
function writesAsOutsider(userId: number, ...areas: readonly FileArea[]): boolean {
  const user = findUser(userId)
  return areas.some((area) => area.type === 'project' && (!user || !canUseProjectArea(user, area)))
}

export function createFolder(area: FileArea, parentId: string | null, rawName: string, userId: number): Promise<ActionResult<FileItem>> {
  const remote = getApiFileStore()
  if (remote) {
    const name = rawName.trim()
    if (!name) return Promise.resolve({ ok: false, error: '請輸入資料夾名稱' })
    if (nameTooLong(name)) return Promise.resolve({ ok: false, error: NAME_TOO_LONG })
    return remoteCreateFolder(remote, area, parentId, name)
  }
  return change((items) => {
    const name = rawName.trim()
    if (!name) return { ok: false, error: '請輸入資料夾名稱' }
    if (nameTooLong(name)) return { ok: false, error: NAME_TOO_LONG }
    if (writesArchived(area)) return archivedWrite
    if (writesAsOutsider(userId, area)) return outsiderWrite
    // 上層必須是這個檔案區裡還存在的資料夾（例如換帳號後打開前一個帳號的資料夾連結）
    if (!folderExists(items, area, parentId)) return { ok: false, error: MISSING_FOLDER }
    if (folderNameTaken(items, area, parentId, name)) return { ok: false, error: FOLDER_NAME_TAKEN }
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
    return save([...items, folder], folder)
  })
}

export function renameItem(id: string, rawName: string, userId: number): Promise<ActionResult<FileItem>> {
  const remote = getApiFileStore()
  if (remote) {
    const name = rawName.trim()
    const target = remote.getSnapshot().find((item) => item.id === id)
    if (target && !name) return Promise.resolve({ ok: false, error: target.kind === 'folder' ? '請輸入資料夾名稱' : '請輸入檔案名稱' })
    if (nameTooLong(name)) return Promise.resolve({ ok: false, error: NAME_TOO_LONG })
    return remoteRename(remote, id, name)
  }
  return change((items) => {
    const target = items.find((item) => item.id === id)
    if (!target) return { ok: false, error: '找不到此項目' }
    if (writesArchived(target.area)) return archivedWrite
    if (writesAsOutsider(userId, target.area)) return outsiderWrite
    const name = rawName.trim()
    if (!name) return { ok: false, error: target.kind === 'folder' ? '請輸入資料夾名稱' : '請輸入檔案名稱' }
    if (nameTooLong(name)) return { ok: false, error: NAME_TOO_LONG }
    const taken =
      target.kind === 'folder'
        ? folderNameTaken(items, target.area, target.parentId, name, id)
        : fileNameTaken(items, target.area, target.parentId, name, target.ext, id)
    if (taken) return { ok: false, error: target.kind === 'folder' ? FOLDER_NAME_TAKEN : FILE_NAME_TAKEN }
    // 文件（DOCS）的標題與檔名一致：編輯頁、預覽、列印、Word 都讀標題
    const renamed = { ...target, name, doc: target.doc ? { ...target.doc, title: name } : undefined }
    return save(
      items.map((item) => (item.id === id ? renamed : item)),
      renamed,
    )
  })
}

export function copyItem(id: string, userId: number): Promise<ActionResult<FileItem>> {
  const remote = getApiFileStore()
  if (remote) return remoteCopy(remote, id)
  return change((items) => {
    const target = items.find((item) => item.id === id)
    if (!target || target.kind === 'folder') return { ok: false, error: '找不到此檔案' }
    if (writesArchived(target.area)) return archivedWrite
    if (writesAsOutsider(userId, target.area)) return outsiderWrite
    const name = copyName(items, target.area, target.parentId, target.name, target.ext)
    const copy: FileItem = {
      ...target,
      id: newId('file'),
      name,
      date: today(),
      uploaderId: userId,
      doc: target.doc ? { ...target.doc, title: name } : undefined,
      dispatchNotice: undefined,
    }
    return save([...items, copy], copy)
  })
}

/** 刪除項目（資料夾連同所有內容，裡面每個項目都要有刪除權限）；回傳刪除的項目數（含本身） */
export async function deleteItem(id: string, user: User): Promise<ActionResult<number>> {
  const remote = getApiFileStore()
  if (remote) return remoteDelete(remote, id)
  let blobKeys: string[] = []
  const result = await change((items) => {
    const target = items.find((item) => item.id === id)
    if (!target) return { ok: false, error: '找不到此項目' }
    if (writesArchived(target.area)) return archivedWrite
    const permission = target.kind === 'folder' ? canDeleteFolder(user, items, target) : can(user, 'delete', target.area, target)
    if (!permission.allowed) return { ok: false, error: permission.reason }
    const removed = new Set([id, ...(target.kind === 'folder' ? descendantsOf(items, id).map((item) => item.id) : [])])
    blobKeys = [
      ...new Set(
        items
          .filter((item) => removed.has(item.id))
          .map((item) => item.blobKey)
          .filter((key): key is string => !!key),
      ),
    ]
    return save(
      items.filter((item) => !removed.has(item.id)),
      removed.size,
    )
  })
  if (result.ok) {
    const remaining = getFileStore().getSnapshot()
    for (const key of blobKeys) void releaseBlob(key, remaining)
  }
  return result
}

/**
 * 新增檔案：寫入前用當下資料再檢查一次同名（含同一批內），表單驗證後才出現的同名檔案（例如其他分頁剛上傳）不會被寫入，
 * 放在 conflicts 回傳。
 */
export function addItems(newItems: FileItem[]): Promise<ActionResult<{ added: FileItem[]; conflicts: FileItem[] }>> {
  return change((current) => {
    if (writesArchived(...newItems.map((item) => item.area))) return archivedWrite
    // 新增的項目以上傳者為準
    if (newItems.some((item) => writesAsOutsider(item.uploaderId, item.area))) return outsiderWrite
    if (newItems.some((item) => !folderExists(current, item.area, item.parentId))) return { ok: false, error: MISSING_FOLDER }
    const added: FileItem[] = []
    const conflicts: FileItem[] = []
    for (const item of newItems) {
      const taken = item.kind !== 'folder' && fileNameTaken([...current, ...added], item.area, item.parentId, item.name, item.ext)
      if (taken) conflicts.push(item)
      else added.push(item)
    }
    if (added.length === 0) return { ok: true, next: null, value: { added, conflicts } }
    return save([...current, ...added], { added, conflicts })
  })
}

export function updateItem(updated: FileItem): Promise<ActionResult<FileItem>> {
  return change((items) => {
    const target = items.find((item) => item.id === updated.id)
    if (!target) return { ok: false, error: '找不到此項目' }
    if (writesArchived(target.area, updated.area)) return archivedWrite
    return save(
      items.map((item) => (item.id === updated.id ? updated : item)),
      updated,
    )
  })
}

/** ids 裡目前還存在的項目（依最新讀到的清單），例如派發失敗後拿掉已被刪除的勾選 */
export function keepExisting(ids: readonly string[]): string[] {
  const existing = new Set(
    getFileStore()
      .getSnapshot()
      .map((item) => item.id),
  )
  return ids.filter((id) => existing.has(id))
}

/**
 * 派發：把檔案複製到每位對象的個人檔案區根目錄，同名時套用副本規則；上傳者維持派發者。
 * notify 為 true 時，每位對象這次收到的檔案記下同一個 dispatchNotice，對方的通知鈴鐺會出現一則通知。
 */
export function dispatchFiles(
  fileIds: readonly string[],
  recipientIds: readonly number[],
  senderId: number,
  { notify = false, now = new Date() }: { notify?: boolean; now?: Date } = {},
): Promise<ActionResult<FileItem[]>> {
  const remote = getApiFileStore()
  if (remote) return remoteDispatch(remote, fileIds, recipientIds, notify)
  return change((items) => {
    const sources = fileIds.map((id) => items.find((item) => item.id === id && item.kind !== 'folder'))
    // 選好檔案後來源被刪除（例如其他分頁）：整批不派發，請使用者重新選取
    if (sources.some((item) => !item)) return { ok: false, error: MISSING_SOURCE }
    // 封存的專案不能再派發裡面的檔案
    if (writesArchived(...(sources as FileItem[]).map((item) => item.area))) return archivedWrite
    if (writesAsOutsider(senderId, ...(sources as FileItem[]).map((item) => item.area))) return outsiderWrite
    const next = [...items]
    const created: FileItem[] = []
    for (const recipientId of recipientIds) {
      const area: FileArea = { type: 'personal', ownerId: recipientId }
      const dispatchNotice = notify ? { batchId: newId('dispatch'), senderId, at: now.toISOString() } : undefined
      for (const source of sources as FileItem[]) {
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
          dispatchNotice,
        }
        next.push(copy)
        created.push(copy)
      }
    }
    return save(next, created)
  })
}

export interface DocumentInput {
  template: DocTemplate
  title: string
  date: string
  body: string
}

export type DocumentErrors = { title?: string; date?: string; body?: string }

/** 文件表單驗證：主題名稱、日期必填；主題名稱、內文字數與日期範圍不超過後端的上限 */
export function validateDocument(input: DocumentInput): DocumentErrors {
  const errors: DocumentErrors = {}
  if (!input.title.trim()) errors.title = '請輸入主題名稱'
  else if (nameTooLong(input.title)) errors.title = NAME_TOO_LONG
  if (!input.date) errors.date = '請選擇日期'
  else if (dateOutOfRange(input.date)) errors.date = DATE_OUT_OF_RANGE
  if (input.body.length > DOC_BODY_MAX) errors.body = DOC_BODY_TOO_LONG
  return errors
}

/** 有任何一項錯誤 */
export const hasDocumentErrors = (errors: DocumentErrors) => Boolean(errors.title || errors.date || errors.body)

/** 新增文件：建立 .docx 的 DOCS 項目，分類為模板名稱、版本 v1.0、大小為內文 UTF-8 位元組數 */
export function createDocument(
  area: FileArea,
  parentId: string | null,
  input: DocumentInput,
  userId: number,
): Promise<ActionResult<FileItem>> {
  const remote = getApiFileStore()
  if (remote) return remoteCreateDocument(remote, area, parentId, input)
  return change((items) => {
    const title = input.title.trim()
    if (writesArchived(area)) return archivedWrite
    if (writesAsOutsider(userId, area)) return outsiderWrite
    if (!folderExists(items, area, parentId)) return { ok: false, error: MISSING_FOLDER }
    if (fileNameTaken(items, area, parentId, title, '.docx')) return { ok: false, error: FILE_NAME_TAKEN }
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
    return save([...items, doc], doc)
  })
}

/**
 * 編輯文件：同一項目、版本次號 +1、日期改為今天。
 * baseVersion 為開始編輯時的版本：文件已被存成其他版本（例如另一個分頁）時不儲存，回傳 DOC_CONFLICT，
 * 避免用舊表單的內容蓋掉別人剛存的新內容。重新命名不改版本，不算衝突。
 */
export function saveDocumentEdit(id: string, input: DocumentInput, baseVersion: string, userId: number): Promise<ActionResult<FileItem>> {
  const remote = getApiFileStore()
  if (remote) return remoteSaveDocument(remote, id, input, baseVersion)
  return change((items) => {
    const target = items.find((item) => item.id === id)
    if (!target || target.kind !== 'doc') return { ok: false, error: '找不到此文件' }
    // 以專案的最新狀態為準：頁面開著時專案可能已在別處封存
    if (writesArchived(target.area)) return archivedWrite
    if (writesAsOutsider(userId, target.area)) return outsiderWrite
    if (target.version !== baseVersion) return { ok: false, error: DOC_CONFLICT }
    const title = input.title.trim()
    if (fileNameTaken(items, target.area, target.parentId, title, '.docx', id)) return { ok: false, error: FILE_NAME_TAKEN }
    const updated: FileItem = {
      ...target,
      name: title,
      version: bumpVersion(target.version),
      date: today(),
      size: utf8Size(input.body),
      doc: { template: input.template, title, date: input.date, body: input.body },
    }
    return save(
      items.map((item) => (item.id === id ? updated : item)),
      updated,
    )
  })
}
