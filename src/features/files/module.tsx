import type { FeatureModule } from '../../app/featureModules'
import { FilesLayout } from './FilesLayout'
import { FilesTabsOutlet } from './FilesTabsOutlet'
import { formatDispatchNotification, useFilesNotifications } from './store/notifications'

export const featureModule: FeatureModule = {
  routes: {
    '/files': {
      element: <FilesLayout />,
      // /files 本身（index）與底下所有網址（'*'）都交給同一種元件 FilesTabsOutlet，
      // 它再依已開頁籤各自比對 childRoutes.tsx 的子頁面；在首頁與子頁之間切換時背景頁籤不會被重新掛載。
      children: [
        { index: true, element: <FilesTabsOutlet /> },
        { path: '*', element: <FilesTabsOutlet /> },
      ],
    },
  },
  useNotifications: useFilesNotifications,
  // 後端模式：共用鈴鐺讀取 GET /api/notifications，派發通知的文字由這裡產生
  notificationTypes: { file_dispatched: formatDispatchNotification },
}
