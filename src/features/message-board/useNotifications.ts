import type { FeatureNotification } from '../../app/featureModules'
import { useMessageBoard } from './messageBoardContext'

/** 鈴鐺通知：別人在留言或回覆中提及目前使用者時各一則；內容由資料層提供（示範模式從留言算出，後端模式來自後端的通知） */
export function useMessageBoardNotifications(): readonly FeatureNotification[] {
  return useMessageBoard().notifications
}
