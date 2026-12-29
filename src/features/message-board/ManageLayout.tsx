import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { readStorage, writeStorage } from './safeStorage'
import type { ManageContextValue } from './manageContext'
import { useLegacyMessageBoard } from './messageBoardContext'
import * as tabsLib from './tabs'
import type { ScopeFilter } from './types'
import { useToast } from './useToast'

const STORAGE_KEY = 'eip.messageBoardManageTabs'

/**
 * /message-board/manage 的外框：
 * - 頂部列頁籤：固定的「留言板管理」＋每則打開的留言各一個可關閉頁籤（存在 sessionStorage，與一般留言板分開）。
 *   新開留言頁籤時點擊數 +1（同一般留言板）；切換到已開啟的頁籤或重新整理不加。
 * - 保存範圍、搜尋文字（切換狀態頁籤時保留）與完成提示列。
 */
export function ManageLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { posts, incrementView } = useLegacyMessageBoard()
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [query, setQuery] = useState('')
  const { toast, showToast, showError } = useToast()
  const [state, setState] = useState(() => tabsLib.parseManageTabsState(readStorage('sessionStorage', STORAGE_KEY)))

  const postId = tabsLib.managePostIdFromPath(pathname)
  const listPath = tabsLib.manageListPathFromPath(pathname)
  // 已刪除或不存在的留言不顯示頁籤（詳情頁顯示空狀態）
  const openablePost = useCallback((id: string) => posts.find((post) => post.id === id && post.status !== 'deleted'), [posts])
  const currentOpenable = postId !== null && openablePost(postId) !== undefined

  useEffect(() => {
    writeStorage('sessionStorage', STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // 網址改變時：記錄最後顯示的管理列表頁，並為打開的留言補上頁籤（渲染期間比對上一次的網址更新 state）
  const [seen, setSeen] = useState<string | null>(null)
  const [viewRequest, setViewRequest] = useState<{ postId: string } | null>(null)
  if (seen !== pathname) {
    setSeen(pathname)
    let next = listPath ? tabsLib.setLastList(state, listPath) : state
    if (postId && currentOpenable) {
      const result = tabsLib.openTab(next, postId, (id) => openablePost(id) !== undefined)
      next = result.state
      if (result.added) setViewRequest({ postId })
    }
    if (next !== state) setState(next)
  }

  // 每個 viewRequest 物件只計一次；React StrictMode 開發模式下 effect 會執行兩次，用 ref 擋掉重複
  const counted = useRef<object | null>(null)
  useEffect(() => {
    if (!viewRequest || counted.current === viewRequest) return
    counted.current = viewRequest
    incrementView(viewRequest.postId)
  }, [viewRequest, incrementView])

  const close = useCallback(
    (id: string) => {
      setState((prev) => tabsLib.closeTab(prev, id))
      if (id === postId) navigate(state.lastList)
    },
    [postId, navigate, state.lastList],
  )

  const topBarTabs = useMemo<TopBarTab[]>(() => {
    const postTabs = state.postIds.flatMap((id) => {
      const post = openablePost(id)
      if (!post) return []
      return [
        {
          id: `post:${id}`,
          label: tabsLib.postTabLabel(post.title),
          selected: id === postId,
          onSelect: () => navigate(`${tabsLib.MANAGE_BASE}/${encodeURIComponent(id)}`),
          onClose: () => close(id),
        },
      ]
    })
    const postSelected = postTabs.some((tab) => tab.selected)
    return [{ id: 'manage', label: '留言板管理', selected: !postSelected, onSelect: () => navigate(state.lastList) }, ...postTabs]
  }, [state, openablePost, postId, navigate, close])
  useTopBarTabs(topBarTabs)

  const context: ManageContextValue = { scope, setScope, query, setQuery, showToast, showError }

  return (
    <div className="relative">
      {toast}
      <Outlet context={context} />
    </div>
  )
}
