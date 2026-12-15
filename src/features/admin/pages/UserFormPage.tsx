import { ChevronLeft, Lock, UserX } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { TextField } from '../../../components/ui/TextField'
import { departmentLabels, roleLabels, type Department, type Role } from '../../../types'
import { useAdmin } from '../adminContext'
import { assignableRoles, canManageUser, draftFromUser, emptyDraft, sameDraft, type DraftErrors } from '../data/rules'
import type { AdminUser, UserDraft } from '../data/types'
import { LIST_PATH, tabIdFromPath, userIdOfTab, type AdminTabId } from '../tabs/openTabs'

/** 角色選項：人資部主管沒有「管理員」 */
const roleOptionsFor = (actorRole: Role): SelectOption<Role>[] =>
  assignableRoles(actorRole).map((value) => ({ value, label: roleLabels[value] }))
const departmentOptions: SelectOption<Department>[] = (Object.entries(departmentLabels) as [Department, string][]).map(
  ([value, label]) => ({
    value,
    label,
  }),
)

function BackLink() {
  const { listPath } = useAdmin()
  const navigate = useNavigate()
  return (
    <button
      type="button"
      onClick={() => navigate(listPath)}
      className="flex w-fit items-center gap-1 text-[13px] leading-5 font-bold text-ink-2 hover:text-ink"
    >
      <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
      返回人員列表
    </button>
  )
}

/**
 * 新增／編輯人員的表單。有未儲存修改時顯示頁籤保存的草稿（切換頁籤或重新整理都不會遺失）；
 * 沒有修改時直接顯示人員目前的資料，其他分頁改過也會跟著更新。
 */
function UserForm({ tabId, user }: { tabId: AdminTabId; user?: AdminUser }) {
  const { currentUserId, currentUserRole, getTab, saveDraft, requestCloseTab, closeTabNow, addUser, updateUser, showToast } = useAdmin()
  const navigate = useNavigate()
  const current = user ? draftFromUser(user) : emptyDraft()
  const tab = getTab(tabId)
  const editing = tab?.dirty && tab.draft ? tab.draft : null
  const draft = editing ?? current
  /** 開始修改時的資料：判斷有沒有修改，以及儲存時只套用改過的欄位 */
  const original = (editing && tab?.base) || current
  const [errors, setErrors] = useState<DraftErrors>({})
  const isSelf = user?.id === currentUserId

  const update = (patch: Partial<UserDraft>) => {
    const next = { ...draft, ...patch }
    if (next.role === 'admin') next.department = ''
    // 不能變更自己的角色與部門（人資部主管改掉就會失去後臺權限）
    if (isSelf && user) {
      next.role = user.role
      next.department = user.department ?? ''
    }
    saveDraft(tabId, next, !sameDraft(next, original), original)
    setErrors((prev) => {
      const rest = { ...prev }
      for (const key of Object.keys(patch) as (keyof UserDraft)[]) delete rest[key]
      if (patch.role !== undefined) delete rest.department
      return rest
    })
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    // 以儲存裡的最新資料檢查（其他分頁可能剛改過），沒通過時錯誤顯示在欄位下方
    const result = user ? updateUser(user.id, draft, original) : addUser(draft)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    closeTabNow(tabId)
    if (user) {
      navigate(result.user.status === 'disabled' ? `${LIST_PATH}?status=disabled` : LIST_PATH)
      showToast(`已儲存「${result.user.name}」的資料`)
    } else {
      navigate(LIST_PATH)
      showToast(`已新增「${result.user.name}」`)
    }
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <div className="flex flex-col gap-2">
        <BackLink />
        <h1 className="text-[28px] leading-9 font-black text-ink">{user ? '編輯人員' : '新增人員'}</h1>
      </div>

      <form className="flex max-w-[720px] flex-col gap-6" onSubmit={save} noValidate>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <TextField label="姓名 *" value={draft.name} error={errors.name} onChange={(event) => update({ name: event.target.value })} />
          <TextField
            label="Email *"
            type="email"
            value={draft.email}
            error={errors.email}
            onChange={(event) => update({ email: event.target.value })}
          />
          <div className="flex flex-col gap-1">
            <Select
              label="角色 *"
              className="w-full"
              value={draft.role}
              options={roleOptionsFor(currentUserRole)}
              error={errors.role}
              disabled={isSelf}
              onChange={(role) => update({ role })}
            />
            {isSelf && <p className="text-[13px] leading-5 text-ink-2">不能變更自己的角色</p>}
          </div>
          <div className="flex flex-col gap-1">
            <Select
              label="部門"
              className="w-full"
              value={draft.role === 'admin' ? '' : draft.department}
              placeholder={draft.role === 'admin' ? '—' : '請選擇'}
              options={departmentOptions}
              error={errors.department}
              disabled={draft.role === 'admin' || isSelf}
              onChange={(department) => update({ department })}
            />
            {isSelf && draft.role !== 'admin' && <p className="text-[13px] leading-5 text-ink-2">不能變更自己的部門</p>}
          </div>
          <TextField
            label="職稱"
            value={draft.jobTitle}
            error={errors.jobTitle}
            onChange={(event) => update({ jobTitle: event.target.value })}
          />
          <TextField
            label="電話"
            type="tel"
            value={draft.phone}
            error={errors.phone}
            onChange={(event) => update({ phone: event.target.value })}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => requestCloseTab(tabId)}>
            取消
          </Button>
          <Button type="submit">儲存</Button>
        </div>
      </form>
    </section>
  )
}

/** 新增人員 /admin/users/new */
export function CreateUserPage() {
  return <UserForm key="new" tabId="new" />
}

/** 編輯人員 /admin/users/:id；找不到人員時顯示空狀態（不開頁籤） */
export function EditUserPage() {
  const { id } = useParams()
  const { users, listPath, currentUserRole } = useAdmin()
  const navigate = useNavigate()
  const tabId = tabIdFromPath(`${LIST_PATH}/${id ?? ''}`)
  const editTab = tabId && tabId !== 'list' && tabId !== 'new' ? tabId : null
  const user = editTab ? users.find((item) => item.id === userIdOfTab(editTab)) : undefined

  if (!editTab || !user) {
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <EmptyState
          icon={UserX}
          title="找不到這位人員"
          description="這位人員可能不存在，請回到人員列表重新選擇。"
          action={
            <Button variant="secondary" onClick={() => navigate(listPath)}>
              返回人員列表
            </Button>
          }
        />
      </section>
    )
  }
  if (!canManageUser(currentUserRole, user)) {
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <EmptyState
          icon={Lock}
          title="沒有權限編輯這位人員"
          description="管理員帳號只有管理員可以編輯。"
          action={
            <Button variant="secondary" onClick={() => navigate(listPath)}>
              返回人員列表
            </Button>
          }
        />
      </section>
    )
  }
  return <UserForm key={editTab} tabId={editTab} user={user} />
}
