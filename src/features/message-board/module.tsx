import type { FeatureModule } from '../../app/featureModules'
import { BoardListPage } from './BoardListPage'
import { MessageBoardLayout } from './MessageBoardLayout'
import { MessageBoardProvider } from './MessageBoardProvider'
import { PostDetailPage } from './PostDetailPage'
import { ManageLayout } from './ManageLayout'
import { ManageListPage } from './ManageListPage'
import { ManagePostDetailPage } from './ManagePostDetailPage'
import { EditPostPage, NewPostPage } from './PostFormPage'
import { useMessageBoardNotifications } from './useNotifications'
import { useMessageBoardPendingCount } from './usePendingCount'

/**
 * 留言板：/message-board 的公司／部門留言列表、留言詳情與新增、編輯；未讀數回報給側欄紅點；被 @ 提及時送到通知鈴鐺。
 * 留言板管理：/message-board/manage 的一般／封存／已刪除列表與管理員留言詳情（角色守衛沿用選單項目，只有管理員）。
 */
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
    '/message-board/manage': {
      element: <ManageLayout />,
      children: [
        // key 讓三個狀態頁籤各自重新掛載（分頁回到第 1 頁），範圍與搜尋文字保留在 ManageLayout
        { index: true, element: <ManageListPage key="normal" status="normal" /> },
        { path: 'archived', element: <ManageListPage key="archived" status="archived" /> },
        { path: 'deleted', element: <ManageListPage key="deleted" status="deleted" /> },
        { path: ':id', element: <ManagePostDetailPage /> },
      ],
    },
  },
  Provider: MessageBoardProvider,
  usePendingCount: useMessageBoardPendingCount,
  useNotifications: useMessageBoardNotifications,
}
