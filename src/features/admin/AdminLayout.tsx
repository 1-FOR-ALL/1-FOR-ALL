import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { AdminContext, STATUS_BUSY_TEXT, type AdminContextValue, type ListState, type SaveResult, type StatusResult } from './adminContext'
import { useToast } from './useToast'
import { API_FORBIDDEN_TEXT, API_STALE_TEXT } from './data/employeesApi'
import { canManageUser } from './data/rules'
import { browserStorage, readItem, writeItem } from './data/storage'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import {
  addUserStep,
  applyChange,
  findTarget,
  LOADING_TEXT,
  seedStep,
  statusStep,
  updateUserStep,
  usersBackendSource,
  type BackendEvent,
  type UpdateOutcome,
  type UpdateStep,
  type UsersBackend,
  type WriteExtras,
} from './data/usersStore'
import * as tabsLib from './tabs/openTabs'
import { forgetTabSave, registerSaveFinisher, startTabSave, tabSaveState } from './tabs/tabSaves'

const INITIAL_LIST: ListState = { role: 'all', department: 'all', query: '', page: 1 }
const LOAD_FAILED_TEXT = '無法讀取人員資料：瀏覽器的資料庫暫時開不了，請稍後按「重試」。'
const STALE_TEXT = '無法讀取最新的人員資料：瀏覽器的資料庫暫時開不了，下面的名單可能不是最新的，請稍後按「重試」。'

/** 新增／編輯的結果轉成表單用的 SaveResult */
function toSaveResult(outcome: UpdateOutcome<AdminUser>): SaveResult {
  if (outcome.ok) return { ok: true, user: outcome.value }
  if (outcome.kind === 'invalid') return { ok: false, errors: outcome.errors }
  return { ok: false, errors: {}, reason: outcome.reason }
}

/**
 * 儲存完成時已經離開後臺（沒有掛載中的版面），或已換成另一位登入者：直接從 sessionStorage 關掉這個頁籤與草稿，不切換頁面。
 * 下次進入後臺時版面從 sessionStorage 讀到的就是關閉後的頁籤；存檔已經屬於另一位登入者時不動
 */
function closeStoredTab(owner: number, id: tabsLib.AdminTabId) {
  forgetTabSave(owner, id)
  const session = browserStorage('sessionStorage')
  const raw = readItem(session, tabsLib.TABS_KEY)
  const state = tabsLib.parseTabsState(raw, owner)
  if (state === tabsLib.EMPTY_TABS) return
  writeItem(session, tabsLib.TABS_KEY, tabsLib.serializeTabsState(tabsLib.closeTab(state, id), owner))
}

/**
 * /admin 的版面，依登入者重新掛載：換帳號（登出後另一位登入，或切換使用者）時，前一位的名單、頁籤、草稿、
 * 確認視窗與還沒回來的請求都隨著舊的版面一起丟掉，新的登入者重新讀取名單
 */
export function AdminLayout() {
  const { currentUser } = useCurrentUser()
  return <AdminConsole key={currentUser.id} />
}

/**
 * 一位登入者的 /admin 版面：
 * - 人員資料（存在 IndexedDB，見 data/usersStore；修改只在後臺生效）、列表篩選狀態與完成提示列，透過 AdminContext 提供給子頁面。
 *   資料讀到之前只顯示「載入中」。
 * - 頂部列頁籤：固定的「人員帳號」＋可關閉的「新增人員」與「編輯：姓名」；頁籤與草稿存在 sessionStorage。
 */
function AdminConsole() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  /** 這個版面的登入者（版面依登入者重新掛載，掛載期間不變）：頁籤、草稿與儲存狀態都記在這位名下 */
  const [owner] = useState(currentUser.id)
  const [session] = useState(() => browserStorage('sessionStorage'))
  const [backend, setBackend] = useState<UsersBackend | null>(null)
  /** 開啟或第一次讀取失敗（沒有可顯示的資料）時的說明；null 代表沒有失敗 */
  const [loadFailed, setLoadFailed] = useState<string | null>(null)
  /** 按「重試」的次數：改變時重新開啟 backend */
  const [loadTry, setLoadTry] = useState(0)
  /** 已顯示名單後重讀失敗（例如背景重連用完仍開不了）：名單可能不是最新的 */
  const [stale, setStale] = useState(false)
  /** 按「重試」重讀中 */
  const [rereading, setRereading] = useState(false)
  /** 重讀目前 backend 的存檔；backend 開好之前與關閉後為 null */
  const reread = useRef<(() => Promise<void>) | null>(null)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [tabs, setTabs] = useState(() => tabsLib.parseTabsState(readItem(session, tabsLib.TABS_KEY), owner))
  const [list, setListState] = useState<ListState>(INITIAL_LIST)
  const [listPath, setListPath] = useState(tabsLib.LIST_PATH)
  const [confirmClose, setConfirmClose] = useState<tabsLib.AdminTabId | null>(null)
  const { toast, showToast } = useToast()

  const current = tabsLib.tabIdFromPath(pathname)
  /** 儲存完成時使用者所在的頁籤（儲存可能在使用者切到別的頁籤後才完成） */
  const currentRef = useRef(current)
  useEffect(() => {
    currentRef.current = current
  }, [current])
  const role = currentUser.role
  // 能開的頁籤：新增人員，以及存在且目前使用者能變更的人員（人資部主管不開管理員的編輯頁籤）。
  // 編輯頁籤記得開啟時的人員 uid：存檔被重設後同一個 id 換成另一位人員時，舊頁籤不再顯示
  const userExists = useCallback(
    (id: tabsLib.AdminTabId) => {
      if (id === 'new') return true
      const user = findTarget(users, tabsLib.userIdOfTab(id) ?? 0, tabs.tabs.find((tab) => tab.id === id)?.uid)
      return !!user && canManageUser(role, user)
    },
    [users, role, tabs],
  )

  // 網址改變時（含直接開啟網址）：記住列表網址、開啟或切到對應頁籤（人員不存在時不開）。
  // 只在網址改變時做，避免關閉目前頁籤後、網址切走之前又被加回來
  const location = pathname + search
  const [seen, setSeen] = useState<string | null>(null)
  if (backend && seen !== location) {
    setSeen(location)
    if (current === 'list') setListPath(location)
    else if (current && current !== 'new') {
      // 編輯頁籤：沒有草稿的舊頁籤指向已不存在的人員時（存檔被重設），換成目前這個 id 的人員；有草稿的保留，讓編輯頁說明原因
      const user = users.find((item) => item.id === tabsLib.userIdOfTab(current))
      const open = tabs.tabs.find((tab) => tab.id === current)
      const base = open && !open.dirty && open.uid !== user?.uid ? tabsLib.closeTab(tabs, current) : tabs
      if (user && canManageUser(role, user)) setTabs(tabsLib.openTab(base, current, user.uid))
    } else if (current) setTabs(tabsLib.openTab(tabs, current))
  }

  // 人員資料：開啟 backend 後先寫入或讀取種子資料，之後所有寫入都經過 mutate（一筆交易裡讀最新存檔、檢查、寫入）。
  // 每次讀取或交易依建立順序拿號碼，只顯示號碼比目前畫面新的結果：IndexedDB 依建立順序執行交易，號碼越大的資料越新，
  // 晚到的舊結果不會把畫面倒回去。後端模式的交易改用最後一次讀名單送出時的號碼（見 mutate）
  const persistent = backend?.persistent ?? true
  const apiMode = backend?.apiMode ?? false
  const ticket = useRef(0)
  const shown = useRef(0)
  /** 最近一次讀不到資料的號碼：號碼比它舊的結果晚到時照常顯示，但不清掉「名單可能不是最新的」提示 */
  const failed = useRef(0)
  /**
   * 目前有效的 backend：只顯示它的讀取與交易結果。後端拒絕讀取（forbidden）、按「重試」重新開啟或版面卸載時，
   * 舊的 backend 就失效，它還沒回來的讀取與儲存前檢查晚到也不顯示；重新開啟要等讀到名單才換成新的 backend，
   * 所以重試仍被拒絕時，舊的回應不會把已移除的名單帶回來
   */
  const live = useRef<UsersBackend | null>(null)
  /**
   * 最近一次套用「已確認的單筆變更」的號碼（後端模式寫入成功、重讀失敗時）。和 shown（完整名單）分開記：
   * 號碼比它舊的完整名單是在那筆寫入完成前送出的，可能還沒有那筆變更，晚到也不顯示
   */
  const patched = useRef(0)
  const show = useCallback((next: AdminUser[], at: number, from: UsersBackend) => {
    if (live.current !== from || at < shown.current || at < patched.current) return
    shown.current = at
    setUsers(next)
    if (at > failed.current) setStale(false)
  }, [])
  /** 號碼 at 的讀取失敗：之後已經顯示過更新的資料時不提示 */
  const markStale = useCallback((at: number, from: UsersBackend) => {
    if (live.current !== from || at <= shown.current) return
    failed.current = Math.max(failed.current, at)
    setStale(true)
  }, [])
  const mutate = useCallback(
    <T,>(step: UpdateStep<T>, extras?: WriteExtras): Promise<UpdateOutcome<T>> => {
      if (!backend) return Promise.resolve({ ok: false, kind: 'saveFailed', reason: LOADING_TEXT })
      let at = ++ticket.current
      // 後端模式的請求不保證依送出順序完成：交易裡每次讀名單前重新取號，結果用最後一次讀取的號碼。
      // 否則寫入期間的背景重讀號碼比較新、帶著寫入前的名單先回來，寫入後讀到的正確名單反而被丟掉
      const onRead = () => void (at = ++ticket.current)
      // 結果沒有 latest 代表連存檔都讀不到（例如按下儲存時才發現連線已關閉、重連用完仍開不了；
      // 後端模式寫入結果不明而重讀也失敗）：除了表單上的儲存失敗，名單也提示可能不是最新的並提供「重試」。
      // 後端模式寫入成功但重讀失敗時帶 change：套在畫面目前的名單上（保留期間其他讀取顯示的更新），同樣提示並提供「重試」；
      // 已顯示號碼更新的完整名單時，那份名單是寫入完成後才送出的讀取，已經含這筆變更，不再套用
      return backend.transact(step, { ...extras, onRead }).then((outcome) => {
        if (outcome.latest) show(outcome.latest, at, backend)
        else {
          const { change } = outcome
          if (change && live.current === backend && at > shown.current) {
            patched.current = Math.max(patched.current, at)
            setUsers((prev) => applyChange(prev, change))
          }
          markStale(at, backend)
        }
        return outcome
      })
    },
    [backend, show, markStale],
  )
  // 停用與啟用：同一位人員（uid）同時只送一筆，整筆交易（含寫入後的重讀）結束才解除。
  // 後端請求不保證依送出順序完成：同一人兩筆狀態寫入重疊時，較晚回來的舊結果取得較新的號碼，重讀失敗後會把畫面改回舊狀態。
  // 記在版面層，切到編輯頁再回列表仍有效；不自動排隊送出第二筆，其他人員照常可以操作
  const statusBusy = useRef(new Set<string>())
  const [statusPending, setStatusPending] = useState<ReadonlySet<string>>(() => new Set())
  const setUserStatus = useCallback(
    (id: number, uid: string, status: AdminUserStatus): Promise<StatusResult> => {
      if (statusBusy.current.has(uid)) return Promise.resolve({ ok: false, reason: STATUS_BUSY_TEXT })
      statusBusy.current.add(uid)
      setStatusPending(new Set(statusBusy.current))
      return mutate(statusStep({ id, uid }, status, role))
        .then((outcome): StatusResult =>
          outcome.ok ? { ok: true } : { ok: false, reason: outcome.kind === 'invalid' ? '' : outcome.reason },
        )
        .finally(() => {
          statusBusy.current.delete(uid)
          setStatusPending(new Set(statusBusy.current))
        })
    },
    [mutate, role],
  )
  // 重設密碼不改名單，但會先重讀名單：用重讀結果更新列表（例如移除對話框開著時已被刪除的人員）
  const resetViaBackend = useMemo(() => {
    const reset = backend?.resetPassword
    if (!backend || !reset) return undefined
    return (target: { id: number; uid: string }, password: string) => {
      const at = ++ticket.current
      return reset(target, password).then((result) => {
        if (result.latest) show(result.latest, at, backend)
        return result
      })
    }
  }, [backend, show])

  // 開啟 backend；其他分頁寫入成功（BroadcastChannel）或回到這個分頁時重讀存檔。
  // 資料庫被清除時重讀得到種子資料，之後的寫入也以種子資料為底，不會把舊清單寫回去。
  // 連讀取都失敗（例如 IndexedDB 重試用完仍開不了，結果沒有 latest）時顯示讀取失敗與「重試」，不把種子資料當成存檔顯示；
  // 按「重試」時 loadTry 加一，重走一次開啟與讀取（舊的 backend 由 cleanup 關閉）。
  // 已顯示名單後重讀失敗、或背景重連用完仍開不了（unreadable）時保留名單，但提示可能不是最新的並提供「重試」（重讀存檔）
  // 已顯示名單後後端拒絕讀取（forbidden，例如權限被收回）：移除名單與表單，改顯示沒有權限與「重試」，不再重讀
  useEffect(() => {
    let active = true
    let opened: UsersBackend | null = null
    let unsubscribe = () => {}
    const refresh = (): Promise<void> => {
      if (!opened) return Promise.resolve()
      const at = ++ticket.current
      return opened.read().then(
        (next) => {
          if (active && opened) show(next, at, opened)
        },
        () => {
          if (active && opened) markStale(at, opened)
        },
      )
    }
    const onEvent = (event: BackendEvent) => {
      if (event === 'forbidden') {
        if (live.current === opened) live.current = null
        unsubscribe()
        document.removeEventListener('visibilitychange', onVisible)
        if (reread.current === refresh) reread.current = null
        setUsers([])
        setStale(false)
        setConfirmClose(null)
        setBackend(null)
        setLoadFailed(API_FORBIDDEN_TEXT)
      } else if (event === 'unreadable') {
        if (opened) markStale(++ticket.current, opened)
      } else void refresh()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    void usersBackendSource.open().then(
      async (next) => {
        if (!active) return next.close()
        opened = next
        const at = ++ticket.current
        const outcome = await next.transact(seedStep)
        if (!active) return
        if (!outcome.latest) {
          // 後端模式由 backend 依原因給說明（連不上、沒有權限、格式錯誤）；IndexedDB 維持原本的說明
          setLoadFailed(next.apiMode && !outcome.ok && outcome.kind !== 'invalid' ? outcome.reason : LOAD_FAILED_TEXT)
          return
        }
        live.current = next
        show(outcome.latest, at, next)
        setBackend(next)
        unsubscribe = next.subscribe(onEvent)
        reread.current = refresh
        document.addEventListener('visibilitychange', onVisible)
      },
      () => {
        // 開不了（例如第一次開啟只是暫時開不了，還沒決定用哪一種存放方式）：顯示讀取失敗與「重試」
        if (active) setLoadFailed(LOAD_FAILED_TEXT)
      },
    )
    return () => {
      active = false
      if (opened && live.current === opened) live.current = null
      unsubscribe()
      if (reread.current === refresh) reread.current = null
      document.removeEventListener('visibilitychange', onVisible)
      opened?.close()
    }
  }, [show, markStale, loadTry])
  const retryLoad = () => {
    setLoadFailed(null)
    setStale(false)
    setLoadTry((n) => n + 1)
  }
  const retryStale = () => {
    if (!reread.current) return
    setRereading(true)
    void reread.current().finally(() => setRereading(false))
  }

  useEffect(() => {
    writeItem(session, tabsLib.TABS_KEY, tabsLib.serializeTabsState(tabs, owner))
  }, [session, tabs, owner])

  // 新增或編輯儲存成功：關閉該頁籤並提示。使用者還在那張表單上時回到列表；已切到其他頁面時留在原處。
  // 儲存開始後版面可能已卸載又重新掛載，所以由目前掛載中的版面處理；沒有掛載中的版面時見 closeStoredTab
  useEffect(
    () =>
      registerSaveFinisher(owner, (id, { user }) => {
        setTabs((prev) => tabsLib.closeTab(prev, id))
        forgetTabSave(owner, id)
        if (currentRef.current === id) {
          navigate(id !== 'new' && user.status === 'disabled' ? `${tabsLib.LIST_PATH}?status=disabled` : tabsLib.LIST_PATH)
        }
        showToast(id === 'new' ? `已新增「${user.name}」` : `已儲存「${user.name}」的資料`)
      }),
    [owner, navigate, showToast],
  )

  const closeAndLeave = useCallback(
    (id: tabsLib.AdminTabId) => {
      setTabs((prev) => tabsLib.closeTab(prev, id))
      forgetTabSave(owner, id)
      setConfirmClose(null)
      if (id === current) navigate(listPath)
    },
    [owner, current, listPath, navigate],
  )

  const requestCloseTab = useCallback(
    (id: tabsLib.AdminTabId) => {
      // 儲存排隊或執行中：不能放棄（寫入已經送出），等儲存完成
      if (tabSaveState(owner, id).saving) showToast('正在儲存，請等儲存完成再關閉', 'blocked')
      else if (tabs.tabs.find((tab) => tab.id === id)?.dirty) setConfirmClose(id)
      else closeAndLeave(id)
    },
    [owner, tabs, closeAndLeave, showToast],
  )

  const value = useMemo<AdminContextValue>(
    () => ({
      users,
      currentUserId: currentUser.id,
      currentUserRole: role,
      persistent,
      apiMode,
      addUser: (draft: UserDraft, secret?: { password: string }) =>
        mutate(addUserStep(draft, role, apiMode ? { apiMode, password: secret?.password } : undefined), {
          password: secret?.password,
        }).then(toSaveResult),
      updateUser: (id: number, uid: string | undefined, draft: UserDraft, original: UserDraft) =>
        mutate(updateUserStep({ id, uid }, draft, original, { id: currentUser.id, role }, apiMode ? { apiMode } : undefined)).then(
          toSaveResult,
        ),
      resetPassword: resetViaBackend,
      setUserStatus,
      statusPending,
      list,
      setList: (patch) => setListState((prev) => ({ ...prev, ...patch })),
      listPath,
      showToast,
      getTab: (id) => tabs.tabs.find((tab) => tab.id === id),
      saveDraft: (id, draft, dirty, base) => setTabs((prev) => tabsLib.setTabDraft(prev, id, draft, dirty, base)),
      requestCloseTab,
      closeTabNow: (id) => {
        setTabs((prev) => tabsLib.closeTab(prev, id))
        forgetTabSave(owner, id)
      },
      submitTab: (id, run) => void startTabSave(owner, id, run, (tab) => closeStoredTab(owner, tab)),
    }),
    [
      owner,
      users,
      currentUser.id,
      role,
      persistent,
      apiMode,
      mutate,
      resetViaBackend,
      setUserStatus,
      statusPending,
      list,
      listPath,
      showToast,
      tabs,
      requestCloseTab,
    ],
  )

  const topBarTabs = useMemo<TopBarTab[]>(() => {
    const labelOf = (id: tabsLib.AdminTabId) => {
      if (id === 'new') return '新增人員'
      const user = users.find((item) => item.id === tabsLib.userIdOfTab(id))
      return `編輯：${user?.name ?? ''}`
    }
    return [
      { id: 'list', label: '人員帳號', selected: current === 'list', onSelect: () => navigate(listPath) },
      ...tabs.tabs
        .filter((tab) => userExists(tab.id))
        .map((tab) => ({
          id: tab.id,
          label: labelOf(tab.id),
          selected: tab.id === current,
          onSelect: () => navigate(tabsLib.tabPath(tab.id)),
          onClose: () => requestCloseTab(tab.id),
        })),
    ]
  }, [tabs, users, current, listPath, navigate, requestCloseTab, userExists])

  useTopBarTabs(topBarTabs)

  return (
    <AdminContext.Provider value={value}>
      <div className="relative">
        {toast}
        {!backend && !loadFailed && <p className="px-8 py-8 text-[15px] leading-6 text-ink-2">載入人員資料中…</p>}
        {loadFailed && (
          <div role="alert" className="flex flex-col items-start gap-3 px-8 py-8">
            <p className="text-[15px] leading-6 text-ink-2">{loadFailed}</p>
            <Button variant="secondary" onClick={retryLoad}>
              重試
            </Button>
          </div>
        )}
        {backend && stale && (
          <div role="alert" className="mx-8 mt-6 flex flex-col items-start gap-3 rounded border border-line bg-paper-soft px-4 py-3">
            <p className="text-[13px] leading-5 text-ink-2">{apiMode ? API_STALE_TEXT : STALE_TEXT}</p>
            <Button variant="secondary" onClick={retryStale} disabled={rereading}>
              {rereading ? '讀取中…' : '重試'}
            </Button>
          </div>
        )}
        {!persistent && (
          <p role="note" className="mx-8 mt-6 rounded border border-line bg-paper-soft px-4 py-3 text-[13px] leading-5 text-ink-2">
            瀏覽器封鎖了本機儲存：這裡的修改沒有存起來，只保留到關閉或重新整理這個分頁。
          </p>
        )}
        {backend && <Outlet />}
      </div>
      {confirmClose && (
        <Dialog
          title="放棄變更？"
          onClose={() => setConfirmClose(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmClose(null)}>
                繼續編輯
              </Button>
              <Button variant="danger" onClick={() => closeAndLeave(confirmClose)}>
                放棄
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6">你修改的內容尚未儲存，關閉後將不會保留。</p>
        </Dialog>
      )}
    </AdminContext.Provider>
  )
}
