import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { readApiSession, subscribeApiSession, tokenFingerprint } from '../../../auth/apiSession'
import { ApiError, isApiEnabled } from '../../../lib/api/client'
import { fetchProfile, type ApiProfile } from './profileApi'
import { useAccount } from './useAccount'

/*
 * 個人資訊頁、帳號資訊首頁、編輯頁用的員工編號、職稱、Email、電話。
 * 示範模式：帳號資料（mock 為底、eip.account.v1 覆蓋）。
 * 後端模式：GET /api/auth/me。結果放在模組層級，以「登入者 id＋登入憑證」為鍵，三個頁面共用，切換頁面不重複請求；
 * 換帳號或換憑證時丟掉前一份、取消舊請求，晚到的舊回應不採用。重新載入（retry）才重讀。
 */

export type ProfileView =
  | { status: 'loading' }
  | { status: 'ready'; profile: ApiProfile }
  /** 讀取失敗（401 除外）。只有還沒讀到資料時才會失敗：讀到之後不再重讀，換帳號或換憑證時是新的一份 */
  | { status: 'failed'; error: string }

interface Entry {
  key: string
  state: ProfileView
  controller: AbortController
}

const LOADING: ProfileView = { status: 'loading' }
let entry: Entry | null = null
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

/** 登入憑證換了也要重新繪製：鍵跟著換，畫面改顯示新的那一份 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const unsubscribeSession = subscribeApiSession(listener)
  return () => {
    listeners.delete(listener)
    unsubscribeSession()
  }
}

function keyOf(userId: number): string {
  const session = readApiSession()
  return `${userId}:${session ? tokenFingerprint(session.token) : ''}`
}

function start(target: Entry) {
  target.controller.abort()
  const controller = new AbortController()
  target.controller = controller
  fetchProfile(controller.signal).then(
    (profile) => {
      if (entry !== target || controller.signal.aborted) return
      target.state = { status: 'ready', profile }
      notify()
    },
    (error: unknown) => {
      if (entry !== target || controller.signal.aborted) return
      // 401：共用的登入流程會登出，不顯示錯誤
      if (error instanceof ApiError && error.status === 401) return
      const message = error instanceof Error ? error.message : String(error)
      target.state = { status: 'failed', error: message }
      notify()
    },
  )
}

/** 這個鍵還沒有讀過（或已換人、換憑證）時開始讀取 */
function ensure(key: string) {
  if (entry?.key === key) return
  entry?.controller.abort()
  entry = { key, state: LOADING, controller: new AbortController() }
  start(entry)
  notify()
}

function retry(key: string) {
  if (entry?.key !== key || entry.state.status !== 'failed') return
  entry.state = LOADING
  start(entry)
  notify()
}

/** 讀到的個人資料；讀取中、失敗時為 undefined */
export function profileOf(view: ProfileView): ApiProfile | undefined {
  return view.status === 'ready' ? view.profile : undefined
}

/** 測試用：丟掉這個頁面讀到的個人資料 */
export function forgetProfileInPage() {
  entry?.controller.abort()
  entry = null
}

/** 登入者的員工編號、職稱、Email、電話；頭像另由 useAccount 讀取 */
export function useProfile(userId: number): ProfileView & { retry: () => void } {
  const api = isApiEnabled()
  const { account } = useAccount(userId)
  const key = useSyncExternalStore(
    api ? subscribe : noopSubscribe,
    () => keyOf(userId),
    () => keyOf(userId),
  )
  const snapshot = useSyncExternalStore(
    api ? subscribe : noopSubscribe,
    () => (entry?.key === key ? entry.state : LOADING),
    () => LOADING,
  )
  useEffect(() => {
    if (api) ensure(key)
  }, [api, key])
  const onRetry = useCallback(() => retry(key), [key])

  if (!api) {
    const { employeeNo, jobTitle, email, phone } = account
    return { status: 'ready', profile: { employeeNo, jobTitle, email, phone }, retry: onRetry }
  }
  return { ...snapshot, retry: onRetry }
}

const noopSubscribe = () => () => {}
