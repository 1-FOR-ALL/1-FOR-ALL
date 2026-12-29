import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { BroadcastTabsContext, type BroadcastTabsContextValue } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { readStorage, removeStorage, writeStorage } from './safeStorage'
import { getBroadcastStatus } from './status'
import * as tabsLib from './tabs'

/** 舊版不分登入者的儲存鍵：裡面可能有別人的草稿，不再讀取，進入模組時清掉 */
const LEGACY_STORAGE_KEY = 'eip.broadcastTabs'
/** 頁籤與草稿依登入者分開存：同一個分頁換人登入時，看不到前一位還沒發布的內容 */
const storageKey = (userId: number) => `eip.broadcastTabs.${userId}`

const fixedLabels = { main: '廣播管理', new: '建立廣播', history: '歷史廣播' } as const

/**
 * 廣播模組版面：管理模組頁籤（存在 sessionStorage，離開模組或重新整理都保留），
 * 並把頁籤提供給頂部列顯示。
 * 登入者換人時整個版面重新掛載：頁籤與草稿換成這位登入者自己的，前一位還沒完成的寫入一併取消。
 */
export function BroadcastsLayout() {
  const { currentUser } = useCurrentUser()
  return <UserBroadcastsLayout key={currentUser.id} userId={currentUser.id} />
}

function UserBroadcastsLayout({ userId }: { userId: number }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { getBroadcast, now, watch, loadState } = useBroadcasts()
  // 廣播管理的頁面都會用到管理清單（頁籤標題、編輯頁、取代視窗）：在模組內期間持續讀取
  useEffect(() => watch('manage'), [watch])
  const [state, setState] = useState(() => tabsLib.parseTabsState(readStorage('sessionStorage', storageKey(userId))))
  useEffect(() => removeStorage('sessionStorage', LEGACY_STORAGE_KEY), [])
  const [confirmClose, setConfirmClose] = useState<tabsLib.TabId | null>(null)
  const current = tabsLib.tabIdFromPath(pathname) ?? 'main'

  // 網址改變時（含直接開啟網址）補上對應頁籤；只在網址改變時做，避免關閉目前頁籤後、
  // 網址切回 /broadcasts 之前又被加回來
  const [seenPath, setSeenPath] = useState<string | null>(null)
  if (pathname !== seenPath) {
    setSeenPath(pathname)
    if (current !== 'main') setState(tabsLib.ensureTab(state, current))
  }

  useEffect(() => {
    writeStorage('sessionStorage', storageKey(userId), JSON.stringify(state))
  }, [state, userId])

  /** 各頁籤還在排隊的寫入；關閉頁籤的當下同步取消 */
  const [pendingWrites] = useState(() => new Map<tabsLib.TabId, AbortController>())

  const closeTab = useCallback(
    (id: tabsLib.TabId) => {
      pendingWrites.get(id)?.abort()
      pendingWrites.delete(id)
      setState((prev) => tabsLib.closeTab(prev, id))
      setConfirmClose(null)
      navigate('/broadcasts')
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

  const value = useMemo<BroadcastTabsContextValue>(
    () => ({
      getDraft: (id) => state.tabs.find((tab) => tab.id === id)?.draft,
      getDraftBase: (id) => state.tabs.find((tab) => tab.id === id)?.draftBase,
      saveDraft: (id, draft, dirty, draftBase) => setState((prev) => tabsLib.setTabDraft(prev, id, draft, dirty, draftBase)),
      rebaseDraft: (id, draft, dirty, draftBase) => setState((prev) => tabsLib.rebaseTabDraft(prev, id, draft, dirty, draftBase)),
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
      const broadcast = getBroadcast(id.slice('edit:'.length))
      return broadcast ? tabsLib.editTabLabel(broadcast.message) : '編輯廣播'
    }
    // 已下線或不存在的廣播不再顯示編輯頁籤（例如在管理頁結束了正在編輯的廣播）；
    // 管理清單還沒讀到（後端模式剛進來、或讀取失敗）時不能斷定不存在，頁籤先保留
    const listLoaded = loadState.manage === 'ready'
    const stillEditable = (id: tabsLib.TabId) => {
      if (!id.startsWith('edit:') || id === current || !listLoaded) return true
      const broadcast = getBroadcast(id.slice('edit:'.length))
      return !!broadcast && getBroadcastStatus(broadcast, now) !== 'ended'
    }
    const ids: tabsLib.TabId[] = ['main', ...state.tabs.map((tab) => tab.id).filter(stillEditable)]
    return ids.map((id) => ({
      id,
      label: labelOf(id),
      selected: id === current,
      onSelect: () => navigate(tabsLib.tabPath(id)),
      onClose: id === 'main' ? undefined : () => requestClose(id),
    }))
  }, [state.tabs, current, getBroadcast, now, loadState.manage, navigate, requestClose])

  useTopBarTabs(topBarTabs)

  return (
    <BroadcastTabsContext.Provider value={value}>
      <Outlet />
      {confirmClose && (
        <Dialog
          title="放棄變更？"
          onClose={() => setConfirmClose(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmClose(null)}>
                繼續編輯
              </Button>
              <Button variant="danger" onClick={() => closeTab(confirmClose)}>
                放棄變更
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6">你修改的內容尚未儲存，離開後將不會保留。</p>
        </Dialog>
      )}
    </BroadcastTabsContext.Provider>
  )
}
