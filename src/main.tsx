import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { featureModules } from './app/featureModules'
import { CurrentUserProvider } from './auth/CurrentUserProvider'
import './index.css'
import { router } from './router'

/** 各模組的 Provider 依資料夾名稱字母序包在路由外層（第一個在最外層）；新增模組不需要修改這個檔案 */
const app = featureModules.reduceRight<ReactNode>(
  (children, { Provider, name }) => (Provider ? <Provider key={name}>{children}</Provider> : children),
  <RouterProvider router={router} />,
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CurrentUserProvider>{app}</CurrentUserProvider>
  </StrictMode>,
)
