import type { FeatureModule } from '../../app/featureModules'
import { BroadcastBar } from './BroadcastBar'
import { BroadcastHistoryPage } from './BroadcastHistoryPage'
import { BroadcastsLayout } from './BroadcastsLayout'
import { BroadcastsManagePage } from './BroadcastsManagePage'
import { BroadcastsProvider } from './BroadcastsProvider'
import { CreateBroadcastPage } from './CreateBroadcastPage'
import { EditBroadcastPage } from './EditBroadcastPage'

/** 廣播管理：/broadcasts 的頁面與子路由、全站共用的廣播資料，以及顯示在版面最上方的廣播列 */
export const featureModule: FeatureModule = {
  routes: {
    '/broadcasts': {
      element: <BroadcastsLayout />,
      children: [
        { index: true, element: <BroadcastsManagePage /> },
        { path: 'new', element: <CreateBroadcastPage /> },
        { path: ':id/edit', element: <EditBroadcastPage /> },
        { path: 'history', element: <BroadcastHistoryPage /> },
      ],
    },
  },
  Provider: BroadcastsProvider,
  Banner: BroadcastBar,
}
