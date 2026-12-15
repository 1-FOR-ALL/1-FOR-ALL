import { useState } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { StatusTag } from '../../../components/ui/StatusTag'
import { InviteDialog } from '../components/InviteDialog'
import { Dialog } from '../components/ModalDialog'
import { ErrorNotice } from '../components/parts'
import { findUser, userDepartmentLabel, userName } from '../directory'
import { getProjectStore } from '../projectStore'
import type { ProjectMember } from '../types'
import { useProjectPage } from './projectPageContext'

const columns = 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)_72px] items-center gap-6 px-4'

/**
 * 成員與權限（設計稿 3-6）：所有成員都看得到成員表，擁有者排第一；擁有者和管理員可以邀請、移除。
 * 設計稿的 Email 欄改成「部門」，因為共用的 User 沒有 Email。
 */
export function MembersTab() {
  const { project, canManage } = useProjectPage()
  const { currentUser } = useCurrentUser()
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<ProjectMember | null>(null)
  const [failure, setFailure] = useState('')
  const members = [...project.members].sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner'))

  function remove(member: ProjectMember) {
    const result = getProjectStore().removeMember(currentUser, project.id, member.userId)
    setRemoving(null)
    setFailure(result.ok ? '' : result.error)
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
          const user = findUser(member.userId)
          const isOwner = member.role === 'owner'
          return (
            <div key={member.userId} role="row" className={`${columns} h-12 border-b border-line text-[15px] leading-6 text-ink`}>
              <span role="cell" className="truncate">
                {userName(member.userId)}
              </span>
              <span role="cell" className="truncate text-ink-2">
                {user ? userDepartmentLabel(user) : '—'}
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

      {inviting && <InviteDialog project={project} user={currentUser} onClose={() => setInviting(false)} />}
      {removing && (
        <Dialog
          title="確定移除成員？"
          onClose={() => setRemoving(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                取消
              </Button>
              <Button variant="danger" onClick={() => remove(removing)}>
                確定移除
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">{userName(removing.userId)}將無法再存取此專案</p>
        </Dialog>
      )}
    </div>
  )
}
