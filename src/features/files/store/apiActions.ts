import { descendantsOf } from '../domain/listing'
import type { FileArea, FileItem } from '../domain/types'
import { ApiError } from '../../../lib/api/client'
import * as api from './apiCalls'
import { fileErrorMessage, ITEM_NOT_FOUND, type ErrorContext } from './apiErrors'
import type { ApiFileStore } from './apiFileStore'
import { fileItemOf } from './apiFiles'
import { DOC_CONFLICT } from '../domain/messages'
import type { ActionResult, DocumentInput } from './actions'
import type { UploadEntry, UploadOutcome } from './upload'

/**
 * 後端模式的寫入動作（design：「寫入函式在後端模式改呼叫 API」）。actions.ts 在後端模式改呼叫這裡，回傳型別相同。
 * 同名、資料夾存在、專案封存、成員資格以後端回應為準；成功後重讀受影響的檔案區。
 */

/** 派發的上限（後端 dispatchSchema：檔案 1–20 個、對象 1–200 人） */
export const MAX_DISPATCH_FILES = 20
export const MAX_DISPATCH_RECIPIENTS = 200
export const DISPATCH_LIMIT = '一次最多派發 20 個檔案、200 位對象'

import { PROJECT_NOT_CONNECTED } from '../domain/areaStatus'

export { PROJECT_NOT_CONNECTED }

const failed = (error: unknown, context: ErrorContext = {}): { ok: false; error: string } => ({
  ok: false,
  // 401 交給登入機制，不另外顯示訊息
  error: fileErrorMessage(error, context) ?? '',
})

async function remoteOf(store: ApiFileStore, area: FileArea): Promise<api.RemoteArea> {
  const remote = await store.remoteArea(area)
  if (remote === null) throw new Error(PROJECT_NOT_CONNECTED)
  return remote
}

/** 執行請求；錯誤轉成訊息。專案還沒接後端時直接回傳原因 */
async function attempt<T>(run: () => Promise<T>, context: ErrorContext = {}): Promise<ActionResult<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    if (error instanceof Error && error.message === PROJECT_NOT_CONNECTED) return { ok: false, error: PROJECT_NOT_CONNECTED }
    return failed(error, context)
  }
}

/** 新增的項目：先放進清單，背景重讀 */
function added(store: ApiFileStore, area: FileArea, value: unknown): FileItem {
  const { item, uploaderName } = fileItemOf(value, area)
  void store.applyWrite(area, (list) => [...list.filter((other) => other.id !== item.id), item], {
    id: item.uploaderId,
    name: uploaderName,
  })
  return item
}

/** 改動的項目：先換掉清單裡的同一項，背景重讀 */
function replaced(store: ApiFileStore, area: FileArea, value: unknown): FileItem {
  const { item } = fileItemOf(value, area)
  void store.applyWrite(area, (list) => list.map((other) => (other.id === item.id ? item : other)))
  return item
}

const findItem = (store: ApiFileStore, id: string) => store.getSnapshot().find((item) => item.id === id)

export function remoteCreateFolder(
  store: ApiFileStore,
  area: FileArea,
  parentId: string | null,
  name: string,
): Promise<ActionResult<FileItem>> {
  return attempt(
    async () => {
      const created = await api.createFolder(await remoteOf(store, area), parentId, name)
      return added(store, area, created)
    },
    { target: 'folder' },
  )
}

export async function remoteRename(store: ApiFileStore, id: string, name: string): Promise<ActionResult<FileItem>> {
  const target = findItem(store, id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  return attempt(
    async () => {
      const renamed = await api.renameItem(id, name)
      return replaced(store, target.area, renamed)
    },
    { target: target.kind === 'folder' ? 'folder' : 'file' },
  )
}

/** 複製（後端 F2E05_projectData#9）：副本名稱由後端決定，成功後先加進清單 */
export async function remoteCopy(store: ApiFileStore, id: string): Promise<ActionResult<FileItem>> {
  const target = findItem(store, id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  return attempt(async () => added(store, target.area, await api.copyItem(id)), { target: 'file' })
}

export async function remoteDelete(store: ApiFileStore, id: string): Promise<ActionResult<number>> {
  const items = store.getSnapshot()
  const target = items.find((item) => item.id === id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  // 後端回 204 沒有數量：依目前清單計算資料夾連同內容的項目數
  const count = 1 + (target.kind === 'folder' ? descendantsOf(items, id).length : 0)
  return attempt(async () => {
    await api.deleteItem(id)
    const gone = new Set([id, ...descendantsOf(items, id).map((item) => item.id)])
    void store.applyWrite(target.area, (list) => list.filter((item) => !gone.has(item.id)))
    return count
  })
}

export function remoteCreateDocument(
  store: ApiFileStore,
  area: FileArea,
  parentId: string | null,
  input: DocumentInput,
): Promise<ActionResult<FileItem>> {
  return attempt(
    async () => {
      const created = await api.createDocument(await remoteOf(store, area), parentId, { ...input, title: input.title.trim() })
      return added(store, area, created)
    },
    { target: 'file' },
  )
}

export async function remoteSaveDocument(
  store: ApiFileStore,
  id: string,
  input: DocumentInput,
  baseVersion: string,
): Promise<ActionResult<FileItem>> {
  const target = findItem(store, id)
  if (!target || target.kind !== 'doc') return { ok: false, error: '找不到此文件' }
  const result = await attempt(
    async () => {
      const saved = await api.saveDocument(id, { ...input, title: input.title.trim() }, baseVersion)
      return replaced(store, target.area, saved)
    },
    { target: 'file' },
  )
  // 別人先存了新版：重讀清單，取得新的版本（「重新載入」才讀得到最新內容）
  if (!result.ok && result.error === DOC_CONFLICT) await store.reloadArea(target.area)
  return result
}

/** 派發：副本在對象的個人區，派發者看不到，成功時回傳空陣列 */
export async function remoteDispatch(
  store: ApiFileStore,
  fileIds: readonly string[],
  recipientIds: readonly number[],
  notify: boolean,
): Promise<ActionResult<FileItem[]>> {
  if (fileIds.length > MAX_DISPATCH_FILES || recipientIds.length > MAX_DISPATCH_RECIPIENTS) return { ok: false, error: DISPATCH_LIMIT }
  const result = await attempt(
    async () => {
      await api.dispatchFiles(fileIds, recipientIds, notify)
      return [] as FileItem[]
    },
    { during: 'dispatch' },
  )
  // 來源已被刪除：重讀後頁面用 keepExisting 拿掉不存在的勾選
  if (!result.ok) await store.reload()
  return result
}

/**
 * 上傳（design：「上傳一個檔案一個請求，依序送出」）：依使用者選擇的順序逐一上傳，不平行送出。
 * 同名列入 conflicts（也在 failed 裡，和示範模式相同），其他失敗列入 failed；每個成功的檔案立即加入清單，目標檔案區在背景重讀。
 * 失敗時的原因放在 saveError，顯示在失敗清單上方。
 */
export async function remoteUpload(store: ApiFileStore, entries: readonly UploadEntry[]): Promise<UploadOutcome> {
  const succeeded: FileItem[] = []
  const failedEntries: UploadEntry[] = []
  const conflicts: UploadEntry[] = []
  let reason: string | null = null
  for (const entry of entries) {
    const { area, parentId } = entry.location
    try {
      const created = await api.uploadFile(await remoteOf(store, area), parentId, {
        file: entry.file,
        name: entry.form.name.trim(),
        category: entry.form.category,
        version: entry.form.version.trim(),
        date: entry.form.date,
      })
      succeeded.push(added(store, area, created))
    } catch (error) {
      failedEntries.push(entry)
      if (error instanceof ApiError && error.code === 'NAME_TAKEN') {
        conflicts.push(entry)
        continue
      }
      const message =
        error instanceof Error && error.message === PROJECT_NOT_CONNECTED
          ? PROJECT_NOT_CONNECTED
          : fileErrorMessage(error, { target: 'file' })
      reason ??= message
    }
  }
  return {
    succeeded,
    failed: failedEntries,
    conflicts,
    ...(reason ? { saveError: `${reason}。以下檔案上傳失敗，請重新上傳：` } : {}),
  }
}
