import { Building2, MessageSquare, NotebookPen, Plus, UserPlus, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { Button } from '../../components/ui/Button'
import { ConversationPanel } from './ConversationPanel'
import { DirectoryDialog } from './DirectoryDialog'
import { useMessages } from './messagesContext'
import { directory, type Message, type Room } from './messagesData'

const roomIcons = { notes: NotebookPen, department: Building2, direct: MessageSquare, group: Users }
const roomPath = (id: string) => `/messages/chat/${id}`

export function MessagesPage() {
  const { currentUser } = useCurrentUser()
  const { rooms, updateRooms } = useMessages()
  const { roomId } = useParams()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'friend' | 'group' | null>(null)
  const dialogTrigger = useRef<HTMLButtonElement>(null)
  const room = rooms.find(({ id }) => id === roomId)
  const activeRoom = room ?? rooms[0]
  const activeRoomId = activeRoom.id
  const unread = activeRoom.unread
  const friends = new Set(rooms.flatMap((entry) => (entry.kind === 'direct' ? [entry.contactId] : [])))
  const contacts = directory.filter(({ id }) => id !== currentUser.id)

  const tabs = useMemo<TopBarTab[]>(
    () => [{ id: 'messages', label: '通訊管理', selected: true, onSelect: () => void navigate('/messages') }],
    [navigate],
  )
  useTopBarTabs(tabs)

  useEffect(() => {
    if (roomId && !room) void navigate('/messages', { replace: true })
  }, [roomId, room, navigate])

  useEffect(() => {
    if (unread) updateRooms((previous) => previous.map((entry) => (entry.id === activeRoomId ? { ...entry, unread: 0 } : entry)))
  }, [unread, activeRoomId, updateRooms])

  function closeDialog() {
    setDialog(null)
    requestAnimationFrame(() => dialogTrigger.current?.focus())
  }

  function addFriend(id: number) {
    const contact = contacts.find((entry) => entry.id === id)
    if (!contact) return
    const newRoom: Room = { id: `friend-${id}`, title: contact.name, kind: 'direct', contactId: id, unread: 0, messages: [] }
    updateRooms((previous) => (previous.some((entry) => entry.id === newRoom.id) ? previous : [...previous, newRoom]))
    setDialog(null)
    void navigate(roomPath(newRoom.id))
  }

  function createGroup(name: string, memberIds: number[]) {
    const newRoom: Room = {
      id: `group-${crypto.randomUUID()}`,
      title: name,
      kind: 'group',
      managerId: currentUser.id,
      memberIds: [currentUser.id, ...memberIds],
      unread: 0,
      messages: [],
    }
    updateRooms((previous) => [...previous, newRoom])
    setDialog(null)
    void navigate(roomPath(newRoom.id))
  }

  function sendMessage(text: string) {
    const message: Message = {
      id: crypto.randomUUID(),
      author: currentUser.name,
      text,
      sentAt: new Date().toISOString(),
      isMine: true,
    }
    updateRooms((previous) =>
      previous.map((entry) => (entry.id === activeRoomId ? { ...entry, messages: [...entry.messages, message] } : entry)),
    )
  }

  return (
    <div className="@container font-sans text-ink">
      <div
        className={`flex min-h-96 border-b border-line ${import.meta.env.DEV ? 'h-[calc(100svh-var(--spacing-topbar)-var(--bar-h)-var(--spacing)*16)]' : 'h-[calc(100svh-var(--spacing-topbar)-var(--bar-h))]'}`}
        inert={dialog !== null}
      >
        <aside
          aria-label="聊天室列表"
          className={`${roomId ? 'hidden @3xl:flex' : 'flex'} w-full min-w-0 flex-col bg-paper @3xl:w-75 @3xl:shrink-0 @3xl:border-r @3xl:border-line`}
        >
          <header className="flex flex-col gap-3 border-b border-line p-4">
            <h1 className="text-xl leading-7 font-bold">聊天室</h1>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={(event) => {
                  dialogTrigger.current = event.currentTarget
                  setDialog('friend')
                }}
              >
                <UserPlus size={16} aria-hidden="true" /> 加入好友
              </Button>
              <Button
                variant="secondary"
                onClick={(event) => {
                  dialogTrigger.current = event.currentTarget
                  setDialog('group')
                }}
              >
                <Plus size={16} aria-hidden="true" /> 建立群組
              </Button>
            </div>
          </header>
          <nav aria-label="聊天室" className="flex-1 overflow-y-auto p-2">
            <ul className="flex flex-col gap-1">
              {rooms.map((entry) => {
                const Icon = roomIcons[entry.kind]
                const selected = entry.id === activeRoomId
                const latest = entry.messages.at(-1)
                return (
                  <li key={entry.id}>
                    <Link
                      to={roomPath(entry.id)}
                      aria-current={selected && (roomId || entry.kind === 'notes') ? 'page' : undefined}
                      className={`flex min-h-14 items-center gap-3 rounded px-3 py-2 outline-offset-2 focus-visible:outline focus-visible:outline-ink ${selected ? 'bg-teal-100' : 'hover:bg-teal-50'}`}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-teal-50">
                        <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{entry.title}</span>
                        {latest && <span className="block truncate text-xs text-ink-2">{latest.text}</span>}
                      </span>
                      {entry.unread > 0 && (
                        <span aria-label={`${entry.unread} 則未讀訊息`} className="size-2 shrink-0 rounded-full bg-warning" />
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
        </aside>
        <div className={`${roomId ? 'flex' : 'hidden @3xl:flex'} min-w-0 flex-1`}>
          <ConversationPanel
            key={`${currentUser.id}-${activeRoomId}`}
            room={activeRoom}
            userId={currentUser.id}
            onBack={() => void navigate('/messages')}
            onSend={sendMessage}
          />
        </div>
      </div>
      {dialog === 'friend' && (
        <DirectoryDialog mode="friend" contacts={contacts} friends={friends} onClose={closeDialog} onAddFriend={addFriend} />
      )}
      {dialog === 'group' && <DirectoryDialog mode="group" contacts={contacts} onClose={closeDialog} onCreateGroup={createGroup} />}
    </div>
  )
}
