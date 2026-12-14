import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { AdminContext, type AdminContextValue, type ListState } from './adminContext'
import { useToast } from './useToast'
import { applyDraft } from './data/rules'
import { browserStorage, loadUsers, nextUserId, readItem, saveUsers, writeItem } from './data/storage'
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
  const userExists = useCallback(
    (id: tabsLib.AdminTabId) => id === 'new' || users.some((user) => user.id === tabsLib.userIdOfTab(id)),
    [users],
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

  useEffect(() => {
    saveUsers(local, users)
  }, [local, users])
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
      addUser: (draft: UserDraft) => {
        const user = applyDraft(draft, { id: nextUserId(users), status: 'active' })
        setUsers((prev) => [...prev, user])
        return user
      },
      updateUser: (id: number, draft: UserDraft) => {
        const existing = users.find((user) => user.id === id)
        if (!existing) return undefined
        const user = applyDraft(draft, existing)
        setUsers((prev) => prev.map((item) => (item.id === id ? user : item)))
        return user
      },
      setUserStatus: (id: number, status: AdminUserStatus) =>
        setUsers((prev) => prev.map((user) => (user.id === id ? { ...user, status } : user))),
      list,
      setList: (patch) => setListState((prev) => ({ ...prev, ...patch })),
      listPath,
      showToast,
      getTab: (id) => tabs.tabs.find((tab) => tab.id === id),
      saveDraft: (id, draft, dirty) => setTabs((prev) => tabsLib.setTabDraft(prev, id, draft, dirty)),
      requestCloseTab,
      closeTabNow: (id) => setTabs((prev) => tabsLib.closeTab(prev, id)),
    }),
    [users, currentUser.id, list, listPath, showToast, tabs, requestCloseTab],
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
