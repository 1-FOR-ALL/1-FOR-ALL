import { useMemo, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { Select } from '../../../components/ui/Select'
import { StatusTag } from '../../../components/ui/StatusTag'
import { isRemoteMode } from '../mode'
import type { Department, User } from '../../../types'
import { projectActions } from '../actions'
import { departmentOptions } from '../directory'
import { useCancellableWrite } from '../hooks'
import { invitableUsers, usePeople, userName } from '../people'
import { ALREADY_MEMBERS, NO_LONGER_MANAGEABLE, NO_MEMBERS_SELECTED } from '../store'
import type { Project } from '../types'
import { Dialog } from './ModalDialog'
import { ErrorNotice, PersonChip } from './parts'
import { PeopleSearch } from './PeopleSearch'

/** 管理員沒有部門：在「依部門挑選」的下拉另外給一個「管理員」選項，選了就列出管理員 */
const ADMIN_GROUP = 'admin'
const groupOptions = [...departmentOptions, { value: ADMIN_GROUP, label: '管理員' } as const]

/**
 * 邀請成員對話框（設計稿 3-6 邀請系列）：640 寬。可以直接輸入姓名，或選部門後勾選；
 * 已經在專案裡的人顯示「已加入」不能選，「全選本部門」只勾還沒加入的人。
 */
export function InviteDialog({
  project,
  user,
  canManage = true,
  onClose,
}: {
  project: Project
  user: User
  /** 對話框開著的時候專案被封存、或管理權限被收回時變成 false：留著對話框說明原因，不能再送出 */
  canManage?: boolean
  onClose: () => void
}) {
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [department, setDepartment] = useState<Department | typeof ADMIN_GROUP>(project.department)
  const [error, setError] = useState('')
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)
  const [invitedIds, setInvitedIds] = useState<number[] | null>(null)
  const write = useCancellableWrite()
  // 通訊錄讀到之後重新列出可以邀請的人
  usePeople()

  const joined = useMemo(() => new Map(project.members.map((member) => [member.userId, '已加入'])), [project.members])
  const people = invitableUsers().filter((person) =>
    department === ADMIN_GROUP ? person.role === 'admin' : person.department === department,
  )
  const selectable = people.filter((person) => !joined.has(person.id))
  const allSelected = selectable.length > 0 && selectable.every((person) => selectedIds.includes(person.id))

  function select(ids: number[]) {
    setSelectedIds(ids)
    if (ids.length > 0) setError('')
  }

  const toggle = (id: number) => select(selectedIds.includes(id) ? selectedIds.filter((other) => other !== id) : [...selectedIds, id])

  function toggleAll() {
    const ids = selectable.map((person) => person.id)
    select(allSelected ? selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...selectedIds, ...ids])])
  }

  async function submit() {
    if (!canManage) return
    setFailure('')
    if (selectedIds.length === 0) return setError(NO_MEMBERS_SELECTED)
    setSaving(true)
    const before = new Set(project.members.map((member) => member.userId))
    const result = await projectActions().addMembers(user, project.id, selectedIds, { signal: write.start() })
    // 對話框已關閉、請求已取消：不顯示這次的結果
    if (!result.ok && result.cancelled) return
    setSaving(false)
    if (!result.ok) return setFailure(result.error)
    // 只算這次送出的人：等待期間別人加進來的成員不算在這次邀請裡
    const now = new Set(result.project.members.map((member) => member.userId))
    const invited = selectedIds.filter((id) => now.has(id) && !before.has(id))
    // 選的人在送出前已經被別人加入（後端略過重複的人、照樣回成功）：不說「已邀請 0 位」
    if (invited.length === 0) return setFailure(ALREADY_MEMBERS)
    setInvitedIds(invited)
  }

  // 後端模式的等待時間可能很長：送出途中可以關閉對話框，關閉時取消請求。示範模式照舊，等這一下結束
  const closable = isRemoteMode()
  const leave = () => {
    write.cancel()
    onClose()
  }

  if (invitedIds) {
    return (
      <Dialog title={`✓ 已邀請 ${invitedIds.length} 位成員`} onClose={onClose} actions={<Button onClick={onClose}>確定</Button>}>
        <p className="text-[15px] leading-6 text-ink">{invitedIds.map(userName).join('、')} 已加入專案</p>
      </Dialog>
    )
  }

  return (
    <Dialog
      title="邀請成員"
      width={640}
      onClose={saving && !closable ? undefined : leave}
      actions={
        <>
          <Button variant="secondary" onClick={leave} disabled={saving && !closable}>
            取消
          </Button>
          <Button onClick={submit} disabled={saving || !canManage}>
            {saving ? '送出中…' : '送出邀請'}
          </Button>
        </>
      }
    >
      <PeopleSearch label="直接輸入" selectedIds={selectedIds} onChange={select} unavailable={joined} disabled={saving} showChips={false} />
      <div className="flex items-center gap-3 text-[12px] leading-4 text-ink-3">
        <span className="h-px flex-1 bg-line" />
        或依部門挑選
        <span className="h-px flex-1 bg-line" />
      </div>
      <div className="flex items-end justify-between gap-4">
        <Select label="依部門挑選" className="w-62" value={department} options={groupOptions} onChange={setDepartment} disabled={saving} />
        <Checkbox className="mb-1.5" checked={allSelected} disabled={saving || selectable.length === 0} onChange={toggleAll}>
          全選本部門
        </Checkbox>
      </div>
      <ul className="flex max-h-55 flex-col overflow-y-auto rounded border border-line" aria-label="部門成員">
        {people.map((person) => {
          const isJoined = joined.has(person.id)
          return (
            <li key={person.id} className="flex min-h-11 items-center justify-between gap-4 border-b border-line px-4 last:border-b-0">
              <Checkbox checked={selectedIds.includes(person.id)} disabled={saving || isJoined} onChange={() => toggle(person.id)}>
                {person.name}
              </Checkbox>
              {isJoined && <StatusTag type="暫停取消">已加入</StatusTag>}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-4">
          <span className="text-[12px] leading-4 font-bold text-ink">已選成員（{selectedIds.length}）</span>
          {error && (
            <span role="alert" className="text-[12px] leading-4 font-bold text-warning">
              ⚠ {error}
            </span>
          )}
        </div>
        <div className={`flex min-h-13 flex-wrap items-center gap-2 rounded border px-3 py-2 ${error ? 'border-warning' : 'border-line'}`}>
          {selectedIds.length === 0 && <span className="text-[15px] leading-6 text-ink-3">尚未選擇成員</span>}
          {selectedIds.map((id) => (
            <PersonChip key={id} name={userName(id)} onRemove={() => toggle(id)} disabled={saving} />
          ))}
        </div>
      </div>
      {failure && <ErrorNotice>{failure}</ErrorNotice>}
      {!canManage && !saving && <ErrorNotice>{NO_LONGER_MANAGEABLE}</ErrorNotice>}
    </Dialog>
  )
}
