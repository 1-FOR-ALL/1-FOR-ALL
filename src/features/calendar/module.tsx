/** 由共用路由載入行事曆模組。 */
import type { FeatureModule } from '../../app/featureModules'
import { CalendarRoute } from './CalendarRoute'
import { CalendarProvider } from './CalendarProvider'
import { useCalendarPendingCount } from './calendarEventsContext'
import { calendarNotificationTypes, useCalendarNotifications } from './useCalendarNotifications'

export const featureModule: FeatureModule = {
  routes: { '/calendar': { element: <CalendarRoute /> } },
  Provider: CalendarProvider,
  usePendingCount: useCalendarPendingCount,
  useNotifications: useCalendarNotifications,
  notificationTypes: calendarNotificationTypes,
}
