import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { TextField } from '../../components/ui/TextField'
import { ImagePreview } from './AttachmentDialog'
import type { DirectoryContact } from './messagesData'

type DirectoryDialogProps = {
  contacts: DirectoryContact[]
  onClose: () => void
} & (
  | { mode: 'friend'; friends: ReadonlySet<number>; onAddFriend: (id: number) => void }
  | { mode: 'group'; onCreateGroup: (name: string, memberIds: number[], avatar?: File) => void }
  | { mode: 'invite'; members: ReadonlySet<number>; onInvite: (memberIds: number[]) => void }
)

export function DirectoryDialog(props: DirectoryDialogProps) {
  const formId = useId()
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [department, setDepartment] = useState('')
  const [avatar, setAvatar] = useState<File>()
  const [avatarError, setAvatarError] = useState('')
  const creatingGroup = props.mode === 'group'
  const selectingMembers = props.mode !== 'friend'
  const joined = props.mode === 'friend' ? props.friends : props.mode === 'invite' ? props.members : undefined
  const departments = [...new Set(props.contacts.map((contact) => contact.department))]
  const term = query.trim().toLowerCase()
  const results = props.contacts
    .filter(({ name, employeeNumber, department, email }) =>
      [name, employeeNumber, department, email].some((value) => value.toLowerCase().includes(term)),
    )
    .filter((contact) => !department || contact.department === department)

  function selectEmployee(id: number, checked: boolean) {
    setSelected((previous) => {
      if (!checked) return previous.filter((selectedId) => selectedId !== id)
      return selectingMembers ? [...previous, id] : [id]
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (props.mode === 'group' && name.trim() && selected.length && !avatarError) props.onCreateGroup(name.trim(), selected, avatar)
    if (props.mode === 'friend' && selected.length && !props.friends.has(selected[0])) props.onAddFriend(selected[0])
    if (props.mode === 'invite' && selected.length) props.onInvite(selected)
  }

  return (
    <Dialog
      title={creatingGroup ? '建立員工自訂群組' : props.mode === 'invite' ? '邀請群組成員' : '加入好友'}
      onClose={props.onClose}
      actions={
        <>
          <Button variant="secondary" onClick={props.onClose}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={!selected.length || (creatingGroup && (!name.trim() || !!avatarError))}>
            {creatingGroup ? '建立群組' : props.mode === 'invite' ? '邀請成員' : '加入好友'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {creatingGroup && (
          <TextField
            autoFocus
            label="群組名稱"
            placeholder="輸入群組名稱"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        )}
        {creatingGroup && (
          <div className="flex flex-col gap-2">
            <TextField
              label="群組頭貼（選填）"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0]
                const error = file && (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) ? '請選擇 10 MB 以內的圖片' : ''
                setAvatarError(error)
                setAvatar(error ? undefined : file)
              }}
            />
            {avatar && <ImagePreview file={avatar} alt="群組頭貼預覽" className="size-12 rounded-full object-cover" />}
            {avatarError && <FieldError>{avatarError}</FieldError>}
          </div>
        )}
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
            {results.length === 0 && <li className="p-3 text-sm text-ink-2">找不到符合的員工</li>}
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
