import type { ReactNode } from 'react'

const tones = {
  normal: 'bg-paper-soft text-ink',
  missing: 'bg-[#F8E1DD] text-[#81271D]',
  pending: 'bg-[#F8EEC8] text-[#684E12]',
  approved: 'bg-[#DFEEEA] text-[#285750]',
}

export function AttendanceTag({ tone = 'normal', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${tones[tone]}`}>
      {children}
    </span>
  )
}
