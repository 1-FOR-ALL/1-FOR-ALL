import { X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { TabDialog as Dialog } from './TabDialog'
import { Select } from '../../../components/ui/Select'
import { TextField } from '../../../components/ui/TextField'
import { departmentLabels, roleLabels, type Department, type User } from '../../../types'
import { fullName } from '../domain/format'
import { personLabel } from '../domain/messages'
import type { FileItem } from '../domain/types'
import { useDirectory } from '../store/directory'

const departments = Object.keys(departmentLabels) as Department[]

/**
 * 選取派發人員（設計稿 6-1）：寬 560；部門（預設自己的部門）、姓名搜尋、
 * 已選人員標籤、該部門人員（不含自己）、同時發送通知（預設勾選）。
 */
export function DispatchPeopleDialog({
  files,
  currentUser,
  onClose,
  onConfirm,
}: {
  files: readonly FileItem[]
  currentUser: User
  onClose: () => void
  onConfirm: (recipients: User[], notify: boolean) => void
}) {
  const [department, setDepartment] = useState<Department>(currentUser.department ?? departments[0])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<User[]>([])
  const [notify, setNotify] = useState(true)

  const directory = useDirectory()
  const people = directory.users.filter(
    (user) => user.department === department && user.id !== currentUser.id && user.name.includes(query.trim()),
  )
  const isSelected = (user: User) => selected.some((person) => person.id === user.id)
  const toggle = (user: User) =>
    setSelected((list) => (isSelected(user) ? list.filter((person) => person.id !== user.id) : [...list, user]))

  return (
    <Dialog
      title="選取派發人員"
      width={560}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button disabled={selected.length === 0} onClick={() => onConfirm(selected, notify)}>
            確認派發
          </Button>
        </>
      }
    >
      <p className="-mt-2 text-[13px] leading-5 text-ink-2">派發檔案：{files.map(fullName).join('、')}</p>
      <Select
        label="部門"
        className="w-full"
        value={department}
        onChange={(value) => {
          setDepartment(value)
          setQuery('')
        }}
        options={departments.map((value) => ({ value, label: departmentLabels[value] }))}
      />
      <TextField label="人員" placeholder="搜尋姓名" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="flex flex-col gap-2">
        <p className="text-[12px] leading-4 font-bold text-ink">已選人員（{selected.length}）</p>
        {selected.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {selected.map((user) => (
              <li key={user.id} className="flex h-8 items-center gap-1 rounded-full bg-paper-soft pr-1 pl-3 text-[15px] text-ink">
                {personLabel(user)}
                <button
                  type="button"
                  aria-label={`移除 ${user.name}`}
                  onClick={() => toggle(user)}
                  className="flex size-6 items-center justify-center rounded-full hover:bg-line"
                >
                  <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ul aria-label="人員" className="flex max-h-72 flex-col overflow-y-auto rounded border border-line">
        {directory.status === 'loading' && <li className="px-3 py-3 text-[13px] text-ink-2">載入中…</li>}
        {directory.status === 'failed' && (
          <li className="flex items-center justify-between gap-3 px-3 py-2 text-[13px] text-ink-2">
            無法載入人員名單
            <Button variant="secondary" onClick={directory.reload}>
              重新載入
            </Button>
          </li>
        )}
        {directory.status === 'ready' && people.length === 0 && <li className="px-3 py-3 text-[13px] text-ink-2">沒有符合的人員</li>}
        {people.map((user) => (
          <li key={user.id} className="flex h-12 items-center justify-between border-b border-line px-3 last:border-b-0">
            <Checkbox checked={isSelected(user)} onChange={() => toggle(user)}>
              {user.name}
            </Checkbox>
            <span className="text-[13px] text-ink-2">{roleLabels[user.role]}</span>
          </li>
        ))}
      </ul>
      <Checkbox checked={notify} onChange={(event) => setNotify(event.target.checked)}>
        同時發送通知給派發對象
      </Checkbox>
    </Dialog>
  )
}
