import { CircleAlert, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { memberName } from '../people'
import type { ProjectMember } from '../types'

/** Design System「區塊標題」：高 36，標題 700 20，底部 2px ink 粗底線 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="h-9 border-b-2 border-line-strong text-[20px] leading-7 font-bold text-ink">{children}</h2>
}

const MAX_AVATARS = 5

/** 成員頭像：28 圓、白框、互相重疊，顯示姓氏；最多 5 個，其餘以「+N」表示 */
export function MemberAvatars({ members }: { members: readonly ProjectMember[] }) {
  const shown = members.slice(0, MAX_AVATARS)
  const rest = members.length - shown.length
  return (
    <div className="flex items-center" aria-label={`成員 ${members.length} 人`}>
      {shown.map((member) => {
        const name = memberName(member)
        return (
          <span
            key={member.userId}
            title={name}
            className="-ml-1.5 flex size-7 items-center justify-center rounded-full border-2 border-white bg-yellow-200 text-[12px] leading-5 font-bold text-ink first:ml-0"
          >
            {name.slice(0, 1)}
          </span>
        )
      })}
      {rest > 0 && <span className="ml-1 font-mono text-[13px] leading-5 font-medium text-ink-2">+{rest}</span>}
    </div>
  )
}

/** Design System「分類標籤」個人作業色系：已選的人，按 ✕ 移除；disabled 時（送出中）不能移除 */
export function PersonChip({ name, onRemove, disabled = false }: { name: string; onRemove: () => void; disabled?: boolean }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded bg-yellow-100 pr-1 pl-2 text-[12px] leading-4 font-bold text-ink">
      {name}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={`移除 ${name}`}
        className="rounded p-0.5 hover:bg-black/10 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <X className="size-3" strokeWidth={2} aria-hidden="true" />
      </button>
    </span>
  )
}

/** Design System「提示列」錯誤：warning-soft 底，存檔失敗時顯示在對話框或表單裡 */
export function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="flex min-h-11 items-center gap-2 rounded bg-warning-soft px-3 py-2 text-[13px] leading-5 text-warning-strong"
    >
      <CircleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {children}
    </p>
  )
}
