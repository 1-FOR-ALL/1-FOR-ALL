import { useEffect, type ReactNode } from 'react'
import { Dialog as SharedDialog } from '../../../components/ui/Dialog'
import { useIsActiveTab } from '../tabs/activeTab'

/**
 * 簽核用的對話框：共用「對話框」（寬 560），再補兩件簽核需要的事：
 * - 背景頁籤保持掛載，只有目前頁籤畫出對話框，Esc 也只會關到看得見的那一個；
 * - 開啟時讓背後頁面的按鈕失去焦點，避免再按 Enter 重複送出。
 * 未提供 onClose 時不可用 Esc 關閉（例如結果確認框）。
 */
export function Dialog({
  title,
  children,
  footer,
  onClose,
}: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose?: () => void
}) {
  const isActiveTab = useIsActiveTab()

  useEffect(() => {
    if (isActiveTab && document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, [isActiveTab])

  if (!isActiveTab) return null

  return (
    <SharedDialog title={title} actions={footer} onClose={onClose} width={560}>
      <div className="flex flex-col gap-4 text-[15px] leading-6 wrap-anywhere">{children}</div>
    </SharedDialog>
  )
}
