import type { ReactNode } from 'react'
import { StatusTag, type StatusTagType } from '../../components/ui/StatusTag'

const tones = {
  normal: '已完成',
  missing: '退回錯誤',
  pending: '等待他人',
  approved: '已完成',
  withdrawn: '暫停取消',
} satisfies Record<string, StatusTagType>

export function AttendanceTag({ tone = 'normal', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <StatusTag type={tones[tone]}>{children}</StatusTag>
}
