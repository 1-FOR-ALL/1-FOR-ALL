export const DEMO_MONTH = '2026-11'
export const STORAGE_KEY = 'eip.attendance.v1'
export const CARE_PERSONAL_LEAVE = '事假（照顧家庭成員）'
export const LEAVE_SCHEDULE_VERSION = 'holiday-calendar-v1'
export const COMMON_LEAVE_TYPES = ['事假', '病假', '特休'] as const
export const OTHER_LEAVE_TYPES = [
  '補休',
  '家庭照顧假',
  CARE_PERSONAL_LEAVE,
  '生理假',
  '婚假',
  '喪假',
  '公假',
  '公傷病假',
  '產假',
  '安胎休養假',
  '產檢假',
  '陪產檢及陪產假',
  '育兒假',
] as const
export const LEAVE_TYPES = [...COMMON_LEAVE_TYPES, ...OTHER_LEAVE_TYPES] as const

export type LeaveType = (typeof LEAVE_TYPES)[number]
export type Punch = 'clockIn' | 'clockOut'

export interface AttendanceRecord {
  completedCorrections?: Punch[]
  pendingCorrections?: Punch[]
  status?: string
  inProgress?: boolean
  employeeId: number
  date: string
  clockIn: string | null
  clockOut: string | null
}

export interface Proof {
  name: string
  type: 'application/pdf' | 'image/png' | 'image/jpeg'
  data: string
}

export type Application =
  | { type: 'correction'; date: string; punch: Punch; time: string; reason?: string; secondTime?: string }
  | {
      type: 'leave'
      leaveType: LeaveType
      leaveTypeId?: string
      start: string
      end: string
      reason: string
      proof: Proof | null
      workHoursOnly?: true
      scheduleVersion?: typeof LEAVE_SCHEDULE_VERSION
    }

export type Correction = Extract<Application, { type: 'correction' }>

export function correctionTimes(application: Correction): [Punch, string][] {
  const times: [Punch, string][] = [[application.punch, application.time]]
  if (application.punch === 'clockIn' && application.secondTime) times.push(['clockOut', application.secondTime])
  return times
}

export type Decision =
  | { status: 'approved'; reviewerId: number; decidedAt: string | null }
  | { status: 'rejected'; reviewerId: number; decidedAt: string | null; reason: string }
  | { status: 'withdrawn'; decidedAt: string | null }

export function isPendingOrApproved(decision: Decision | null) {
  return decision === null || decision.status === 'approved'
}

export interface LeaveOption {
  id: string
  name: string
  code: string
  requires_attachment: boolean
}

export interface AttendanceRequest {
  remote?: {
    id: string
    reviewer: boolean
    name: string
    department: string | null
    attachmentCount: number
    requiresAttachment: boolean
    awaitingStatus?: boolean
    hours?: number
  }
  id: string
  employeeId: number
  submittedAt: string
  application: Application
  decision: Decision | null
}

export interface AttendanceSnapshot {
  leaveTypes?: LeaveOption[]
  workdays?: ReadonlyMap<number, boolean>
  month?: string
  version: 1
  records: AttendanceRecord[]
  requests: AttendanceRequest[]
}

export const PROOF_LIMIT_KIB = 256
export const PROOF_LIMIT = PROOF_LIMIT_KIB * 1024
export const PROOF_TYPES: readonly Proof['type'][] = ['application/pdf', 'image/png', 'image/jpeg']

export const PUNCH_LABELS: Record<Punch, string> = { clockIn: '上班', clockOut: '下班' }

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}

export function offsetDate(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  const result = day.toISOString().split('T')[0]
  return isDate(result) ? result : ''
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function isLocalDateTime(value: unknown): value is string {
  return typeof value === 'string' && value.length === 16 && value[10] === 'T' && isDate(value.slice(0, 10)) && isTime(value.slice(11))
}

export function isLeaveType(value: unknown): value is LeaveType {
  return LEAVE_TYPES.some((type) => value === type)
}

export function isProofType(value: unknown): value is Proof['type'] {
  return PROOF_TYPES.some((type) => value === type)
}
