import { Pin, Triangle, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { contactName, messagePreview, type Message } from './messagesData'

export function PinnedMessages({
  messageIds,
  messages,
  saving,
  onSelect,
  onUnpin,
  onClearLast,
}: {
  messageIds: string[]
  messages: Message[]
  saving: boolean
  onSelect: (id: string) => void
  onUnpin: (id: string) => void
  onClearLast: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const toggle = useRef<HTMLSpanElement>(null)
  const latestLink = useRef<HTMLAnchorElement>(null)
  const messagesById = new Map(messages.map((message) => [message.id, message]))
  const [latest, ...older] = messageIds.flatMap((id) => messagesById.get(id) ?? [])
  if (!latest) return null

  function select(id: string) {
    setExpanded(false)
    onSelect(id)
  }

  function unpin(id: string) {
    if (!older.length) {
      onClearLast()
    } else if (older.length === 1) {
      setExpanded(false)
      latestLink.current?.focus()
    } else if (expanded) {
      toggle.current?.querySelector('button')?.focus()
    }
    onUnpin(id)
  }

  return (
    <section
      aria-label="釘選訊息"
      className="relative shrink-0 border-b border-line bg-teal-50 text-sm"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !expanded) return
        setExpanded(false)
        toggle.current?.querySelector('button')?.focus()
      }}
    >
      <div className="flex items-center gap-2 px-4 py-2 @3xl:px-6">
        <Pin size={16} className="shrink-0" aria-hidden="true" />
        <span className="shrink-0 font-bold">已釘選</span>
        <a
          ref={latestLink}
          className="min-w-0 flex-1 truncate underline focus-visible:outline focus-visible:outline-ink"
          href={`#message-${latest.id}`}
          onClick={(event) => {
            event.preventDefault()
            select(latest.id)
          }}
        >
          <span className="text-ink-2">{latest.authorName ?? contactName(latest.authorId)}：</span>
          {messagePreview(latest)}
        </a>
        <Button
          variant="text"
          className="size-9! px-0!"
          title="取消釘選"
          aria-label={`取消釘選：${messagePreview(latest)}`}
          disabled={saving}
          onClick={() => unpin(latest.id)}
        >
          <X size={16} aria-hidden="true" />
        </Button>
        {older.length > 0 && (
          <span ref={toggle}>
            <Button
              variant="text"
              className="size-9! px-0!"
              aria-controls={listId}
              aria-expanded={expanded}
              aria-label={expanded ? '收合過往釘選' : '展開過往釘選'}
              title={expanded ? '收合過往釘選' : '展開過往釘選'}
              onClick={() => setExpanded(!expanded)}
            >
              <Triangle size={12} aria-hidden="true" className={expanded ? 'fill-current' : 'rotate-180 fill-current'} />
            </Button>
          </span>
        )}
      </div>
      {older.length > 0 && (
        <div id={listId} hidden={!expanded} className="absolute inset-x-0 top-full z-10 mx-4 rounded border border-line bg-paper @3xl:mx-6">
          <p className="border-b border-line px-3 py-2 text-xs font-bold text-ink-2">過往釘選</p>
          <ul aria-label="過往釘選" className="max-h-[min(14rem,38dvh)] divide-y divide-line overflow-y-auto overscroll-contain">
            {older.map((message) => (
              <li key={message.id} className="flex items-center gap-1 px-2 hover:bg-teal-50">
                <a
                  className="min-w-0 flex-1 rounded px-2 py-2 focus-visible:outline focus-visible:outline-ink"
                  href={`#message-${message.id}`}
                  onClick={(event) => {
                    event.preventDefault()
                    select(message.id)
                  }}
                >
                  <span className="block truncate text-xs text-ink-2">{message.authorName ?? contactName(message.authorId)}</span>
                  <span className="block truncate font-bold">{messagePreview(message)}</span>
                </a>
                <Button
                  variant="text"
                  className="size-9! px-0!"
                  title="取消釘選"
                  aria-label={`取消釘選：${messagePreview(message)}`}
                  disabled={saving}
                  onClick={() => unpin(message.id)}
                >
                  <X size={16} aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
