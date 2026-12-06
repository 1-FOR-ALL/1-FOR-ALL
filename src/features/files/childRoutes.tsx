import type { RouteObject } from 'react-router'
import { DispatchPage } from './pages/DispatchPage'
import { EditDocumentPage } from './pages/EditDocumentPage'
import { FilesHomePage } from './pages/FilesHomePage'
import { NewDocumentPage } from './pages/NewDocumentPage'
import { PreviewPage } from './pages/PreviewPage'
import { ProjectLinkPage } from './pages/ProjectLinkPage'
import { UploadPage } from './pages/UploadPage'

/** /files 底下的子路由（路徑相對於 /files）；由 FilesTabsOutlet 為每個頁籤各渲染一份 */
export const filesChildRoutes: RouteObject[] = [
  { index: true, element: <FilesHomePage /> },
  { path: 'upload', element: <UploadPage /> },
  { path: 'new-document', element: <NewDocumentPage /> },
  { path: 'documents/:id/edit', element: <EditDocumentPage /> },
  { path: 'dispatch', element: <DispatchPage /> },
  { path: 'preview/:id', element: <PreviewPage /> },
  { path: 'projects/:projectId', element: <ProjectLinkPage /> },
]
