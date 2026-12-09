/** 由共用路由載入行事曆模組。 */
import type { FeatureModule } from '../../app/featureModules'
import { CalendarPage } from './CalendarPage'

export const featureModule: FeatureModule = {
  routes: { '/calendar': { element: <CalendarPage /> } },
}
