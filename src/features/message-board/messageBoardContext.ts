import { createContext, useContext, useEffect } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import type { BoardScope, Member, PostDetail, PostFormValues, PostStatus, PostSummary, ScopeFilter } from './types'

/** 讀取狀態：讀取中、讀到了、從未讀到而失敗（讀到過之後的重讀失敗維持 ready） */
export type LoadStatus = 'loading' | 'ready' | 'error'

export interface ListState {
  status: LoadStatus
  posts: PostSummary[]
  /** 後端模式：讀到的則數到了後端一次回傳的上限，可能還有更舊的留言沒有顯示 */
  truncated?: boolean
}

/** 單則留言的讀取狀態；missing 表示不存在或看不到 */
export type PostState = { status: 'loading' } | { status: 'ready'; post: PostDetail } | { status: 'missing' } | { status: 'error' }

/**
 * 寫入的結果。
 * - ok: true：已完成，value 是這個操作帶回的資料
 * - ok: false、uncertain: false：沒有完成（被拒絕或沒有送出），message 是要顯示的提示，field 指出是哪個表單欄位
 * - ok: false、uncertain: true：請求已送出但無法確認有沒有完成
 */
export type WriteResult<T = void> =
  { ok: true; value: T } | { ok: false; uncertain: boolean; message: string; field?: keyof PostFormValues }

/** 未讀統計：total 是看得到的留言板的未讀留言數，mentioned 是其中有新提及的留言數；company／dept 是兩個內容頁籤的紅點 */
export interface UnreadSummary {
  total: number
  mentioned: number
  company: boolean
  dept: boolean
}

/**
 * 留言板的資料層介面：示範模式（LocalMessageBoardProvider）與後端模式（ApiMessageBoardProvider）都提供這一份，頁面不判斷模式。
 * 列表與單則留言要先用 watch* 登記「有頁面在用」，資料層才會讀取與定時重讀；請用下面的 useBoardList、useManageList、usePostState。
 */
export interface MessageBoardContextValue {
  /** 登入者的識別；後端模式換人時改變，版面用它清掉前一位的留言頁籤與搜尋字。示範模式固定不變 */
  identity: string

  /**
   * 一般留言列表：scopes 這些留言板裡、標題或內文符合 query 的一般留言（未排序）。
   * 後端模式每個留言板、每個搜尋字各讀一次（後端一次最多回 200 則，範圍與搜尋交給後端才找得到較舊的留言）。
   */
  boardList: (scopes: readonly BoardScope[], query: string) => ListState
  watchBoard: (scopes: readonly BoardScope[], query: string) => () => void
  reloadBoard: (scopes: readonly BoardScope[], query: string) => void

  /** 管理列表：某個狀態、某個範圍裡，標題、內文或發文者符合 query 的留言 */
  manageList: (status: PostStatus, scope: ScopeFilter, query: string) => ListState
  watchManage: (status: PostStatus, scope: ScopeFilter, query: string) => () => void
  reloadManage: (status: PostStatus, scope: ScopeFilter, query: string) => void

  /** 單則留言與回覆；includeDeleted 為 true 時包含已刪除的回覆（管理詳情） */
  postState: (postId: string, includeDeleted?: boolean) => PostState
  watchPost: (postId: string, includeDeleted?: boolean) => () => void
  reloadPost: (postId: string) => void
  /**
   * 不觸發讀取，只看目前已知的資料：留言摘要；null 表示確定不存在或看不到；undefined 表示還不知道。
   * 傳入 includeDeleted（一般詳情 false、管理詳情 true）時，問的是「現在打開的這一頁讀到了什麼」：
   * 後端模式只回傳這次打開之後讀到的結果，還沒讀到就是 undefined；版面用它決定要不要新開頁籤、計點擊與標已讀。
   */
  peekPost: (postId: string, includeDeleted?: boolean) => PostSummary | null | undefined

  unread: UnreadSummary
  /** 給共用鈴鐺的提及通知 */
  notifications: readonly FeatureNotification[]

  /** 以目前使用者發布留言，成功時帶回新留言 */
  createPost: (values: PostFormValues, scope: BoardScope) => Promise<WriteResult<PostSummary>>
  /** original 是打開表單時的內容：後端模式只送出和它不同的欄位，沒有改動的欄位不會蓋掉別處的修改 */
  updatePost: (postId: string, values: PostFormValues, original?: PostFormValues) => Promise<WriteResult>
  /** 作者刪除自己的留言：移到已刪除區（管理員可還原） */
  deletePost: (postId: string) => Promise<WriteResult>
  addReply: (postId: string, body: string) => Promise<WriteResult>
  updateReply: (postId: string, replyId: string, body: string) => Promise<WriteResult>
  /** 作者刪除自己的回覆：標記為作者刪除（管理員可還原） */
  deleteReply: (postId: string, replyId: string) => Promise<WriteResult>
  /** 管理員：置頂或取消置頂（只限一般狀態的留言） */
  setPinned: (postId: string, pinned: boolean) => Promise<WriteResult>
  /** 封存、取消封存、刪除；管理員都能做，主管只能封存自己部門的一般留言 */
  setStatus: (postId: string, status: PostStatus) => Promise<WriteResult>
  /** 管理員：還原已刪除的留言，成功時帶回還原後的狀態 */
  restorePost: (postId: string) => Promise<WriteResult<'normal' | 'archived'>>
  /** 管理員：刪除或還原回覆 */
  setReplyDeleted: (postId: string, replyId: string, deleted: boolean) => Promise<WriteResult>

  /** 為這則留言新開了頂部列頁籤：點擊數 +1（後端模式同時標已讀，分頁可見且有焦點時才送出） */
  openPost: (postId: string) => void
  /** 使用者正在看這則留言的詳情：標為已讀（重複呼叫沒有副作用） */
  markRead: (postId: string) => void

  /** 「@」選單的候選人：看得到這個留言板、姓名符合 query 的同事（不含自己）；讀不到時 reject */
  searchMembers: (scope: BoardScope, query: string) => Promise<Member[]>
  /** 發布到 scope 前確認內文提及的人都看得到這個留言板；picked 是這個表單經由選單插入過的人。成功時帶回看不到的人的姓名 */
  findUnreachable: (scope: BoardScope, body: string, picked: Member[]) => Promise<WriteResult<string[]>>
}

export const MessageBoardContext = createContext<MessageBoardContextValue | null>(null)

export function useMessageBoard(): MessageBoardContextValue {
  const value = useContext(MessageBoardContext)
  if (!value) {
    throw new Error('useMessageBoard 必須在 <MessageBoardProvider> 裡使用')
  }
  return value
}

/** 一般留言列表；元件掛載期間資料層會讀取並定時重讀 */
export function useBoardList(scopes: readonly BoardScope[], query: string): ListState {
  const { boardList, watchBoard } = useMessageBoard()
  // 範圍每次渲染都是新的陣列，用內容當依據才不會每次都重新登記
  const scopeKey = scopes.join(',')
  useEffect(() => watchBoard(scopeKey.split(',') as BoardScope[], query), [watchBoard, scopeKey, query])
  return boardList(scopes, query)
}

/** 某個狀態、範圍與搜尋字的管理列表；元件掛載期間資料層會讀取並定時重讀 */
export function useManageList(status: PostStatus, scope: ScopeFilter, query: string): ListState {
  const { manageList, watchManage } = useMessageBoard()
  useEffect(() => watchManage(status, scope, query), [watchManage, status, scope, query])
  return manageList(status, scope, query)
}

const NO_POST: PostState = { status: 'missing' }

/** 單則留言；postId 為 null（網址不是留言）時回傳 missing、不讀取 */
export function usePostState(postId: string | null, includeDeleted = false): PostState {
  const { postState, watchPost } = useMessageBoard()
  useEffect(() => (postId === null ? undefined : watchPost(postId, includeDeleted)), [watchPost, postId, includeDeleted])
  return postId === null ? NO_POST : postState(postId, includeDeleted)
}
