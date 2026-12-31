import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { readApiSession, readApiSessionState, subscribeApiSession, tokenFingerprint } from '../../../auth/apiSession'
import { ApiError, isApiEnabled } from '../../../lib/api/client'
import { fetchProfile, type ApiProfile } from './profileApi'
import { useAccount } from './useAccount'

/*
 * 個人資訊頁、帳號資訊首頁、編輯頁用的員工編號、職稱、Email、電話、頭像。
 * 示範模式：帳號資料（mock 為底、eip.account.v1 覆蓋）。
 * 後端模式：GET /api/auth/me。結果放在模組層級，以「登入者 id＋登入憑證」為鍵，三個頁面共用，切換頁面不重複請求；
 * 換帳號或換憑證時丟掉前一份、取消舊請求，晚到的舊回應不採用。重新載入（retry）才重讀。
 * 寫入成功後以 update 更新這一份；頭像網址是短效的，圖片載入失敗時以 reportAvatarError 在背景重讀一次，
 * 重讀得到的網址成功載入後（reportAvatarLoad）解除限制，之後它過期時可以再重讀。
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
  /** 已因圖片載入失敗而重讀過的頭像網址 */
  reportedUrls: Set<string>
  /** 圖片載入失敗後重讀得到、還沒成功載入過的網址；它再失敗就不再重讀（新網址立即失敗時不一直重讀） */
  rereadUrl: string | null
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

/**
 * 目前的登入者與憑證。known：這次確實讀到（key 格式同 keyOf）；none：沒有憑證或已到期（已登出）；
 * unknown：這次讀不到存檔（暫時不知道現在是誰，稍後可能就讀得到）。
 * 寫入途中用它確認登入者沒有換：登入者 id 取自登入憑證本身，不用畫面上的使用者
 */
export type ProfileOwner = { status: 'known'; key: string } | { status: 'none' } | { status: 'unknown' }

export function readProfileOwner(): ProfileOwner {
  const state = readApiSessionState()
  if (state.status === 'unreadable' || (state.status === 'ok' && !state.verified)) return { status: 'unknown' }
  if (state.status !== 'ok') return { status: 'none' }
  return { status: 'known', key: `${state.session.user.id}:${tokenFingerprint(state.session.token)}` }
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
  entry = { key, state: LOADING, controller: new AbortController(), reportedUrls: new Set(), rereadUrl: null }
  start(entry)
  notify()
}

function retry(key: string) {
  if (entry?.key !== key || entry.state.status !== 'failed') return
  entry.state = LOADING
  start(entry)
  notify()
}

/** 寫入成功後更新這一份；換人或換憑證後才回來的寫入結果不套用 */
function update(key: string, change: Partial<ApiProfile>) {
  if (entry?.key !== key || entry.state.status !== 'ready') return
  // 還在等的背景重讀是寫入前送出的，回應可能是舊資料：取消，不讓它蓋掉剛寫入的內容
  entry.controller.abort()
  entry.state = { status: 'ready', profile: { ...entry.state.profile, ...change } }
  notify()
}

/** 畫面上的頭像網址載入失敗：在背景重讀一次（不切回載入中，失敗也維持現有資料） */
function reportAvatarError(key: string, url: string) {
  const target = entry
  if (target?.key !== key || target.state.status !== 'ready') return
  if (target.state.profile.avatarUrl !== url || target.reportedUrls.has(url) || target.rereadUrl === url) return
  target.reportedUrls.add(url)
  target.controller.abort()
  const controller = new AbortController()
  target.controller = controller
  fetchProfile(controller.signal).then(
    (profile) => {
      if (entry !== target || controller.signal.aborted) return
      target.rereadUrl = profile.avatarUrl
      target.state = { status: 'ready', profile }
      notify()
    },
    () => {
      // 維持畫面上的資料；401 交給共用的登入流程
    },
  )
}

/** 畫面上的頭像網址載入成功：重讀得到的網址可以用了，之後它過期失敗時可以再重讀 */
function reportAvatarLoad(key: string, url: string) {
  const target = entry
  if (target?.key !== key || target.state.status !== 'ready') return
  if (target.state.profile.avatarUrl !== url || target.rereadUrl !== url) return
  target.rereadUrl = null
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

export type ProfileHandle = ProfileView & {
  retry: () => void
  /** 寫入成功後更新三個頁面共用的資料；用的是呼叫時那一位登入者的鍵（示範模式不做事，資料已存在 eip.account.v1） */
  update: (change: Partial<ApiProfile>) => void
  /** 頭像圖片載入失敗時呼叫，傳入失敗的網址 */
  reportAvatarError: (url: string) => void
  /** 頭像圖片載入成功時呼叫，傳入載入的網址 */
  reportAvatarLoad: (url: string) => void
  /** 這個畫面讀取資料用的登入者與憑證（格式同 readProfileOwner 的 key） */
  ownerKey: string
}

/** 登入者的員工編號、職稱、Email、電話、頭像 */
export function useProfile(userId: number): ProfileHandle {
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
  const onUpdate = useCallback((change: Partial<ApiProfile>) => update(key, change), [key])
  const onAvatarError = useCallback((url: string) => reportAvatarError(key, url), [key])
  const onAvatarLoad = useCallback((url: string) => reportAvatarLoad(key, url), [key])
  const handlers = { retry: onRetry, update: onUpdate, reportAvatarError: onAvatarError, reportAvatarLoad: onAvatarLoad, ownerKey: key }

  if (!api) {
    const { employeeNo, jobTitle, email, phone, avatar } = account
    return { status: 'ready', profile: { employeeNo, jobTitle, email, phone, avatarUrl: avatar }, ...handlers }
  }
  return { ...snapshot, ...handlers }
}

const noopSubscribe = () => () => {}
