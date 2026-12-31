import { useSyncExternalStore } from 'react'
import type { SaveResult } from '../adminContext'
import type { DraftErrors } from '../data/rules'
import type { AdminTabId } from './openTabs'

/**
 * 新增／編輯頁籤的儲存狀態：是否正在儲存（寫入在排隊或執行中）、上一次沒成功的欄位錯誤與原因。
 * 放在模組層級（整個頁面一份），不放在表單或版面元件裡：儲存排隊時切到其他頁籤、甚至離開後臺，
 * 回來時表單仍是鎖定狀態，失敗原因也還在。
 * 依登入者（owner，使用者 id）分開記錄：換帳號後不會看到前一位的儲存中狀態與失敗原因，前一位晚完成的儲存也不交給新的版面。
 */
export interface TabSaveState {
  saving: boolean
  errors: DraftErrors
  /** 不屬於任何欄位的失敗原因（目標已不存在、沒有權限、寫入失敗），顯示在儲存按鈕上方 */
  reason: string | null
}

const IDLE: TabSaveState = { saving: false, errors: {}, reason: null }

type SaveKey = `${number}:${AdminTabId}`
const keyOf = (owner: number, id: AdminTabId): SaveKey => `${owner}:${id}`

let states = new Map<SaveKey, TabSaveState>()
const listeners = new Set<() => void>()

function set(owner: number, id: AdminTabId, next: TabSaveState) {
  const key = keyOf(owner, id)
  states = new Map(states)
  if (!next.saving && !next.reason && Object.keys(next.errors).length === 0) states.delete(key)
  else states.set(key, next)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function tabSaveState(owner: number, id: AdminTabId): TabSaveState {
  return states.get(keyOf(owner, id)) ?? IDLE
}

/** 讀取頁籤的儲存狀態，狀態改變時重新繪製 */
export function useTabSave(owner: number, id: AdminTabId): TabSaveState {
  return useSyncExternalStore(subscribe, () => tabSaveState(owner, id))
}

/** 修改欄位後清掉該欄位的錯誤與失敗原因 */
export function clearTabSaveErrors(owner: number, id: AdminTabId, fields: (keyof DraftErrors)[]) {
  const current = tabSaveState(owner, id)
  if (current.saving) return
  const errors = { ...current.errors }
  for (const field of fields) delete errors[field]
  set(owner, id, { saving: false, errors, reason: null })
}

/** 頁籤關閉時一併清掉 */
export function forgetTabSave(owner: number, id: AdminTabId) {
  if (states.has(keyOf(owner, id)) && !tabSaveState(owner, id).saving) set(owner, id, IDLE)
}

/**
 * 儲存完成時的處理者：目前掛載中、同一位登入者的後臺版面（關頁籤、提示、需要時回列表）。
 * 沒有掛載中的版面（已離開後臺），或掛載中的是另一位登入者的版面時，改用 startTabSave 的 whenAway。
 */
type Finisher = (id: AdminTabId, result: Extract<SaveResult, { ok: true }>) => void
let finisher: { owner: number; finish: Finisher } | null = null

/** 版面掛載時註冊，卸載時取消；回傳取消函式 */
export function registerSaveFinisher(owner: number, finish: Finisher): () => void {
  const next = { owner, finish }
  finisher = next
  return () => {
    if (finisher === next) finisher = null
  }
}

/**
 * 開始儲存：同一個頁籤已在儲存時不重複送出（回傳 null）。成功時交給目前掛載中的版面，沒有時交給 whenAway；
 * 失敗時把欄位錯誤與原因留在這個頁籤，草稿不動。
 */
export function startTabSave(
  owner: number,
  id: AdminTabId,
  run: () => Promise<SaveResult>,
  whenAway: Finisher,
): Promise<SaveResult> | null {
  if (tabSaveState(owner, id).saving) return null
  set(owner, id, { saving: true, errors: {}, reason: null })
  return run().then((result) => {
    if (result.ok) {
      set(owner, id, IDLE)
      ;(finisher?.owner === owner ? finisher.finish : whenAway)(id, result)
    } else {
      set(owner, id, { saving: false, errors: result.errors, reason: result.reason ?? null })
    }
    return result
  })
}

/** 測試用：清掉所有頁籤的儲存狀態 */
export function resetTabSaves() {
  states = new Map()
  finisher = null
  listeners.forEach((listener) => listener())
}
