import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { StatusTag } from '../../components/ui/StatusTag'
import { displayTitle, scopeLabel } from './format'
import { InfoCard } from './InfoCard'
import type { Announcement } from './types'

/** 公告區唯讀詳情（員工畫板 2）：寬 800，範圍標籤、資訊卡、內文（保留換行），只有「關閉」與 ✕ */
export function BoardDetailDialog({ announcement, onClose }: { announcement: Announcement; onClose: () => void }) {
  return (
    <Dialog
      title={displayTitle(announcement)}
      width={800}
      showClose
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          關閉
        </Button>
      }
    >
      <div className="flex">
        <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
      </div>
      <InfoCard announcement={announcement} compact />
      <div className="flex flex-col gap-2">
        <h3 className="text-[12px] leading-4 font-bold text-ink">內文</h3>
        <div className="min-h-[340px] rounded-lg border border-line bg-white p-6 text-[15px] leading-6 whitespace-pre-wrap text-ink">
          {announcement.content}
        </div>
      </div>
    </Dialog>
  )
}
