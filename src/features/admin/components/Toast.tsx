import { CircleCheck, TriangleAlert } from 'lucide-react'
import type { ToastKind } from '../useToast'

/** 提示列「完成｜訊息」，樣式同留言板管理；操作被擋下時為「無法完成｜原因」。放在版面最上層 */
export function Toast({ message, kind }: { message: string; kind: ToastKind }) {
  const Icon = kind === 'done' ? CircleCheck : TriangleAlert
  return (
    <div
      role="status"
      className="absolute top-7 left-1/2 z-40 flex h-11 w-[620px] max-w-[calc(100%-4rem)] -translate-x-1/2 items-center gap-2 rounded border border-line bg-white px-4 text-[15px] leading-6 text-ink shadow-sm"
    >
      <Icon className={`size-4 shrink-0 ${kind === 'blocked' ? 'text-warning' : ''}`} strokeWidth={1.5} aria-hidden="true" />
      <span className="font-bold">{kind === 'done' ? '完成' : '無法完成'}</span>
      <span className="text-ink-3" aria-hidden="true">
        ｜
      </span>
      <span className="truncate">{message}</span>
    </div>
  )
}
