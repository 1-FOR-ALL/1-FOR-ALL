import { useMessageBoard } from './messageBoardContext'

/** 側欄紅點：目前使用者看得到的留言板的未讀留言數 */
export function useMessageBoardPendingCount(): Record<string, number> {
  return { '/message-board': useMessageBoard().unread.total }
}
