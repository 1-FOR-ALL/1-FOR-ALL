import type { ComponentProps } from 'react'
import { Dialog } from '../../../components/ui/Dialog'
import { useIsActiveTab } from '../tabs/activeTab'

/** 共用 Dialog，但只在目前頁籤顯示：背景頁籤保持掛載時，它的對話框不會蓋在畫面上，也不回應 Esc */
export function TabDialog(props: ComponentProps<typeof Dialog>) {
  return useIsActiveTab() ? <Dialog {...props} /> : null
}
