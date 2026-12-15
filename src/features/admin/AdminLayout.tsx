import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { AdminContext, type AdminContextValue, type ListState, type SaveResult } from './adminContext'
import { useToast } from './useToast'
import { canManageUser } from './data/rules'
import { browserStorage, loadUsers, readItem, USERS_KEY, writeItem } from './data/storage'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import {
  addUserStep,
  applyUpdate,
  ensureSeeded,
  findTarget,
  statusStep,
  updateUserStep,
  withUsersLock,
  type UpdateOutcome,
  type UpdateStep,
} from './data/usersStore'
import * as tabsLib from './tabs/openTabs'

const INITIAL_LIST: ListState = { role: 'all', department: 'all', query: '', page: 1 }

/** 新增／編輯的結果轉成表單用的 SaveResult */
function toSaveResult(outcome: UpdateOutcome<AdminUser>): SaveResult {
  if (outcome.ok) return { ok: true, user: outcome.value }
  if (outcome.kind === 'invalid') return { ok: false, errors: outcome.errors }
  return { ok: false, errors: {}, reason: outcome.reason }
}

/**
 * /admin 的版面：
 * - 人員資料（存在 localStorage，修改只在後臺生效）、列表篩選狀態與完成提示列，透過 AdminContext 提供給子頁面。
 * - 頂部列頁籤：固定的「人員帳號」＋可關閉的「新增人員」與「編輯：姓名」；頁籤與草稿存在 sessionStorage。
 */
export function AdminLayout() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const [local] = useState(() => browserStorage('localStorage'))
  const [session] = useState(() => browserStorage('sessionStorage'))
  const [users, setUsers] = useState<AdminUser[]>(() => loadUsers(local))
  const [tabs, setTabs] = useState(() => tabsLib.parseTabsState(readItem(session, tabsLib.TABS_KEY)))
  const [list, setListState] = useState<ListState>(INITIAL_LIST)
  const [listPath, setListPath] = useState(tabsLib.LIST_PATH)
  const [confirmClose, setConfirmClose] = useState<tabsLib.AdminTabId | null>(null)
  const { toast, showToast } = useToast()

  const current = tabsLib.tabIdFromPath(pathname)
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
  if (seen !== location) {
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

  // 人員資料：畫面顯示的清單（users）與記憶體裡的最新一份（usersRef，封鎖儲存時就是唯一的一份）。
  // 所有寫入都經過 mutate：在跨分頁鎖裡讀最新存檔、檢查、寫入，並在鎖裡更新畫面（成功才顯示新資料）。
  const persistent = local !== null
  const usersRef = useRef(users)
  const show = useCallback((next: AdminUser[]) => {
    usersRef.current = next
    setUsers(next)
  }, [])
  const mutate = useCallback(
    <T,>(step: UpdateStep<T>) =>
      withUsersLock(() => {
        const outcome = applyUpdate(local, usersRef.current, step)
        show(outcome.latest)
        return outcome
      }),
    [local, show],
  )

  // 儲存裡還沒有資料（第一次開啟）時先存一份種子資料，讓其他分頁讀到同一份；同樣在鎖裡做，避免兩個分頁同時寫種子
  useEffect(() => {
    void withUsersLock(() => show(ensureSeeded(local, usersRef.current)))
  }, [local, show])

  // 其他分頁寫入或清除時同步（storage 事件只會在「其他」分頁觸發）。一律重讀目前的存檔，不使用事件帶來的值：
  // 事件可能晚到，用它會把畫面倒回舊資料；存檔被移除或 clear() 時回到種子資料，之後的寫入也以種子資料為底
  useEffect(() => {
    if (!local) return
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== USERS_KEY) return
      if (event.storageArea && event.storageArea !== local) return
      show(loadUsers(local))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [local, show])

  useEffect(() => {
    writeItem(session, tabsLib.TABS_KEY, JSON.stringify(tabs))
  }, [session, tabs])

  const closeAndLeave = useCallback(
    (id: tabsLib.AdminTabId) => {
      setTabs((prev) => tabsLib.closeTab(prev, id))
      setConfirmClose(null)
      if (id === current) navigate(listPath)
    },
    [current, listPath, navigate],
  )

  const requestCloseTab = useCallback(
    (id: tabsLib.AdminTabId) => {
      if (tabs.tabs.find((tab) => tab.id === id)?.dirty) setConfirmClose(id)
      else closeAndLeave(id)
    },
    [tabs, closeAndLeave],
  )

  const value = useMemo<AdminContextValue>(
    () => ({
      users,
      currentUserId: currentUser.id,
      currentUserRole: role,
      persistent,
      addUser: (draft: UserDraft) => mutate(addUserStep(draft, role)).then(toSaveResult),
      updateUser: (id: number, uid: string | undefined, draft: UserDraft, original: UserDraft) =>
        mutate(updateUserStep({ id, uid }, draft, original, { id: currentUser.id, role })).then(toSaveResult),
      setUserStatus: (id: number, uid: string, status: AdminUserStatus) =>
        mutate(statusStep({ id, uid }, status, role)).then((outcome) =>
          outcome.ok ? { ok: true as const } : { ok: false as const, reason: outcome.kind === 'invalid' ? '' : outcome.reason },
        ),
      list,
      setList: (patch) => setListState((prev) => ({ ...prev, ...patch })),
      listPath,
      showToast,
      getTab: (id) => tabs.tabs.find((tab) => tab.id === id),
      saveDraft: (id, draft, dirty, base) => setTabs((prev) => tabsLib.setTabDraft(prev, id, draft, dirty, base)),
      requestCloseTab,
      closeTabNow: (id) => setTabs((prev) => tabsLib.closeTab(prev, id)),
    }),
    [users, currentUser.id, role, persistent, mutate, list, listPath, showToast, tabs, requestCloseTab],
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
        {!persistent && (
          <p role="note" className="mx-8 mt-6 rounded border border-line bg-paper-soft px-4 py-3 text-[13px] leading-5 text-ink-2">
            瀏覽器封鎖了本機儲存：這裡的修改沒有存起來，只保留到關閉或重新整理這個分頁。
          </p>
        )}
        <Outlet />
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
