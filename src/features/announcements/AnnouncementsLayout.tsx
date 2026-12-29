import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { AnnouncementTabsContext, type AnnouncementTabsContextValue } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { DiscardDialog } from './DiscardDialog'
import { getAnnouncementStatus } from './logic'
import { readStorage, removeStorage, writeStorage } from './safeStorage'
import * as tabsLib from './tabs'

/** 舊版不分登入者的儲存鍵：裡面可能有別人的草稿，不再讀取，進入模組時清掉 */
const LEGACY_STORAGE_KEY = 'eip.announcementTabs'
/** 頁籤與草稿依登入者分開存：同一個分頁換人登入時，看不到前一位還沒發布的內容 */
const storageKey = (userId: number) => `eip.announcementTabs.${userId}`

const fixedLabels = {
  main: '公告管理',
  new: '新增公告',
  history: '歷史公告',
} as const

/**
 * 公告管理模組版面：管理模組頁籤（存在 sessionStorage，離開模組或重新整理都保留），
 * 並把頁籤提供給頂部列顯示。
 * 登入者換人時整個版面重新掛載：頁籤與草稿換成這位登入者自己的，前一位還沒完成的寫入一併取消。
 */
export function AnnouncementsLayout() {
  const { currentUser } = useCurrentUser()
  return <UserAnnouncementsLayout key={currentUser.id} userId={currentUser.id} />
}

function UserAnnouncementsLayout({ userId }: { userId: number }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { getAnnouncement, announcementState, watchAnnouncement, now } = useAnnouncements()
  const [state, setState] = useState(() => tabsLib.parseTabsState(readStorage('sessionStorage', storageKey(userId))))
  useEffect(() => removeStorage('sessionStorage', LEGACY_STORAGE_KEY), [])
  const [confirmClose, setConfirmClose] = useState<tabsLib.TabId | null>(null)
  const current = tabsLib.tabIdFromPath(pathname) ?? 'main'

  // 網址改變時（含直接開啟網址）補上對應頁籤；只在網址改變時做，避免關閉目前頁籤後、
  // 網址切回公告管理之前又被加回來
  const [seenPath, setSeenPath] = useState<string | null>(null)
  if (pathname !== seenPath) {
    setSeenPath(pathname)
    if (current !== 'main') setState(tabsLib.ensureTab(state, current))
  }

  useEffect(() => {
    writeStorage('sessionStorage', storageKey(userId), JSON.stringify(state))
  }, [state, userId])

  // 開著的詳情頁籤各自需要那一則公告（標題、是否還看得到）；後端模式由資料層依 id 讀取
  const detailIds = state.tabs
    .map((tab) => tabsLib.detailId(tab.id))
    .filter((id): id is string => !!id)
    .join('\n')
  useEffect(() => {
    const stops = detailIds ? detailIds.split('\n').map((id) => watchAnnouncement(id)) : []
    return () => stops.forEach((stop) => stop())
  }, [detailIds, watchAnnouncement])

  /** 各頁籤還在排隊的寫入；關閉頁籤的當下同步取消 */
  const [pendingWrites] = useState(() => new Map<tabsLib.TabId, AbortController>())

  const closeTab = useCallback(
    (id: tabsLib.TabId) => {
      pendingWrites.get(id)?.abort()
      pendingWrites.delete(id)
      setState((prev) => tabsLib.closeTab(prev, id))
      setConfirmClose(null)
      navigate(tabsLib.BASE_PATH)
    },
    [navigate, pendingWrites],
  )

  const requestClose = useCallback(
    (id: tabsLib.TabId) => {
      const tab = state.tabs.find((entry) => entry.id === id)
      if (tab?.dirty) setConfirmClose(id)
      else closeTab(id)
    },
    [state.tabs, closeTab],
  )

  const value = useMemo<AnnouncementTabsContextValue>(
    () => ({
      getDraft: (id) => state.tabs.find((tab) => tab.id === id)?.draft,
      saveDraft: (id, draft, dirty) => setState((prev) => tabsLib.setTabDraft(prev, id, draft, dirty)),
      rebaseDraft: (id, values, dirty, base) => setState((prev) => tabsLib.rebaseTabDraft(prev, id, values, dirty, base)),
      trackWrite: (id, controller) => {
        pendingWrites.set(id, controller)
      },
      openTab: (id) => {
        setState((prev) => tabsLib.ensureTab(prev, id))
        navigate(tabsLib.tabPath(id))
      },
      requestClose,
      closeTab,
    }),
    [state.tabs, navigate, requestClose, closeTab, pendingWrites],
  )

  const topBarTabs = useMemo<TopBarTab[]>(() => {
    const labelOf = (id: tabsLib.TabId) => {
      if (id === 'main' || id === 'new' || id === 'history') return fixedLabels[id]
      const announcement = getAnnouncement(tabsLib.detailId(id) ?? '')
      return announcement ? tabsLib.detailTabLabel(announcement.title) : '公告詳情'
    }
    // 確定已下架、刪除或目前使用者看不到的公告不再顯示詳情頁籤；還沒讀到或讀取失敗時先保留
    const stillVisible = (id: tabsLib.TabId) => {
      const announcementId = tabsLib.detailId(id)
      if (!announcementId || id === current) return true
      const itemState = announcementState(announcementId)
      if (itemState === 'missing') return false
      if (itemState !== 'ready') return true
      const announcement = getAnnouncement(announcementId)
      return !!announcement && getAnnouncementStatus(announcement, now) !== 'expired'
    }
    const ids: tabsLib.TabId[] = ['main', ...state.tabs.map((tab) => tab.id).filter(stillVisible)]
    return ids.map((id) => ({
      id,
      label: labelOf(id),
      selected: id === current,
      onSelect: () => navigate(tabsLib.tabPath(id)),
      onClose: id === 'main' ? undefined : () => requestClose(id),
    }))
  }, [state.tabs, current, getAnnouncement, announcementState, now, navigate, requestClose])

  useTopBarTabs(topBarTabs)

  return (
    <AnnouncementTabsContext.Provider value={value}>
      <Outlet />
      {confirmClose && <DiscardDialog onKeep={() => setConfirmClose(null)} onDiscard={() => closeTab(confirmClose)} />}
    </AnnouncementTabsContext.Provider>
  )
}
