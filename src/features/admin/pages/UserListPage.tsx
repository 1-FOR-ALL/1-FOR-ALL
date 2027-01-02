import { KeyRound, Pencil, SearchX, UserCheck, UserPlus, UserX, type LucideIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Pagination } from '../../../components/ui/Pagination'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { StatusTag } from '../../../components/ui/StatusTag'
import { TextField } from '../../../components/ui/TextField'
import { departmentLabels, roleLabels, type Department, type Role } from '../../../types'
import { useAdmin } from '../adminContext'
import { ApiResetPasswordDialog, DisableDialog, ResetPasswordDialog } from '../components/UserActionDialogs'
import { filterUsers, paginate, type DepartmentFilter, type RoleFilter } from '../data/filter'
import { canDisable, canManageUser, hasLoginAccount } from '../data/rules'
import type { AdminUser, AdminUserStatus } from '../data/types'
import { LIST_PATH, tabPath } from '../tabs/openTabs'

/** 帳號資訊的變更密碼頁（後端模式下自己的密碼在這裡改） */
const ACCOUNT_PASSWORD_PATH = '/account/security/password'

const statusTabs: { value: AdminUserStatus; label: string }[] = [
  { value: 'active', label: '啟用中' },
  { value: 'disabled', label: '已停用' },
]

const roleOptions: SelectOption<RoleFilter>[] = [
  { value: 'all', label: '全部角色' },
  ...(Object.entries(roleLabels) as [Role, string][]).map(([value, label]) => ({ value, label })),
]

const departmentOptions: SelectOption<DepartmentFilter>[] = [
  { value: 'all', label: '全部部門' },
  ...(Object.entries(departmentLabels) as [Department, string][]).map(([value, label]) => ({ value, label })),
]

function RowAction({
  icon: Icon,
  label,
  name,
  disabled = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  name: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={`${label}「${name}」`}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 items-center gap-1 rounded px-1 text-[13px] leading-5 font-bold text-ink-2 outline-offset-2 hover:bg-teal-50 hover:text-ink focus-visible:outline focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-2"
    >
      <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
      {label}
    </button>
  )
}

/** 人員列表 /admin/users：啟用狀態頁籤（網址 ?status=disabled）、角色與部門篩選、搜尋、每頁 10 筆的表格 */
export function UserListPage() {
  const { users, currentUserId, currentUserRole, apiMode, list, setList, setUserStatus, statusPending, resetPassword, showToast } =
    useAdmin()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const status: AdminUserStatus = searchParams.get('status') === 'disabled' ? 'disabled' : 'active'
  const [draft, setDraft] = useState(list.query)
  const [disabling, setDisabling] = useState<AdminUser | null>(null)
  const [resetting, setResetting] = useState<AdminUser | null>(null)

  const filtered = filterUsers(users, { status, role: list.role, department: list.department, query: list.query })
  const { rows, page, pageCount } = paginate(filtered, list.page)
  const query = list.query.trim()

  const applySearch = (text: string) => {
    setDraft(text)
    setList({ query: text, page: 1 })
  }
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    applySearch(draft)
  }

  // 以儲存裡的最新資料檢查主管規則與權限（其他分頁可能剛改過）；寫入成功後才顯示已啟用。
  // 同一位人員的啟用或停用還沒完成時（statusPending，記在版面層）按鈕暫停，setUserStatus 也會回傳原因、不送出
  const enable = async (user: AdminUser) => {
    const result = await setUserStatus(user.id, user.uid, 'active')
    if (!result.ok) {
      showToast(result.reason, 'blocked')
      return
    }
    showToast(`已啟用「${user.name}」`)
  }

  // 送出中的判斷與防重送都看版面層的 statusPending（依人員分開）：停用 A 等回應時關掉視窗，仍可打開並送出 B 的停用。
  // 回應到達時只關閉同一位人員的視窗（用函式更新取得當下開著的是誰），不關掉期間打開的其他人員視窗
  const confirmDisable = async (user: AdminUser) => {
    const result = await setUserStatus(user.id, user.uid, 'disabled')
    setDisabling((current) => (current?.uid === user.uid ? null : current))
    if (!result.ok) {
      showToast(result.reason, 'blocked')
      return
    }
    showToast(`已停用「${user.name}」`)
  }

  const emptyTitle = query
    ? `查無符合「${query}」的人員`
    : list.role !== 'all' || list.department !== 'all'
      ? '沒有符合篩選條件的人員'
      : status === 'disabled'
        ? '目前沒有已停用的人員'
        : '目前沒有人員'

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-9 font-black text-ink">人員帳號</h1>
          {!apiMode && <p className="text-[13px] leading-5 text-ink-2">示範資料：這裡的修改只在後臺生效</p>}
        </div>
        <Button onClick={() => navigate(tabPath('new'))}>
          <UserPlus className="size-4" strokeWidth={1.5} aria-hidden="true" />
          新增人員
        </Button>
      </div>

      <ContentTabs
        label="帳號狀態"
        tabs={statusTabs}
        value={status}
        onChange={(value) => {
          setList({ page: 1 })
          navigate(value === 'disabled' ? `${LIST_PATH}?status=disabled` : LIST_PATH)
        }}
      />

      {/* 內容區變窄時角色、部門與搜尋列各自換列；搜尋框最寬 320，放不下時縮小 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex max-w-full flex-wrap items-center gap-3">
          <Select
            aria-label="角色"
            className="w-50 max-w-full"
            value={list.role}
            options={roleOptions}
            onChange={(role) => setList({ role, page: 1 })}
          />
          <Select
            aria-label="部門"
            className="w-50 max-w-full"
            value={list.department}
            options={departmentOptions}
            onChange={(department) => setList({ department, page: 1 })}
          />
        </div>
        <form className="flex max-w-full items-center gap-3" role="search" onSubmit={onSubmit}>
          <TextField
            className="w-80 min-w-0 shrink"
            placeholder="搜尋姓名、Email 或職稱"
            aria-label="搜尋人員"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="secondary">
            搜尋
          </Button>
        </form>
      </div>

      {filtered.length === 0 ? (
        query ? (
          // 標題含使用者輸入的關鍵字，長串無空格文字（例如 Email）也要能斷行（斷行設定由外層繼承）
          <div className="wrap-anywhere">
            <EmptyState
              icon={SearchX}
              title={emptyTitle}
              description="請試試其他關鍵字，或調整篩選條件。"
              action={
                <Button variant="secondary" onClick={() => applySearch('')}>
                  清除搜尋
                </Button>
              }
            />
          </div>
        ) : (
          <EmptyState title={emptyTitle} />
        )
      ) : (
        <>
          <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="人員清單">
            <table className="w-full min-w-[960px] table-fixed border-collapse text-left text-sm text-ink">
              <colgroup>
                <col className="w-[18%]" />
                <col className="w-[9%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
                <col className="w-[24%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead className="h-10 bg-paper-soft text-xs font-semibold text-ink-2">
                <tr>
                  <th scope="col" className="px-4">
                    姓名
                  </th>
                  <th scope="col" className="px-2">
                    角色
                  </th>
                  <th scope="col" className="px-2">
                    部門
                  </th>
                  <th scope="col" className="px-2">
                    職稱
                  </th>
                  <th scope="col" className="px-2">
                    Email
                  </th>
                  <th scope="col" className="px-2">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((user) => (
                  <tr key={user.id} className="h-12 border-b border-line">
                    <td className="px-4 font-semibold">
                      <span className="flex items-center gap-2">
                        <span className="truncate">
                          {user.name}
                          {user.id === currentUserId && '（你）'}
                        </span>
                        {user.status === 'disabled' && <StatusTag type="暫停取消">已停用</StatusTag>}
                      </span>
                    </td>
                    <td className="px-2">{roleLabels[user.role]}</td>
                    <td className="px-2">{user.department ? departmentLabels[user.department] : '—'}</td>
                    <td className="truncate px-2">{user.jobTitle || '—'}</td>
                    <td className="truncate px-2">{user.email}</td>
                    <td className="px-2">
                      {canManageUser(currentUserRole, user) ? (
                        <div className="flex items-center gap-2">
                          <RowAction icon={Pencil} label="編輯" name={user.name} onClick={() => navigate(tabPath(`edit:${user.id}`))} />
                          {!hasLoginAccount(user, apiMode) ? (
                            <span className="text-[13px] leading-5 text-ink-2">尚未建立登入帳號</span>
                          ) : user.status === 'active' ? (
                            <>
                              {apiMode && user.id === currentUserId ? (
                                // 後端不接受替自己重設密碼（要走 PUT /api/auth/password），改到帳號資訊變更密碼
                                <RowAction
                                  icon={KeyRound}
                                  label="變更密碼"
                                  name={user.name}
                                  onClick={() => navigate(ACCOUNT_PASSWORD_PATH)}
                                />
                              ) : (
                                <RowAction icon={KeyRound} label="重設密碼" name={user.name} onClick={() => setResetting(user)} />
                              )}
                              {canDisable(user, currentUserId) && (
                                <RowAction
                                  icon={UserX}
                                  label="停用"
                                  name={user.name}
                                  disabled={statusPending.has(user.uid)}
                                  onClick={() => setDisabling(user)}
                                />
                              )}
                            </>
                          ) : (
                            <RowAction
                              icon={UserCheck}
                              label="啟用"
                              name={user.name}
                              disabled={statusPending.has(user.uid)}
                              onClick={() => void enable(user)}
                            />
                          )}
                        </div>
                      ) : (
                        <span className="text-[13px] leading-5 text-ink-2">僅限管理員操作</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] leading-5 text-ink-2">
              共 <span className="font-mono font-medium">{filtered.length}</span> 人
            </p>
            <Pagination page={page} pageCount={pageCount} onChange={(next) => setList({ page: next })} />
          </div>
        </>
      )}

      {disabling && (
        <DisableDialog
          user={disabling}
          gone={!users.some((user) => user.uid === disabling.uid)}
          saving={statusPending.has(disabling.uid)}
          apiMode={apiMode}
          onCancel={() => setDisabling(null)}
          onConfirm={() => void confirmDisable(disabling)}
        />
      )}
      {resetting &&
        (resetPassword ? (
          <ApiResetPasswordDialog
            user={resetting}
            onReset={(password) => resetPassword({ id: resetting.id, uid: resetting.uid }, password)}
            onDone={() => {
              setResetting(null)
              showToast(`已重設「${resetting.name}」的密碼`)
            }}
            onClose={() => setResetting(null)}
          />
        ) : (
          <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />
        ))}
    </section>
  )
}
