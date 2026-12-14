import type { ReactNode } from 'react'
import { featureModules } from './featureModules'
import { PendingCountsProvider } from './PendingCountsProvider'

/**
 * 只包住需登入的頁面（src/app/appRoutes.tsx 的 buildRootRoutes）：各模組的 Provider 依資料夾名稱字母序（第一個在最外層），
 * PendingCountsProvider 在所有模組 Provider 之內，各模組回報紅點的 hook 才讀得到模組狀態。
 * 換使用者時不會重新建立，模組記憶體中的資料會保留；離開需登入頁面（登出，或打開 publicPages 的頁面例如 /login）時整個卸載，資料隨之清空。
 */
export function ModuleProviders({ children }: { children: ReactNode }) {
  return featureModules.reduceRight<ReactNode>(
    (inner, { Provider, name }) => (Provider ? <Provider key={name}>{inner}</Provider> : inner),
    <PendingCountsProvider>{children}</PendingCountsProvider>,
  )
}
