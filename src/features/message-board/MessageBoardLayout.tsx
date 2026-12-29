import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import type { ListSearch } from './listSearchContext'
import { useMessageBoard } from './messageBoardContext'
import { readStorage, writeStorage } from './safeStorage'
import { canSeePost } from './selectors'
import * as tabsLib from './tabs'
import type { PostSummary } from './types'
import { usePageAttended } from './usePageAttended'
import { useToast } from './useToast'

const STORAGE_KEY = 'eip.messageBoardTabs'

/**
 * 留言板版面：
 * - 頂部列頁籤：固定的「留言板」＋每則打開的留言各一個可關閉頁籤（存在 sessionStorage，封鎖儲存時只留在記憶體）。
 *   新開留言頁籤時點擊數 +1；切換到已開啟的頁籤或重新整理不加。
 *   留言要先讀到而且看得到才會新開頁籤；確定不存在或看不到的留言不顯示頁籤；還沒讀到的（後端模式重新整理後）先用記下的標題顯示。
 * - 使用者正在看某則留言（分頁可見、視窗有焦點）時標為已讀。
 * - 保留列表的搜尋文字，切換公司／部門頁籤時沿用。
 * - 提示列（主管封存留言後顯示「完成」）。
 */
export function MessageBoardLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const { identity, peekPost, openPost, markRead } = useMessageBoard()
  const [state, setState] = useState(() =>
    tabsLib.ownedTabs(tabsLib.parseTabsState(readStorage('sessionStorage', STORAGE_KEY)), identity, tabsLib.EMPTY_TABS),
  )
  const [query, setQuery] = useState('')
  const { toast, showToast, showError } = useToast()
  const search: ListSearch = { query, setQuery, showToast, showError }

  const postId = tabsLib.postIdFromPath(pathname)
  const listPath = tabsLib.listPathFromPath(pathname)
  /** 這則留言目前已知的狀況：看得到時是留言摘要；null＝確定不存在或看不到；undefined＝還沒讀到 */
  const known = useCallback(
    (id: string, opened = false): PostSummary | null | undefined => {
      const post = opened ? peekPost(id, false) : peekPost(id)
      if (!post) return post
      return canSeePost(currentUser, post) ? post : null
    },
    [peekPost, currentUser],
  )
  // 現在打開的這則：要等這次打開之後讀到才算數（列表上的摘要或之前留下的內容可能已經過期）
  const current = postId === null ? null : known(postId, true)

  useEffect(() => {
    writeStorage('sessionStorage', STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // 登入者換人（後端模式）：清掉前一位開的留言頁籤與搜尋字。依 React 建議在渲染期間比對上一次的值來更新 state。
  const [seenIdentity, setSeenIdentity] = useState(identity)
  if (seenIdentity !== identity) {
    setSeenIdentity(identity)
    setState({ ...tabsLib.EMPTY_TABS, owner: identity })
    setQuery('')
  }

  // 網址（或目前使用者）改變時：記錄最後顯示的列表頁，並為看得到的留言補上頁籤。
  // 留言還沒讀到時先等（下一次渲染再判斷）；新開的頁籤要計一次點擊，記在 viewRequest，由下方 effect 通知資料層。
  const seenKey = `${identity}:${currentUser.id}:${pathname}`
  const [seen, setSeen] = useState<string | null>(null)
  const [viewRequest, setViewRequest] = useState<{ postId: string } | null>(null)
  if (seen !== seenKey && current !== undefined) {
    setSeen(seenKey)
    let next = listPath ? tabsLib.setLastList(state, listPath) : state
    if (postId && current) {
      // 確定看不到的留言（已刪除、封存，或不在他的留言板）不保留頁籤，也不佔 6 個名額
      const result = tabsLib.openTab(next, postId, (id) => known(id) !== null)
      next = result.state
      if (result.added) setViewRequest({ postId })
    }
    if (next !== state) setState(next)
  }

  // 記下開著的頁籤最近讀到的標題，並關掉確定已經看不到的留言的頁籤（否則重新整理後會用存下的標題再出現）。
  // 沒有改變時兩個函式都回傳同一個物件，不會重複更新
  const tidied = tabsLib.closeGoneTabs(
    tabsLib.rememberTitles(state, (id) => known(id)?.title),
    (id) => known(id) === null,
  )
  if (tidied !== state) setState(tidied)

  // 每個 viewRequest 物件只計一次；React StrictMode 開發模式下 effect 會執行兩次，用 ref 擋掉重複
  const counted = useRef<object | null>(null)
  useEffect(() => {
    if (!viewRequest || counted.current === viewRequest) return
    counted.current = viewRequest
    openPost(viewRequest.postId)
  }, [viewRequest, openPost])

  // 使用者正在看這則留言時標為已讀（這個 effect 要排在上面計點擊的 effect 之後：新開頁籤時由計點擊那次一併標已讀）。
  // 停在這一頁時有新回覆、內文被編輯或被提及（重新變成未讀）也算看過，所以把這些值當成重新標記的條件。
  // 分頁在背景或視窗沒有焦點時，使用者其實沒在看，不標已讀（新的提及提醒要留著）；切回來時再補標。
  const attended = usePageAttended()
  const shownId = current ? current.id : null
  const replyCount = current?.reply_count
  const updatedAt = current?.updated_at
  const unread = current?.is_unread
  useEffect(() => {
    if (shownId !== null && attended) markRead(shownId)
  }, [shownId, attended, markRead, replyCount, updatedAt, unread])

  const close = useCallback(
    (id: string) => {
      setState((prev) => tabsLib.closeTab(prev, id))
      if (id === postId) navigate(state.lastList)
    },
    [postId, navigate, state.lastList],
  )

  const topBarTabs = useMemo<TopBarTab[]>(() => {
    const postTabs = state.postIds.flatMap((id) => {
      const post = known(id)
      // 確定不存在或看不到的留言不顯示頁籤；還沒讀到的用記下的標題
      const title = post === null ? undefined : (post?.title ?? state.titles?.[id])
      if (title === undefined) return []
      return [
        {
          id: `post:${id}`,
          label: tabsLib.postTabLabel(title),
          selected: id === postId,
          onSelect: () => navigate(`${tabsLib.BASE_PATH}/${encodeURIComponent(id)}`),
          onClose: () => close(id),
        },
      ]
    })
    const postSelected = postTabs.some((tab) => tab.selected)
    return [{ id: 'board', label: '留言板', selected: !postSelected, onSelect: () => navigate(state.lastList) }, ...postTabs]
  }, [state, known, postId, navigate, close])
  useTopBarTabs(topBarTabs)

  return (
    <div className="relative">
      {toast}
      {/* 以登入者當 key：換人時重建頁面，搜尋框的文字、頁碼與開著的對話框不帶到下一位 */}
      <Fragment key={identity}>
        <Outlet context={search} />
      </Fragment>
    </div>
  )
}
