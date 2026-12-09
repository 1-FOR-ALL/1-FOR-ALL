import { DEMO_MONTH, STORAGE_KEY, isDate, isLeaveType, isLocalDateTime, isTime, type AttendanceSnapshot } from './model.ts'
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
  return {
    version: 1,
    records: times.map(([day, clockIn, clockOut]) => ({ employeeId: 9, date: `${DEMO_MONTH}-${day}`, clockIn, clockOut })),
    requests: [
      {
        id: 'demo-leave-2026-11-25',
        employeeId: 9,
        submittedAt: '2026-11-20T02:00:00.000Z',
        application: {
          type: 'leave',
          leaveType: '事假',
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

export interface AttendanceState {
  snapshot: AttendanceSnapshot
  error: string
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
    return isDate(value.date) && (value.punch === 'clockIn' || value.punch === 'clockOut') && isTime(value.time)
  }
  return (
    value.type === 'leave' &&
    isLeaveType(value.leaveType) &&
    isLocalDateTime(value.start) &&
    isLocalDateTime(value.end) &&
    value.start < value.end &&
    typeof value.reason === 'string' &&
    (value.proof === null || isProof(value.proof))
  )
}

function isDecision(value: unknown) {
  return (
    value === null ||
    (isObject(value) &&
      isUserId(value.reviewerId) &&
      isTimestamp(value.decidedAt) &&
      (value.status === 'approved' || (value.status === 'rejected' && typeof value.reason === 'string' && Boolean(value.reason.trim()))))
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

type AttendanceStorage = Pick<Storage, 'getItem' | 'setItem'>
type GetStorage = () => AttendanceStorage
type WriteLock = (write: () => string) => Promise<string>

const SAVE_ERROR = '無法儲存出缺勤資料，請重試。'

function readSnapshot(storage: AttendanceStorage): AttendanceSnapshot {
  const stored = storage.getItem(STORAGE_KEY)
  if (stored === null) return demoSnapshot()
  const data: unknown = JSON.parse(stored)
  if (!isSnapshot(data)) throw new Error('無法讀取本機出缺勤資料。')
  return data
}

function loadState(getStorage: GetStorage): AttendanceState {
  try {
    return { snapshot: readSnapshot(getStorage()), error: '' }
  } catch {
    return { snapshot: demoSnapshot(), error: '無法讀取本機出缺勤資料，已載入示範紀錄。' }
  }
}

export function createAttendanceStore(getStorage: GetStorage, withWriteLock: WriteLock = async (write) => write()) {
  let state = loadState(getStorage)
  const listeners = new Set<() => void>()
  function publish(next: AttendanceState) {
    state = next
    listeners.forEach((listener) => listener())
  }
  return {
    getState: () => state,
    refresh: () => publish(loadState(getStorage)),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async update(change: (snapshot: AttendanceSnapshot) => AttendanceSnapshot | string) {
      try {
        return await withWriteLock(() => {
          const storage = getStorage()
          const snapshot = readSnapshot(storage)
          const next = change(snapshot)
          if (typeof next === 'string') {
            publish({ snapshot, error: '' })
            return next
          }
          storage.setItem(STORAGE_KEY, JSON.stringify(next))
          publish({ snapshot: next, error: '' })
          return ''
        })
      } catch {
        publish({ ...state, error: SAVE_ERROR })
        return SAVE_ERROR
      }
    },
  }
}
