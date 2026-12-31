import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { StatusTag } from '../../components/ui/StatusTag'
import { displayTitle, formatDate, formatDateTime, scopeLabel } from './format'
import { formToFields } from './store'
import type { AnnouncementFormValues } from './validation'

/**
 * 確認發布（畫板 3-1）：寬 680，預覽卡片（標題、範圍＋狀態標籤、公告期間、建立者）與內文。
 * 返回修改只關閉對話框、表單保留原值。
 */
export function ConfirmPublishDialog({
  values,
  now,
  creatorName,
  onBack,
  onConfirm,
}: {
  values: AnnouncementFormValues
  now: Date
  /** 目前登入者的姓名（新公告的建立者） */
  creatorName: string
  onBack: () => void
  onConfirm: () => void
}) {
  const preview = formToFields(values, now)
  const scheduled = preview.status === 'scheduled'
  return (
    <Dialog
      title="確認發布"
      width={680}
      onClose={onBack}
      actions={
        <>
          <Button variant="secondary" onClick={onBack}>
            返回修改
          </Button>
          <Button onClick={onConfirm}>確認發布</Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">
        請確認以下內容。
        {scheduled ? (
          <>
            排程發布後，將於 <span className="font-mono">{formatDateTime(preview.publish_at)}</span> 自動上架。
          </>
        ) : (
          '確認後將立即發布。'
        )}
      </p>
      <div className="flex flex-col gap-2 rounded-lg border border-line bg-white px-6 py-5">
        <h3 className="truncate text-[16px] leading-6 font-bold text-ink">{displayTitle(preview)}</h3>
        <span className="flex gap-2">
          <StatusTag type="範圍">{scopeLabel(preview)}</StatusTag>
          {scheduled ? <StatusTag type="等待他人">排程中</StatusTag> : <StatusTag type="已完成">已發布</StatusTag>}
        </span>
        <span className="mt-1 flex flex-col gap-0.5 text-[13px] leading-5 text-ink-2">
          <span>
            公告期間{' '}
            <span className="font-mono">
              {formatDate(preview.publish_at)} – {formatDate(preview.expire_at)}
            </span>
          </span>
          <span>建立者：{creatorName}</span>
        </span>
        <p className="mt-4 max-h-60 overflow-y-auto text-[15px] leading-6 whitespace-pre-wrap text-ink">{preview.content}</p>
      </div>
    </Dialog>
  )
}

/** 成功類對話框（畫板 3-1a、4-1a、4-2a、4-3a、5-1a）：只有「確定」 */
export function SuccessDialog({ title, children, onConfirm }: { title: string; children: ReactNode; onConfirm: () => void }) {
  return (
    <Dialog title={title} onClose={onConfirm} actions={<Button onClick={onConfirm}>確定</Button>}>
      <p className="text-[15px] leading-6">{children}</p>
    </Dialog>
  )
}
