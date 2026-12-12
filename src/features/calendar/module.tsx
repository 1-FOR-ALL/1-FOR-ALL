/** 由共用路由載入行事曆模組。 */
import type { FeatureModule } from '../../app/featureModules'
import { CalendarPage } from './CalendarPage'
import { CalendarProvider } from './CalendarProvider'
import { useCalendarPendingCount } from './calendarEventsContext'
import { useCalendarNotifications } from './useCalendarNotifications'

export const featureModule: FeatureModule = {
  routes: { '/calendar': { element: <CalendarPage /> } },
  Provider: CalendarProvider,
  usePendingCount: useCalendarPendingCount,
  useNotifications: useCalendarNotifications,
}
