import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { StatusTag } from '../../components/ui/StatusTag'
import { formatDate, scopeLabel } from '../announcements/format'
import type { Announcement } from '../announcements/types'

const ROTATION_DELAY = 8000

export function AnnouncementCarousel({ items, loadFailed }: { items: Announcement[]; loadFailed: boolean }) {
  const [selectedId, setSelectedId] = useState<string>()
  const [autoRotate, setAutoRotate] = useState(
    () => typeof window !== 'undefined' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === selectedId),
  )
  const announcement = items[index]
  const nextId = items[(index + 1) % items.length]?.id
  const rotating = items.length > 1 && autoRotate && !hovered && !focused

  useEffect(() => {
    if (!rotating) return
    const timer = window.setTimeout(() => setSelectedId(nextId), ROTATION_DELAY)
    return () => window.clearTimeout(timer)
  }, [nextId, rotating])

  if (!announcement) {
    return (
      <p className="rounded-lg border border-line p-6 text-sm text-ink-2">{loadFailed ? '暫時無法讀取重要公告' : '目前沒有重要公告'}</p>
    )
  }

  function move(offset: number) {
    setAutoRotate(false)
    setSelectedId(items[(index + offset + items.length) % items.length].id)
  }

  const paragraphs = announcement.content.trim().split(/\r?\n\s*\r?\n/)
  const summary = paragraphs.find((paragraph) => !paragraph.trimEnd().endsWith('：')) ?? paragraphs[0]

  return (
    <div
      className="flex min-h-56 flex-col rounded-lg border border-line bg-paper @xl:min-h-80"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <div className="flex flex-1" aria-live={rotating ? 'off' : 'polite'}>
        <Link
          to={`/announcements?${new URLSearchParams({ announcement: announcement.id })}`}
          aria-label={`查看公告：${announcement.title}`}
          className="group flex flex-1 flex-col items-start gap-3 rounded-t-lg p-6 hover:bg-teal-50 @xl:p-8"
        >
          <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
          <h3 className="wrap-break-word text-2xl font-bold @xl:text-3xl">{announcement.title}</h3>
          {summary && <p className="line-clamp-3 max-w-prose whitespace-pre-line text-ink-2">{summary}</p>}
          <p className="text-sm text-ink-2">發布時間 {formatDate(announcement.publish_at)}</p>
          <span className="mt-auto inline-flex items-center gap-2 self-end font-semibold text-teal-600 group-hover:underline">
            查看公告 <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>
      </div>
      {items.length > 1 && (
        <div
          className="flex flex-wrap items-center justify-end gap-1 border-t border-line px-4 py-2"
          role="group"
          aria-label="公告輪播控制"
        >
          <Button variant="text" aria-label="上一則公告" onClick={() => move(-1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </Button>
          <span className="px-2 font-mono text-sm text-ink-2" aria-label={`第 ${index + 1} 則，共 ${items.length} 則`}>
            {index + 1} / {items.length}
          </span>
          <Button variant="text" aria-label="下一則公告" onClick={() => move(1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
          <Button variant="text" aria-label={autoRotate ? '暫停公告輪播' : '播放公告輪播'} onClick={() => setAutoRotate(!autoRotate)}>
            {autoRotate ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </Button>
        </div>
      )}
    </div>
  )
}
