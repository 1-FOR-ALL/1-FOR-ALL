import { mockUsers } from '../../mocks/users.ts'
import { DEMO_MONTH, isDate, isLeaveType, isLocalDateTime, isTime, LEAVE_SCHEDULE_VERSION, type AttendanceSnapshot } from './model.ts'
import { isProof } from './proof.ts'

function demoSnapshot(): AttendanceSnapshot {
  const times = [
    ['20', '09:02', '18:12'],
    ['19', null, '18:10'],
    ['18', '09:00', null],
    ['17', '08:57', '18:07'],
    ['16', '08:58', '18:05'],
    ['13', '08:59', '18:02'],
    ['12', '09:00', '18:00'],
    ['11', '08:56', '18:06'],
  ] as const
  const reviewersAndManagers = mockUsers.filter((user) => user.role === 'manager' || user.role === 'admin')
  return {
    version: 1,
    records: [
      ...times.map(([day, clockIn, clockOut]) => ({ employeeId: 9, date: `${DEMO_MONTH}-${day}`, clockIn, clockOut })),
      ...reviewersAndManagers.flatMap(({ id }) => [
        { employeeId: id, date: `${DEMO_MONTH}-19`, clockIn: null, clockOut: '18:10' },
        { employeeId: id, date: `${DEMO_MONTH}-18`, clockIn: '09:00', clockOut: null },
      ]),
    ],
    requests: [
      {
        id: 'demo-leave-2026-11-25',
        employeeId: 9,
        submittedAt: '2026-11-20T02:00:00.000Z',
        application: {
          type: 'leave',
          leaveType: '事假',
          workHoursOnly: true,
          start: '2026-11-25T09:00',
          end: '2026-11-25T18:00',
          reason: '個人事務',
          proof: null,
        },
        decision: null,
      },
    ],
  }
}

export type AttendanceSource =
  | 'records'
  | 'leaveTypes'
  | 'holidays'
  | 'personalLeaves'
  | 'personalCorrections'
  | 'pendingLeaves'
  | 'pendingCorrections'
  | 'processedLeaves'
  | 'processedCorrections'

export type AttendanceIssues = Partial<Record<AttendanceSource, 'loading' | 'denied' | 'error' | 'stale'>>

export type LeaveOperation = 'uploading' | 'withdrawing'

export interface AttendanceState {
  leaveOperations?: ReadonlyMap<string, LeaveOperation>
  lastReview?: { id: string; status: 'approved' | 'rejected' }
  issues?: AttendanceIssues
  limited?: Partial<Record<AttendanceSource, boolean>>
  snapshot: AttendanceSnapshot
  error: string
  loading: boolean
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUserId(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isTimestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isApplication(value: unknown) {
  if (!isObject(value)) return false
  if (value.type === 'correction') {
    return (
      isDate(value.date) &&
      (value.punch === 'clockIn' || value.punch === 'clockOut') &&
      isTime(value.time) &&
      (value.secondTime === undefined || (value.punch === 'clockIn' && isTime(value.secondTime)))
    )
  }
  return (
    value.type === 'leave' &&
    isLeaveType(value.leaveType) &&
    isLocalDateTime(value.start) &&
    isLocalDateTime(value.end) &&
    value.start < value.end &&
    (value.workHoursOnly === undefined || (value.leaveType === '事假' && value.workHoursOnly === true)) &&
    (value.scheduleVersion === undefined || value.scheduleVersion === LEAVE_SCHEDULE_VERSION) &&
    typeof value.reason === 'string' &&
    (value.proof === null || isProof(value.proof))
  )
}

function isDecision(value: unknown) {
  if (value === null) return true
  if (!isObject(value) || !isTimestamp(value.decidedAt)) return false
  if (value.status === 'withdrawn') return true
  return (
    isUserId(value.reviewerId) &&
    (value.status === 'approved' || (value.status === 'rejected' && typeof value.reason === 'string' && Boolean(value.reason.trim())))
  )
}

function isSnapshot(value: unknown): value is AttendanceSnapshot {
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.records) || !Array.isArray(value.requests)) return false
  const recordKeys = new Set<string>()
  const ids = new Set<string>()
  return (
    value.records.every((item: unknown) => {
      if (
        !isObject(item) ||
        !isUserId(item.employeeId) ||
        !isDate(item.date) ||
        !(item.clockIn === null || isTime(item.clockIn)) ||
        !(item.clockOut === null || isTime(item.clockOut))
      )
        return false
      const key = `${item.employeeId}:${item.date}`
      if (recordKeys.has(key)) return false
      recordKeys.add(key)
      return true
    }) &&
    value.requests.every((item: unknown) => {
      if (
        !isObject(item) ||
        typeof item.id !== 'string' ||
        !item.id ||
        ids.has(item.id) ||
        !isUserId(item.employeeId) ||
        !isTimestamp(item.submittedAt) ||
        !isApplication(item.application) ||
        !isDecision(item.decision)
      )
        return false
      ids.add(item.id)
      return true
    })
  )
}

export interface AttendancePersistence {
  transact<T>(operation: (stored: unknown, save: (snapshot: AttendanceSnapshot) => void) => T): Promise<T>
}

const SAVE_ERROR = '無法儲存出缺勤資料，請重試。'
const READ_ERROR = '無法讀取本機出缺勤資料，已載入示範紀錄。'

export function readStoredSnapshot(stored: unknown): AttendanceSnapshot {
  if (stored === undefined) return demoSnapshot()
  if (!isSnapshot(stored)) throw new Error('無法讀取本機出缺勤資料。')
  return stored
}

export type AttendanceStore = ReturnType<typeof createAttendanceStore> & {
  remote?: {
    proofIssues: Map<string, Map<string, string>>
    retry(source: AttendanceSource): Promise<void>
    submit(
      application: import('./model.ts').Application,
      onCreated?: (id: string) => void,
      proofs?: import('./model.ts').Proof[],
    ): Promise<string>
    withdraw(id: string): Promise<string>
    review(id: string, choice: import('./actions.ts').ReviewChoice): Promise<string>
    attach(id: string, proof: File | import('./model.ts').Proof, expectedCount?: number): Promise<string>
    removeProof(id: string, fileId: string, expectedCount: number): Promise<string>
  }
}

export function createAttendanceStore(persistence: AttendancePersistence) {
  const demo = demoSnapshot()
  let state: AttendanceState = { snapshot: demo, error: '', loading: true }
  let loaded = false
  const listeners = new Set<() => void>()
  function publish(next: AttendanceState) {
    state = next
    listeners.forEach((listener) => listener())
  }
  return {
    getState: () => state,
    async refresh() {
      try {
        const snapshot = await persistence.transact(readStoredSnapshot)
        loaded = true
        publish({ snapshot, error: '', loading: false })
      } catch {
        publish(
          loaded ? { ...state, error: '無法重新讀取本機出缺勤資料，請重試。' } : { snapshot: demo, error: READ_ERROR, loading: false },
        )
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async update(change: (snapshot: AttendanceSnapshot) => AttendanceSnapshot | string) {
      try {
        const { snapshot, message } = await persistence.transact((stored, save) => {
          const snapshot = readStoredSnapshot(stored)
          const next = change(snapshot)
          if (typeof next === 'string') return { snapshot, message: next }
          save(next)
          return { snapshot: next, message: '' }
        })
        loaded = true
        publish({ snapshot, error: '', loading: false })
        return message
      } catch {
        publish({ ...state, error: SAVE_ERROR })
        return SAVE_ERROR
      }
    },
  }
}
