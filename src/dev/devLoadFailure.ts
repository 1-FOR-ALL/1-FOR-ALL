import { useSyncExternalStore } from 'react'

/**
 * 開發用「模擬載入失敗」開關：存在 localStorage，重新整理後保留。
 * 用 useSyncExternalStore 讓開關（DevRoleSwitcher 旁）與資料層讀到同一個值。
 */
const STORAGE_KEY = 'eip.devLoadFailure'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setDevLoadFailure(value: boolean): void {
  if (value) localStorage.setItem(STORAGE_KEY, '1')
  else localStorage.removeItem(STORAGE_KEY)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 目前開關是否開啟；正式環境一律為 false */
export function useDevLoadFailure(): boolean {
  const value = useSyncExternalStore(subscribe, read, () => false)
  return import.meta.env.DEV && value
}

/** 不在 React 元件裡讀取（例如按「重新載入」時） */
export function isDevLoadFailure(): boolean {
  return import.meta.env.DEV && read()
}
