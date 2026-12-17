import type { RouteObject } from 'react-router'
import { NotFoundPage } from '../../pages/NotFoundPage'
import { ApprovalHomePage } from './pages/ApprovalHomePage'
import { MyRequestsPage } from './pages/MyRequestsPage'
import { PendingListPage } from './pages/PendingListPage'
import { RequestDetailPage } from './pages/RequestDetailPage'
import { RequestFormPage } from './pages/RequestFormPage'
import { ReviewDetailPage } from './pages/ReviewDetailPage'

/** /approvals 底下的子路由（路徑相對於 /approvals）；由 ApprovalTabsOutlet 為每個頁籤各渲染一份 */
export const approvalChildRoutes: RouteObject[] = [
  { index: true, element: <ApprovalHomePage /> },
  { path: 'new', element: <RequestFormPage /> },
  { path: 'pending', element: <PendingListPage /> },
  { path: 'mine', element: <MyRequestsPage /> },
  { path: 'review/:id', element: <ReviewDetailPage /> },
  { path: 'requests/:id', element: <RequestDetailPage /> },
  { path: 'requests/:id/edit', element: <RequestFormPage /> },
  { path: '*', element: <NotFoundPage /> },
]
