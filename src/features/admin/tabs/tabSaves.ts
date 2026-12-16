import { useSyncExternalStore } from 'react'
import type { SaveResult } from '../adminContext'
import type { DraftErrors } from '../data/rules'
import type { AdminTabId } from './openTabs'

/**
 * 新增／編輯頁籤的儲存狀態：是否正在儲存（寫入在排隊或執行中）、上一次沒成功的欄位錯誤與原因。
 * 放在模組層級（整個頁面一份），不放在表單或版面元件裡：儲存排隊時切到其他頁籤、甚至離開後臺，
 * 回來時表單仍是鎖定狀態，失敗原因也還在。
 */
export interface TabSaveState {
  saving: boolean
  errors: DraftErrors
  /** 不屬於任何欄位的失敗原因（目標已不存在、沒有權限、寫入失敗），顯示在儲存按鈕上方 */
  reason: string | null
}

const IDLE: TabSaveState = { saving: false, errors: {}, reason: null }

let states = new Map<AdminTabId, TabSaveState>()
const listeners = new Set<() => void>()

function set(id: AdminTabId, next: TabSaveState) {
  states = new Map(states)
  if (!next.saving && !next.reason && Object.keys(next.errors).length === 0) states.delete(id)
  else states.set(id, next)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function tabSaveState(id: AdminTabId): TabSaveState {
  return states.get(id) ?? IDLE
}

/** 讀取頁籤的儲存狀態，狀態改變時重新繪製 */
export function useTabSave(id: AdminTabId): TabSaveState {
  return useSyncExternalStore(subscribe, () => tabSaveState(id))
}

/** 修改欄位後清掉該欄位的錯誤與失敗原因 */
export function clearTabSaveErrors(id: AdminTabId, fields: (keyof DraftErrors)[]) {
  const current = tabSaveState(id)
  if (current.saving) return
  const errors = { ...current.errors }
  for (const field of fields) delete errors[field]
  set(id, { saving: false, errors, reason: null })
}

/** 頁籤關閉時一併清掉 */
export function forgetTabSave(id: AdminTabId) {
  if (states.has(id) && !tabSaveState(id).saving) set(id, IDLE)
}

/**
 * 儲存完成時的處理者：目前掛載中的後臺版面（關頁籤、提示、需要時回列表）。
 * 沒有掛載中的版面（已離開後臺）時改用 startTabSave 的 whenAway。
 */
type Finisher = (id: AdminTabId, result: Extract<SaveResult, { ok: true }>) => void
let finisher: Finisher | null = null

/** 版面掛載時註冊，卸載時取消；回傳取消函式 */
export function registerSaveFinisher(next: Finisher): () => void {
  finisher = next
  return () => {
    if (finisher === next) finisher = null
  }
}

/**
 * 開始儲存：同一個頁籤已在儲存時不重複送出（回傳 null）。成功時交給目前掛載中的版面，沒有時交給 whenAway；
 * 失敗時把欄位錯誤與原因留在這個頁籤，草稿不動。
 */
export function startTabSave(id: AdminTabId, run: () => Promise<SaveResult>, whenAway: Finisher): Promise<SaveResult> | null {
  if (tabSaveState(id).saving) return null
  set(id, { saving: true, errors: {}, reason: null })
  return run().then((result) => {
    if (result.ok) {
      set(id, IDLE)
      ;(finisher ?? whenAway)(id, result)
    } else {
      set(id, { saving: false, errors: result.errors, reason: result.reason ?? null })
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
