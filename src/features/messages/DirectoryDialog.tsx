import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Checkbox'
import { Dialog } from '../../components/ui/Dialog'
import { TextField } from '../../components/ui/TextField'
import type { DirectoryContact } from './messagesData'

type DirectoryDialogProps = {
  contacts: DirectoryContact[]
  onClose: () => void
} & (
  | { mode: 'friend'; friends: ReadonlySet<number>; onAddFriend: (id: number) => void }
  | { mode: 'group'; onCreateGroup: (name: string, memberIds: number[]) => void }
)

export function DirectoryDialog(props: DirectoryDialogProps) {
  const formId = useId()
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const creatingGroup = props.mode === 'group'
  const term = query.trim().toLowerCase()
  const results = props.contacts.filter(({ name, employeeNumber, department, email }) =>
    [name, employeeNumber, department, email].some((value) => value.toLowerCase().includes(term)),
  )

  function selectEmployee(id: number, checked: boolean) {
    setSelected((previous) => {
      if (!checked) return previous.filter((selectedId) => selectedId !== id)
      return creatingGroup ? [...previous, id] : [id]
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (props.mode === 'group' && name.trim() && selected.length) props.onCreateGroup(name.trim(), selected)
    if (props.mode === 'friend' && selected.length && !props.friends.has(selected[0])) props.onAddFriend(selected[0])
  }

  return (
    <Dialog
      title={creatingGroup ? '建立員工自訂群組' : '加入好友'}
      onClose={props.onClose}
      actions={
        <>
          <Button variant="secondary" onClick={props.onClose}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={!selected.length || (creatingGroup && !name.trim())}>
            {creatingGroup ? '建立群組' : '加入好友'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex min-h-0 flex-col gap-4">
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
        <TextField
          autoFocus={!creatingGroup}
          label={creatingGroup ? '直接搜尋' : '搜尋企業通訊錄'}
          type="search"
          placeholder="姓名、員工編號、部門或 Email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <fieldset className="min-w-0">
          <legend className="pb-2 text-sm font-bold">{creatingGroup ? '選取成員' : '員工搜尋結果'}</legend>
          <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded border border-line">
            {results.map((contact) => {
              const joined = props.mode === 'friend' && props.friends.has(contact.id)
              return (
                <li key={contact.id} className="px-3 py-2 hover:bg-teal-50">
                  <Checkbox
                    checked={selected.includes(contact.id)}
                    disabled={joined}
                    onChange={(event) => selectEmployee(contact.id, event.target.checked)}
                    className="w-full!"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{contact.name}</span>
                      <span className="block text-xs leading-5 break-all text-ink-2">
                        {contact.employeeNumber} · {contact.department} · {contact.email}
                      </span>
                    </span>
                    {joined && <span className="shrink-0 text-xs text-ink-2">已加入</span>}
                  </Checkbox>
                </li>
              )
            })}
            {results.length === 0 && <li className="p-3 text-sm text-ink-2">找不到符合的員工</li>}
          </ul>
        </fieldset>
        {creatingGroup && (
          <div className="text-sm text-ink-2">
            <p role="status">已選 {selected.length} 位成員</p>
            <p>群組建立者預設為群組管理者。</p>
          </div>
        )}
      </form>
    </Dialog>
  )
}
