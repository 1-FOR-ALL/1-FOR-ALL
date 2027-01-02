import { ChevronLeft, Lock, UserX } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { TextField } from '../../../components/ui/TextField'
import { departmentLabels, roleLabels, type Department, type Role } from '../../../types'
import { useAdmin } from '../adminContext'
import { assignableRoles, canManageUser, draftFromUser, emptyDraft, sameDraft } from '../data/rules'
import type { AdminUser, UserDraft } from '../data/types'
import { findTarget } from '../data/usersStore'
import { LIST_PATH, tabIdFromPath, userIdOfTab, type AdminTabId } from '../tabs/openTabs'
import { clearTabSaveErrors, useTabSave } from '../tabs/tabSaves'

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
  const { currentUserId, currentUserRole, apiMode, getTab, saveDraft, requestCloseTab, submitTab, addUser, updateUser } = useAdmin()
  const current = user ? draftFromUser(user) : emptyDraft()
  const tab = getTab(tabId)
  const editing = tab?.dirty && tab.draft ? tab.draft : null
  const draft = editing ?? current
  /** 開始修改時的資料：判斷有沒有修改，以及儲存時只套用改過的欄位 */
  const original = (editing && tab?.base) || current
  /**
   * 儲存中、欄位錯誤與不屬於任何欄位的失敗原因（目標已不存在、沒有權限、寫入失敗）。
   * 跟著頁籤記在 tabs/tabSaves，不放在這個元件裡：儲存排隊時切到其他頁籤再回來，表單仍是鎖定的
   */
  const { saving, errors, reason: failure } = useTabSave(currentUserId, tabId)
  const isSelf = user?.id === currentUserId
  /**
   * 後端模式新增時的初始密碼：只放在這個元件的狀態裡，不進草稿（草稿會存進 sessionStorage），
   * 所以切換頁籤或重新整理後是空的
   */
  const [password, setPassword] = useState('')
  const creatingInApi = apiMode && !user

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
    const fields = Object.keys(patch) as (keyof UserDraft)[]
    clearTabSaveErrors(currentUserId, tabId, patch.role !== undefined ? [...fields, 'department'] : fields)
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    // 以儲存裡的最新資料檢查（其他分頁可能剛改過）。送出的是按下儲存當下的草稿，寫入排隊期間欄位、「取消」與
    // 頂部列的 × 都停用。成功後由版面關閉頁籤並提示；失敗時欄位錯誤顯示在欄位下方，其他原因顯示在儲存按鈕上方，草稿保留
    submitTab(tabId, () => (user ? updateUser(user.id, tab?.uid ?? user.uid, draft, original) : addUser(draft, { password })))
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
            // 後端模式編輯時顯示後端的 Email（舊草稿可能留著改過、但不會儲存的 Email）
            value={apiMode && user ? user.email : draft.email}
            error={errors.email}
            disabled={saving}
            // 後端模式的 Email 是登入帳號，建立後不能修改（後端的修改 API 也不收 Email）
            readOnly={apiMode && !!user}
            inputClassName={apiMode && user ? 'text-ink-2' : ''}
            hint={
              apiMode && user ? (user.email ? 'Email 是登入帳號，建立後不能修改' : '這位員工尚未建立登入帳號，其他欄位仍可修改') : undefined
            }
            onChange={(event) => update({ email: event.target.value })}
          />
          {creatingInApi && (
            <>
              <TextField
                label="員工編號 *"
                value={draft.employeeNo}
                error={errors.employeeNo}
                disabled={saving}
                onChange={(event) => update({ employeeNo: event.target.value })}
              />
              <TextField
                label="初始密碼 *"
                type="password"
                autoComplete="new-password"
                value={password}
                error={errors.password}
                hint="對方第一次登入時必須改密碼；切換頁籤或重新整理後需要重新輸入"
                disabled={saving}
                onChange={(event) => {
                  if (saving) return
                  setPassword(event.target.value)
                  clearTabSaveErrors(currentUserId, tabId, ['password'])
                }}
              />
            </>
          )}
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
