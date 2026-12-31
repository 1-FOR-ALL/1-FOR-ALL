import { Button } from '../../components/ui/Button'
import { PageHeader } from '../broadcasts/PageHeader'
import type { DraftChange } from './draftChanges'

/**
 * 編輯途中公告已不存在、已看不到或已不能管理：不再顯示公告原本的內容，也不能儲存；
 * 只列出使用者自己改過的欄位，讓他可以複製後再處理。
 */
export function LostDraft({ changes, onDiscard }: { changes: DraftChange[]; onDiscard: () => void }) {
  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="編輯公告" />
      <p role="alert" className="text-[15px] leading-6 text-ink">
        這則公告已不存在，或你已無法查看或管理它，變更沒有儲存。你修改過的內容保留在下面，需要的話可以先複製。
      </p>
      <dl className="flex flex-col gap-4">
        {changes.map((change) => (
          <div key={change.label} className="flex flex-col gap-1">
            <dt className="text-[12px] leading-4 font-bold text-ink">{change.label}</dt>
            <dd className="text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-ink">{change.text}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onDiscard}>
          放棄草稿
        </Button>
      </div>
    </section>
  )
}
