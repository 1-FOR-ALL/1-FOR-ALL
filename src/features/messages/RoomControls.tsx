import { ChevronDown, Users } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'
import { ImagePreview } from './AttachmentDialog'
import { DirectoryDialog } from './DirectoryDialog'
import { GroupAvatarField } from './GroupAvatarField'
import { RemoteMessageSearch } from './MessageSearch'
import { PersonAvatar } from './PersonAvatar'
import { useMessages } from './messagesContext'
import { contactName, messagePreview, roomActions, roomTitle, type DirectoryContact, type Room, type RoomAction } from './messagesData'

const actionLabels: Record<RoomAction, string> = {
  info: '查看群組資訊與成員',
  search: '搜尋聊天訊息',
  notifications: '設定聊天室通知',
  transfer: '交接群組管理權限',
  leave: '離開群組',
}

/** 成員名單的一列 */
interface MemberRow {
  id: number
  name: string
  /** false：帳號已停用 */
  active: boolean
  detail: string
  shortDetail: string
}

function infoLabel(room: Room) {
  switch (room.kind) {
    case 'notes':
      return '查看私人記事資訊'
    case 'department':
      return '查看部門群組資訊'
    case 'direct':
      return '查看聯絡人資料'
    case 'group':
      return actionLabels.info
  }
}

export function RoomMenu({ room, userId, onAction }: { room: Room; userId: number; onAction: (action: RoomAction) => void }) {
  const disclosure = useRef<HTMLDetailsElement>(null)
  const actions = roomActions(room, userId)
  return (
    <details
      ref={disclosure}
      className="relative shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && disclosure.current?.open) {
          disclosure.current.open = false
          disclosure.current.querySelector('summary')?.focus()
        }
      }}
    >
      <summary className="flex h-9 cursor-pointer list-none items-center gap-1 rounded px-2 text-sm font-bold hover:bg-teal-50 focus-visible:outline focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
        更多 <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul className="absolute right-0 z-20 mt-1 w-52 max-w-[80vw] rounded border border-line bg-paper p-1 shadow-sm">
        {actions.map((action) => (
          <li key={action}>
            <Button
              variant="text"
              className="w-full justify-start!"
              onClick={() => {
                if (disclosure.current) {
                  disclosure.current.open = false
                  disclosure.current.querySelector('summary')?.focus()
                }
                onAction(action)
              }}
            >
              {action === 'info' ? infoLabel(room) : action === 'search' && room.kind === 'notes' ? '搜尋記事訊息' : actionLabels[action]}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function RoomActionDialog({
  action,
  directory,
  room,
  userId,
  onClose,
  onExit,
  onMessageSelect,
}: {
  action: RoomAction
  directory: DirectoryContact[]
  room: Room
  userId: number
  onClose: () => void
  onExit: () => void
  onMessageSelect: (id: string) => void
}) {
  const {
    inviteMembers,
    removeMember: removeFromGroup,
    transferManager,
    setGroupAvatar,
    refreshRoom,
    refreshDirectory,
    directoryState,
    leaveGroup,
    setRoomSettings,
    searchMessages,
    saving,
    writeError,
    clearWriteError,
  } = useMessages()
  useLayoutEffect(() => clearWriteError, [clearWriteError])
  const [query, setQuery] = useState('')
  const [muted, setMuted] = useState(room.settings[userId]?.muted ?? false)
  const [recipient, setRecipient] = useState<number>()
  const recipientField = useId()
  const [removeId, setRemoveId] = useState<number>()
  const [inviting, setInviting] = useState(false)
  const [memberFeedback, setMemberFeedback] = useState('')
  const [showAvatarEditor, setShowAvatarEditor] = useState(false)
  const [draftAvatar, setDraftAvatar] = useState<File>()
  const [editingAvatar, setEditingAvatar] = useState(false)
  // 群組管理（邀請、移除、換頭貼）只有管理者能用
  const isManager = room.kind === 'group' && room.managerId === userId
  if (removeId !== undefined && (!isManager || !room.memberIds.includes(removeId))) setRemoveId(undefined)
  if (!isManager && (inviting || showAvatarEditor || draftAvatar || editingAvatar)) {
    setInviting(false)
    setShowAvatarEditor(false)
    setDraftAvatar(undefined)
    setEditingAvatar(false)
  }
  const otherMembers = room.memberIds.filter((id) => id !== userId)
  // 後端模式用聊天室回傳的成員（含帳號已停用的人，通訊錄裡查不到他們）；示範模式照舊用通訊錄
  const contacts = new Map(directory.map((contact) => [contact.id, contact]))
  const members: MemberRow[] = room.members
    ? room.members.map((member) => {
        const contact = contacts.get(member.id)
        const department = member.department || contact?.department
        return {
          id: member.id,
          name: member.name || contact?.name || '員工',
          active: member.active,
          detail: [contact?.employeeNumber, department, contact?.email].filter(Boolean).join(' · '),
          shortDetail: [contact?.employeeNumber, department].filter(Boolean).join(' · '),
        }
      })
    : directory
        .filter(({ id }) => room.memberIds.includes(id))
        .map(({ id, name, employeeNumber, department, email }) => ({
          id,
          name,
          active: true,
          detail: `${employeeNumber} · ${department} · ${email}`,
          shortDetail: `${employeeNumber} · ${department}`,
        }))
  const memberName = (id: number) => members.find((member) => member.id === id)?.name ?? contactName(id)
  // 帳號已停用的成員不能接任管理者
  const eligibleMembers = members.filter(({ id, active }) => id !== userId && active)
  // 成員相關的視窗開啟時重新讀取這個聊天室（後端模式），不必等下一次定時讀取
  const showsMembers = room.kind !== 'notes' && (action === 'info' || action === 'transfer')
  useEffect(() => {
    if (showsMembers) refreshRoom(room.id)
  }, [showsMembers, room.id, refreshRoom])
  // 邀請的候選名單來自通訊錄：開啟時一併重新讀取
  useEffect(() => {
    if (!inviting) return
    refreshRoom(room.id)
    refreshDirectory()
  }, [inviting, room.id, refreshRoom, refreshDirectory])
  const title = roomTitle(room, userId)
  const feedback = writeError && <FieldError>{writeError}</FieldError>
  const cancel = (
    <Button variant="secondary" onClick={onClose} disabled={saving}>
      取消
    </Button>
  )
  const close = (
    <Button variant="secondary" onClick={onClose}>
      關閉
    </Button>
  )

  function cancelRemove() {
    clearWriteError()
    setRemoveId(undefined)
  }

  async function removeMember() {
    if (removeId === undefined) return
    const name = memberName(removeId)
    if (!(await removeFromGroup(room.id, removeId))) return
    setRemoveId(undefined)
    setMemberFeedback(`已移除 ${name}`)
  }

  if (action === 'info') {
    if (showAvatarEditor && isManager) {
      function closeAvatarEditor() {
        clearWriteError()
        setShowAvatarEditor(false)
        setEditingAvatar(false)
      }

      return (
        <Dialog
          title="更換群組頭貼"
          onClose={saving ? undefined : closeAvatarEditor}
          actions={
            <>
              <Button variant="secondary" onClick={closeAvatarEditor} disabled={saving}>
                取消
              </Button>
              <Button
                disabled={!draftAvatar || draftAvatar === room.avatar || editingAvatar || saving}
                onClick={async () => {
                  if (!draftAvatar || draftAvatar === room.avatar || editingAvatar) return
                  if (!(await setGroupAvatar(room.id, draftAvatar))) return
                  setMemberFeedback('群組頭貼已更新')
                  closeAvatarEditor()
                }}
              >
                儲存頭貼
              </Button>
            </>
          }
        >
          {feedback}
          <div inert={saving}>
            <GroupAvatarField value={draftAvatar} onChange={setDraftAvatar} onEditingChange={setEditingAvatar} />
          </div>
        </Dialog>
      )
    }
    if (inviting && isManager)
      return (
        <DirectoryDialog
          mode="invite"
          contacts={directory.filter(({ id }) => id !== userId)}
          loading={directoryState === 'loading'}
          loadFailed={directoryState === 'failed'}
          members={new Set(room.memberIds)}
          onClose={() => {
            clearWriteError()
            setInviting(false)
          }}
          onInvite={async (ids) => {
            if (!(await inviteMembers(room.id, ids))) return
            setInviting(false)
            setMemberFeedback(`已邀請 ${ids.length} 位成員`)
          }}
        />
      )
    if (removeId !== undefined && isManager)
      return (
        <Dialog
          title={`移除 ${memberName(removeId)}？`}
          onClose={saving ? undefined : cancelRemove}
          actions={
            <>
              <Button variant="secondary" onClick={cancelRemove} disabled={saving}>
                取消
              </Button>
              <Button variant="danger" onClick={removeMember} disabled={saving}>
                移除成員
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">移除後，這位員工將無法開啟此群組的對話。</p>
          {feedback}
        </Dialog>
      )

    return (
      <Dialog
        title={infoLabel(room)}
        onClose={onClose}
        actions={
          isManager ? (
            <>
              {close}
              <Button onClick={() => setInviting(true)}>邀請成員</Button>
            </>
          ) : (
            close
          )
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          {room.kind === 'group' &&
            (room.avatar ? (
              <ImagePreview file={room.avatar} alt="群組頭貼" className="size-12 shrink-0 rounded-full object-cover" />
            ) : room.avatarUrl ? (
              <img src={room.avatarUrl} alt="群組頭貼" className="size-12 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-teal-50">
                <Users size={20} aria-hidden="true" />
              </span>
            ))}
          <p className="min-w-0 flex-1 text-lg font-bold wrap-anywhere">{title}</p>
          {isManager && (
            <Button
              variant="secondary"
              onClick={() => {
                setDraftAvatar(room.avatar)
                setShowAvatarEditor(true)
              }}
            >
              更換頭貼
            </Button>
          )}
        </div>
        {feedback}
        {memberFeedback && (
          <p role="status" className="text-sm text-ink-2">
            {memberFeedback}
          </p>
        )}
        {room.kind === 'notes' ? (
          <p className="text-sm text-ink-2">只有你看得到這個聊天室。</p>
        ) : (
          <ul className="max-h-64 divide-y divide-line overflow-auto">
            {members
              .filter(({ id }) => room.kind !== 'direct' || id !== userId)
              .map((contact) => (
                <li key={contact.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      {contact.name}
                      {room.managerId === contact.id && <span className="ml-2 text-xs font-normal text-ink-2">群組管理者</span>}
                      {!contact.active && <span className="ml-2 text-xs font-normal text-ink-2">已停用</span>}
                    </p>
                    <p className="text-xs break-all text-ink-2">{contact.detail}</p>
                  </div>
                  {isManager && contact.id !== userId && (
                    <Button variant="text" aria-label={`移除 ${contact.name}`} onClick={() => setRemoveId(contact.id)}>
                      移除
                    </Button>
                  )}
                </li>
              ))}
          </ul>
        )}
      </Dialog>
    )
  }

  if (action === 'search' && searchMessages) {
    return (
      <Dialog title={room.kind === 'notes' ? '搜尋記事訊息' : actionLabels.search} onClose={onClose} actions={close}>
        <RemoteMessageSearch search={(text, before) => searchMessages(room.id, text, before)} onSelect={onMessageSelect} />
      </Dialog>
    )
  }

  if (action === 'search') {
    const term = query.trim().toLowerCase()
    const results = term
      ? room.messages.filter((entry) =>
          [entry.text, entry.attachment?.name ?? '', contactName(entry.authorId)].some((value) => value.toLowerCase().includes(term)),
        )
      : []
    return (
      <Dialog title={room.kind === 'notes' ? '搜尋記事訊息' : actionLabels.search} onClose={onClose} actions={close}>
        <TextField autoFocus type="search" label="搜尋關鍵字" value={query} onChange={(event) => setQuery(event.target.value)} />
        <ul className="max-h-64 divide-y divide-line overflow-auto">
          {results.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="block w-full rounded p-3 text-left text-sm wrap-anywhere hover:bg-teal-50 focus-visible:outline focus-visible:outline-ink"
                onClick={() => onMessageSelect(entry.id)}
              >
                <span className="block font-bold">{contactName(entry.authorId)}</span>
                {messagePreview(entry)}
              </button>
            </li>
          ))}
          {term && !results.length && <li className="py-2 text-sm text-ink-2">找不到符合的訊息</li>}
        </ul>
      </Dialog>
    )
  }

  if (action === 'notifications')
    return (
      <Dialog
        title="通知設定"
        onClose={saving ? undefined : onClose}
        actions={
          <>
            {cancel}
            <Button
              disabled={saving}
              onClick={async () => {
                if (await setRoomSettings(room.id, { muted })) onClose()
              }}
            >
              儲存設定
            </Button>
          </>
        }
      >
        <Checkbox checked={muted} disabled={saving} onChange={(event) => setMuted(event.target.checked)}>
          將此聊天室靜音
        </Checkbox>
        {feedback}
      </Dialog>
    )

  if (action === 'transfer' && isManager)
    return (
      <Dialog
        title="交接管理權限"
        onClose={saving ? undefined : onClose}
        actions={
          <>
            {cancel}
            <Button
              disabled={saving || !eligibleMembers.some(({ id }) => id === recipient)}
              onClick={async () => {
                if (recipient === undefined) return
                if (await transferManager(room.id, recipient)) onClose()
              }}
            >
              交接權限
            </Button>
          </>
        }
      >
        {feedback}
        <p className="text-sm text-ink-2">交接後，你會以一般成員身分留在群組。</p>
        {eligibleMembers.length ? (
          <fieldset className="min-w-0">
            <legend className="pb-2 text-sm font-bold">接任成員</legend>
            <ul className="max-h-[min(calc(var(--spacing)*56),max(calc(var(--spacing)*12),calc(100dvh-var(--spacing)*64)))] divide-y divide-line overflow-y-auto overscroll-contain rounded border border-line">
              {eligibleMembers.map(({ id, name, shortDetail }) => (
                <li key={id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-teal-50 has-checked:bg-teal-100 has-focus-visible:outline has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink">
                    <PersonAvatar name={name} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold wrap-anywhere">{name}</span>
                      <span className="block text-xs text-ink-2">{shortDetail}</span>
                    </span>
                    <input
                      type="radio"
                      name={recipientField}
                      checked={recipient === id}
                      onChange={() => setRecipient(id)}
                      className="size-4 shrink-0 accent-ink"
                    />
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : (
          <p className="text-sm text-ink-2">目前沒有其他成員可以接任。</p>
        )}
      </Dialog>
    )

  if (action === 'leave' && room.kind === 'group') {
    const mustTransfer = isManager && otherMembers.length > 0
    return (
      <Dialog
        title={`離開 ${title}？`}
        onClose={saving ? undefined : onClose}
        actions={
          <>
            {cancel}
            <Button
              variant="danger"
              disabled={mustTransfer || saving}
              onClick={async () => {
                if (await leaveGroup(room.id)) onExit()
              }}
            >
              離開群組
            </Button>
          </>
        }
      >
        {feedback}
        <p className="text-sm text-ink-2">
          {mustTransfer
            ? '請先交接群組管理權限，再離開群組。'
            : room.memberIds.length === 1
              ? '你是最後一位成員，離開後群組聊天室會刪除。'
              : '離開後，聊天室列表會移除該群組。'}
        </p>
      </Dialog>
    )
  }

  return null
}
