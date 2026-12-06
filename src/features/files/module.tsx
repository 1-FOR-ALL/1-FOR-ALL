import type { FeatureModule } from '../../app/featureModules'
import { FilesLayout } from './FilesLayout'
import { FilesHomePage } from './pages/FilesHomePage'
import { DispatchPage } from './pages/DispatchPage'
import { EditDocumentPage } from './pages/EditDocumentPage'
import { NewDocumentPage } from './pages/NewDocumentPage'
import { UploadPage } from './pages/UploadPage'

export const featureModule: FeatureModule = {
  routes: {
    '/files': {
      element: <FilesLayout />,
      children: [
        { index: true, element: <FilesHomePage /> },
        { path: 'upload', element: <UploadPage /> },
        { path: 'new-document', element: <NewDocumentPage /> },
        { path: 'documents/:id/edit', element: <EditDocumentPage /> },
        { path: 'dispatch', element: <DispatchPage /> },
      ],
    },
  },
}
