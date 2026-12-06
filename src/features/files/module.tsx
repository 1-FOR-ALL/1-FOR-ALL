import type { FeatureModule } from '../../app/featureModules'
import { FilesLayout } from './FilesLayout'
import { FilesHomePage } from './pages/FilesHomePage'

export const featureModule: FeatureModule = {
  routes: {
    '/files': {
      element: <FilesLayout />,
      children: [{ index: true, element: <FilesHomePage /> }],
    },
  },
}
