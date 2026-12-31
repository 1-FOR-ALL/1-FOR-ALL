import { descendantsOf } from '../domain/listing'
import type { FileArea, FileItem } from '../domain/types'
import { ApiError } from '../../../lib/api/client'
import * as api from './apiCalls'
import { fileErrorMessage, ITEM_NOT_FOUND, type ErrorContext } from './apiErrors'
import type { ApiFileStore } from './apiFileStore'
import { fileItemOf } from './apiFiles'
import { PROJECT_NOT_CONNECTED } from '../domain/areaStatus'
import { DOC_CONFLICT, MISSING_SOURCE } from '../domain/messages'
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

/** 操作開始後已登出、換人或重新登入：停止，不顯示訊息（畫面已屬於新的登入） */
class SignedOutError extends Error {}

/**
 * 這次操作開始時的登入識別（ApiFileStore.writeSession）。每個請求送出前與回應回來後呼叫 check：
 * 已不是同一次登入就丟出 SignedOutError，停止後續請求、丟棄回應
 */
function sessionOf(store: ApiFileStore) {
  const session = store.writeSession()
  return {
    session,
    live: () => store.writeSession() === session,
    check() {
      if (store.writeSession() !== session) throw new SignedOutError()
    },
  }
}

type Session = ReturnType<typeof sessionOf>

/** 執行請求；錯誤轉成訊息。專案還沒接後端時直接回傳原因；登入已改變時回傳空訊息 */
async function attempt<T>(run: () => Promise<T>, context: ErrorContext = {}): Promise<ActionResult<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    if (error instanceof SignedOutError) return { ok: false, error: '' }
    if (error instanceof Error && error.message === PROJECT_NOT_CONNECTED) return { ok: false, error: PROJECT_NOT_CONNECTED }
    return failed(error, context)
  }
}

/** 新增的項目：先放進清單，背景重讀 */
function added(store: ApiFileStore, current: Session, area: FileArea, value: unknown): FileItem {
  current.check()
  const { item, uploaderName } = fileItemOf(value, area)
  void store.applyWrite(current.session, area, (list) => [...list.filter((other) => other.id !== item.id), item], {
    id: item.uploaderId,
    name: uploaderName,
  })
  return item
}

/** 改動的項目：先換掉清單裡的同一項，背景重讀 */
function replaced(store: ApiFileStore, current: Session, area: FileArea, value: unknown): FileItem {
  current.check()
  const { item } = fileItemOf(value, area)
  void store.applyWrite(current.session, area, (list) => list.map((other) => (other.id === item.id ? item : other)))
  return item
}

/** 檔案區還沒換成後端的區域前確認登入沒變（部門 id 可能要先讀 GET /api/departments） */
async function remoteFor(store: ApiFileStore, current: Session, area: FileArea): Promise<api.RemoteArea> {
  current.check()
  const remote = await remoteOf(store, area)
  current.check()
  return remote
}

const findItem = (store: ApiFileStore, id: string) => store.getSnapshot().find((item) => item.id === id)

export function remoteCreateFolder(
  store: ApiFileStore,
  area: FileArea,
  parentId: string | null,
  name: string,
): Promise<ActionResult<FileItem>> {
  const current = sessionOf(store)
  return attempt(
    async () => {
      const created = await api.createFolder(await remoteFor(store, current, area), parentId, name)
      return added(store, current, area, created)
    },
    { target: 'folder' },
  )
}

export async function remoteRename(store: ApiFileStore, id: string, name: string): Promise<ActionResult<FileItem>> {
  const target = findItem(store, id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  const current = sessionOf(store)
  return attempt(
    async () => {
      const renamed = await api.renameItem(id, name)
      return replaced(store, current, target.area, renamed)
    },
    { target: target.kind === 'folder' ? 'folder' : 'file' },
  )
}

/** 複製（後端 F2E05_projectData#9）：副本名稱由後端決定，成功後先加進清單 */
export async function remoteCopy(store: ApiFileStore, id: string): Promise<ActionResult<FileItem>> {
  const target = findItem(store, id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  const current = sessionOf(store)
  return attempt(async () => added(store, current, target.area, await api.copyItem(id)), { target: 'file' })
}

export async function remoteDelete(store: ApiFileStore, id: string): Promise<ActionResult<number>> {
  const items = store.getSnapshot()
  const target = items.find((item) => item.id === id)
  if (!target) return { ok: false, error: ITEM_NOT_FOUND }
  // 後端回 204 沒有數量：依目前清單計算資料夾連同內容的項目數
  const count = 1 + (target.kind === 'folder' ? descendantsOf(items, id).length : 0)
  const current = sessionOf(store)
  return attempt(async () => {
    await api.deleteItem(id)
    current.check()
    const gone = new Set([id, ...descendantsOf(items, id).map((item) => item.id)])
    void store.applyWrite(current.session, target.area, (list) => list.filter((item) => !gone.has(item.id)))
    return count
  })
}

export function remoteCreateDocument(
  store: ApiFileStore,
  area: FileArea,
  parentId: string | null,
  input: DocumentInput,
): Promise<ActionResult<FileItem>> {
  const current = sessionOf(store)
  return attempt(
    async () => {
      const created = await api.createDocument(await remoteFor(store, current, area), parentId, { ...input, title: input.title.trim() })
      return added(store, current, area, created)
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
  const current = sessionOf(store)
  const result = await attempt(
    async () => {
      const saved = await api.saveDocument(id, { ...input, title: input.title.trim() }, baseVersion)
      return replaced(store, current, target.area, saved)
    },
    { target: 'file' },
  )
  // 別人先存了新版：重讀清單，取得新的版本（編輯頁的「重新載入」另外讀最新內文）
  if (!result.ok && result.error === DOC_CONFLICT && current.live()) await store.reloadArea(target.area)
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
  const current = sessionOf(store)
  const result = await attempt(
    async () => {
      await api.dispatchFiles(fileIds, recipientIds, notify)
      return [] as FileItem[]
    },
    { during: 'dispatch' },
  )
  // 來源已被刪除：只重讀來源所在的檔案區，頁面再用 keepExisting 拿掉不存在的勾選。
  // 其他失敗（權限、對象無效、連線失敗）不重讀，錯誤訊息不必等所有檔案區讀完
  if (!result.ok && result.error === MISSING_SOURCE && current.live()) {
    const sources = store.getSnapshot().filter((item) => fileIds.includes(item.id))
    const areas = new Map(sources.map((item) => [JSON.stringify(item.area), item.area]))
    await Promise.all([...areas.values()].map((area) => store.reloadArea(area)))
  }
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
  const current = sessionOf(store)
  for (const [index, entry] of entries.entries()) {
    const { area, parentId } = entry.location
    // 登出、換人或重新登入：停止，不用新登入者的憑證送出剩下的檔案；剩下的都算沒上傳
    if (!current.live()) {
      failedEntries.push(...entries.slice(index))
      break
    }
    try {
      const created = await api.uploadFile(await remoteFor(store, current, area), parentId, {
        file: entry.file,
        name: entry.form.name.trim(),
        category: entry.form.category,
        version: entry.form.version.trim(),
        date: entry.form.date,
      })
      succeeded.push(added(store, current, area, created))
    } catch (error) {
      failedEntries.push(entry)
      if (error instanceof SignedOutError) continue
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
