import type { FeatureModule } from '../../app/featureModules'
import { HistoryPage } from './pages/HistoryPage'
import { MembersTab } from './pages/MembersTab'
import { FilesTab } from './pages/FilesTab'
import { ProjectIndexRedirect, ProjectPage } from './pages/ProjectPage'
import { SettingsTab } from './pages/SettingsTab'
import { TasksTab } from './pages/TasksTab'
import { WorkspacePage } from './pages/WorkspacePage'
import { ProjectsLayout } from './ProjectsLayout'
import { ProjectsSync } from './ProjectsSync'

/**
 * 專案管理：路由之外，註冊 ProjectsSync 讓後端模式下所有需登入的頁面都讀得到後端的專案（示範模式它什麼都不做）。
 * 不需要側欄紅點。其他模組讀專案請用 ./api.ts
 */
export const featureModule: FeatureModule = {
  Provider: ProjectsSync,
  routes: {
    '/projects': {
      element: <ProjectsLayout />,
      children: [
        { index: true, element: <WorkspacePage /> },
        { path: 'history', element: <HistoryPage /> },
        {
          path: ':id',
          element: <ProjectPage />,
          children: [
            { index: true, element: <ProjectIndexRedirect /> },
            { path: 'tasks', element: <TasksTab /> },
            { path: 'files', element: <FilesTab /> },
            { path: 'settings', element: <SettingsTab /> },
            { path: 'members', element: <MembersTab /> },
          ],
        },
      ],
    },
  },
}
