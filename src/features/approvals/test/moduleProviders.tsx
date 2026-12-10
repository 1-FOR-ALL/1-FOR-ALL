import type { ReactNode } from 'react'
import { featureModules } from '../../../app/featureModules'
import { PendingCountsProvider } from '../../../app/PendingCountsProvider'

/** 和 src/main.tsx 一樣包上所有模組的 Provider：側欄紅點與通知鈴鐺會讀各模組的狀態 */
export function withModuleProviders(children: ReactNode): ReactNode {
  return featureModules.reduceRight<ReactNode>(
    (inner, { Provider, name }) => (Provider ? <Provider key={name}>{inner}</Provider> : inner),
    <PendingCountsProvider>{children}</PendingCountsProvider>,
  )
}
