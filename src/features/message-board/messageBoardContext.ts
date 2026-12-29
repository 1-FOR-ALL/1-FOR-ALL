import { createContext, useContext, useEffect } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import type { BoardScope, Member, Post, PostDetail, PostFormValues, PostStatus, PostSummary, ReadMarks } from './types'

/** 讀取狀態：讀取中、讀到了、從未讀到而失敗（讀到過之後的重讀失敗維持 ready） */
export type LoadStatus = 'loading' | 'ready' | 'error'

export interface ListState {
  status: LoadStatus
  posts: PostSummary[]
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

  /** 一般留言列表：目前使用者看得到的全部一般留言（未排序、未篩選） */
  list: ListState
  watchList: () => () => void
  reloadList: () => void

  /** 管理列表：某個狀態的全部留言 */
  manageList: (status: PostStatus) => ListState
  watchManage: (status: PostStatus) => () => void
  reloadManage: (status: PostStatus) => void

  /** 單則留言與回覆；includeDeleted 為 true 時包含已刪除的回覆（管理詳情） */
  postState: (postId: string, includeDeleted?: boolean) => PostState
  watchPost: (postId: string, includeDeleted?: boolean) => () => void
  reloadPost: (postId: string) => void
  /** 不觸發讀取，只看目前已知的資料：留言摘要；null 表示確定不存在或看不到；undefined 表示還不知道 */
  peekPost: (postId: string) => PostSummary | null | undefined

  unread: UnreadSummary
  /** 給共用鈴鐺的提及通知 */
  notifications: readonly FeatureNotification[]

  /** 以目前使用者發布留言，成功時帶回新留言 */
  createPost: (values: PostFormValues, scope: BoardScope) => Promise<WriteResult<PostSummary>>
  updatePost: (postId: string, values: PostFormValues) => Promise<WriteResult>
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
export function useBoardList(): ListState {
  const { list, watchList } = useMessageBoard()
  useEffect(() => watchList(), [watchList])
  return list
}

/** 某個狀態的管理列表；元件掛載期間資料層會讀取並定時重讀 */
export function useManageList(status: PostStatus): ListState {
  const { manageList, watchManage } = useMessageBoard()
  useEffect(() => watchManage(status), [watchManage, status])
  return manageList(status)
}

const NO_POST: PostState = { status: 'missing' }

/** 單則留言；postId 為 null（網址不是留言）時回傳 missing、不讀取 */
export function usePostState(postId: string | null, includeDeleted = false): PostState {
  const { postState, watchPost } = useMessageBoard()
  useEffect(() => (postId === null ? undefined : watchPost(postId, includeDeleted)), [watchPost, postId, includeDeleted])
  return postId === null ? NO_POST : postState(postId, includeDeleted)
}

/**
 * 舊的資料層介面（整份留言＋同步的寫入）：頁面改用新介面期間暫時保留，全部改完後移除。
 * 會回傳 boolean 的操作：寫入前用目前使用者與最新資料重查權限，true 表示真的變更了。
 */
export interface LegacyMessageBoardContextValue {
  posts: Post[]
  readMarks: ReadMarks
  createPost: (values: PostFormValues, scope: BoardScope) => Post | null
  updatePost: (postId: string, values: PostFormValues) => boolean
  deletePost: (postId: string) => boolean
  addReply: (postId: string, body: string) => boolean
  updateReply: (postId: string, replyId: string, body: string) => boolean
  deleteReply: (postId: string, replyId: string) => boolean
  markRead: (postId: string) => void
  incrementView: (postId: string) => void
  setPinned: (postId: string, pinned: boolean) => boolean
  setStatus: (postId: string, status: PostStatus) => boolean
  restorePost: (postId: string) => boolean
  setReplyDeleted: (postId: string, replyId: string, deleted: boolean) => boolean
}

export const LegacyMessageBoardContext = createContext<LegacyMessageBoardContextValue | null>(null)

export function useLegacyMessageBoard(): LegacyMessageBoardContextValue {
  const value = useContext(LegacyMessageBoardContext)
  if (!value) {
    throw new Error('useLegacyMessageBoard 必須在 <MessageBoardProvider> 裡使用')
  }
  return value
}
