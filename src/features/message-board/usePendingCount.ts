import { useCurrentUser } from '../../auth/currentUserContext'
import { useMessageBoard } from './messageBoardContext'
import { unreadStats } from './selectors'

/** 側欄紅點：目前使用者在公司與自己部門留言板的未讀留言數 */
export function useMessageBoardPendingCount(): Record<string, number> {
  const { currentUser } = useCurrentUser()
  const { posts, readMarks } = useMessageBoard()
  return { '/message-board': unreadStats(posts, currentUser, readMarks).unread }
}
