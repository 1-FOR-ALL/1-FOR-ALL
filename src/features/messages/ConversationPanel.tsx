import { ArrowLeft, BellOff, MessageSquare, Paperclip } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { FieldError } from '../../components/ui/FieldError'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextArea } from '../../components/ui/TextArea'
import { AttachmentDialog, AttachmentPreview, ImagePreview, RemoteAttachmentPreview } from './AttachmentDialog'
import { messageDay, messageTime } from './messageDates'
import { characterCount, messageLengthError, messageMaxLength } from './messageLimits'
import { PersonAvatar } from './PersonAvatar'
import { PinnedMessages } from './PinnedMessages'
import { RoomMenu } from './RoomControls'
import { contactName, pinnedMessageIds, roomTitle, unreadCount, type MessageFile, type Room, type RoomAction } from './messagesData'

const followDistance = 64
const bottomTolerance = 1

/** 聊天區有沒有顯示在畫面上：窄畫面停在聊天室列表時它是隱藏的，沒看到的訊息不能算已讀 */
function isDisplayed(log: HTMLDivElement) {
  return typeof log.checkVisibility === 'function' ? log.checkVisibility() : log.getClientRects().length > 0
}

function distanceFromBottom(log: HTMLDivElement) {
  return log.scrollHeight - log.clientHeight - log.scrollTop
}

export function ConversationPanel({
  room,
  routeRoomId,
  userId,
  onBack,
  draft,
  onDraftChange,
  attachment,
  onAttachmentChange,
  onSend,
  canMarkRead,
  onRead,
  saving,
  onLoadEarlier,
  onReloadMessages,
  onSetPinned,
  onRetrySend,
  onDiscardPending,
  onOpenAttachment,
  onAction,
  messageTarget,
  onMessageSelect,
}: {
  room: Room
  routeRoomId?: string
  userId: number
  onBack: () => void
  draft: string
  onDraftChange: (draft: string) => void
  attachment?: File
  onAttachmentChange: (file: File | undefined) => void
  onSend: (attachment?: File) => Promise<boolean>
  canMarkRead: boolean
  onRead: (id: string) => void
  saving: boolean
  onLoadEarlier: () => Promise<void>
  onReloadMessages: () => void
  onSetPinned: (id: string, pinned: boolean) => void
  onRetrySend: (localId: string) => void
  onDiscardPending: (localId: string) => void
  /** 取得後端附件的網址（後端模式） */
  onOpenAttachment: (messageId: string, inline: boolean) => Promise<{ url: string; inline: boolean } | null>
  onAction: (action: RoomAction) => void
  messageTarget?: { id: string }
  onMessageSelect: (id: string) => void
}) {
  const keyboardHint = useId()
  const timeline = useRef<HTMLDivElement>(null)
  const targetEntry = useRef<HTMLLIElement>(null)
  const nearBottom = useRef(true)
  /** 等待更早的訊息期間的捲動位置（隨捲動與新訊息更新）：較早的訊息接上去之後，畫面停在原本看到的訊息上 */
  const earlierAnchor = useRef<{ height: number; top: number }>(undefined)
  /** 上一次畫面的高度與捲動位置：上方多了更早的訊息時用來維持原本看到的位置 */
  const shown = useRef<{ height: number; top: number; first?: string }>(undefined)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [dialog, setDialog] = useState<{ routeRoomId?: string; preview?: File; remote?: { messageId: string; file: MessageFile } }>()
  if (dialog && dialog.routeRoomId !== routeRoomId) setDialog(undefined)
  const preview = dialog?.preview
  const remote = dialog?.remote
  const attachmentOpen = dialog !== undefined && !preview && !remote
  const [messageMenu, setMessageMenu] = useState<string>()
  const roomId = room.id
  const title = roomTitle(room, userId)
  const settings = room.settings[userId]
  const hasUnread = unreadCount(room, userId) > 0
  const timelineVisible = canMarkRead && !attachmentOpen && !preview && !remote
  const pins = pinnedMessageIds(room)
  const lastMessageId = room.messages.at(-1)?.id
  const firstMessageId = room.messages[0]?.id
  const pending = room.pending ?? []
  const lastPendingId = pending.at(-1)?.localId
  const draftError = messageLengthError(draft)

  useLayoutEffect(() => {
    const log = timeline.current
    if (!log) return
    if (nearBottom.current) log.scrollTop = log.scrollHeight
    // 等待更早的訊息時有新訊息接在後面：高度變了，重新記錄
    if (earlierAnchor.current) earlierAnchor.current = { height: log.scrollHeight, top: log.scrollTop }
  }, [lastMessageId, lastPendingId])

  useLayoutEffect(() => {
    const log = timeline.current
    // 按「載入更早的訊息」時用當時記下的位置；跳到較早的訊息而往前讀取時用上一次畫面的位置
    const anchor = earlierAnchor.current ?? (shown.current?.first ? shown.current : undefined)
    earlierAnchor.current = undefined
    if (!log || !anchor) return
    log.scrollTop = anchor.top + (log.scrollHeight - anchor.height)
  }, [firstMessageId])

  // 每次畫面更新後記下高度與位置（要排在上面那個之後）
  useLayoutEffect(() => {
    const log = timeline.current
    if (log) shown.current = { height: log.scrollHeight, top: log.scrollTop, first: firstMessageId }
  })

  async function loadEarlier() {
    const log = timeline.current
    if (!log || loadingEarlier) return
    earlierAnchor.current = { height: log.scrollHeight, top: log.scrollTop }
    setLoadingEarlier(true)
    try {
      await onLoadEarlier()
    } finally {
      setLoadingEarlier(false)
    }
  }

  useLayoutEffect(() => {
    const log = timeline.current
    const entry = targetEntry.current
    if (!messageTarget || !log || !entry) return
    const logBounds = log.getBoundingClientRect()
    const entryBounds = entry.getBoundingClientRect()
    const inset = Math.max(0, (logBounds.height - entryBounds.height) / 2)
    log.scrollTop += entryBounds.top - logBounds.top - inset
    nearBottom.current = distanceFromBottom(log) <= followDistance
  }, [messageTarget])

  useEffect(() => {
    if (messageTarget) (targetEntry.current ?? timeline.current)?.focus({ preventScroll: true })
  }, [messageTarget])

  const markVisibleMessagesRead = useCallback(() => {
    const log = timeline.current
    if (
      timelineVisible &&
      log &&
      hasUnread &&
      document.visibilityState === 'visible' &&
      isDisplayed(log) &&
      distanceFromBottom(log) <= bottomTolerance
    ) {
      onRead(roomId)
    }
  }, [timelineVisible, hasUnread, onRead, roomId])

  useEffect(() => {
    const log = timeline.current
    if (!log) return

    const handleResize = () => {
      nearBottom.current = distanceFromBottom(log) <= followDistance
      markVisibleMessagesRead()
    }

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(handleResize) : undefined
    if (observer) observer.observe(log)
    else window.addEventListener('resize', handleResize)
    markVisibleMessagesRead()
    document.addEventListener('visibilitychange', markVisibleMessagesRead)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('visibilitychange', markVisibleMessagesRead)
    }
  }, [markVisibleMessagesRead])

  // 訊息讀進來或有新訊息時也檢查一次：內容不用捲動的聊天室不會有捲動事件
  useEffect(() => {
    if (lastMessageId) markVisibleMessagesRead()
  }, [lastMessageId, markVisibleMessagesRead])

  function openAttachment() {
    setDialog({ routeRoomId })
  }

  async function sendAndReveal(attachment?: File) {
    if (draftError) return false
    if (!(await onSend(attachment))) return false
    nearBottom.current = true
    const log = timeline.current
    if (log) log.scrollTop = log.scrollHeight
    return true
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || draftError) return
    if (attachment) {
      openAttachment()
    } else if (draft.trim()) {
      void sendAndReveal()
    }
  }

  function handleMessageKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) event.currentTarget.form?.requestSubmit()
  }

  return (
    <section aria-label={title} className="flex min-h-96 min-w-0 flex-1 flex-col bg-paper" inert={attachmentOpen || !!preview || !!remote}>
      <header className="flex min-h-16 items-center gap-3 border-b border-line px-4 py-3 @3xl:px-6">
        <Button variant="text" onClick={onBack} className="@3xl:hidden" aria-label="返回聊天室列表">
          <ArrowLeft size={18} aria-hidden="true" />
        </Button>
        {room.avatar && <ImagePreview file={room.avatar} alt="" className="size-10 shrink-0 rounded-full object-cover" />}
        {!room.avatar && room.avatarUrl && <img src={room.avatarUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />}
        {room.kind === 'direct' && <PersonAvatar name={title} />}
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
      {pins.length > 0 && (
        <PinnedMessages
          messageIds={pins}
          messages={room.pinnedMessages?.length ? [...room.pinnedMessages, ...room.messages] : room.messages}
          onSelect={onMessageSelect}
          saving={saving}
          onUnpin={(id) => onSetPinned(id, false)}
          onClearLast={() => timeline.current?.focus()}
        />
      )}
      <div
        ref={timeline}
        role="log"
        aria-label="聊天訊息"
        tabIndex={0}
        className="flex-1 overflow-y-auto px-4 py-6 @3xl:px-6"
        onScroll={({ currentTarget: log }) => {
          if (shown.current) shown.current = { ...shown.current, height: log.scrollHeight, top: log.scrollTop }
          nearBottom.current = distanceFromBottom(log) <= followDistance
          if (earlierAnchor.current) earlierAnchor.current = { height: log.scrollHeight, top: log.scrollTop }
          markVisibleMessagesRead()
        }}
      >
        {room.messages.length || pending.length ? (
          <ul className="flex flex-col gap-4">
            {room.messagesState === 'failed' && (
              <li className="flex flex-col items-center gap-2 text-sm text-ink-2">
                <p role="status">無法載入先前的訊息</p>
                <Button variant="secondary" onClick={onReloadMessages}>
                  重新讀取
                </Button>
              </li>
            )}
            {room.hasEarlier && (
              <li className="flex flex-col items-center gap-2">
                <Button variant="secondary" disabled={loadingEarlier} onClick={() => void loadEarlier()}>
                  {loadingEarlier ? '載入中…' : '載入更早的訊息'}
                </Button>
                {room.earlierError && !loadingEarlier && <FieldError>{room.earlierError}</FieldError>}
              </li>
            )}
            {room.messages.map(({ id, authorId, authorName, text, sentAt, attachment, file, automated }, index) => {
              const isMine = authorId === userId
              const pinned = pins.includes(id)
              const author = authorName ?? contactName(authorId)
              const date = messageDay.format(new Date(sentAt))
              const previous = room.messages[index - 1]
              const startsDay = !previous || messageDay.format(new Date(previous.sentAt)) !== date
              const showAvatar = !isMine && (startsDay || previous.authorId !== authorId)
              return (
                <li
                  key={id}
                  id={`message-${id}`}
                  ref={messageTarget?.id === id ? targetEntry : undefined}
                  tabIndex={-1}
                  className="flex flex-col gap-1"
                >
                  {startsDay && <p className="self-center font-mono text-xs text-ink-2">{date}</p>}
                  <div className={`relative flex min-w-0 flex-col gap-1 ${isMine ? 'items-end' : 'items-start ps-12'}`}>
                    {showAvatar && <PersonAvatar name={author} className="absolute start-0 top-0" />}
                    <div className="flex flex-wrap items-baseline gap-2 text-xs text-ink-2">
                      <span className={!isMine && !showAvatar ? 'sr-only' : undefined}>{author}</span>
                      <time dateTime={sentAt} className="font-mono">
                        {messageTime.format(new Date(sentAt))}
                      </time>
                      {automated && <StatusTag type="範圍">自動問候</StatusTag>}
                    </div>
                    <div
                      className={`max-w-3/4 rounded-lg px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap ${isMine ? 'bg-teal-100' : 'bg-paper-soft'} ${messageTarget?.id === id ? 'outline-2 outline-offset-2 outline-teal-600' : ''}`}
                    >
                      {text && <p>{text}</p>}
                      {attachment && (
                        <Button
                          variant="text"
                          className="max-w-full whitespace-normal!"
                          onClick={() => setDialog({ routeRoomId, preview: attachment })}
                        >
                          <Paperclip size={16} className="shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-all">{attachment.name}</span>
                        </Button>
                      )}
                      {/* 後端模式的附件：內容在後端，按下時才取得網址 */}
                      {!attachment && file && (
                        <Button
                          variant="text"
                          className="max-w-full whitespace-normal!"
                          onClick={() => setDialog({ routeRoomId, remote: { messageId: id, file } })}
                        >
                          <Paperclip size={16} className="shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-all">{file.name}</span>
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="text"
                        className="h-7! text-xs!"
                        aria-expanded={messageMenu === id}
                        aria-label={`訊息操作：${text || attachment?.name || file?.name}`}
                        onClick={() => setMessageMenu(messageMenu === id ? undefined : id)}
                      >
                        ⋯
                      </Button>
                      {messageMenu === id && (
                        <Button
                          variant="secondary"
                          disabled={saving}
                          onClick={(event) => {
                            event.currentTarget.parentElement?.querySelector('button')?.focus()
                            onSetPinned(id, !pinned)
                            setMessageMenu(undefined)
                          }}
                        >
                          {pinned ? '取消釘選' : '釘選這則訊息'}
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
            {/* 還沒由後端確認的訊息：排在已送出的訊息之後 */}
            {pending.map(({ localId, text, attachment: file, state, error }) => {
              const label = text || file?.name
              const unsent = state === 'failed' || state === 'unknown'
              return (
                <li key={localId} className="flex flex-col items-end gap-1">
                  <div
                    className={`max-w-3/4 rounded-lg bg-teal-100 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap ${unsent ? '' : 'opacity-70'}`}
                  >
                    {text && <p>{text}</p>}
                    {file && (
                      <p className="flex items-start gap-1">
                        <Paperclip size={16} className="mt-0.5 shrink-0" aria-label="附件" />
                        <span className="min-w-0 break-all">{file.name}</span>
                      </p>
                    )}
                  </div>
                  {!unsent && (
                    <p role="status" className="text-xs text-ink-2">
                      傳送中
                    </p>
                  )}
                  {state === 'failed' && <FieldError>{error ? `未送出：${error}` : '未送出'}</FieldError>}
                  {state === 'unknown' && (
                    <>
                      <FieldError>無法確認是否送出</FieldError>
                      <p className="text-xs text-ink-2">可能已送出，重新傳送可能重複。</p>
                    </>
                  )}
                  {unsent && (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="text"
                        className="h-7! text-xs!"
                        aria-label={`重新傳送：${label}`}
                        onClick={() => onRetrySend(localId)}
                      >
                        重新傳送
                      </Button>
                      <Button
                        variant="text"
                        className="h-7! text-xs!"
                        aria-label={`刪除：${label}`}
                        onClick={() => onDiscardPending(localId)}
                      >
                        刪除
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : room.messagesState === 'loading' ? (
          <p role="status" className="text-center text-sm text-ink-2">
            正在載入訊息…
          </p>
        ) : room.messagesState === 'failed' ? (
          <div className="flex justify-center [&>div]:max-w-full">
            <EmptyState
              title="無法載入訊息"
              description="請確認網路連線後再試一次。"
              action={<Button onClick={onReloadMessages}>重新讀取</Button>}
            />
          </div>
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
        <Button
          variant="secondary"
          aria-label={attachment ? `繼續傳送附件：${attachment.name}` : '加入附件'}
          title={attachment?.name}
          className="w-fit max-w-full"
          disabled={saving}
          onClick={openAttachment}
        >
          <Paperclip size={16} aria-hidden="true" />
          {attachment && <span className="max-w-24 truncate">{attachment.name}</span>}
        </Button>
        <TextArea
          aria-label={room.kind === 'notes' ? '記事內容' : '訊息內容'}
          aria-describedby={keyboardHint}
          placeholder="輸入訊息…"
          className="min-w-0 [&>textarea]:h-20 [&>textarea]:min-h-16"
          value={draft}
          error={draftError}
          counter={`${characterCount(draft)} / ${messageMaxLength}`}
          readOnly={saving}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleMessageKey}
        />
        <Button
          type="submit"
          className="w-fit justify-self-end sm:self-start"
          disabled={saving || !!draftError || (!draft.trim() && !attachment)}
        >
          {attachment ? '確認附件並傳送' : '傳送訊息'}
        </Button>
        <p id={keyboardHint} className="text-xs text-ink-2 @md:col-start-2">
          {attachment ? 'Enter 確認附件並傳送' : 'Enter 傳送'} · Shift+Enter 換行
        </p>
      </form>
      {attachmentOpen && (
        <AttachmentDialog
          file={attachment}
          hasText={Boolean(draft.trim())}
          messageError={draftError}
          onFileChange={onAttachmentChange}
          onClose={() => setDialog(undefined)}
          onDiscard={() => {
            onAttachmentChange(undefined)
            setDialog(undefined)
          }}
          onSend={async (file) => {
            if (!(await sendAndReveal(file))) return false
            setDialog((current) => (current === dialog ? undefined : current))
            return true
          }}
        />
      )}
      {preview && <AttachmentPreview file={preview} onClose={() => setDialog(undefined)} />}
      {remote && (
        <RemoteAttachmentPreview
          key={remote.messageId}
          file={remote.file}
          load={(inline) => onOpenAttachment(remote.messageId, inline)}
          onClose={() => setDialog(undefined)}
        />
      )}
    </section>
  )
}
