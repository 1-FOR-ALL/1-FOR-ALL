import { mockUsers } from '../../mocks/users.ts'
import { departmentLabels, type User } from '../../types.ts'
import { isArchived } from './access.ts'
import { readStorage, storageAvailable, writeStorage } from './safeStorage.ts'
import { createSeedProjects } from './seed.ts'
import {
  addMembers,
  archiveProject,
  createProject,
  deleteProject,
  isDate,
  removeMember,
  restoreProject,
  updateProject,
  type ProjectChange,
} from './store.ts'
import type { Project, ProjectFormValues, ProjectMember, ProjectSnapshot } from './types.ts'

export const PROJECTS_STORAGE_KEY = 'eip.projects.v1'
export const SAVE_FAILED = '儲存失敗：瀏覽器儲存空間不足，變更未儲存。'

/** store 用到的儲存介面，方便測試替換 */
export interface ProjectStorage {
  /** 這個分頁能不能使用儲存；false 代表被瀏覽器封鎖 */
  available(): boolean
  /** 讀不到（沒有資料或被封鎖）時回傳 null，不丟錯 */
  read(): string | null
  /** 寫入成功回傳 true，不丟錯 */
  write(value: string): boolean
}

export const browserProjectStorage: ProjectStorage = {
  available: () => storageAvailable('localStorage'),
  read: () => readStorage('localStorage', PROJECTS_STORAGE_KEY),
  write: (value) => writeStorage('localStorage', PROJECTS_STORAGE_KEY, value),
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isText = (value: unknown): value is string => typeof value === 'string'
const isUserId = (value: unknown) => typeof value === 'number' && mockUsers.some((user) => user.id === value)

function isMember(value: unknown): value is ProjectMember {
  return isObject(value) && isUserId(value.userId) && (value.role === 'owner' || value.role === 'member')
}

function isProject(value: unknown): value is Project {
  if (
    !isObject(value) ||
    !isText(value.id) ||
    !value.id ||
    !isText(value.name) ||
    !isText(value.department) ||
    !Object.hasOwn(departmentLabels, value.department) ||
    !isText(value.description) ||
    !isText(value.startDate) ||
    !isDate(value.startDate) ||
    !isText(value.endDate) ||
    !isDate(value.endDate) ||
    value.endDate < value.startDate ||
    !Array.isArray(value.members) ||
    !value.members.every(isMember) ||
    !isUserId(value.createdBy) ||
    !isText(value.createdAt) ||
    !isText(value.updatedAt)
  )
    return false
  const members = value.members as ProjectMember[]
  if (members.filter((member) => member.role === 'owner').length !== 1) return false
  if (new Set(members.map((member) => member.userId)).size !== members.length) return false
  return value.archivedAt === null ? value.archivedBy === null : isText(value.archivedAt) && isUserId(value.archivedBy)
}

/** 解析存檔；沒有資料、不是 JSON、版本或格式不符時回傳 null */
export function parseSnapshot(raw: string | null): Project[] | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isObject(value) || value.version !== 1 || !Array.isArray(value.projects) || !value.projects.every(isProject)) return null
    const projects = value.projects as Project[]
    return new Set(projects.map((project) => project.id)).size === projects.length ? projects : null
  } catch {
    return null
  }
}

interface StoreOptions {
  seed?: () => Project[]
  /** 現在的時間，ISO 8601 */
  now?: () => string
  newId?: () => string
}

/**
 * 專案 store：記憶體裡的清單加上 localStorage 存檔。
 * synced 記住「記憶體清單是根據哪一份存檔原文」，每次修改用它判斷其他分頁有沒有寫過：
 * 有寫過就以最新存檔為基準，只套用這一次的變更；沒有就以記憶體清單為基準。
 * 這樣舊分頁不會把整份舊清單蓋回去，寫入失敗的變更也不會留在記憶體裡被下一次操作帶出去。
 */
export function createProjectStore(storage: ProjectStorage, options: StoreOptions = {}) {
  const seed = options.seed ?? createSeedProjects
  const now = options.now ?? (() => new Date().toISOString())
  const newId = options.newId ?? (() => `project-${crypto.randomUUID()}`)
  const listeners = new Set<() => void>()
  let projects: Project[] = []
  let active: Project[] = []
  let synced: string | null = null

  function set(next: Project[]) {
    projects = next
    active = next.filter((project) => !isArchived(project))
  }

  function publish() {
    listeners.forEach((listener) => listener())
  }

  /** 從存檔載入；讀不到或格式不符時用種子資料，而且不覆寫原本存的值 */
  function load() {
    const raw = storage.read()
    synced = raw
    set(parseSnapshot(raw) ?? seed())
  }

  function apply(change: (base: readonly Project[]) => ProjectChange): ProjectChange {
    const raw = storage.read()
    // 存檔和上次同步的不同，代表其他分頁寫過；解析不出來時仍以記憶體清單為基準
    const base = raw === synced ? projects : (parseSnapshot(raw) ?? projects)
    const result = change(base)
    if (!result.ok) return result
    if (!storage.available()) {
      // 被封鎖：沒有任何存檔可寫，只存在這個分頁的記憶體
      set(result.projects)
      publish()
      return result
    }
    const text = JSON.stringify({ version: 1, projects: result.projects } satisfies ProjectSnapshot)
    if (!storage.write(text)) return { ok: false, error: SAVE_FAILED }
    synced = text
    set(result.projects)
    publish()
    return result
  }

  load()

  return {
    /** 全部專案，包含已封存；只給本模組用 */
    getAll: (): readonly Project[] => projects,
    /** 未封存的專案；給唯讀介面用 */
    getActive: (): readonly Project[] => active,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** 其他分頁寫入後重新讀取；存檔解析不出來時保留記憶體清單 */
    reload() {
      const raw = storage.read()
      if (raw === synced) return
      synced = raw
      const stored = parseSnapshot(raw)
      if (!stored) return
      set(stored)
      publish()
    },
    create: (actor: User, values: ProjectFormValues, memberIds: readonly number[]) =>
      apply((base) => createProject(base, actor, { id: newId(), values, memberIds, now: now() })),
    /** changes 只放這次改的欄位；會合併到最新存檔裡的專案，再驗證 */
    update: (actor: User, id: string, changes: Partial<ProjectFormValues>) =>
      apply((base) => updateProject(base, actor, id, changes, now())),
    archive: (actor: User, id: string) => apply((base) => archiveProject(base, actor, id, now())),
    restore: (actor: User, id: string) => apply((base) => restoreProject(base, actor, id)),
    remove: (actor: User, id: string) => apply((base) => deleteProject(base, actor, id)),
    addMembers: (actor: User, id: string, userIds: readonly number[]) => apply((base) => addMembers(base, actor, id, userIds, now())),
    removeMember: (actor: User, id: string, userId: number) => apply((base) => removeMember(base, actor, id, userId, now())),
  }
}

export type ProjectStore = ReturnType<typeof createProjectStore>

let singleton: ProjectStore | undefined

/** 全站共用的 store；第一次呼叫時建立，並開始監聽其他分頁的寫入 */
export function getProjectStore(): ProjectStore {
  if (!singleton) {
    const store = createProjectStore(browserProjectStorage)
    singleton = store
    if (typeof window !== 'undefined') {
      // storage 事件只發給其他分頁；key 為 null 代表整個 storage 被清空
      window.addEventListener('storage', (event) => {
        if (event.key === PROJECTS_STORAGE_KEY || event.key === null) store.reload()
      })
    }
  }
  return singleton
}

/** 測試用：換掉全站共用的 store（傳 undefined 會在下次呼叫 getProjectStore 時重新建立） */
export function setProjectStore(store: ProjectStore | undefined) {
  singleton = store
}
