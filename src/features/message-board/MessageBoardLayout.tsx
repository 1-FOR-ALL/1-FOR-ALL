import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import type { ListSearch } from './listSearchContext'
import { useLegacyMessageBoard } from './messageBoardContext'
import { readStorage, writeStorage } from './safeStorage'
import { canSeePost } from './selectors'
import * as tabsLib from './tabs'
import { useToast } from './useToast'

const STORAGE_KEY = 'eip.messageBoardTabs'

/**
 * 留言板版面：
 * - 頂部列頁籤：固定的「留言板」＋每則打開的留言各一個可關閉頁籤（存在 sessionStorage，封鎖儲存時只留在記憶體）。
 *   新開留言頁籤時點擊數 +1；切換到已開啟的頁籤或重新整理不加。
 * - 保留列表的搜尋文字，切換公司／部門頁籤時沿用。
 * - 完成提示列（主管封存留言後顯示）。
 */
export function MessageBoardLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const { posts, incrementView } = useLegacyMessageBoard()
  const [state, setState] = useState(() => tabsLib.parseTabsState(readStorage('sessionStorage', STORAGE_KEY)))
  const [query, setQuery] = useState('')
  const { toast, showToast } = useToast()
  const search: ListSearch = { query, setQuery, showToast }

  const postId = tabsLib.postIdFromPath(pathname)
  const listPath = tabsLib.listPathFromPath(pathname)
  const visiblePost = useCallback(
    (id: string) => {
      const post = posts.find((item) => item.id === id)
      return post && canSeePost(currentUser, post) ? post : undefined
    },
    [posts, currentUser],
  )
  const currentVisible = postId !== null && visiblePost(postId) !== undefined

  useEffect(() => {
    writeStorage('sessionStorage', STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // 網址（或目前使用者）改變時：記錄最後顯示的列表頁，並為看得到的留言補上頁籤。
  // 依 React 建議在渲染期間比對上一次的值來更新 state，不在 effect 裡 setState。
  // 新開的頁籤要計一次點擊，記在 viewRequest，由下方 effect 通知 Provider。
  const seenKey = `${currentUser.id}:${pathname}`
  const [seen, setSeen] = useState<string | null>(null)
  const [viewRequest, setViewRequest] = useState<{ postId: string } | null>(null)
  if (seen !== seenKey) {
    setSeen(seenKey)
    let next = listPath ? tabsLib.setLastList(state, listPath) : state
    if (postId && currentVisible) {
      // 目前使用者看不到的留言（已刪除、封存，或不在他的留言板）不保留頁籤，也不佔 6 個名額
      const result = tabsLib.openTab(next, postId, (id) => visiblePost(id) !== undefined)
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
    // 已刪除或目前使用者看不到的留言不顯示頁籤
    const postTabs = state.postIds.flatMap((id) => {
      const post = visiblePost(id)
      if (!post) return []
      return [
        {
          id: `post:${id}`,
          label: tabsLib.postTabLabel(post.title),
          selected: id === postId,
          onSelect: () => navigate(`${tabsLib.BASE_PATH}/${encodeURIComponent(id)}`),
          onClose: () => close(id),
        },
      ]
    })
    const postSelected = postTabs.some((tab) => tab.selected)
    return [{ id: 'board', label: '留言板', selected: !postSelected, onSelect: () => navigate(state.lastList) }, ...postTabs]
  }, [state, visiblePost, postId, navigate, close])
  useTopBarTabs(topBarTabs)

  return (
    <div className="relative">
      {toast}
      <Outlet context={search} />
    </div>
  )
}
