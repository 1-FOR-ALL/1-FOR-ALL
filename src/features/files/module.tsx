import type { FeatureModule } from '../../app/featureModules'
import { FilesLayout } from './FilesLayout'
import { FilesHomePage } from './pages/FilesHomePage'
import { UploadPage } from './pages/UploadPage'

export const featureModule: FeatureModule = {
  routes: {
    '/files': {
      element: <FilesLayout />,
      children: [
        { index: true, element: <FilesHomePage /> },
        { path: 'upload', element: <UploadPage /> },
      ],
    },
  },
}
