import { Button } from '../../../components/ui/Button'
import type { ProfileView } from '../data/useProfile'

/** 後端模式讀取個人資料時：讀取中的提示，或讀取失敗的原因與重新載入；讀到資料時不顯示 */
export function ProfileStatus({ view, onRetry }: { view: ProfileView; onRetry: () => void }) {
  if (view.status === 'loading') {
    return (
      <p role="status" className="py-5 text-[15px] leading-6 text-ink-2">
        載入個人資料中…
      </p>
    )
  }
  if (view.status === 'failed') {
    return (
      <div role="alert" className="flex items-center gap-3 py-5 text-[15px] leading-6">
        <span>無法讀取個人資料（{view.error}）</span>
        <Button variant="secondary" onClick={onRetry}>
          重新載入
        </Button>
      </div>
    )
  }
  return null
}
