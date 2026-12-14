import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { sectionRoots, type SectionKey } from '../routes'
import {
  ACCOUNT_TABS_STORAGE_KEY,
  EMPTY_TABS,
  closeTab,
  normalizePath,
  parseOpenTabs,
  sectionOf,
  tabsOf,
  visitTab,
  type AccountTabsState,
  type OpenTab,
} from './openTabs'

/** sessionStorage 的最小介面，方便測試替換 */
export interface SessionStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface Snapshot {
  state: AccountTabsState
  /** 正在關閉、還沒換頁完成的頁籤（只存在記憶體） */
  closingKey: SectionKey | null
}

export interface AccountTabsStore {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
  set(state: AccountTabsState, closingKey: SectionKey | null): void
}

/** 已開頁籤 store：讀不到或格式不對時以空狀態覆寫；寫入失敗時只留在記憶體 */
export function createAccountTabsStore(storage: SessionStorageLike | null): AccountTabsStore {
  const listeners = new Set<() => void>()
  let raw: string | null = null
  try {
    raw = storage?.getItem(ACCOUNT_TABS_STORAGE_KEY) ?? null
  } catch {
    // 瀏覽器封鎖本機儲存：從空的頁籤開始
  }
  const parsed = parseOpenTabs(raw)
  let snapshot: Snapshot = { state: parsed ?? EMPTY_TABS, closingKey: null }

  function write() {
    try {
      storage?.setItem(ACCOUNT_TABS_STORAGE_KEY, JSON.stringify(snapshot.state))
    } catch {
      // sessionStorage 已滿或停用：頁籤仍可在本次瀏覽中使用
    }
  }
  if (raw !== null && parsed === null) write()

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(state, closingKey) {
      if (state === snapshot.state && closingKey === snapshot.closingKey) return
      const changed = state !== snapshot.state
      snapshot = { state, closingKey }
      if (changed) write()
      for (const listener of listeners) listener()
    },
  }
}

let singleton: AccountTabsStore | null = null

/** 安全取得 sessionStorage；瀏覽器封鎖本機儲存時，連讀取 sessionStorage 都會拋出例外，此時回傳 null 只在記憶體保存頁籤 */
export function getBrowserSessionStorage(): SessionStorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

export function getAccountTabsStore(): AccountTabsStore {
  if (!singleton) singleton = createAccountTabsStore(getBrowserSessionStorage())
  return singleton
}

/** 測試用：換一份 store */
export function setAccountTabsStore(store: AccountTabsStore) {
  singleton = store
}

export interface AccountTabs {
  /** 已開的區段頁籤（含目前網址），依開啟順序 */
  tabs: OpenTab[]
  /** 目前所在區段；在帳號資訊首頁時為 null */
  activeKey: SectionKey | null
  /** 關閉頁籤；關閉目前頁籤時回到左邊的頁籤 */
  close(key: SectionKey): void
}

/**
 * 帳號資訊的已開頁籤（比照檔案管理）：網址改變時記錄造訪，畫面上的頁籤在 render 時就包含目前網址。
 * 只有 AccountLayout 記錄造訪（track）；其他地方以 track: false 讀取同一份頁籤。
 */
export function useAccountTabs({ track = false }: { track?: boolean } = {}): AccountTabs {
  const store = getAccountTabsStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const { currentUser } = useCurrentUser()
  // 只用目前使用者自己開的頁籤：上一位（登出後換人登入或切換身分）留下的頁籤與入口不沿用
  const state = tabsOf(snapshot.state, currentUser.id)
  const closingKey = state === snapshot.state ? snapshot.closingKey : null
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const activeKey = sectionOf(pathname)
  const visited = visitTab(state, pathname, closingKey)

  // 換頁完成（已離開正在關閉的頁籤）後清掉 closingKey
  const stillClosing = closingKey !== null && closingKey === activeKey ? closingKey : null
  useEffect(() => {
    if (track) store.set(visited, stillClosing)
  }, [track, store, visited, stillClosing])

  // 停在區段子頁時換人（開發用角色切換、其他分頁換人登入）：回到該區段首頁。
  // 子頁是上一位開的，留在原地會被記成新登入者的頁籤，入口卡片就會直接進到編輯資料或變更密碼
  const trackedUserId = useRef(currentUser.id)
  useEffect(() => {
    if (!track || trackedUserId.current === currentUser.id) return
    trackedUserId.current = currentUser.id
    if (activeKey !== null && normalizePath(pathname) !== sectionRoots[activeKey]) navigate(sectionRoots[activeKey], { replace: true })
  }, [track, currentUser.id, activeKey, pathname, navigate])

  const close = useCallback(
    (key: SectionKey) => {
      const result = closeTab(tabsOf(store.getSnapshot().state, currentUser.id), key, activeKey)
      // 換頁晚於這次 set 才生效：記下 closingKey，避免換頁前的重新渲染把頁籤加回來
      store.set(result.state, result.navigateTo ? key : null)
      if (result.navigateTo) navigate(result.navigateTo)
    },
    [store, activeKey, navigate, currentUser.id],
  )

  return { tabs: visited.tabs, activeKey, close }
}
