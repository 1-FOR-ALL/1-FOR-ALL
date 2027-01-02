import { useState } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { StatusTag } from '../../../components/ui/StatusTag'
import { projectActions } from '../actions'
import { InviteDialog } from '../components/InviteDialog'
import { MANAGE_CHANGED, NO_LONGER_MANAGEABLE } from '../store'
import { Dialog } from '../components/ModalDialog'
import { ErrorNotice } from '../components/parts'
import { useCancellableWrite } from '../hooks'
import { memberDepartmentLabel, memberName, usePeople } from '../people'
import type { ProjectMember } from '../types'
import { useProjectPage } from './projectPageContext'

const columns = 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)_72px] items-center gap-6 px-4'

/**
 * 成員與權限（設計稿 3-6）：所有成員都看得到成員表，擁有者排第一；擁有者和管理員可以邀請、移除。
 * 設計稿的 Email 欄改成「部門」，因為共用的 User 沒有 Email。
 */
export function MembersTab() {
  const { project } = useProjectPage()
  // 每個專案各自一份：換到另一個專案時，上一個專案開著的對話框、選到的人、等待中的請求都不帶過去
  return <Members key={project.id} />
}

function Members() {
  const { project, canManage } = useProjectPage()
  const { currentUser } = useCurrentUser()
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<ProjectMember | null>(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const write = useCancellableWrite()
  // 通訊錄讀到之後重新顯示姓名與部門
  usePeople()
  // 對話框開著的時候狀況變了（專案被封存、管理權限被收回、這個人已經被別人移除）：留著對話框說明原因，不能再送出
  const stillMember = removing !== null && project.members.some((member) => member.userId === removing.userId)
  // 對話框開著的時候不能管理了，之後權限又恢復：這個對話框（和裡面選好的人）是權限變動前的，不能直接送出，要關掉重新開
  const [lapsed, setLapsed] = useState(false)
  const open = inviting || removing !== null
  if (open && !canManage && !lapsed) setLapsed(true)
  if (!open && lapsed) setLapsed(false)
  const unusable = !canManage ? NO_LONGER_MANAGEABLE : lapsed ? MANAGE_CHANGED : ''
  const blocked = unusable || (removing && !stillMember ? '這位成員已經不在專案裡' : '')
  const members = [...project.members].sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner'))

  async function remove(member: ProjectMember) {
    setBusy(true)
    const result = await projectActions().removeMember(currentUser, project.id, member.userId, { signal: write.start() })
    if (!result.ok && result.cancelled) return
    setBusy(false)
    setRemoving(null)
    setFailure(result.ok ? '' : result.error)
  }

  // 等待後端回應時關掉對話框＝取消這次請求
  function cancelRemove() {
    write.cancel()
    setBusy(false)
    setRemoving(null)
  }

  return (
    <div className="flex flex-col gap-5">
      {canManage && (
        <div className="flex items-center gap-4">
          <Button variant="secondary" onClick={() => setInviting(true)}>
            ＋ 邀請成員
          </Button>
          <span className="text-[13px] leading-5 text-ink-3">僅擁有者／管理者可操作</span>
        </div>
      )}
      {failure && <ErrorNotice>{failure}</ErrorNotice>}
      <div role="table" aria-label="專案成員" className="flex flex-col">
        <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
          <span role="columnheader">成員</span>
          <span role="columnheader">部門</span>
          <span role="columnheader">角色</span>
          <span role="columnheader">{canManage && '操作'}</span>
        </div>
        {members.map((member) => {
          const isOwner = member.role === 'owner'
          return (
            <div key={member.userId} role="row" className={`${columns} h-12 border-b border-line text-[15px] leading-6 text-ink`}>
              <span role="cell" className="truncate">
                {memberName(member)}
              </span>
              <span role="cell" className="truncate text-ink-2">
                {memberDepartmentLabel(member)}
              </span>
              <span role="cell">
                <StatusTag type="範圍">{isOwner ? '擁有者' : '成員'}</StatusTag>
              </span>
              <span role="cell">
                {canManage && !isOwner && (
                  <button type="button" className="text-warning hover:underline" onClick={() => setRemoving(member)}>
                    移除
                  </button>
                )}
              </span>
            </div>
          )
        })}
      </div>
      {canManage && <p className="text-[13px] leading-5 text-ink-3">＊擁有者無法移除</p>}

      {inviting && <InviteDialog project={project} user={currentUser} blocked={unusable} onClose={() => setInviting(false)} />}
      {removing && (
        <Dialog
          title="確定移除成員？"
          onClose={cancelRemove}
          actions={
            <>
              <Button variant="secondary" onClick={cancelRemove}>
                取消
              </Button>
              <Button variant="danger" disabled={busy || Boolean(blocked)} onClick={() => remove(removing)}>
                {busy ? '移除中…' : '確定移除'}
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">{memberName(removing)}將無法再存取此專案</p>
          {blocked && !busy && <ErrorNotice>{blocked}</ErrorNotice>}
        </Dialog>
      )}
    </div>
  )
}
