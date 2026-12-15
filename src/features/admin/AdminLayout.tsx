import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { AdminContext, type AdminContextValue, type ListState } from './adminContext'
import { useToast } from './useToast'
import {
  ADMIN_ONLY_TEXT,
  ADMIN_ROLE_ONLY_TEXT,
  applyDraft,
  canEnable,
  canManageUser,
  draftFromUser,
  mergeDraft,
  validateUserDraft,
} from './data/rules'
import { browserStorage, loadUsers, nextUserId, parseUsers, readItem, serializeUsers, USERS_KEY, writeItem } from './data/storage'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import * as tabsLib from './tabs/openTabs'

const INITIAL_LIST: ListState = { role: 'all', department: 'all', query: '', page: 1 }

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
  // 能開的頁籤：新增人員，以及存在且目前使用者能變更的人員（人資部主管不開管理員的編輯頁籤）
  const userExists = useCallback(
    (id: tabsLib.AdminTabId) => id === 'new' || users.some((user) => user.id === tabsLib.userIdOfTab(id) && canManageUser(role, user)),
    [users, role],
  )

  // 網址改變時（含直接開啟網址）：記住列表網址、開啟或切到對應頁籤（人員不存在時不開）。
  // 只在網址改變時做，避免關閉目前頁籤後、網址切走之前又被加回來
  const location = pathname + search
  const [seen, setSeen] = useState<string | null>(null)
  if (seen !== location) {
    setSeen(location)
    if (current === 'list') setListPath(location)
    else if (current && userExists(current)) setTabs(tabsLib.openTab(tabs, current))
  }

  // 人員資料的寫入一律以最新資料為底，檢查規則後寫回並更新畫面。
  // syncedRaw 是這個分頁最後一次讀到或成功寫入的存檔字串：儲存裡的值與它相同，代表其他分頁沒改過，
  // 以記憶體中的資料為底（寫入失敗後也是如此，記憶體才有最新的修改）；不同時改用儲存裡的值。
  const usersRef = useRef(users)
  const syncedRaw = useRef<string | null>(null)
  const latestUsers = useCallback(() => {
    const raw = readItem(local, USERS_KEY)
    if (raw === null || raw === syncedRaw.current) return usersRef.current
    syncedRaw.current = raw
    usersRef.current = parseUsers(raw)
    return usersRef.current
  }, [local])
  const commitUsers = useCallback(
    (next: AdminUser[]) => {
      const serialized = serializeUsers(next)
      if (writeItem(local, USERS_KEY, serialized)) syncedRaw.current = serialized
      usersRef.current = next
      setUsers(next)
    },
    [local],
  )
  /** 沒有寫入時把畫面更新成 latestUsers 讀到的最新資料 */
  const showLatest = useCallback((latest: AdminUser[]) => setUsers(latest), [])

  // 記下開啟時讀到的存檔；儲存裡還沒有資料（第一次開啟）時先存一份種子資料，讓其他分頁讀到同一份
  useEffect(() => {
    const raw = readItem(local, USERS_KEY)
    if (raw === null) commitUsers(usersRef.current)
    else syncedRaw.current = raw
  }, [local, commitUsers])

  // 其他分頁寫入時同步（storage 事件只會在「其他」分頁觸發）
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== USERS_KEY || event.newValue === null) return
      syncedRaw.current = event.newValue
      const next = parseUsers(event.newValue)
      usersRef.current = next
      setUsers(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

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
      addUser: (draft: UserDraft) => {
        const base = latestUsers()
        const errors = validateUserDraft(draft, base)
        if (draft.role === 'admin' && role !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
        if (Object.keys(errors).length > 0) {
          showLatest(base)
          return { ok: false, errors }
        }
        const user = applyDraft(draft, { id: nextUserId(base), status: 'active' })
        commitUsers([...base, user])
        return { ok: true, user }
      },
      updateUser: (id: number, draft: UserDraft, original: UserDraft) => {
        const base = latestUsers()
        const existing = base.find((user) => user.id === id)
        // 找不到人員，或人員已變成管理員（人資部主管沒有權限）：更新畫面，編輯頁改顯示對應的狀態
        if (!existing || !canManageUser(role, existing)) {
          showLatest(base)
          return { ok: false, errors: {} }
        }
        const merged = mergeDraft(original, draft, draftFromUser(existing))
        // 不能變更自己的角色與部門（人資部主管改掉就會失去後臺權限）
        if (id === currentUser.id) {
          merged.role = existing.role
          merged.department = existing.department ?? ''
        }
        const errors = validateUserDraft(merged, base, existing)
        if (merged.role === 'admin' && role !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
        if (Object.keys(errors).length > 0) {
          showLatest(base)
          return { ok: false, errors }
        }
        const user = applyDraft(merged, existing)
        commitUsers(base.map((item) => (item.id === id ? user : item)))
        return { ok: true, user }
      },
      setUserStatus: (id: number, status: AdminUserStatus) => {
        const base = latestUsers()
        const user = base.find((item) => item.id === id)
        if (user && !canManageUser(role, user)) {
          showLatest(base)
          return { ok: false, reason: ADMIN_ONLY_TEXT }
        }
        if (user && status === 'active') {
          const result = canEnable(user, base)
          if (!result.ok) {
            showLatest(base)
            return result
          }
        }
        commitUsers(base.map((item) => (item.id === id ? { ...item, status } : item)))
        return { ok: true }
      },
      list,
      setList: (patch) => setListState((prev) => ({ ...prev, ...patch })),
      listPath,
      showToast,
      getTab: (id) => tabs.tabs.find((tab) => tab.id === id),
      saveDraft: (id, draft, dirty, base) => setTabs((prev) => tabsLib.setTabDraft(prev, id, draft, dirty, base)),
      requestCloseTab,
      closeTabNow: (id) => setTabs((prev) => tabsLib.closeTab(prev, id)),
    }),
    [users, currentUser.id, role, latestUsers, commitUsers, showLatest, list, listPath, showToast, tabs, requestCloseTab],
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
