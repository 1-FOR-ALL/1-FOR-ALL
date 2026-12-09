import { Outlet } from 'react-router'
import type { FeatureModule } from '../../app/featureModules'
import { MessagesPage } from './MessagesPage'
import { MessagesProvider } from './MessagesProvider'
import { useMessagesPendingCount } from './messagesContext'

export const featureModule: FeatureModule = {
  routes: {
    '/messages': {
      element: <Outlet />,
      children: [
        { index: true, element: <MessagesPage /> },
        { path: 'chat/:roomId', element: <MessagesPage /> },
      ],
    },
  },
  Provider: MessagesProvider,
  usePendingCount: useMessagesPendingCount,
}
