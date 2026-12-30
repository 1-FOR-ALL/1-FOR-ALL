import { authorizedRequest } from '../../auth/authApi'
import { readApiSession } from '../../auth/apiSession'
import { ApiError } from '../../lib/api/client'
import type { User } from '../../types'
import {
  correctionTimes,
  type Application,
  type AttendanceRequest,
  type AttendanceSnapshot,
  type Decision,
  type LeaveOption,
  type LeaveType,
  type Punch,
} from './model'
import { isAttendanceReviewer } from './queries'
import type { AttendanceIssues, AttendanceSource, AttendanceState, LeaveOperation, AttendanceStore } from './storage'
import { API_PROOF_LIMIT, MAX_ATTACHMENTS, readProof } from './proof'
import { DAY_MS, usesCalendarDays } from './leavePolicy'
import { removeAttachment, uploadProof } from './attachments'

export const LEAVE_RESULT_UNKNOWN = '尚未收到建單確認，請先查看「待審核申請」及審核結果，避免重複送件。'

const leaves = '/api/leaves'
const corrections = '/api/attendance/corrections'

// 員工電腦快於伺服器時，最多容許兩分鐘的時差，且需連續兩次讀到相同結案結果。
const MAX_CORRECTION_CLOCK_SKEW_MS = 2 * 60 * 1000

// 只取得單號時，容許送件後的自動重讀與下一次查詢仍尚未同步。
const UNCONFIRMED_MISS_LIMIT = 3
type UnsyncedRequest = { request: AttendanceRequest; misses: number }

interface RequestRow {
  id: string
  employee_id: string
  name?: string
  department?: string
  created_at: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  approver_id: string | null
  reviewed_at: string | null
  cancelled_at?: string | null
  review_comment: string | null
  reason: string | null
}

interface LeaveRow extends RequestRow {
  leave_type: string
  start_at: string
  end_at: string
  hours: number
  attachment_count: number
  requires_attachment: boolean
  revoked_at?: string | null
}

interface CorrectionRow extends RequestRow {
  attendance_date: string
  requested_clock_in_time: string | null
  requested_clock_out_time: string | null
}

interface RecordRow {
  attendance_date: string
  employee_id: string
  clock_in_time: string | null
  clock_out_time: string | null
  status: string
}

const companyTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function localTime(value: string) {
  return companyTime.format(new Date(value)).replace(' ', 'T')
}

function decisionOf(row: LeaveRow | CorrectionRow): Decision | null {
  if (row.status === 'pending') return null
  if (row.status === 'cancelled') {
    const time = row.cancelled_at || ('revoked_at' in row && row.revoked_at)
    return { status: 'withdrawn', decidedAt: time && Number.isFinite(Date.parse(time)) ? time : null }
  }
  const metadata = { reviewerId: Number(row.approver_id), decidedAt: row.reviewed_at || null }
  return row.status === 'approved'
    ? { ...metadata, status: 'approved' }
    : { ...metadata, status: 'rejected', reason: row.review_comment ?? '' }
}

function mergeDecision(known: Decision | null | undefined, incoming: Decision | null): Decision | null {
  if (!known) return incoming
  if (!incoming || known.status === 'withdrawn') {
    return incoming?.status === 'withdrawn' && incoming.decidedAt ? incoming : known
  }
  if (incoming.status !== known.status) return incoming
  // 同一個審核結果可能分次回傳，缺少的欄位保留先前已確認的值。
  const merged = {
    ...incoming,
    reviewerId: incoming.reviewerId || known.reviewerId,
    decidedAt: incoming.decidedAt ?? known.decidedAt,
  }
  if (incoming.status === 'rejected' && known.status === 'rejected' && !incoming.reason.trim()) {
    return { ...merged, status: 'rejected', reason: known.reason }
  }
  return merged
}

function requestOf(row: LeaveRow | CorrectionRow, reviewer: boolean, user: User): AttendanceRequest {
  const leave = 'leave_type' in row
  const application: Application = leave
    ? {
        type: 'leave',
        leaveType: row.leave_type as LeaveType,
        start: localTime(row.start_at),
        end: localTime(row.end_at),
        reason: row.reason ?? '',
        proof: null,
      }
    : {
        type: 'correction',
        date: row.attendance_date,
        punch: row.requested_clock_in_time ? 'clockIn' : 'clockOut',
        time: localTime(row.requested_clock_in_time ?? row.requested_clock_out_time!).slice(11),
        secondTime:
          row.requested_clock_in_time && row.requested_clock_out_time ? localTime(row.requested_clock_out_time).slice(11) : undefined,
        reason: row.reason ?? '',
      }
  return {
    id: application.type + '-' + row.id,
    employeeId: Number(row.employee_id),
    submittedAt: row.created_at,
    application,
    decision: decisionOf(row),
    remote: {
      id: String(row.id),
      reviewer,
      name: reviewer ? (row.name ?? '未知員工') : user.name,
      department: reviewer ? (row.department ?? null) : user.department,
      attachmentCount: leave ? row.attachment_count : 0,
      requiresAttachment: leave && row.requires_attachment,
      hours: leave ? row.hours : undefined,
    },
  }
}

export function currentDay() {
  return localTime(new Date().toISOString()).slice(0, 10)
}

async function loadRecords() {
  const today = currentDay()
  const from = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10)
  const rows = await authorizedRequest<RecordRow[]>('/api/attendance/me?from=' + from + '&to=' + today)
  const records = rows.map((row) => ({
    employeeId: Number(row.employee_id),
    date: row.attendance_date,
    status: row.status,
    inProgress:
      (row.status === 'in_progress' || row.status === 'late') &&
      row.attendance_date === today &&
      !!row.clock_in_time &&
      !row.clock_out_time,
    clockIn: row.clock_in_time ? localTime(row.clock_in_time).slice(11) : null,
    clockOut: row.clock_out_time ? localTime(row.clock_out_time).slice(11) : null,
  }))
  return { records, month: today.slice(0, 7) }
}

async function loadWorkdays(requests: AttendanceRequest[]) {
  const years = new Set<string>()
  for (const { application, decision } of requests) {
    if (application.type !== 'leave' || decision?.status !== 'approved' || usesCalendarDays(application.leaveType)) continue
    // 一般假單不可跨年，曆日假別則不需查詢行事曆。
    years.add(application.start.slice(0, 4))
  }
  const workdays = new Map<number, boolean>()
  const calendars = await Promise.all(
    [...years].map((year) => authorizedRequest<{ special_date: string; is_workday: boolean }[]>('/api/holidays?year=' + year)),
  )
  for (const entry of calendars.flat()) {
    workdays.set(Date.parse(entry.special_date) / DAY_MS, entry.is_workday)
  }
  return { workdays }
}

export async function companyAttendance(date: string) {
  const rows = await authorizedRequest<(RecordRow & { employee_no: string; name: string; department: string | null })[]>(
    '/api/attendance?from=' + date + '&to=' + date,
  )
  return rows.map((row) => ({
    id: row.employee_id,
    name: row.name,
    employeeNumber: row.employee_no,
    department: row.department,
    status: row.status,
    clockIn: row.clock_in_time ? localTime(row.clock_in_time).slice(11) : '—',
    clockOut: row.clock_out_time ? localTime(row.clock_out_time).slice(11) : '—',
  }))
}

type AttendanceResult = Partial<AttendanceSnapshot> & { limited?: boolean }

function attendanceLoaders(user: User) {
  function applications(path: string, status?: 'pending' | 'processed') {
    return async () => {
      const url = status ? path + '?status=' + status : path + '/me'
      const rows = await authorizedRequest<(LeaveRow | CorrectionRow)[]>(url)
      return { requests: rows.map((row) => requestOf(row, !!status, user)), limited: rows.length >= (status ? 200 : 100) }
    }
  }

  const loaders: Partial<Record<AttendanceSource, () => Promise<AttendanceResult>>> = {
    records: loadRecords,
    leaveTypes: async () => ({ leaveTypes: await authorizedRequest<LeaveOption[]>(leaves + '/types') }),
    personalLeaves: applications(leaves),
    personalCorrections: applications(corrections),
  }
  if (isAttendanceReviewer(user)) {
    loaders.pendingLeaves = applications(leaves, 'pending')
    loaders.pendingCorrections = applications(corrections, 'pending')
    loaders.processedLeaves = applications(leaves, 'processed')
    loaders.processedCorrections = applications(corrections, 'processed')
  }
  return loaders
}

export function attendanceError(error: unknown) {
  if (!(error instanceof ApiError)) return '無法連線至出缺勤服務，請稍後再試。'
  const messages: Record<string, string> = {
    LEAVE_NOT_YET_AVAILABLE: '申請日期早於這個假別的開放日期，請調整日期。',
    WHOLE_DAYS_REQUIRED: '此假別須以整天申請，起訖時間請選擇午夜零時。',
    PERIOD_TOO_LONG: '請假期間超過單次上限，請縮短申請期間。',
    SPANS_TWO_YEARS: '請假期間跨年度，請依年度分開申請。',
    NO_WORKING_HOURS: '所選時段沒有工作時數，請重新選擇。',
    WHOLE_HOURS_REQUIRED: '此假別須以整小時為單位申請。',
    INVALID_LEAVE_TYPE: '假別無效，請重新選擇。',
    FIXED_QUOTA: '此假別的額度固定，無法調整。',
    FILE_TOO_LARGE: '證明文件超過 5 MB，請縮小檔案後重試。',
    UNSUPPORTED_FILE_TYPE: '不支援此檔案格式，請選擇 PDF、PNG 或 JPEG。',
    FILE_REQUIRED: '請選擇要上傳的證明文件。',
    TOO_MANY_ATTACHMENTS: '每張假單最多可上傳 5 個附件，請先移除多餘的檔案。',
    CLOCK_IN_REQUIRED: '請先核准同一天的上班補登，再核准下班補登。',
    CORRECTION_INVALID: '下班時間不能早於上班時間，請確認當日打卡和補登時間。',
    CORRECTION_PENDING: '這次打卡已有待審核的補登申請，請勿重複送件。',
    ALREADY_CORRECTED: '這次打卡已完成補登，請重新確認出勤紀錄。',
    ALREADY_REVIEWED: '這筆申請已經審核，請返回清單查看結果。',
    ATTACHMENT_REQUIRED: '請等申請人補傳必要的證明文件後再核准。',
    OUT_OF_WINDOW: '這筆出勤已超過可申請補登的期限。',
    INVALID_DATE: '補登日期與時間不能晚於現在。',
    NOT_A_WORKDAY: '當日沒有打卡紀錄且為非工作日，無法補登。',
    NOT_PENDING: '這筆申請已不在待審核清單，請重新確認狀態。',
    SELF_REVIEW: '無法審核自己的申請。',
    NOT_REVIEWER: '這筆申請應由其他審核人處理。',
    INSUFFICIENT_BALANCE: '可用的請假時數不足，請先確認假別與額度。',
  }
  if (error.code && Object.hasOwn(messages, error.code)) return messages[error.code]
  if (error.status === 413) return messages.FILE_TOO_LARGE
  if (error.status === 415) return messages.UNSUPPORTED_FILE_TYPE
  if (error.status === 409) return '申請時段重疊或狀態已變更，請重新確認清單。'
  if (error.status === 403) return '你沒有操作這筆出缺勤資料的權限。'
  return error.errors.map((item) => item.message).join('、') || error.message
}

export function createApiAttendanceStore(user: User): AttendanceStore {
  const loaders = attendanceLoaders(user)
  const sources = Object.keys(loaders) as AttendanceSource[]
  // 只在個人假單讀取完成後載入相關年度，其他清單可獨立顯示。
  loaders.holidays = () => loadWorkdays(lists.get('personalLeaves') ?? [])
  const issues: AttendanceIssues = {}
  for (const source of sources) issues[source] = 'loading'
  let state: AttendanceState = {
    snapshot: { version: 1, records: [], requests: [], workdays: new Map(), month: currentDay().slice(0, 7) },
    loading: false,
    error: '',
    issues,
  }
  const listeners = new Set<() => void>()
  const revisions = new Map<AttendanceSource, number>()
  // 清單權限失效後，先前送出的操作回應不能再把申請內容放回畫面。
  const accessVersions = new Map<AttendanceSource, number>()
  const lists = new Map<AttendanceSource, AttendanceRequest[]>()
  // 每次寫入都可能比讀取端快。依清單及單號追蹤尚未由清單確認的結果，只保留在此登入工作階段。
  const awaitingSync = new Map<AttendanceSource, Map<string, UnsyncedRequest>>()
  const reviewedIds = new Set<string>()
  const noLongerPending = new Set<string>()
  const uploadedProofs = new Map<string, number>()
  // 下載失敗依單號和附件 ID 記錄，保留到同一個登入工作階段的重試成功。
  const proofIssues = new Map<string, Map<string, string>>()
  const knownDecisions = new Map<AttendanceSource, Map<string, Decision>>()
  const lastPersonalRows = new Map<AttendanceSource, AttendanceRequest[]>()
  // 另一個工作階段已完成補登時，出勤 API 可能還沒回傳實際打卡時間。
  // 完成後仍保留同日、同方向已確認的時間，避免較舊的出勤清單把缺卡入口重新打開。
  const completedCorrections = new Map<string, Map<Punch, string | null>>()
  let serverRecords: AttendanceSnapshot['records'] = []
  type PendingConflict = { earlier: ReadonlySet<string>; submittedAt: number }
  const pendingConflicts = new Map<string, Map<Punch, PendingConflict>>()

  // 操作跟著假單走，關閉視窗或清單刷新都不會讓同一張單再次送出。
  async function withLeaveOperation<T>(id: string, action: LeaveOperation, run: () => Promise<T>): Promise<T> {
    const active = state.leaveOperations?.get(id)
    if (active) throw new ApiError(400, active === 'uploading' ? '證明文件上傳中，請稍後再試。' : '假單撤回中，請稍後再試。')
    publish({ ...state, leaveOperations: new Map(state.leaveOperations).set(id, action) })
    try {
      return await run()
    } finally {
      const remaining = new Map(state.leaveOperations)
      remaining.delete(id)
      publish({ ...state, leaveOperations: remaining })
    }
  }

  function publish(next: AttendanceState) {
    state = next
    listeners.forEach((listener) => listener())
  }

  function sameSession() {
    const current = readApiSession()?.user
    return current?.id === user.id && current.role === user.role && current.department === user.department
  }

  function checkUser() {
    if (!sameSession()) throw new ApiError(401, '登入身分或權限已變更，請重新整理。')
  }

  function mergedRequests() {
    const unique = new Map<string, AttendanceRequest>()
    for (const list of lists.values()) {
      for (const request of list) {
        if (!request.decision && request.remote?.reviewer && reviewedIds.has(request.id)) continue
        if (!request.decision && !request.remote?.reviewer && noLongerPending.has(request.id)) continue
        // 不同清單回來的順序不固定，已核准或駁回的結果優先於待審核資料。
        if (!unique.get(request.id)?.decision) unique.set(request.id, request)
      }
    }
    return [...unique.values()]
  }

  function resolvePendingConflicts(rows: AttendanceRequest[], previous: AttendanceRequest[]) {
    // 清單尚未同步時，409 是唯一可用的待審資訊。取得該次補登後交由實際單據控制。
    for (const item of rows) {
      const { application } = item
      if (item.employeeId !== user.id || application.type !== 'correction') continue
      const pending = pendingConflicts.get(application.date)
      if (!pending) continue
      // 同一天可能曾有被駁回的舊單，它不能解除這次送件收到的衝突。
      for (const [punch] of correctionTimes(application)) {
        const conflict = pending.get(punch)
        if (!conflict || conflict.earlier.has(item.id)) continue
        const decision = item.decision
        const decidedAt = decision?.decidedAt ? Date.parse(decision.decidedAt) : NaN
        // 重讀到相同舊單只代表清單穩定。只有審核時間落在容許的時差內，才能用第二次查詢確認。
        const confirmedWithinSkew =
          decidedAt >= conflict.submittedAt - MAX_CORRECTION_CLOCK_SKEW_MS &&
          previous.some(
            (row) => row.id === item.id && row.decision?.status === decision?.status && row.decision?.decidedAt === decision?.decidedAt,
          )
        if (!decision || decision.status === 'approved' || decidedAt >= conflict.submittedAt || confirmedWithinSkew) {
          pending.delete(punch)
        }
      }
      if (!pending.size) pendingConflicts.delete(application.date)
    }
  }

  function reconcile(source: AttendanceSource, rows: AttendanceRequest[]) {
    // 其他審核人完成的單據也可能先出現在歷史清單，再從舊的待審核清單回來。
    if (source === 'processedLeaves' || source === 'processedCorrections') {
      for (const row of rows) if (row.decision) reviewedIds.add(row.id)
    }
    const saved = awaitingSync.get(source)
    const decisions = knownDecisions.get(source) ?? new Map<string, Decision>()
    for (const row of rows) {
      // 撤回或撤銷是最後狀態，後續清單只能補齊撤回日期。寫入回應也可能比第一次清單更完整。
      const known = saved?.get(row.id)?.request.decision ?? decisions.get(row.id)
      row.decision = mergeDecision(known, row.decision)
      // 只在首次收到撤銷時解除該次補登，避免舊撤銷單反覆清掉後來的補登。
      const { application } = row
      if (
        source === 'personalCorrections' &&
        application.type === 'correction' &&
        row.employeeId === user.id &&
        row.decision?.status === 'withdrawn' &&
        known?.status !== 'withdrawn'
      ) {
        const completed = completedCorrections.get(application.date)
        for (const [punch] of correctionTimes(application)) completed?.delete(punch)
        if (!completed?.size) completedCorrections.delete(application.date)
      }
      if (row.decision) decisions.set(row.id, row.decision)
      // 已核准的假單仍可能讀到零件數的舊副本，只保留本人已成功上傳的證明。
      if (source === 'personalLeaves' && row.remote && uploadedProofs.has(row.id) && (row.decision || saved?.has(row.id))) {
        row.remote.attachmentCount = Math.max(uploadedProofs.get(row.id) ?? 0, row.remote.attachmentCount ?? 0)
      }
    }
    knownDecisions.set(source, decisions)
    if (source === 'personalLeaves' || source === 'personalCorrections') {
      // 個人申請及歷史紀錄連續兩次成功讀取都缺少才移除，避免一次漏列讓撤回時間消失。
      const previous = lastPersonalRows.get(source) ?? []
      // 先處理實際回傳的補登，避免把下方補回的舊資料當作第二次確認。
      if (source === 'personalCorrections' && pendingConflicts.size) resolvePendingConflicts(rows, previous)
      const present = new Set(rows.map((row) => row.id))
      lastPersonalRows.set(source, rows.slice())
      for (const row of previous) {
        if (!present.has(row.id) && !saved?.has(row.id)) rows.push(row)
      }
    }
    if (!saved?.size) return rows
    const current = new Map(rows.map((row) => [row.id, row]))
    for (const [id, entry] of saved) {
      const confirmed = entry.request
      const server = current.get(id)
      if (!server) {
        entry.misses += 1
        // 完整建單回應比只有單號多保留一次；任何尚未在個人清單出現的待審單都不能永久占住缺卡。
        const limit = confirmed.remote?.awaitingStatus ? UNCONFIRMED_MISS_LIMIT : UNCONFIRMED_MISS_LIMIT + 1
        if (!confirmed.decision && !confirmed.remote?.reviewer && entry.misses >= limit) {
          saved.delete(id)
          uploadedProofs.delete(id)
          continue
        }
        current.set(id, confirmed)
        continue
      }
      // 審核狀態與附件件數分開同步，保留已上傳的證明，並立即採用新的審核結果。
      const count = confirmed.remote?.attachmentCount ?? 0
      // 刪除附件後第一次重讀仍可能包含舊件數。
      if (server.remote && count !== server.remote.attachmentCount && entry.misses === 0) {
        entry.misses += 1
        server.remote.attachmentCount = count
        entry.request = server
      } else {
        // 清單已回傳這個單號，即使仍待審也已同步，不再永久保留送件時的副本。
        saved.delete(id)
      }
    }
    return [...current.values()]
  }

  async function reload(source: AttendanceSource, excludedId?: string) {
    const load = loaders[source]
    if (!load) return
    const ticket = (revisions.get(source) ?? 0) + 1
    revisions.set(source, ticket)
    if (state.issues?.[source] && state.issues[source] !== 'loading') {
      publish({ ...state, issues: { ...state.issues, [source]: 'loading' } })
    }

    let patch: Partial<AttendanceSnapshot>
    let reachedLimit: boolean | undefined
    let failure: AttendanceIssues[AttendanceSource]
    try {
      checkUser()
      const { limited: atLimit, ...result } = await load()
      patch = result
      reachedLimit = atLimit
      checkUser()
    } catch (error) {
      const denied = !sameSession() || (error instanceof ApiError && (error.status === 401 || error.status === 403))
      failure = denied ? 'denied' : 'error'
      if (source === 'records') patch = { records: [] }
      else if (source === 'holidays') patch = { workdays: denied ? new Map() : state.snapshot.workdays }
      else if (source === 'leaveTypes') patch = { leaveTypes: undefined }
      else if (!denied && lists.get(source)?.length) {
        patch = {}
        failure = 'stale'
      } else patch = { requests: [] }
    }
    if (revisions.get(source) !== ticket) return
    if (failure === 'denied' && (source === 'records' || source === 'personalCorrections')) {
      completedCorrections.clear()
      pendingConflicts.clear()
    }
    if (patch.requests) {
      if (failure === 'denied') {
        accessVersions.set(source, (accessVersions.get(source) ?? 0) + 1)
        awaitingSync.delete(source)
        if (source === 'personalLeaves') uploadedProofs.clear()
        knownDecisions.delete(source)
        lastPersonalRows.delete(source)
      }
      if (excludedId) patch.requests = patch.requests.filter((row) => row.id !== excludedId)
      lists.set(source, reconcile(source, patch.requests))
      patch.requests = mergedRequests()
    }
    if (source === 'records' || source === 'personalCorrections') {
      // 從原始出勤資料套用補登，單獨重讀申請清單也能移除已撤銷的時間。
      if (patch.records) serverRecords = patch.records
      patch.records = serverRecords.map((record) => {
        const completed = completedCorrections.get(record.date)
        const pending = pendingConflicts.get(record.date)
        if (!completed && !pending && !record.pendingCorrections && !record.completedCorrections) return record
        const next = { ...record, completedCorrections: [] as Punch[], pendingCorrections: [...(pending?.keys() ?? [])] }
        for (const [punch, time] of completed ?? []) {
          if (record[punch]) completed?.set(punch, record[punch])
          else if (time) next[punch] = time
          else next.completedCorrections.push(punch)
        }
        if (next.clockOut) next.inProgress = false
        return next
      })
    }
    const issues = { ...state.issues }
    if (failure) issues[source] = failure
    else delete issues[source]
    // 假單先回來時，舊行事曆還不能用來判斷這次核准的請假日期。
    if (source === 'personalLeaves' && !failure) issues.holidays = 'loading'
    const limited = reachedLimit === undefined ? state.limited : { ...state.limited, [source]: reachedLimit }
    publish({ ...state, snapshot: { ...state.snapshot, ...patch }, issues, limited })
    if (source === 'personalLeaves' && (!failure || failure === 'denied')) await reload('holidays')
  }

  async function refresh() {
    await Promise.all(sources.map((source) => reload(source)))
  }

  async function save(source: AttendanceSource, operation: () => Promise<AttendanceRequest | void>, pendingId?: string) {
    const history = source === 'pendingLeaves' ? 'processedLeaves' : source === 'pendingCorrections' ? 'processedCorrections' : undefined
    const target = history ?? source
    const sourceVersion = accessVersions.get(source)
    const targetVersion = accessVersions.get(target)
    try {
      checkUser()
      const saved = await operation()
      checkUser()
      if (accessVersions.get(source) !== sourceVersion) return ''
      const targetChanged = accessVersions.get(target) !== targetVersion
      if (saved) {
        // 先一次發布伺服器已確認的結果，清單重讀不應決定送件或審核是否成功。
        // 寫入期間可能已從個人或審核歷史清單讀到撤回、撤銷及實際時間。
        saved.decision = mergeDecision(knownDecisions.get(target)?.get(saved.id), saved.decision)
        if (saved.decision && saved.remote?.awaitingStatus) saved.remote = { ...saved.remote, awaitingStatus: false }
        if (history) reviewedIds.add(saved.id)
        const withoutSaved = (list: AttendanceSource) => (lists.get(list) ?? []).filter((item) => item.id !== saved.id)
        if (history) lists.set(source, withoutSaved(source))
        // 審核成功與歷史清單的讀取權限分開處理，無權讀取時只保留操作結果。
        if (!history || (!targetChanged && state.issues?.[target] !== 'denied')) {
          const confirmed = awaitingSync.get(target) ?? new Map<string, UnsyncedRequest>()
          if (target === 'personalLeaves' && saved.remote?.attachmentCount !== undefined)
            uploadedProofs.set(saved.id, saved.remote.attachmentCount)
          confirmed.set(saved.id, { request: saved, misses: 0 })
          awaitingSync.set(target, confirmed)
          lists.set(target, [saved, ...withoutSaved(target)])
        }
        const lastReview =
          history && saved.decision && saved.decision.status !== 'withdrawn'
            ? { id: saved.id, status: saved.decision.status }
            : state.lastReview
        publish({ ...state, lastReview, snapshot: { ...state.snapshot, requests: mergedRequests() } })
        if (history) void reload(history)
        void reload(source)
      } else {
        await reload(source)
      }
      return ''
    } catch (error) {
      if (error instanceof ApiError) {
        // 建單請求可能已寫入，回應遺失時不能讓使用者直接重送，也不能猜測單號上傳附件。
        if (source === 'personalLeaves' && !pendingId && (error.status === 0 || error.status === 408 || error.status >= 500)) {
          if (sameSession()) await reload('personalLeaves')
          return LEAVE_RESULT_UNKNOWN
        }
        const leftPending = error.code === 'ALREADY_REVIEWED' || error.code === 'NOT_PENDING'
        const lostAccess = history && (error.code === 'NOT_REVIEWER' || (error.status === 403 && error.code !== 'SELF_REVIEW'))
        const blocked = leftPending || lostAccess || (history && error.code === 'SELF_REVIEW')
        if (!blocked && error.status !== 409) return attendanceError(error)
        if (pendingId && blocked) {
          if (lostAccess) {
            // 暫時無權審核不代表已結案。略過這次的舊資料，下次重讀時由待審清單決定是否恢復。
            lists.set(source, lists.get(source)?.filter((row) => row.id !== pendingId) ?? [])
          } else if (history) {
            reviewedIds.add(pendingId)
          } else {
            // 撤回失敗只確認單據已離開待審核，不推測最終是核准、駁回或撤回。
            noLongerPending.add(pendingId)
            awaitingSync.get(source)?.delete(pendingId)
          }
          publish({ ...state, snapshot: { ...state.snapshot, requests: mergedRequests() } })
        }
        if (history) void reload(history)
        await reload(source, lostAccess ? pendingId : undefined)
      }
      return attendanceError(error)
    }
  }

  function editableLeave(id: string, expectedCount: number) {
    checkUser()
    const request = lists.get('personalLeaves')?.find((item) => item.id === id)
    if (
      !request?.remote ||
      request.employeeId !== user.id ||
      request.remote.reviewer ||
      request.remote.awaitingStatus ||
      request.decision ||
      request.application.type !== 'leave' ||
      (request.remote.attachmentCount ?? 0) !== expectedCount
    ) {
      throw new ApiError(409, '假單狀態或附件已變更。')
    }
    return { request, leaveId: request.remote.id }
  }

  function withAttachmentCount(original: AttendanceRequest, count: number) {
    // 上傳過程中可能已撤回或完成審核，只更新附件資訊。
    const latest = lists.get('personalLeaves')?.find((item) => item.id === original.id) ?? original
    if (!latest.remote) return latest
    return { ...latest, remote: { ...latest.remote, attachmentCount: count } }
  }

  function newSubmission(result: LeaveRow | CorrectionRow, application: Application, requiresAttachment = false): AttendanceRequest {
    if (result.created_at && result.employee_id && result.status) return requestOf(result, false, user)
    // 有些 API 版本只回傳新單號，完整欄位由後續的個人清單補齊。
    return {
      id: application.type + '-' + result.id,
      employeeId: user.id,
      submittedAt: new Date().toISOString(),
      application: application.type === 'leave' ? { ...application, proof: null } : application,
      decision: result.status ? decisionOf(result) : null,
      remote: {
        id: String(result.id),
        reviewer: false,
        name: user.name,
        department: user.department,
        attachmentCount: 0,
        requiresAttachment,
        awaitingStatus: !result.status,
      },
    }
  }

  function endpoint(id: string) {
    if (noLongerPending.has(id)) throw new ApiError(409, '這筆申請已不在待審核清單。', 'NOT_PENDING')
    const request = state.snapshot.requests.find((item) => item.id === id)
    if (!request?.remote || request.decision) throw new ApiError(409, '這筆申請已處理。')
    return (request.application.type === 'leave' ? leaves : corrections) + '/' + request.remote.id
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refresh,
    async update() {
      return '請透過出缺勤 API 更新資料。'
    },
    remote: {
      proofIssues,
      retry: reload,
      async submit(application, onCreated, proofs) {
        if (application.type === 'correction') {
          const punches = correctionTimes(application).map(([punch]) => punch)
          if (punches.some((punch) => pendingConflicts.get(application.date)?.has(punch))) {
            return '這次打卡已有待審核的補登申請，請勿重複送件。'
          }
          if (punches.some((punch) => completedCorrections.get(application.date)?.has(punch))) {
            return '這次打卡已完成補登，請重新確認出勤紀錄。'
          }
          return save('personalCorrections', async () => {
            // 審核時間可能只回傳到秒，送件時間也用該秒的起點比對。
            const submittedAt = Math.floor(Date.now() / 1000) * 1000
            const result = await authorizedRequest<CorrectionRow>(corrections, {
              method: 'POST',
              body: {
                attendance_date: application.date,
                requested_clock_in: application.punch === 'clockIn' ? application.time : undefined,
                requested_clock_out: application.punch === 'clockOut' ? application.time : application.secondTime,
                reason: application.reason?.trim(),
              },
            }).catch(async (error: unknown) => {
              if (error instanceof ApiError && sameSession()) {
                if (error.code === 'ALREADY_CORRECTED') {
                  const completed = completedCorrections.get(application.date) ?? new Map<Punch, string | null>()
                  for (const punch of punches) completed.set(punch, null)
                  completedCorrections.set(application.date, completed)
                  await reload('records')
                } else if (error.code === 'CORRECTION_PENDING') {
                  const pending = pendingConflicts.get(application.date) ?? new Map<Punch, PendingConflict>()
                  const earlier = new Set(knownDecisions.get('personalCorrections')?.keys())
                  for (const punch of punches) pending.set(punch, { earlier, submittedAt })
                  pendingConflicts.set(application.date, pending)
                  await reload('records')
                }
              }
              throw error
            })
            const created = newSubmission(result, application)
            onCreated?.(created.id)
            return created
          })
        }
        if (state.issues?.leaveTypes || !state.snapshot.leaveTypes) return '請重新讀取假別選項後再送出。'
        const type = state.snapshot.leaveTypes.find((item) => item.id === application.leaveTypeId)
        if (!type || type.name !== application.leaveType) return '假別已變更，請重新選擇假別。'
        const files = proofs ?? (application.proof ? [application.proof] : [])
        if (files.length > MAX_ATTACHMENTS) return '每張假單最多可上傳 5 個附件。'
        let attachmentError = ''
        const error = await save('personalLeaves', async () => {
          const result = await authorizedRequest<LeaveRow>(leaves, {
            method: 'POST',
            body: {
              leave_type_id: Number(type.id),
              start_at: application.start,
              end_at: application.end,
              reason: application.reason.trim(),
            },
          })
          if (!result?.id) throw new ApiError(0, '未取得假單編號。')
          const created = newSubmission(result, application, type.requires_attachment)
          onCreated?.(created.id)
          if (!files.length) return created
          let uploaded = 0
          await withLeaveOperation(created.id, 'uploading', async () => {
            for (const file of files) {
              try {
                checkUser()
                await uploadProof(String(result.id), file, user.id)
                uploaded++
              } catch (failure) {
                attachmentError = file.name + '：' + attendanceError(failure)
                break
              }
            }
          })
          return withAttachmentCount(created, uploaded)
        })
        if (attachmentError) return '假單已建立，附件上傳失敗。請從「待審核申請」確認已上傳的檔案並補傳剩餘附件。' + attachmentError
        return error
      },
      attach(id, input, expectedCount = 0) {
        return save(
          'personalLeaves',
          () =>
            withLeaveOperation(id, 'uploading', async () => {
              let proof
              try {
                proof = 'data' in input ? input : await readProof(input, API_PROOF_LIMIT)
              } catch (error) {
                throw new ApiError(400, error instanceof Error ? error.message : '無法讀取證明文件，請重新選擇。')
              }
              const { request, leaveId } = editableLeave(id, expectedCount)
              if (expectedCount >= MAX_ATTACHMENTS) throw new ApiError(409, '已達附件上限。', 'TOO_MANY_ATTACHMENTS')
              await uploadProof(leaveId, proof, user.id)
              return withAttachmentCount(request, expectedCount + 1)
            }),
          id,
        )
      },
      removeProof(id, fileId, expectedCount) {
        return save(
          'personalLeaves',
          () =>
            withLeaveOperation(id, 'uploading', async () => {
              const { request, leaveId } = editableLeave(id, expectedCount)
              if (expectedCount < 1) throw new ApiError(409, '附件已移除。')
              await removeAttachment(leaveId, fileId, user.id)
              return withAttachmentCount(request, expectedCount - 1)
            }),
          id,
        )
      },
      withdraw(id) {
        const request = state.snapshot.requests.find((item) => item.id === id)
        const source = request?.application.type === 'correction' ? 'personalCorrections' : 'personalLeaves'
        async function cancel() {
          if (!request || request.employeeId !== user.id || request.remote?.reviewer) throw new ApiError(403, '無法撤回這筆申請。')
          const result = await authorizedRequest<LeaveRow | CorrectionRow>(endpoint(id) + '/cancel', { method: 'PUT' })
          const decision = result?.status === 'cancelled' ? decisionOf(result) : { status: 'withdrawn' as const, decidedAt: null }
          // 清單可能在撤回請求完成之前，已先取得伺服器記錄的撤回時間。
          return { ...request, decision }
        }
        return save(source, () => (source === 'personalLeaves' ? withLeaveOperation(id, 'withdrawing', cancel) : cancel()), id)
      },
      review(id, choice) {
        const request = state.snapshot.requests.find((item) => item.id === id)
        if (!request?.remote?.reviewer || request.decision || reviewedIds.has(id)) {
          return Promise.resolve('這筆申請已無法審核，請返回清單查看結果。')
        }
        const source = request.application.type === 'correction' ? 'pendingCorrections' : 'pendingLeaves'
        if (choice.status === 'approved' && request.remote.requiresAttachment && proofIssues.get(id)?.size) {
          return Promise.resolve('必要證明文件下載失敗，請先重試該份文件。')
        }
        if (state.issues?.[source]) return Promise.resolve('請重新讀取待審核清單，再進行審核。')
        return save(
          source,
          async () => {
            const result = await authorizedRequest<LeaveRow | CorrectionRow>(endpoint(id) + '/review', {
              method: 'PUT',
              body: { decision: choice.status, comment: choice.status === 'rejected' ? choice.reason.trim() : undefined },
            })
            const confirmed = { ...choice, reviewerId: user.id, decidedAt: null }
            return {
              ...request,
              decision: result?.status ? mergeDecision(confirmed, decisionOf(result)) : confirmed,
            }
          },
          id,
        )
      },
    },
  }
}
