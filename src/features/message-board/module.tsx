import type { FeatureModule } from '../../app/featureModules'
import { BoardListPage } from './BoardListPage'
import { MessageBoardLayout } from './MessageBoardLayout'
import { MessageBoardProvider } from './MessageBoardProvider'
import { PostDetailPage } from './PostDetailPage'
import { EditPostPage, NewPostPage } from './PostFormPage'
import { useMessageBoardNotifications } from './useNotifications'
import { useMessageBoardPendingCount } from './usePendingCount'

/** 留言板：/message-board 的公司／部門留言列表、留言詳情與新增、編輯；未讀數回報給側欄紅點；被 @ 提及時送到通知鈴鐺 */
export const featureModule: FeatureModule = {
  routes: {
    '/message-board': {
      element: <MessageBoardLayout />,
      children: [
        // key 讓兩個頁籤各自重新掛載（分頁回到第 1 頁），搜尋文字保留在 MessageBoardLayout
        { index: true, element: <BoardListPage key="company" board="company" /> },
        { path: 'dept', element: <BoardListPage key="dept" board="dept" /> },
        { path: 'new', element: <NewPostPage /> },
        { path: ':id', element: <PostDetailPage /> },
        { path: ':id/edit', element: <EditPostPage /> },
      ],
    },
  },
  Provider: MessageBoardProvider,
  usePendingCount: useMessageBoardPendingCount,
  useNotifications: useMessageBoardNotifications,
}
