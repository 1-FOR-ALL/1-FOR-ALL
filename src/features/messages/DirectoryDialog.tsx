import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { TextField } from '../../components/ui/TextField'
import { GroupAvatarField } from './GroupAvatarField'
import { characterCount, groupNameLengthError, groupNameMaxLength } from './messageLimits'
import { useMessages } from './messagesContext'
import type { DirectoryContact } from './messagesData'

type DirectoryDialogProps = {
  contacts: DirectoryContact[]
  /** 通訊錄沒有讀到（後端模式）：名單是空的時候顯示讀取失敗，而不是找不到員工 */
  loadFailed?: boolean
  /** 通訊錄還在讀取（後端模式）：名單是空的時候顯示載入中 */
  loading?: boolean
  onClose: () => void
} & (
  | { mode: 'friend'; friends: ReadonlySet<number>; onAddFriend: (id: number) => void }
  | { mode: 'group'; onCreateGroup: (name: string, memberIds: number[], avatar?: File) => void }
  | { mode: 'invite'; members: ReadonlySet<number>; onInvite: (memberIds: number[]) => void }
)

export function DirectoryDialog(props: DirectoryDialogProps) {
  const { saving, writeError } = useMessages()
  const formId = useId()
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [department, setDepartment] = useState('')
  const [avatar, setAvatar] = useState<File>()
  const [editingAvatar, setEditingAvatar] = useState(false)
  const creatingGroup = props.mode === 'group'
  const nameError = groupNameLengthError(name)
  const selectingMembers = props.mode !== 'friend'
  const joined = props.mode === 'friend' ? props.friends : props.mode === 'invite' ? props.members : undefined
  const departments = [...new Set(props.contacts.map((contact) => contact.department))]
  const term = query.trim().toLowerCase()
  const results = props.contacts
    .filter(({ name, employeeNumber, department, email }) =>
      [name, employeeNumber, department, email].some((value) => value.toLowerCase().includes(term)),
    )
    .filter((contact) => !department || contact.department === department)
  const resultIds = results.map(({ id }) => id)
  const allResultsSelected = resultIds.length > 0 && resultIds.every((id) => selected.includes(id))

  function selectEmployee(id: number, checked: boolean) {
    setSelected((previous) => {
      if (!checked) return previous.filter((selectedId) => selectedId !== id)
      return selectingMembers ? [...previous, id] : [id]
    })
  }

  function toggleAllResults() {
    setSelected((previous) =>
      resultIds.every((id) => previous.includes(id))
        ? previous.filter((id) => !resultIds.includes(id))
        : [...new Set([...previous, ...resultIds])],
    )
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (props.mode === 'group' && name.trim() && !nameError && selected.length && !editingAvatar) {
      props.onCreateGroup(name.trim(), selected, avatar)
    }
    if (props.mode === 'friend' && selected.length && !props.friends.has(selected[0])) props.onAddFriend(selected[0])
    if (props.mode === 'invite' && selected.length) props.onInvite(selected)
  }

  return (
    <Dialog
      title={creatingGroup ? '建立員工自訂群組' : props.mode === 'invite' ? '邀請群組成員' : '加入好友'}
      onClose={saving ? undefined : props.onClose}
      actions={
        <>
          <Button variant="secondary" onClick={props.onClose} disabled={saving}>
            取消
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={saving || !selected.length || (creatingGroup && (!name.trim() || !!nameError || editingAvatar))}
          >
            {creatingGroup ? '建立群組' : props.mode === 'invite' ? '邀請成員' : '加入好友'}
          </Button>
        </>
      }
    >
      {writeError && <FieldError>{writeError}</FieldError>}
      <form id={formId} onSubmit={submit} inert={saving} className="flex flex-col gap-4">
        {creatingGroup && (
          <TextField
            autoFocus
            label="群組名稱"
            placeholder="輸入群組名稱"
            value={name}
            error={nameError}
            counter={`${characterCount(name)} / ${groupNameMaxLength}`}
            counterOver={!!nameError}
            onChange={(event) => setName(event.target.value)}
            required
          />
        )}
        {creatingGroup && <GroupAvatarField value={avatar} onChange={setAvatar} onEditingChange={setEditingAvatar} />}
        {selectingMembers && (
          <Select
            label="部門"
            value={department}
            options={[{ value: '', label: '所有部門' }, ...departments.map((value) => ({ value, label: value }))]}
            onChange={setDepartment}
          />
        )}
        <TextField
          autoFocus={!creatingGroup}
          label={selectingMembers ? '直接搜尋' : '搜尋企業通訊錄'}
          type="search"
          placeholder="姓名、員工編號、部門或 Email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <fieldset className="min-w-0">
          <legend className="pb-2 text-sm font-bold">{selectingMembers ? '選取成員' : '員工搜尋結果'}</legend>
          {creatingGroup && (
            <Button variant="text" className="mb-2" disabled={!resultIds.length} onClick={toggleAllResults}>
              {allResultsSelected ? '取消全選目前結果' : '全選目前結果'}
            </Button>
          )}
          <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded border border-line">
            {results.map((contact) => {
              const alreadyJoined = joined?.has(contact.id)
              return (
                <li key={contact.id} className="px-3 py-2 hover:bg-teal-50">
                  <Checkbox
                    checked={selected.includes(contact.id)}
                    disabled={alreadyJoined}
                    onChange={(event) => selectEmployee(contact.id, event.target.checked)}
                    className="w-full!"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{contact.name}</span>
                      <span className="block text-xs leading-5 break-all text-ink-2">
                        {contact.employeeNumber} · {contact.department} · {contact.email}
                      </span>
                    </span>
                    {alreadyJoined ? (
                      <span className="shrink-0 text-xs text-ink-2">已加入</span>
                    ) : (
                      selected.includes(contact.id) && <span className="shrink-0 text-xs text-ink-2">已選</span>
                    )}
                  </Checkbox>
                </li>
              )
            })}
            {results.length === 0 && (
              <li className="p-3 text-sm text-ink-2">
                {props.contacts.length
                  ? '找不到符合的員工'
                  : props.loadFailed
                    ? '無法載入通訊錄，請稍後再試。'
                    : props.loading
                      ? '正在載入通訊錄…'
                      : '找不到符合的員工'}
              </li>
            )}
          </ul>
        </fieldset>
        {selectingMembers && (
          <div className="text-sm text-ink-2">
            <p role="status">已選 {selected.length} 位成員</p>
            {creatingGroup && <p>群組建立者預設為群組管理者。</p>}
          </div>
        )}
      </form>
    </Dialog>
  )
}
