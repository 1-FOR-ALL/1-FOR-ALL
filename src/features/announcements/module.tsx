import type { FeatureModule } from '../../app/featureModules'
import { AnnouncementBoardPage } from './AnnouncementBoardPage'
import { AnnouncementDetailPage } from './AnnouncementDetailPage'
import { AnnouncementHistoryPage } from './AnnouncementHistoryPage'
import { AnnouncementListPage } from './AnnouncementListPage'
import { AnnouncementsLayout } from './AnnouncementsLayout'
import { AnnouncementsProvider } from './AnnouncementsProvider'
import { CreateAnnouncementPage } from './CreateAnnouncementPage'

/** 公告：/announcements 公告區、/announcements/manage 公告管理，兩者共用 AnnouncementsProvider 的資料 */
export const featureModule: FeatureModule = {
  routes: {
    '/announcements': { element: <AnnouncementBoardPage /> },
    '/announcements/manage': {
      element: <AnnouncementsLayout />,
      // new、history 寫在 :id 前面，避免被當成公告 id
      children: [
        { index: true, element: <AnnouncementListPage /> },
        { path: 'new', element: <CreateAnnouncementPage /> },
        { path: 'history', element: <AnnouncementHistoryPage /> },
        { path: ':id', element: <AnnouncementDetailPage /> },
      ],
    },
  },
  Provider: AnnouncementsProvider,
}
