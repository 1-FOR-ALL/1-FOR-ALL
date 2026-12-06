import { ArrowLeft, BellOff, MessageSquare, Paperclip, Pin } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { TextArea } from '../../components/ui/TextArea'
import { AttachmentDialog, AttachmentPreview, ImagePreview } from './AttachmentDialog'
import { RoomMenu, type RoomAction } from './RoomControls'
import { contactName, messagePreview, roomTitle, type Room } from './messagesData'

const messageTime = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
const messageDate = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeZone: 'Asia/Taipei' })

export function ConversationPanel({
  room,
  userId,
  onBack,
  onSend,
  onPin,
  onAction,
  messageTarget,
  onMessageSelect,
}: {
  room: Room
  userId: number
  onBack: () => void
  onSend: (text: string, attachment?: File) => void
  onPin: (id: string) => void
  onAction: (action: RoomAction) => void
  messageTarget?: { id: string }
  onMessageSelect: (id: string) => void
}) {
  const [message, setMessage] = useState('')
  const keyboardHint = useId()
  const timeline = useRef<HTMLDivElement>(null)
  const [attachmentOpen, setAttachmentOpen] = useState(false)
  const [preview, setPreview] = useState<File>()
  const [messageMenu, setMessageMenu] = useState<string>()
  const title = roomTitle(room, userId)
  const settings = room.settings[userId]
  const pinned = room.messages.find((entry) => entry.id === room.pinnedId)

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight
  }, [room.messages.length])

  useEffect(() => {
    const log = timeline.current
    if (!log || !messageTarget) return
    const entry = log.querySelector<HTMLElement>(`#message-${CSS.escape(messageTarget.id)}`)
    if (!entry) return
    const logBounds = log.getBoundingClientRect()
    const entryBounds = entry.getBoundingClientRect()
    const inset = Math.max(0, (logBounds.height - entryBounds.height) / 2)
    log.scrollTop += entryBounds.top - logBounds.top - inset
    entry.focus({ preventScroll: true })
  }, [messageTarget])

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
    <section aria-label={title} className="flex min-h-96 min-w-0 flex-1 flex-col bg-paper" inert={attachmentOpen || !!preview}>
      <header className="flex min-h-16 items-center gap-3 border-b border-line px-4 py-3 @3xl:px-6">
        <Button variant="text" onClick={onBack} className="@3xl:hidden" aria-label="返回聊天室列表">
          <ArrowLeft size={18} aria-hidden="true" />
        </Button>
        {room.avatar && <ImagePreview file={room.avatar} alt="" className="size-10 shrink-0 rounded-full object-cover" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-6 font-bold break-words">{title}</h2>
          {room.kind === 'notes' && <p className="text-xs text-ink-2">只有你看得到</p>}
          {room.kind === 'group' && (
            <p className="text-xs text-ink-2">
              {room.memberIds.length} 位成員 · {room.managerId === userId ? '群組管理者' : '一般成員'}
            </p>
          )}
        </div>
        {settings?.muted && <BellOff size={16} aria-label="通知已靜音" />}
        <RoomMenu room={room} userId={userId} onAction={onAction} />
      </header>
      {pinned && (
        <div className="flex items-center gap-2 border-b border-line bg-teal-50 px-4 py-2 text-sm @3xl:px-6">
          <Pin size={16} className="shrink-0" aria-hidden="true" />
          <span className="shrink-0 font-bold">已釘選</span>
          <a
            className="min-w-0 flex-1 truncate underline"
            href={`#message-${pinned.id}`}
            onClick={(event) => {
              event.preventDefault()
              onMessageSelect(pinned.id)
            }}
          >
            {messagePreview(pinned)}
          </a>
          <Button variant="text" onClick={() => onPin(pinned.id)}>
            取消釘選
          </Button>
        </div>
      )}
      <div ref={timeline} role="log" aria-label="聊天訊息" className="flex-1 overflow-y-auto px-4 py-6 @3xl:px-6">
        {room.messages.length ? (
          <ul className="flex flex-col gap-4">
            {room.messages.map(({ id, authorId, text, sentAt, attachment }, index) => {
              const isMine = authorId === userId
              const author = contactName(authorId)
              const date = messageDate.format(new Date(sentAt))
              const previous = room.messages[index - 1]
              const startsDay = !previous || messageDate.format(new Date(previous.sentAt)) !== date
              const showAvatar = !isMine && (startsDay || previous.authorId !== authorId)
              return (
                <li key={id} id={`message-${id}`} tabIndex={-1} className="flex flex-col gap-1">
                  {startsDay && <p className="self-center font-mono text-xs text-ink-2">{date}</p>}
                  <div className={`relative flex min-w-0 flex-col gap-1 ${isMine ? 'items-end' : 'items-start ps-11'}`}>
                    {showAvatar && (
                      <span
                        aria-hidden="true"
                        className="absolute start-0 top-0 grid size-8 place-items-center rounded-full bg-teal-100 text-xs font-bold text-ink"
                      >
                        {author.charAt(0)}
                      </span>
                    )}
                    <div className="flex items-baseline gap-2 text-xs text-ink-2">
                      <span className={!isMine && !showAvatar ? 'sr-only' : undefined}>{author}</span>
                      <time dateTime={sentAt} className="font-mono">
                        {messageTime.format(new Date(sentAt))}
                      </time>
                    </div>
                    <div
                      className={`max-w-3/4 rounded-lg px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap ${isMine ? 'bg-teal-100' : 'bg-paper-soft'} ${messageTarget?.id === id ? 'outline-2 outline-offset-2 outline-teal-600' : ''}`}
                    >
                      {text && <p>{text}</p>}
                      {attachment && (
                        <Button variant="text" className="max-w-full whitespace-normal!" onClick={() => setPreview(attachment)}>
                          <Paperclip size={16} className="shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-all">{attachment.name}</span>
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="text"
                        className="h-7! text-xs!"
                        aria-expanded={messageMenu === id}
                        aria-label={`訊息操作：${text || attachment?.name}`}
                        onClick={() => setMessageMenu(messageMenu === id ? undefined : id)}
                      >
                        ⋯
                      </Button>
                      {messageMenu === id && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            onPin(id)
                            setMessageMenu(undefined)
                          }}
                        >
                          {room.pinnedId === id ? '取消釘選' : '釘選這則訊息'}
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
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
      <form onSubmit={submit} className="grid gap-x-2 gap-y-1 border-t border-line p-4 @md:grid-cols-[auto_minmax(0,1fr)_auto] @3xl:px-6">
        <Button variant="secondary" aria-label="加入附件" className="w-fit" onClick={() => setAttachmentOpen(true)}>
          <Paperclip size={16} aria-hidden="true" />
        </Button>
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
        <p id={keyboardHint} className="text-xs text-ink-2 @md:col-start-2">
          Enter 傳送 · Shift+Enter 換行
        </p>
      </form>
      {attachmentOpen && (
        <AttachmentDialog
          onClose={() => setAttachmentOpen(false)}
          onSend={(file) => {
            onSend(message.trim(), file)
            setMessage('')
            setAttachmentOpen(false)
          }}
        />
      )}
      {preview && <AttachmentPreview file={preview} onClose={() => setPreview(undefined)} />}
    </section>
  )
}
