import { BellOff, Building2, NotebookPen, Plus, UserPlus, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { FieldError } from '../../components/ui/FieldError'
import type { User } from '../../types'
import { ImagePreview } from './AttachmentDialog'
import { ConversationPanel } from './ConversationPanel'
import { DirectoryDialog } from './DirectoryDialog'
import { messageDay, messageMonthDay, messageTime } from './messageDates'
import { groupNameLengthError, messageLengthError } from './messageLimits'
import { PersonAvatar } from './PersonAvatar'
import { RoomActionDialog } from './RoomControls'
import { useMessages } from './messagesContext'
import { latestMessage, roomActions, roomTitle, unreadCount, type RoomAction } from './messagesData'

const roomIcons = { notes: NotebookPen, department: Building2, group: Users }
const roomPath = (id: string) => `/messages/chat/${id}`

export function MessagesPage() {
  const { currentUser } = useCurrentUser()
  const { roomId } = useParams()
  const navigate = useNavigate()
  const { homeRoomId } = useMessages()
  const [viewUserId, setViewUserId] = useState(currentUser.id)
  const switchingUser = viewUserId !== currentUser.id
  // 換人後先離開前一位的聊天室：示範模式回到新登入者的記事，後端模式（還不知道有哪些聊天室）回到列表
  const atHome = roomId === homeRoomId

  if (switchingUser && atHome) setViewUserId(currentUser.id)

  useEffect(() => {
    if (switchingUser && !atHome) void navigate(homeRoomId ? roomPath(homeRoomId) : '/messages', { replace: true })
  }, [navigate, homeRoomId, atHome, switchingUser])

  // 切換完成前，舊帳號的聊天室路由不能觸發新帳號的已讀回報。
  return <MessagesWorkspace key={currentUser.id} user={currentUser} roomId={switchingUser ? undefined : roomId} switching={switchingUser} />
}

function MessagesWorkspace({ user, roomId, switching }: { user: User; roomId?: string; switching: boolean }) {
  const {
    rooms,
    loadState,
    loadError,
    syncFailed,
    reload,
    saving,
    writeError,
    clearWriteError,
    drafts,
    updateDraft,
    directory,
    directoryState,
    refreshDirectory,
    loadEarlier,
    reloadMessages,
    watch,
    openRoom: setOpenRoom,
    sendMessage: send,
    retrySend,
    discardPending,
    openAttachment,
    addFriend: befriend,
    createGroup: create,
    setPinned: pin,
    revealMessage,
    markRead,
  } = useMessages()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'friend' | 'group' | { action: RoomAction; roomId: string; routeRoomId?: string } | null>(null)
  const [messageTarget, setMessageTarget] = useState<{ roomId: string; id: string }>()
  // 跳到一則訊息的進度：只顯示在發起的那個聊天室
  const [jump, setJump] = useState<{ roomId: string; state: 'loading' | 'tooEarly' | 'failed' }>()
  const dialogTrigger = useRef<HTMLElement>(null)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const room = rooms.find(({ id }) => id === roomId)
  // 網址沒有指定聊天室時顯示第一個，並固定下來：後端的清單會依最新訊息重新排序，
  // 不固定的話別的聊天室來了新訊息，使用者正在打字的聊天室就被換掉
  const [defaultRoomId, setDefaultRoomId] = useState<string>()
  const defaultRoom = rooms.find(({ id }) => id === defaultRoomId) ?? rooms[0]
  if (defaultRoom && defaultRoom.id !== defaultRoomId) setDefaultRoomId(defaultRoom.id)
  const activeRoom = room ?? defaultRoom
  const activeRoomId = activeRoom?.id
  const roomDraft = activeRoomId ? drafts[activeRoomId] : undefined
  const draft = roomDraft?.text ?? ''
  const actionRoom = typeof dialog === 'object' && dialog ? rooms.find(({ id }) => id === dialog.roomId) : undefined
  const actionUnavailable =
    dialog !== null &&
    typeof dialog === 'object' &&
    (dialog.routeRoomId !== roomId ||
      !actionRoom ||
      actionRoom.id !== activeRoomId ||
      !roomActions(actionRoom, user.id).includes(dialog.action))
  if (actionUnavailable) setDialog(null)
  const friends = new Set(rooms.flatMap((entry) => (entry.kind === 'direct' ? entry.memberIds.filter((id) => id !== user.id) : [])))
  const contacts = directory.filter(({ id }) => id !== user.id)
  const today = messageDay.format(new Date())

  const tabs = useMemo<TopBarTab[]>(
    () => [{ id: 'messages', label: '通訊管理', selected: true, onSelect: () => void navigate('/messages') }],
    [navigate],
  )
  useTopBarTabs(tabs)

  // 停在通訊管理的期間，資料層用較短的間隔重新讀取（後端模式）
  useEffect(() => watch(), [watch])

  // 畫面上顯示的聊天室：資料層據此讀取它的訊息（後端模式）
  useEffect(() => {
    setOpenRoom(activeRoomId)
  }, [activeRoomId, setOpenRoom])
  useEffect(() => () => setOpenRoom(undefined), [setOpenRoom])

  useEffect(() => {
    if (dialog !== null || !dialogTrigger.current) return
    const trigger = dialogTrigger.current
    dialogTrigger.current = null
    trigger.focus()
    if (document.activeElement !== trigger) listHeading.current?.focus()
  }, [dialog])

  useEffect(() => {
    if (loadState === 'ready' && roomId && !room) void navigate('/messages', { replace: true })
  }, [loadState, roomId, room, navigate])

  useEffect(() => {
    if (!messageTarget) return
    const timeout = window.setTimeout(() => setMessageTarget(undefined), 2500)
    return () => window.clearTimeout(timeout)
  }, [messageTarget])

  function openDialog(
    next: typeof dialog,
    trigger: HTMLElement | null = document.activeElement instanceof HTMLElement ? document.activeElement : null,
  ) {
    clearWriteError()
    setJump(undefined)
    dialogTrigger.current = trigger
    setDialog(next)
  }

  function closeDialog() {
    clearWriteError()
    setDialog(null)
  }

  function openRoom(id: string) {
    setDialog(null)
    void navigate(roomPath(id))
  }

  async function addFriend(id: number) {
    if (!contacts.some((entry) => entry.id === id)) return
    const friendRoomId = await befriend(id)
    if (friendRoomId) openRoom(friendRoomId)
  }

  async function createGroup(title: string, memberIds: number[], avatar?: File) {
    if (!title.trim() || groupNameLengthError(title)) return
    // 失敗時視窗留著（提示顯示在視窗裡）；頭貼沒存成功時群組仍然建立，提示顯示在頁面上方
    const id = await create(title, memberIds, avatar)
    if (id) openRoom(id)
  }

  async function sendMessage(attachment?: File) {
    if (!activeRoomId || messageLengthError(draft) || (!draft.trim() && !attachment)) return false
    const sent = await send(activeRoomId, draft, attachment)
    if (sent) {
      updateDraft(activeRoomId, (current) => ({
        text: current.text === draft ? '' : current.text,
        attachment: current.attachment === attachment ? undefined : current.attachment,
      }))
    }
    return sent
  }

  function setPinned(id: string, pinned: boolean) {
    if (activeRoomId) void pin(activeRoomId, id, pinned)
  }

  function roomAction(action: RoomAction) {
    if (!activeRoomId) return
    openDialog({ action, roomId: activeRoomId, routeRoomId: roomId })
  }

  async function jumpToMessage(id: string) {
    if (!activeRoomId) return
    const target = { roomId: activeRoomId, id }
    dialogTrigger.current = null
    setDialog(null)
    setJump({ roomId: target.roomId, state: 'loading' })
    // 那則訊息可能還沒讀進畫面：先往前讀到它
    const result = await revealMessage(target.roomId, id)
    if (result === 'found') {
      setJump(undefined)
      setMessageTarget(target)
    } else setJump({ roomId: target.roomId, state: result })
  }

  function backToList() {
    setDialog(null)
    void navigate('/messages')
  }

  if (loadState === 'loading') {
    return (
      <p role="status" className="p-4 text-sm text-ink-2">
        正在載入聊天室…
      </p>
    )
  }
  if (loadState === 'failed') {
    return <EmptyState title="無法載入聊天室" description={loadError} action={<Button onClick={reload}>重新讀取</Button>} />
  }

  return (
    <div className="@container font-sans text-ink">
      {syncFailed && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2">
          <FieldError>無法同步聊天室，畫面可能尚未更新。</FieldError>
          <Button variant="secondary" onClick={reload} disabled={dialog !== null}>
            重新讀取
          </Button>
        </div>
      )}
      {jump && jump.roomId === activeRoomId && !dialog && (
        <div className="px-4 py-2">
          {jump.state === 'loading' ? (
            <p role="status" className="text-sm text-ink-2">
              正在載入這則訊息…
            </p>
          ) : (
            <FieldError>{jump.state === 'tooEarly' ? '這則訊息太早，無法直接跳到。' : '無法載入更早的訊息，請稍後再試。'}</FieldError>
          )}
        </div>
      )}
      {writeError && !dialog && (
        <div className="px-4 py-2">
          <FieldError>{writeError}</FieldError>
        </div>
      )}
      <div
        className={`flex min-h-96 border-b border-line ${import.meta.env.DEV ? 'h-[calc(100svh-var(--spacing-topbar)-var(--bar-h)-var(--spacing)*16)]' : 'h-[calc(100svh-var(--spacing-topbar)-var(--bar-h))]'}`}
        inert={dialog !== null}
      >
        <aside
          aria-label="聊天室列表"
          className={`${roomId ? 'hidden @3xl:flex' : 'flex'} w-full min-w-0 flex-col bg-paper @3xl:w-75 @3xl:shrink-0 @3xl:border-r @3xl:border-line`}
        >
          <header className="flex flex-col gap-3 border-b border-line p-4">
            <h1 ref={listHeading} tabIndex={-1} className="text-xl leading-7 font-bold">
              聊天室
            </h1>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={(event) => {
                  refreshDirectory()
                  openDialog('friend', event.currentTarget)
                }}
              >
                <UserPlus size={16} aria-hidden="true" /> 加入好友
              </Button>
              <Button
                variant="secondary"
                onClick={(event) => {
                  refreshDirectory()
                  openDialog('group', event.currentTarget)
                }}
              >
                <Plus size={16} aria-hidden="true" /> 建立群組
              </Button>
            </div>
          </header>
          <nav aria-label="聊天室" className="flex-1 overflow-y-auto p-2">
            {!rooms.length && <p className="px-3 py-2 text-sm text-ink-2">目前沒有聊天室</p>}
            <ul className="flex flex-col gap-1">
              {rooms.map((entry) => {
                const Icon = entry.kind === 'direct' ? null : roomIcons[entry.kind]
                const title = roomTitle(entry, user.id)
                const selected = entry.id === activeRoomId
                const selectedStyle = entry.kind === 'notes' ? 'bg-yellow-100' : 'bg-teal-100'
                const hoverStyle = entry.kind === 'notes' ? 'hover:bg-yellow-50' : 'hover:bg-teal-50'
                const latest = latestMessage(entry)
                const lastSentAt = latest ? new Date(latest.sentAt) : undefined
                const lastSentDay = lastSentAt ? messageDay.format(lastSentAt) : undefined
                const lastSentTime = lastSentAt ? messageTime.format(lastSentAt) : undefined
                const muted = entry.settings[user.id]?.muted
                const unread = unreadCount(entry, user.id)
                return (
                  <li key={entry.id}>
                    <Link
                      to={roomPath(entry.id)}
                      aria-current={selected ? 'page' : undefined}
                      className={`flex min-h-16 items-center gap-3 rounded px-3 py-2 outline-offset-2 focus-visible:outline focus-visible:outline-ink ${selected ? selectedStyle : hoverStyle}`}
                    >
                      {entry.avatar ? (
                        <ImagePreview file={entry.avatar} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                      ) : entry.avatarUrl ? (
                        <img src={entry.avatarUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                      ) : Icon ? (
                        <span
                          className={`flex size-9 shrink-0 items-center justify-center rounded-full ${entry.kind === 'notes' ? 'bg-yellow-50' : 'bg-teal-50'}`}
                        >
                          <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                        </span>
                      ) : (
                        <PersonAvatar name={title} />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-bold" title={title}>
                            {title}
                          </span>
                          {latest && lastSentAt && (
                            <time
                              dateTime={latest.sentAt}
                              title={`${lastSentDay} ${lastSentTime}`}
                              className="shrink-0 font-mono text-xs text-ink-2"
                            >
                              {lastSentDay !== today && `${messageMonthDay.format(lastSentAt)} `}
                              {lastSentTime}
                            </time>
                          )}
                        </span>
                        {(latest || muted || unread > 0) && (
                          <span className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{latest?.text}</span>
                            {muted && <BellOff size={14} aria-label="通知已靜音" className="shrink-0 text-ink-2" />}
                            {unread > 0 && (
                              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-warning px-1.5 font-mono text-xs font-bold text-paper">
                                <span aria-hidden="true">{unread}</span>
                                <span className="sr-only">{unread} 則未讀訊息</span>
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
        </aside>
        <div className={`${roomId ? 'flex' : 'hidden @3xl:flex'} min-w-0 flex-1`}>
          {activeRoom ? (
            <ConversationPanel
              key={activeRoomId}
              room={activeRoom}
              routeRoomId={roomId}
              userId={user.id}
              onBack={backToList}
              draft={draft}
              onDraftChange={(text) => updateDraft(activeRoom.id, (current) => ({ ...current, text }))}
              attachment={roomDraft?.attachment}
              onAttachmentChange={(attachment) => updateDraft(activeRoom.id, (current) => ({ ...current, attachment }))}
              onSend={sendMessage}
              // 網址沒有指定聊天室時，寬畫面右側顯示的預設聊天室也算開著；聊天區有沒有顯示由 ConversationPanel 判斷
              canMarkRead={!switching && dialog === null}
              onRead={markRead}
              saving={saving}
              onRetrySend={(localId) => retrySend(activeRoom.id, localId)}
              onDiscardPending={(localId) => discardPending(activeRoom.id, localId)}
              onOpenAttachment={(messageId, inline) => openAttachment(activeRoom.id, messageId, inline)}
              onLoadEarlier={() => loadEarlier(activeRoom.id)}
              onReloadMessages={() => reloadMessages(activeRoom.id)}
              onSetPinned={setPinned}
              onAction={roomAction}
              messageTarget={messageTarget?.roomId === activeRoomId ? messageTarget : undefined}
              onMessageSelect={jumpToMessage}
            />
          ) : (
            <div className="mx-auto w-full px-4 [&>div]:max-w-full">
              <EmptyState title="目前沒有聊天室" description="可以加入好友或建立群組開始對話。" />
            </div>
          )}
        </div>
      </div>
      {dialog === 'friend' && (
        <DirectoryDialog
          mode="friend"
          contacts={contacts}
          loading={directoryState === 'loading'}
          loadFailed={directoryState === 'failed'}
          friends={friends}
          onClose={closeDialog}
          onAddFriend={addFriend}
        />
      )}
      {dialog === 'group' && (
        <DirectoryDialog
          mode="group"
          contacts={contacts}
          loading={directoryState === 'loading'}
          loadFailed={directoryState === 'failed'}
          onClose={closeDialog}
          onCreateGroup={createGroup}
        />
      )}
      {actionRoom && dialog && typeof dialog === 'object' && (
        <RoomActionDialog
          action={dialog.action}
          directory={directory}
          room={actionRoom}
          userId={user.id}
          onClose={closeDialog}
          onExit={backToList}
          onMessageSelect={jumpToMessage}
        />
      )}
    </div>
  )
}
