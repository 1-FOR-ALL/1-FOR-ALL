import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import './index.css'
import { router } from './router'

/**
 * AuthProvider 在整個路由外層，任何頁面都能用 useAuth() 讀登入狀態。
 * 各模組的 Provider 與側欄紅點只包住需登入的頁面，見 src/app/ModuleProviders.tsx；新增模組不需要修改這個檔案。
 */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
)
