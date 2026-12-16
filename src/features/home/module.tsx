import type { FeatureModule } from '../../app/featureModules'
import { HomePage } from './HomePage'

export const featureModule: FeatureModule = {
  routes: { '/': { element: <HomePage /> } },
}
