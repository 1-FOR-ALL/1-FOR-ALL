import { useCurrentUser } from '../auth/currentUserContext'
import { setDevLoadFailure, useDevLoadFailure } from '../dev/devLoadFailure'
import { mockUsers } from '../mocks/users'
import { departmentLabels, roleLabels } from '../types'

/** 開發用角色切換器與「模擬載入失敗」開關：只在 import.meta.env.DEV 時由 AppLayout 渲染 */
export function DevRoleSwitcher() {
  const { currentUser, setCurrentUserId } = useCurrentUser()
  const loadFailure = useDevLoadFailure()

  return (
    <div className="fixed right-4 bottom-4 z-50 flex items-center gap-4 rounded-lg border border-line bg-white px-3 py-2 text-[13px] text-ink-2 shadow-md">
      <label className="flex items-center gap-2">
        開發用角色切換
        <select
          className="rounded border border-line px-2 py-1 text-ink"
          value={currentUser.id}
          onChange={(event) => setCurrentUserId(Number(event.target.value))}
        >
          {mockUsers.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}｜{roleLabels[user.role]}
              {user.department ? `｜${departmentLabels[user.department]}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={loadFailure}
          onChange={(event) => setDevLoadFailure(event.target.checked)}
        />
        模擬載入失敗
      </label>
    </div>
  )
}
