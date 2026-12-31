import { ApiError } from '../../../lib/api/client'

/*
 * 測試用的假後端：取代 src/auth/authApi 的 authorizedRequest。
 * 用 on(method, path, reply) 登記回應；reply 可以回傳資料、丟出 ApiError，或回傳還沒完成的 Promise（模擬還沒回應）。
 * 後登記的優先。沒有登記的路徑一律回 404。每一次呼叫都記在 calls。
 */

export interface Call {
  method: string
  path: string
  body: unknown
  signal?: AbortSignal
}

type Reply = (call: Call) => unknown

export function createBackend() {
  const calls: Call[] = []
  const routes: { method: string; path: string | RegExp; reply: Reply }[] = []

  return {
    calls,
    on(method: string, path: string | RegExp, reply: Reply) {
      routes.unshift({ method, path, reply })
    },
    /** 符合的呼叫（path 不給就只看 method） */
    sent(method: string, path?: string | RegExp): Call[] {
      return calls.filter(
        (call) => call.method === method && (path === undefined || (typeof path === 'string' ? call.path === path : path.test(call.path))),
      )
    },
    handle(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<unknown> {
      const call: Call = { method: options.method ?? 'GET', path, body: options.body, signal: options.signal }
      calls.push(call)
      const route = routes.find(
        (item) => item.method === call.method && (typeof item.path === 'string' ? item.path === path : item.path.test(path)),
      )
      const reply = new Promise((resolve) => resolve(route ? route.reply(call) : Promise.reject(new ApiError(404, 'Not found'))))
      if (!call.signal) return reply
      // 請求被取消時，和真的 fetch 一樣以 AbortError 結束
      return Promise.race([
        reply,
        new Promise((_, reject) => {
          const abort = () => reject(new DOMException('Aborted', 'AbortError'))
          if (call.signal!.aborted) abort()
          else call.signal!.addEventListener('abort', abort)
        }),
      ])
    },
  }
}

export type Backend = ReturnType<typeof createBackend>

/** 還沒完成的回應：測試自己決定什麼時候 resolve 或 reject */
export function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

type RawMember = [id: number, name: string, department: string | null, role: 'owner' | 'member']

const DEPARTMENT_IDS: Record<string, string> = { hr: '1', finance: '2', sales: '3', marketing: '4', it: '5' }

/** 後端格式的一筆專案（預設：業務部、陳志豪擁有、王小明是成員、看的人可以管理） */
export function rawProject(id: string, name: string, overrides: Record<string, unknown> & { people?: RawMember[] } = {}) {
  const { people = DEFAULT_PEOPLE, ...rest } = overrides
  const department = (rest.department as string | undefined) ?? 'sales'
  return {
    id,
    name,
    description: '',
    department_id: DEPARTMENT_IDS[department] ?? '9',
    department,
    start_date: '2026-12-01',
    end_date: '2027-01-31',
    created_by: String(people[0]?.[0] ?? 8),
    created_by_name: people[0]?.[1] ?? '陳志豪',
    created_at: '2026-12-01T01:00:00.000Z',
    updated_at: '2026-12-02T01:00:00.000Z',
    archived_at: null,
    archived_by: null,
    archived_by_name: null,
    members: people.map(([employeeId, memberName, memberDepartment, role]) => ({
      employee_id: String(employeeId),
      name: memberName,
      department: memberDepartment,
      role,
    })),
    my_role: 'owner',
    can_manage: true,
    ...rest,
  }
}

const DEFAULT_PEOPLE: RawMember[] = [
  [8, '陳志豪', 'sales', 'owner'],
  [9, '王小明', 'sales', 'member'],
]

/** 已封存的專案（由管理員張雅婷封存） */
export function rawArchived(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return rawProject(id, name, { archived_at: '2026-12-10T01:00:00.000Z', archived_by: '1', archived_by_name: '張雅婷', ...overrides })
}

export const RAW_DEPARTMENTS = Object.entries(DEPARTMENT_IDS).map(([name, id]) => ({ id, name }))

/** 後端格式的通訊錄 */
export const RAW_DIRECTORY = [
  {
    id: '1',
    employee_no: 'A001',
    name: '張雅婷',
    email: 'a@example.com',
    avatar_url: null,
    job_grade: 'admin',
    department_id: null,
    department: null,
  },
  {
    id: '8',
    employee_no: 'S001',
    name: '陳志豪',
    email: 'b@example.com',
    avatar_url: null,
    job_grade: 'manager',
    department_id: '3',
    department: 'sales',
  },
  {
    id: '9',
    employee_no: 'S002',
    name: '王小明',
    email: 'c@example.com',
    avatar_url: null,
    job_grade: 'staff',
    department_id: '3',
    department: 'sales',
  },
  {
    id: '10',
    employee_no: 'S003',
    name: '林冠宇',
    email: 'd@example.com',
    avatar_url: null,
    job_grade: 'staff',
    department_id: '3',
    department: 'sales',
  },
]

/** 登記最常用的三支讀取：專案清單、已封存清單、通訊錄與部門對照 */
export function serve(backend: Backend, active: unknown[], archived: unknown[] = []) {
  backend.on('GET', '/api/projects', () => active)
  backend.on('GET', '/api/projects/archived', () => archived)
  backend.on('GET', '/api/directory', () => RAW_DIRECTORY)
  backend.on('GET', '/api/departments', () => RAW_DEPARTMENTS)
}
