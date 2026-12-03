import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { CurrentUserProvider } from './auth/CurrentUserProvider'
import { BroadcastsProvider } from './features/broadcasts/BroadcastsProvider'
import './index.css'
import { router } from './router'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CurrentUserProvider>
      <BroadcastsProvider>
        <RouterProvider router={router} />
      </BroadcastsProvider>
    </CurrentUserProvider>
  </StrictMode>,
)
