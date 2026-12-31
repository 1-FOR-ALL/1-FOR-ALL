import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { readStorage, writeStorage } from './safeStorage'
import type { ManageContextValue } from './manageContext'
import { useMessageBoard } from './messageBoardContext'
import * as tabsLib from './tabs'
import type { PostSummary, ScopeFilter } from './types'
import { usePageAttended } from './usePageAttended'
import { useToast } from './useToast'

const STORAGE_KEY = 'eip.messageBoardManageTabs'

/**
 * /message-board/manage 的外框：
 * - 頂部列頁籤：固定的「留言板管理」＋每則打開的留言各一個可關閉頁籤（存在 sessionStorage，與一般留言板分開）。
 *   新開留言頁籤時點擊數 +1（同一般留言板）；切換到已開啟的頁籤或重新整理不加。
 *   留言要先讀到而且不是已刪除才會新開頁籤；確定不存在或已刪除的不顯示頁籤；還沒讀到的先用記下的標題顯示。
 * - 管理員正在看某則留言（分頁可見、視窗有焦點）時標為已讀。
 * - 保存範圍、搜尋文字（切換狀態頁籤時保留）與提示列（完成、失敗）。
 */
export function ManageLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { identity, peekPost, openPost, markRead } = useMessageBoard()
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [query, setQuery] = useState('')
  const { toast, showToast, showError } = useToast()
  const [state, setState] = useState(() =>
    tabsLib.ownedTabs(tabsLib.parseManageTabsState(readStorage('sessionStorage', STORAGE_KEY)), identity, tabsLib.EMPTY_MANAGE_TABS),
  )

  const postId = tabsLib.managePostIdFromPath(pathname)
  const listPath = tabsLib.manageListPathFromPath(pathname)
  /** 這則留言目前已知的狀況：可以打開時是留言摘要；null＝確定不存在或已刪除（詳情頁顯示空狀態）；undefined＝還沒讀到 */
  const known = useCallback(
    (id: string, opened = false): PostSummary | null | undefined => {
      const post = opened ? peekPost(id, true) : peekPost(id)
      if (!post) return post
      return post.status === 'deleted' ? null : post
    },
    [peekPost],
  )
  // 現在打開的這則：要等這次打開之後讀到才算數（列表上的摘要或之前留下的內容可能已經過期）
  const current = postId === null ? null : known(postId, true)

  useEffect(() => {
    writeStorage('sessionStorage', STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // 登入者換人（後端模式）：清掉前一位開的留言頁籤、範圍與搜尋字。依 React 建議在渲染期間比對上一次的值來更新 state。
  const [seenIdentity, setSeenIdentity] = useState(identity)
  if (seenIdentity !== identity) {
    setSeenIdentity(identity)
    setState({ ...tabsLib.EMPTY_MANAGE_TABS, owner: identity })
    setScope('all')
    setQuery('')
  }

  // 網址改變時：記錄最後顯示的管理列表頁，並為打開的留言補上頁籤（渲染期間比對上一次的網址更新 state）。
  // 留言還沒讀到時先等（下一次渲染再判斷）。
  const seenKey = `${identity}:${pathname}`
  const [seen, setSeen] = useState<string | null>(null)
  const [viewRequest, setViewRequest] = useState<{ postId: string } | null>(null)
  if (seen !== seenKey && current !== undefined) {
    setSeen(seenKey)
    let next = listPath ? tabsLib.setLastList(state, listPath) : state
    if (postId && current) {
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

  // 管理員正在看這則留言時標為已讀（規則同一般留言板，排在計點擊的 effect 之後）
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
      const title = post === null ? undefined : (post?.title ?? state.titles?.[id])
      if (title === undefined) return []
      return [
        {
          id: `post:${id}`,
          label: tabsLib.postTabLabel(title),
          selected: id === postId,
          onSelect: () => navigate(`${tabsLib.MANAGE_BASE}/${encodeURIComponent(id)}`),
          onClose: () => close(id),
        },
      ]
    })
    const postSelected = postTabs.some((tab) => tab.selected)
    return [{ id: 'manage', label: '留言板管理', selected: !postSelected, onSelect: () => navigate(state.lastList) }, ...postTabs]
  }, [state, known, postId, navigate, close])
  useTopBarTabs(topBarTabs)

  const context: ManageContextValue = { scope, setScope, query, setQuery, showToast, showError }

  return (
    <div className="relative">
      {toast}
      {/* 以登入者當 key：換人時重建頁面，搜尋框的文字、頁碼與開著的對話框不帶到下一位 */}
      <Fragment key={identity}>
        <Outlet context={context} />
      </Fragment>
    </div>
  )
}
