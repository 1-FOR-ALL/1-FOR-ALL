import { Check, Info, X } from 'lucide-react'
import { buildTimeline, type TimelineItem, type TimelineState } from '../domain/timeline'
import type { ApprovalRequest } from '../domain/types'
import { formatShortDateTime, userName } from '../format'

function Node({ state }: { state: TimelineState }) {
  const base = 'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full'
  switch (state) {
    case 'done':
      return (
        <span className={`${base} bg-ink text-white`}>
          <Check size={16} aria-hidden="true" />
        </span>
      )
    case 'current':
      return (
        <span className={`${base} border-2 border-ink bg-white`}>
          <span className="size-3 rounded-full bg-yellow-400" />
        </span>
      )
    case 'returned':
    case 'rejected':
    case 'withdrawn':
      return (
        <span className={`${base} ${state === 'withdrawn' ? 'bg-ink-3' : 'bg-warning'} text-white`}>
          <X size={16} aria-hidden="true" />
        </span>
      )
    case 'upcoming':
      return <span className={`${base} border-2 border-line bg-white`} />
  }
}

function subtitle(item: TimelineItem): string {
  const parts = [userName(item.personId)]
  if (item.statusText) parts.push(item.statusText)
  if (item.at) parts.push(formatShortDateTime(item.at))
  return parts.join('・')
}

/** 簽核歷程：已發生的紀錄，加上目前關卡（待簽核）與之後的關卡（未開始） */
export function Timeline({ request }: { request: ApprovalRequest }) {
  const items = buildTimeline(request)

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-col">
        {items.map((item, index) => (
          <li key={item.key} className="flex gap-4">
            <div className="flex flex-col items-center">
              <Node state={item.state} />
              {index < items.length - 1 && <span className="w-0.5 flex-1 bg-line" aria-hidden="true" />}
            </div>
            <div className="pb-6">
              <p className={`text-[16px] leading-6 font-bold ${item.state === 'upcoming' ? 'text-ink-2' : 'text-ink'}`}>
                {item.title}
              </p>
              <p className="text-[15px] leading-6 text-ink-2">{subtitle(item)}</p>
              {item.comment && <p className="mt-1 text-[15px] leading-6 text-ink">意見：{item.comment}</p>}
            </div>
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-2 text-[15px] text-ink-2">
        <Info size={18} aria-hidden="true" />
        簽核人依關卡順序收到通知，輪到該關時才會發送通知。
      </p>
    </div>
  )
}
