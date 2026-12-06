import { ArrowLeft, MessageSquare } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { TextArea } from '../../components/ui/TextArea'
import type { Room } from './messagesData'

const messageTime = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })

export function ConversationPanel({
  room,
  userId,
  onBack,
  onSend,
}: {
  room: Room
  userId: number
  onBack: () => void
  onSend: (text: string) => void
}) {
  const [message, setMessage] = useState('')
  const keyboardHint = useId()
  const timeline = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight
  }, [room.messages.length])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!message.trim()) return
    onSend(message.trim())
    setMessage('')
  }

  function handleMessageKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) event.currentTarget.form?.requestSubmit()
  }

  return (
    <section aria-label={room.title} className="flex min-h-96 min-w-0 flex-1 flex-col bg-paper">
      <header className="flex min-h-16 items-center gap-3 border-b border-line px-4 py-3 @3xl:px-6">
        <Button variant="text" onClick={onBack} className="@3xl:hidden" aria-label="返回聊天室列表">
          <ArrowLeft size={18} aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <h2 className="text-lg leading-6 font-bold break-words">{room.title}</h2>
          {room.kind === 'notes' && <p className="text-xs text-ink-2">只有你看得到</p>}
          {room.kind === 'group' && (
            <p className="text-xs text-ink-2">
              {room.memberIds.length} 位成員 · {room.managerId === userId ? '群組管理者' : '一般成員'}
            </p>
          )}
        </div>
      </header>
      <div ref={timeline} role="log" aria-label="聊天訊息" className="flex-1 overflow-y-auto px-4 py-6 @3xl:px-6">
        {room.messages.length ? (
          <ul className="flex flex-col gap-4">
            {room.messages.map(({ id, author, text, sentAt, isMine }) => (
              <li key={id} className={`flex flex-col gap-1 ${isMine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-baseline gap-2 text-xs text-ink-2">
                  <span>{author}</span>
                  <time dateTime={sentAt} className="font-mono">
                    {messageTime.format(new Date(sentAt))}
                  </time>
                </div>
                <p
                  className={`max-w-3/4 rounded-lg px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap ${isMine ? 'bg-teal-100' : 'bg-paper-soft'}`}
                >
                  {text}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex justify-center [&>div]:max-w-full">
            <EmptyState
              icon={MessageSquare}
              title={room.kind === 'notes' ? '還沒有記事' : '還沒有訊息'}
              description={room.kind === 'notes' ? '在這裡記下想保留的事項。' : '傳送第一則訊息。'}
            />
          </div>
        )}
      </div>
      <form onSubmit={submit} className="grid gap-x-2 gap-y-1 border-t border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto] @3xl:px-6">
        <TextArea
          aria-label={room.kind === 'notes' ? '記事內容' : '訊息內容'}
          aria-describedby={keyboardHint}
          placeholder="輸入訊息…"
          className="min-w-0 [&>div:last-child]:hidden [&>textarea]:h-20 [&>textarea]:min-h-16"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleMessageKey}
        />
        <Button type="submit" className="w-fit justify-self-end sm:self-start" disabled={!message.trim()}>
          傳送訊息
        </Button>
        <p id={keyboardHint} className="text-xs text-ink-2">
          Enter 傳送 · Shift+Enter 換行
        </p>
      </form>
    </section>
  )
}
