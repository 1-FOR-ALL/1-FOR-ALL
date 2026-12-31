import { X } from 'lucide-react'
import type { Stage } from '../domain/types'
import { userName } from '../format'

/** 簽核關卡設定：圓形序號、關卡名稱、簽核人，關卡之間以直線相連；可移除 */
export function StageList({
  stages,
  onRemove,
  invalidApproverIds = [],
}: {
  stages: Stage[]
  onRemove?: (stageId: string) => void
  /** 後端判定不能擔任簽核人的員工 id；對應的關卡標成有誤 */
  invalidApproverIds?: readonly number[]
}) {
  if (stages.length === 0) {
    return <p className="py-4 text-[15px] text-ink-3">尚未設定簽核關卡</p>
  }

  return (
    <ol className="flex flex-col">
      {stages.map((stage, index) => (
        <li key={stage.id} className="flex gap-4" aria-invalid={invalidApproverIds.includes(stage.approverId) || undefined}>
          <div className="flex flex-col items-center">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-yellow-200 text-[16px] font-bold text-ink">
              {index + 1}
            </span>
            {index < stages.length - 1 && <span className="w-px flex-1 bg-line" aria-hidden="true" />}
          </div>
          <div className="flex min-w-0 flex-1 items-start justify-between gap-2 pb-6">
            <div className="min-w-0 wrap-anywhere">
              <p className="text-[16px] leading-6 font-bold text-ink">{stage.name}</p>
              <p
                className={`text-[13px] leading-5 ${invalidApproverIds.includes(stage.approverId) ? 'font-bold text-warning' : 'text-ink-2'}`}
              >
                {userName(stage.approverId)}
              </p>
            </div>
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(stage.id)}
                aria-label={`移除第 ${index + 1} 關「${stage.name}」`}
                className="flex size-7 shrink-0 items-center justify-center rounded text-ink-2 hover:bg-black/5 hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
