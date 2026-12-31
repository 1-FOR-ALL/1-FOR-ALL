import { useEffect, useSyncExternalStore } from 'react'
import { isApiEnabled } from '../../../lib/api/client'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { listDirectory } from './apiCalls'

/**
 * 派發對象與姓名的人員名單（design：「派發對象與姓名改用通訊錄」）。
 * 後端模式讀 GET /api/directory（啟用中的員工）；示範模式是 mock 的使用者。不引用其他模組的通訊錄程式。
 */

export type DirectoryStatus = 'loading' | 'ready' | 'failed'

interface DirectoryState {
  status: DirectoryStatus
  users: readonly User[]
}

const DEMO: DirectoryState = { status: 'ready', users: mockUsers }
let state: DirectoryState = { status: 'loading', users: [] }
let started = false
let request = 0
const listeners = new Set<() => void>()

function set(next: DirectoryState) {
  state = next
  for (const listener of listeners) listener()
}

/** 讀取（或重新讀取）通訊錄；讀取失敗時保留先前讀到的名單 */
export async function reloadDirectory(): Promise<void> {
  started = true
  const mine = ++request
  if (state.status === 'failed') set({ ...state, status: 'loading' })
  try {
    const users = await listDirectory()
    if (mine === request) set({ status: 'ready', users })
  } catch {
    if (mine === request) set({ ...state, status: 'failed' })
  }
}

/** 目前讀到的人員（不觸發讀取）；示範模式是 mock 的使用者 */
export function directoryUsers(): readonly User[] {
  return isApiEnabled() ? state.users : mockUsers
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** React hook：人員名單與載入狀態；後端模式第一次使用時讀取 */
export function useDirectory(): DirectoryState & { reload: () => void } {
  const api = isApiEnabled()
  const current = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (api && !started) void reloadDirectory()
  }, [api])
  return { ...(api ? current : DEMO), reload: () => void reloadDirectory() }
}

/** 測試用：清除已讀到的名單 */
export function resetDirectory() {
  state = { status: 'loading', users: [] }
  started = false
  request += 1
}
