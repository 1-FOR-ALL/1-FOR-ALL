import type { FeatureModule } from '../../app/featureModules'
import { TaskDispatchPage } from './TaskDispatchPage'

export const featureModule: FeatureModule = {
  routes: {
    '/tasks': { element: <TaskDispatchPage /> },
  },
}
