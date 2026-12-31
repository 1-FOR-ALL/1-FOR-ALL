import { isRemoteMode } from './mode'
import type { User } from '../../types'
import { canSeeHistory, isArchived } from './access'
import { loadPeople, userName } from './people'
import { getProjectStore } from './projectStore'
import * as remote from './remote'
import { NO_MEMBERS_SELECTED, NOT_FOUND, validateProjectForm, type ProjectChange } from './store'
import {
  areProjectsDenied,
  beginProjectWrite,
  catchUpProjects,
  endProjectWrite,
  invalidateProjectLoads,
  isProjectWriteStale,
  projectDenials,
  projectsSession,
  reloadProjects,
  setUnconfirmedCreate,
} from './sync'

import type { Project, ProjectFormValues } from './types'

/**
 * 專案的寫入：新增、修改設定、封存、復原、永久刪除、邀請與移除成員。頁面只呼叫這裡，不直接寫 store。
 * 示範模式：停一下（讓「儲存中…」看得到）後寫進瀏覽器裡的 store，規則在 store.ts。
 * 後端模式：先跑前端的欄位檢查，再送到後端；成功後把結果放進 store 並重新讀取清單。後端的結果為準。
 * 傳入的 signal 被取消時回傳 cancelled，呼叫端不顯示任何結果。
 */

export interface ActionOptions {
  signal?: AbortSignal
}

/** 取消的請求可能已經送到後端：除了立即重新讀取，隔這麼久再讀一次，等後端把它做完 */
export const RECHECK_MS = 3_000
/** 示範模式送出時的停頓 */
export const SUBMIT_DELAY_MS = 400
const CANCELLED: ProjectChange = { ok: false, error: '', cancelled: true }

function pause(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, SUBMIT_DELAY_MS)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/** 示範模式：wait 為 true 的操作先停一下，再執行同步的寫入 */
async function local(write: () => ProjectChange, wait: boolean, signal?: AbortSignal): Promise<ProjectChange> {
  if (wait) await pause(signal)
  return signal?.aborted ? CANCELLED : write()
}

function invalid(values: ProjectFormValues): ProjectChange | null {
  const fields = validateProjectForm(values)
  return Object.keys(fields).length > 0 ? { ok: false, error: Object.values(fields)[0] ?? '', fields } : null
}

const success = (project: Project): ProjectChange => ({ ok: true, project, projects: [...getProjectStore().getAll()] })

/** 後端模式的失敗結果轉成頁面用的 ProjectChange；需要時重新讀取清單 */
function failure(result: remote.RemoteFailure): ProjectChange {
  // 被取消的請求後端可能已經做完，或正要做完：立即重新讀取一次，隔一下再讀一次，讓畫面跟上
  if (result.cancelled) {
    void reloadProjects()
    const session = projectsSession()
    setTimeout(() => {
      if (session === projectsSession()) void reloadProjects()
    }, RECHECK_MS)
    return CANCELLED
  }
  if (result.reload) void reloadProjects()
  // 沒有要重新讀取：先前若有清單因為寫入還沒回來而沒套用，這裡補讀
  else catchUpProjects()
  const names = result.invalidMemberIds?.map(userName).join('、')
  // 後端說有人不存在或已停用：通訊錄過期了，重讀一次，這些人不再出現在人選裡
  if (result.invalidMemberIds) void loadPeople()
  return {
    ok: false,
    error: names ? `${result.error}：${names}` : result.error,
    ...(result.fields ? { fields: result.fields } : {}),
    ...(result.uncertain ? { uncertain: true as const } : {}),
  }
}

/**
 * 後端模式的一次寫入。送出前後都讓進行中的讀取作廢：較早發出的讀取帶著寫入前的清單，不能蓋掉這次的結果；
 * 等待期間讀到的清單也不套用（見 sync.ts），專案頁在結果回來前維持原本的畫面。
 * resolve 把成功的回應變成這次異動的專案，commit 把它放進（或移出）store；之後再重新讀取一次清單。
 * 下列情況只回報成功、不動 store，由接著的重新讀取帶回後端最後的樣子：
 * - 同一個專案（id；新增時沒有）有比較晚送出的寫入已經先回來：這一筆比較舊，不蓋掉它，也不把已經刪掉的專案放回來。
 * - 等待期間後端說未封存的清單沒有權限、專案已經清掉：不把專案放回去。看的是 sync.ts 記的權限限制，不是讀取狀態：
 *   另一筆寫入成功後觸發的重新讀取會把狀態改成讀取中，這時限制還在。
 * 只有已封存的清單沒有權限（現在還是，或等待期間收回過）時，未封存專案的結果照常放進 store；
 * 結果是已封存的專案（封存成功）就直接從 store 移除——工作台不再列出它，已封存的資料等那份清單重新讀到再載入。
 * 等待期間登入者換了人：這是前一位的寫入，當成已取消。
 */
let sequence = 0
const applied = new Map<string, number>()

async function send<T>(
  id: string | null,
  request: () => Promise<remote.RemoteResult<T>>,
  resolve: (value: T) => Project,
  commit: (project: Project) => void,
): Promise<ProjectChange> {
  const order = ++sequence
  invalidateProjectLoads()
  const startedIn = beginProjectWrite()
  const deniedBefore = { projects: projectDenials('projects'), archived: projectDenials('archived') }
  let result: remote.RemoteResult<T>
  try {
    result = await request()
  } finally {
    endProjectWrite(startedIn)
  }
  if (isProjectWriteStale(startedIn)) return CANCELLED
  if (!result.ok) return failure(result)
  invalidateProjectLoads()
  const store = getProjectStore()
  const older = id !== null && (applied.get(id) ?? 0) > order
  const project = (older ? find(id) : undefined) ?? resolve(result.value)
  const revoked = areProjectsDenied('projects') || projectDenials('projects') !== deniedBefore.projects
  const archivedRevoked = areProjectsDenied('archived') || projectDenials('archived') !== deniedBefore.archived
  if (!older && !revoked) {
    // 已封存的清單沒有權限讀時，封存後的專案不留在 store（連舊的未封存版本也移除，工作台才不會還列著它）
    if (isArchived(project) && archivedRevoked) store.drop(project.id)
    else commit(project)
    if (id !== null) applied.set(id, order)
  }
  void reloadProjects()
  return success(project)
}

function put(project: Project) {
  getProjectStore().put(project)
}
const same = (project: Project) => project

const find = (id: string) =>
  getProjectStore()
    .getAll()
    .find((project) => project.id === id)

export function projectActions() {
  const store = getProjectStore()
  const api = isRemoteMode()

  return {
    create(actor: User, values: ProjectFormValues, memberIds: readonly number[], { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.create(actor, values, memberIds), true, signal)
      const rejected = invalid(values)
      if (rejected) return Promise.resolve(rejected)
      const ids = memberIds.filter((id) => id !== actor.id)
      const session = projectsSession()
      return send(
        null,
        async () => {
          const result = await remote.createProject(values, ids, { signal })
          // 送出之後才取消：後端可能照樣建好了，專案工作台提醒使用者先確認
          if (!result.ok && result.cancelled && result.sent && session === projectsSession()) setUnconfirmedCreate(true)
          return result
        },
        same,
        put,
      )
    },

    /** changes 只放這次改過的欄位 */
    update(actor: User, id: string, changes: Partial<ProjectFormValues>, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.update(actor, id, changes), true, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      const rejected = invalid({
        name: changes.name ?? current.name,
        department: changes.department ?? current.department,
        description: changes.description ?? current.description,
        startDate: changes.startDate ?? current.startDate,
        endDate: changes.endDate ?? current.endDate,
      })
      if (rejected) return Promise.resolve(rejected)
      return send(id, () => remote.updateProject(id, changes, { signal }), same, put)
    },

    archive(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.archive(actor, id), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.archiveProject(id, { signal }),
        // 後端不回傳封存後的專案：管理員先看到自己標成封存的版本，其他人已經看不到這個專案
        (): Project => ({ ...current, archivedAt: new Date().toISOString(), archivedBy: actor.id, archivedByName: actor.name }),
        (archived) => (canSeeHistory(actor) ? store.put(archived) : store.drop(id)),
      )
    },

    restore(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.restore(actor, id), false, signal)
      return send(id, () => remote.restoreProject(id, { signal }), same, put)
    },

    /** 永久刪除；回傳的 project 是被刪掉的那一個 */
    remove(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.remove(actor, id), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.deleteProject(id, { signal }),
        () => current,
        () => store.drop(id),
      )
    },

    addMembers(actor: User, id: string, userIds: readonly number[], { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.addMembers(actor, id, userIds), true, signal)
      if (userIds.length === 0) return Promise.resolve({ ok: false, error: NO_MEMBERS_SELECTED })
      return send(id, () => remote.addMembers(id, userIds, { signal }), same, put)
    },

    removeMember(actor: User, id: string, userId: number, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.removeMember(actor, id, userId), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.removeMember(id, userId, { signal }),
        // 後端說這個人本來就不是成員時也一樣：先從畫面拿掉，接著的重新讀取會帶回後端的名單
        () => ({ ...(find(id) ?? current), members: (find(id) ?? current).members.filter((member) => member.userId !== userId) }),
        put,
      )
    },
  }
}
