import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { CurrentUserProvider } from './auth/CurrentUserProvider'
import { AnnouncementsProvider } from './features/announcements/AnnouncementsProvider'
import { BroadcastsProvider } from './features/broadcasts/BroadcastsProvider'
import './index.css'
import { router } from './router'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CurrentUserProvider>
      <BroadcastsProvider>
        <AnnouncementsProvider>
          <RouterProvider router={router} />
        </AnnouncementsProvider>
      </BroadcastsProvider>
    </CurrentUserProvider>
  </StrictMode>,
)
