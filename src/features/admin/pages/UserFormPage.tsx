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
import { findTarget } from '../data/usersStore'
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
  /** 不屬於任何欄位的失敗原因（目標已不存在、沒有權限、寫入失敗）；草稿保留，可以直接再按一次儲存 */
  const [failure, setFailure] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const isSelf = user?.id === currentUserId

  const update = (patch: Partial<UserDraft>) => {
    // 儲存期間欄位都已停用；這裡再擋一次，避免送出後的修改在儲存成功、關閉頁籤時被一起丟掉
    if (saving) return
    const next = { ...draft, ...patch }
    if (next.role === 'admin') next.department = ''
    // 不能變更自己的角色與部門（人資部主管改掉就會失去後臺權限）
    if (isSelf && user) {
      next.role = user.role
      next.department = user.department ?? ''
    }
    saveDraft(tabId, next, !sameDraft(next, original), original)
    setFailure(null)
    setErrors((prev) => {
      const rest = { ...prev }
      for (const key of Object.keys(patch) as (keyof UserDraft)[]) delete rest[key]
      if (patch.role !== undefined) delete rest.department
      return rest
    })
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    // 以儲存裡的最新資料檢查（其他分頁可能剛改過）；寫入成功後才離開表單。
    // 欄位錯誤顯示在欄位下方，其他原因顯示在儲存按鈕上方，草稿都保留。
    // 送出的是按下儲存當下的草稿，所以寫入排隊期間欄位與「取消」都停用，不會有沒送出的修改
    setSaving(true)
    const result = user ? await updateUser(user.id, tab?.uid ?? user.uid, draft, original) : await addUser(draft)
    setSaving(false)
    if (!result.ok) {
      setErrors(result.errors)
      setFailure(result.reason ?? null)
      return
    }
    setErrors({})
    setFailure(null)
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
          <TextField
            label="姓名 *"
            value={draft.name}
            error={errors.name}
            disabled={saving}
            onChange={(event) => update({ name: event.target.value })}
          />
          <TextField
            label="Email *"
            type="email"
            value={draft.email}
            error={errors.email}
            disabled={saving}
            onChange={(event) => update({ email: event.target.value })}
          />
          <div className="flex flex-col gap-1">
            <Select
              label="角色 *"
              className="w-full"
              value={draft.role}
              options={roleOptionsFor(currentUserRole)}
              error={errors.role}
              disabled={isSelf || saving}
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
              disabled={draft.role === 'admin' || isSelf || saving}
              onChange={(department) => update({ department })}
            />
            {isSelf && draft.role !== 'admin' && <p className="text-[13px] leading-5 text-ink-2">不能變更自己的部門</p>}
          </div>
          <TextField
            label="職稱"
            value={draft.jobTitle}
            error={errors.jobTitle}
            disabled={saving}
            onChange={(event) => update({ jobTitle: event.target.value })}
          />
          <TextField
            label="電話"
            type="tel"
            value={draft.phone}
            error={errors.phone}
            disabled={saving}
            onChange={(event) => update({ phone: event.target.value })}
          />
        </div>
        {failure && (
          <p role="alert" className="text-[13px] leading-5 font-bold text-warning">
            {failure}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => requestCloseTab(tabId)}>
            取消
          </Button>
          <Button type="submit" disabled={saving}>
            儲存
          </Button>
        </div>
      </form>
    </section>
  )
}

/** 新增人員 /admin/users/new */
export function CreateUserPage() {
  return <UserForm key="new" tabId="new" />
}

/**
 * 編輯人員 /admin/users/:id；找不到人員，或頁籤開啟時的那位人員已不存在（存檔被重設後同一個 id 換成另一位人員）時，
 * 顯示空狀態，返回時一併關閉舊頁籤與草稿
 */
export function EditUserPage() {
  const { id } = useParams()
  const { users, listPath, currentUserRole, getTab, closeTabNow } = useAdmin()
  const navigate = useNavigate()
  const tabId = tabIdFromPath(`${LIST_PATH}/${id ?? ''}`)
  const editTab = tabId && tabId !== 'list' && tabId !== 'new' ? tabId : null
  const user = editTab ? findTarget(users, userIdOfTab(editTab) ?? 0, getTab(editTab)?.uid) : null

  if (!editTab || !user) {
    const hadDraft = !!(editTab && getTab(editTab)?.dirty)
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <EmptyState
          icon={UserX}
          title="找不到這位人員"
          description={
            hadDraft
              ? '這位人員已不存在，或人員資料已被其他分頁重設，未儲存的修改無法套用。'
              : '這位人員可能不存在，請回到人員列表重新選擇。'
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (editTab) closeTabNow(editTab)
                navigate(listPath)
              }}
            >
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
