import { Link } from 'react-router'
import { StatusTag } from '../../../components/ui/StatusTag'
import { departmentLabels } from '../../../types'
import { projectPath } from '../api'
import { formatPeriod } from '../listing'
import type { ProjectTaskStats } from '../taskStats'
import type { Project } from '../types'
import { MemberAvatars } from './parts'

/**
 * 專案卡（設計稿「2. 專案工作台」）：365×180 白底卡片，名稱 700 16、右側部門標籤、期間 mono 13、
 * 任務統計 13／22、8px 高的進度條（底 line、進度 yellow-400、圓角 4）、底部成員頭像。
 * 後端模式下任務統計還在讀取或讀不到時，stats 是 'loading' 或 'error'，改顯示說明文字，不顯示 0。
 */
export function ProjectCard({ project, stats }: { project: Project; stats: ProjectTaskStats | 'loading' | 'error' }) {
  return (
    <Link
      to={`${projectPath(project.id)}/tasks`}
      className="flex h-45 flex-col rounded-lg border border-line bg-white px-6 py-5 outline-offset-2 hover:bg-yellow-50 focus-visible:outline focus-visible:outline-ink"
    >
      <span className="flex items-center gap-2">
        <span className="truncate text-[16px] leading-6 font-bold text-ink">{project.name}</span>
        <StatusTag type="範圍">{departmentLabels[project.department]}</StatusTag>
      </span>
      <span className="mt-2 font-mono text-[13px] leading-5 font-medium text-ink-2">{formatPeriod(project)}</span>
      {typeof stats === 'object' ? (
        <>
          <span className="mt-3 text-[13px] leading-[22px] text-ink">
            進行中任務總數：{stats.active}｜已完成任務總數：{stats.completed}
          </span>
          <span
            role="progressbar"
            aria-label="任務完成進度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stats.progress}
            className="mt-1.5 block h-2 shrink-0 overflow-hidden rounded bg-line"
          >
            <span className="block h-full rounded bg-yellow-400" style={{ width: `${stats.progress}%` }} />
          </span>
        </>
      ) : (
        <>
          <span className="mt-3 text-[13px] leading-[22px] text-ink-2">
            {stats === 'loading' ? '任務統計讀取中…' : '暫時無法讀取任務統計'}
          </span>
          {/* 佔住進度條的高度，成員頭像不會跟著上移 */}
          <span aria-hidden="true" className="mt-1.5 block h-2 shrink-0" />
        </>
      )}
      <span className="mt-3">
        <MemberAvatars members={project.members} />
      </span>
    </Link>
  )
}
