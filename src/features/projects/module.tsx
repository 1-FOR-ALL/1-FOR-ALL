import type { FeatureModule } from '../../app/featureModules'
import { HistoryPage } from './pages/HistoryPage'
import { MembersTab } from './pages/MembersTab'
import { FilesTab } from './pages/FilesTab'
import { ProjectIndexRedirect, ProjectPage } from './pages/ProjectPage'
import { SettingsTab } from './pages/SettingsTab'
import { TasksTab } from './pages/TasksTab'
import { WorkspacePage } from './pages/WorkspacePage'
import { ProjectsLayout } from './ProjectsLayout'

/** 專案管理：只註冊路由；不需要 Provider 和側欄紅點。其他模組讀專案請用 ./api.ts */
export const featureModule: FeatureModule = {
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
