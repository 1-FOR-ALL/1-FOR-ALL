import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { featureModules } from './app/featureModules'
import { PendingCountsProvider } from './app/PendingCountsProvider'
import { CurrentUserProvider } from './auth/CurrentUserProvider'
import './index.css'
import { router } from './router'

/**
 * 各模組的 Provider 依資料夾名稱字母序包在路由外層（第一個在最外層）；新增模組不需要修改這個檔案。
 * PendingCountsProvider 在所有模組 Provider 之內，各模組回報紅點的 hook 才讀得到模組狀態。
 */
const app = featureModules.reduceRight<ReactNode>(
  (children, { Provider, name }) => (Provider ? <Provider key={name}>{children}</Provider> : children),
  <PendingCountsProvider>
    <RouterProvider router={router} />
  </PendingCountsProvider>,
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CurrentUserProvider>{app}</CurrentUserProvider>
  </StrictMode>,
)
