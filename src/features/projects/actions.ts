import { isRemoteMode } from './mode'
import type { User } from '../../types'
import { canSeeHistory } from './access'
import { loadPeople, userName } from './people'
import { getProjectStore } from './projectStore'
import * as remote from './remote'
import { NO_MEMBERS_SELECTED, NOT_FOUND, validateProjectForm, type ProjectChange } from './store'
import {
  beginProjectWrite,
  catchUpProjects,
  endProjectWrite,
  invalidateProjectLoads,
  isProjectWriteStale,
  projectsSession,
  reloadProjects,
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
 * apply 把成功的結果放進 store 並回傳這次異動的專案；之後再重新讀取一次清單。
 * 等待期間登入者換了人：這是前一位的寫入，結果不放進現在的清單，當成已取消。
 * id 是被改的專案（新增時沒有）：同一個專案有比較晚送出的寫入已經先回來時，這一筆的結果比較舊，
 * 不拿來蓋掉 store 裡的；接著的重新讀取會帶回後端最後的樣子。
 */
let sequence = 0
const applied = new Map<string, number>()

async function send<T>(
  id: string | null,
  request: () => Promise<remote.RemoteResult<T>>,
  apply: (value: T) => Project,
): Promise<ProjectChange> {
  const order = ++sequence
  invalidateProjectLoads()
  const startedIn = beginProjectWrite()
  let result: remote.RemoteResult<T>
  try {
    result = await request()
  } finally {
    endProjectWrite(startedIn)
  }
  if (isProjectWriteStale(startedIn)) return CANCELLED
  if (!result.ok) return failure(result)
  invalidateProjectLoads()
  const newer = id !== null && (applied.get(id) ?? 0) > order ? find(id) : undefined
  const project = newer ?? apply(result.value)
  if (id !== null && !newer) applied.set(id, order)
  void reloadProjects()
  return success(project)
}

function put(project: Project): Project {
  getProjectStore().put(project)
  return project
}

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
      return send(null, () => remote.createProject(values, ids, { signal }), put)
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
      return send(id, () => remote.updateProject(id, changes, { signal }), put)
    },

    archive(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.archive(actor, id), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.archiveProject(id, { signal }),
        () => {
          // 後端不回傳封存後的專案：管理員先看到自己標成封存的版本，其他人已經看不到這個專案
          const archived: Project = { ...current, archivedAt: new Date().toISOString(), archivedBy: actor.id, archivedByName: actor.name }
          if (canSeeHistory(actor)) store.put(archived)
          else store.drop(id)
          return archived
        },
      )
    },

    restore(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.restore(actor, id), false, signal)
      return send(id, () => remote.restoreProject(id, { signal }), put)
    },

    /** 永久刪除；回傳的 project 是被刪掉的那一個 */
    remove(actor: User, id: string, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.remove(actor, id), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.deleteProject(id, { signal }),
        () => {
          store.drop(id)
          return current
        },
      )
    },

    addMembers(actor: User, id: string, userIds: readonly number[], { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.addMembers(actor, id, userIds), true, signal)
      if (userIds.length === 0) return Promise.resolve({ ok: false, error: NO_MEMBERS_SELECTED })
      return send(id, () => remote.addMembers(id, userIds, { signal }), put)
    },

    removeMember(actor: User, id: string, userId: number, { signal }: ActionOptions = {}): Promise<ProjectChange> {
      if (!api) return local(() => store.removeMember(actor, id, userId), false, signal)
      const current = find(id)
      if (!current) return Promise.resolve({ ok: false, error: NOT_FOUND })
      return send(
        id,
        () => remote.removeMember(id, userId, { signal }),
        // 後端說這個人本來就不是成員時也一樣：先從畫面拿掉，接著的重新讀取會帶回後端的名單
        () => put({ ...(find(id) ?? current), members: (find(id) ?? current).members.filter((member) => member.userId !== userId) }),
      )
    },
  }
}
