import type { FeatureModule } from '../../app/featureModules'
import { ApprovalTabsOutlet } from './ApprovalTabsOutlet'
import { ApprovalsLayout } from './ApprovalsLayout'
import { formatRejectedNotification, formatReturnedNotification } from './notifications'
import { useApprovalsPendingCount } from './store/hooks'

export const featureModule: FeatureModule = {
  routes: {
    '/approvals': {
      element: <ApprovalsLayout />,
      // /approvals 本身（index）與底下所有網址（'*'）都交給同一種元件 ApprovalTabsOutlet，
      // 它再依已開頁籤各自比對 approvalRoutes.tsx 的子頁面。兩條子路由在同一位置渲染同一種元件，
      // React 會沿用同一份，在首頁與子頁之間切換時背景頁籤不會被重新掛載。
      children: [
        { index: true, element: <ApprovalTabsOutlet /> },
        { path: '*', element: <ApprovalTabsOutlet /> },
      ],
    },
  },
  usePendingCount: useApprovalsPendingCount,
  // 後端模式：共用鈴鐺讀取 GET /api/notifications，退回與駁回通知的文字由這裡產生
  notificationTypes: { approval_returned: formatReturnedNotification, approval_rejected: formatRejectedNotification },
}
