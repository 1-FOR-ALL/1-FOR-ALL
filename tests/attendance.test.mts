import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { mockUsers } from '../src/mocks/users.ts'
import {
  reviewRequest,
  submitCorrection,
  submitLeave,
  validateLeave,
  withdrawApplication,
  withdrawLeave,
} from '../src/features/attendance/actions.ts'
import { applicationPeriod, formatLeaveQuotaHours } from '../src/features/attendance/format.ts'
import { countDemoWorkdays, DAY_MS, demoWorkHours, leavePolicyNote, validateLeaveQuota } from '../src/features/attendance/leavePolicy.ts'
import {
  CARE_PERSONAL_LEAVE,
  LEAVE_SCHEDULE_VERSION,
  PROOF_LIMIT,
  type AttendanceRequest,
  type AttendanceSnapshot,
} from '../src/features/attendance/model.ts'
import { attendanceNotificationsForUser } from '../src/features/attendance/notifications.ts'
import { readProof } from '../src/features/attendance/proof.ts'
import { attendanceForEmployee, pendingLeaveRequests } from '../src/features/attendance/queries.ts'
import { createAttendanceStore } from '../src/features/attendance/storage.ts'

function memoryStorage(initial: string | null = null) {
  let saved = initial
  let failWrites = false
  return {
    readRaw: () => saved,
    async transact<T>(operation: (stored: unknown, save: (snapshot: AttendanceSnapshot) => void) => T) {
      let next = saved
      const result = operation(saved === null ? undefined : JSON.parse(saved), (snapshot) => {
        if (failWrites) throw new Error('quota')
        next = JSON.stringify(snapshot)
      })
      saved = next
      return result
    },
    rejectWrites() {
      failWrites = true
    },
  }
}

test('demo fixtures leave both missing punches available for submission', () => {
  const store = createAttendanceStore(memoryStorage())
  const { records, requests } = store.getState().snapshot
  assert.equal(records.filter((record) => record.employeeId === 9).length, 8)
  assert.equal(records.find((record) => record.date === '2026-11-19')?.clockIn, null)
  assert.equal(records.find((record) => record.date === '2026-11-18')?.clockOut, null)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].decision, null)
})

test('home leave counts exclude pending punch corrections and respect the viewer scope', async () => {
  const store = createAttendanceStore(memoryStorage())
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const otherManager = mockUsers.find((user) => user.id === 5)!
  const salesManager = mockUsers.find((user) => user.id === 8)!
  const correction = { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' } as const
  assert.equal(await submitCorrection(store, employee, correction), '')

  const snapshot = store.getState().snapshot
  assert.equal(attendanceForEmployee(snapshot, employee.id).pending.length, 2)
  const pendingLeave = pendingLeaveRequests(snapshot, employee)
  assert.equal(pendingLeave.length, 1)
  assert.deepEqual(pendingLeaveRequests(snapshot, manager), pendingLeave)
  assert.deepEqual(pendingLeaveRequests(snapshot, otherManager), [])
  assert.deepEqual(pendingLeaveRequests(snapshot, salesManager), [])

  assert.equal(await reviewRequest(store, manager, pendingLeave[0].id, { status: 'approved' }), '')
  assert.deepEqual(pendingLeaveRequests(store.getState().snapshot, employee), [])
})

test('approved work-hour leave is clipped to the selected month', () => {
  const { snapshot } = createAttendanceStore(memoryStorage()).getState()
  const request: AttendanceRequest = {
    ...snapshot.requests[0],
    application: {
      type: 'leave',
      leaveType: '事假',
      start: '2026-11-30T16:00',
      end: '2026-12-02T12:00',
      reason: '',
      proof: null,
      workHoursOnly: true,
    },
    decision: { status: 'approved', reviewerId: 8, decidedAt: '2026-11-27T00:00:00Z' },
  }
  const data = { ...snapshot, records: [], requests: [request] }
  const november = attendanceForEmployee(data, 9, '2026-11')
  const december = attendanceForEmployee(data, 9, '2026-12')
  assert.equal(november.records.count, 1)
  assert.equal(december.records.count, 2)
  assert.deepEqual(
    november.records.slice(0, 5).map(({ date, leave }) => ({ date, leave })),
    [{ date: '2026-11-30', leave: [{ leaveType: '事假', start: '16:00', end: '18:00' }] }],
  )
  assert.deepEqual(
    december.records.slice(0, 5).map(({ date, leave }) => ({ date, leave })),
    [
      { date: '2026-12-02', leave: [{ leaveType: '事假', start: '09:00', end: '12:00' }] },
      {
        date: '2026-12-01',
        leave: [
          { leaveType: '事假', start: '09:00', end: '12:00' },
          { leaveType: '事假', start: '13:00', end: '18:00' },
        ],
      },
    ],
  )
})

test('loads and preserves the most recently committed snapshot', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const edited = { ...store.getState().snapshot, requests: [] }
  const observed: unknown[] = []
  const unsubscribe = store.subscribe(() => observed.push(store.getState().snapshot))
  assert.equal(await store.update(() => edited), '')
  unsubscribe()
  assert.deepEqual(observed, [edited])
  const reloaded = createAttendanceStore(storage)
  const reading = reloaded.refresh()
  assert.equal(reloaded.getState().loading, true)
  await reading
  assert.deepEqual(reloaded.getState(), { snapshot: edited, error: '', loading: false })
})

// spectra-scenario: attendance-management / Save failure leaves the request uncommitted
test('a failed save retains the previous active and persisted state and reports failure', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const previous = { ...store.getState().snapshot, requests: [] }
  assert.equal(await store.update(() => previous), '')
  storage.rejectWrites()
  assert.match(await store.update(() => ({ ...previous, records: [] })), /無法儲存/)
  assert.deepEqual(store.getState().snapshot, previous)
  assert.ok(store.getState().error)
  const reloaded = createAttendanceStore(storage)
  await reloaded.refresh()
  assert.deepEqual(reloaded.getState().snapshot, previous)
})

test('unreadable and unsupported snapshots fall back to fixtures with an error', async () => {
  for (const value of ['{', '{"version":2}', '{"version":1,"records":[null],"requests":[]}']) {
    const store = createAttendanceStore(memoryStorage(value))
    await store.refresh()
    const { snapshot, error, loading } = store.getState()
    assert.equal(loading, false)
    assert.deepEqual(snapshot.records, createAttendanceStore(memoryStorage()).getState().snapshot.records)
    assert.ok(error)
  }
  const unavailable = createAttendanceStore({
    async transact() {
      throw new Error('storage unavailable')
    },
  })
  await unavailable.refresh()
  assert.ok(unavailable.getState().error)
})

// spectra-scenario: attendance-management / Repeat the same review confirmation
test('review commits one eligible final decision and rejects any repeated decision', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const { id } = store.getState().snapshot.requests[0]
  const administrator = mockUsers.find((user) => user.role === 'admin')!
  const salesManager = mockUsers.find((user) => user.id === 8)!
  const financeManager = mockUsers.find((user) => user.id === 5)!
  const hrManager = mockUsers.find((user) => user.id === 2)!
  assert.match(await reviewRequest(store, administrator, id, { status: 'approved' }), /無法審核/)
  assert.match(await reviewRequest(store, salesManager, id, { status: 'approved' }), /無法審核/)
  assert.match(await reviewRequest(store, financeManager, id, { status: 'approved' }), /無法審核/)
  assert.equal(store.getState().snapshot.requests[0].decision, null)
  assert.match(await reviewRequest(store, hrManager, id, { status: 'rejected', reason: '   ' }), /駁回原因/)
  assert.equal(store.getState().snapshot.requests[0].decision, null)
  assert.equal(await reviewRequest(store, hrManager, id, { status: 'rejected', reason: ' 請補充資料。 ' }), '')
  const given = store.getState().snapshot.requests[0].decision
  assert.equal(given?.status, 'rejected')
  if (given?.status === 'rejected') assert.equal(given.reason, '請補充資料。')
  assert.match(await reviewRequest(store, hrManager, id, { status: 'approved' }), /已完成審核/)
  assert.deepEqual(store.getState().snapshot.requests[0].decision, given)
  const reloaded = createAttendanceStore(storage)
  await reloaded.refresh()
  assert.deepEqual(reloaded.getState().snapshot.requests[0].decision, given)
})

test('administrator and HR manager leave goes to the other role for review', async () => {
  const store = createAttendanceStore(memoryStorage())
  const administrator = mockUsers.find((user) => user.id === 1)!
  const hrManager = mockUsers.find((user) => user.id === 2)!
  const salesManager = mockUsers.find((user) => user.id === 8)!
  const application = {
    type: 'leave',
    leaveType: '病假',
    start: '2026-12-01T09:00',
    end: '2026-12-01T10:00',
    reason: '',
    proof: null,
  } as const

  assert.equal(await submitLeave(store, salesManager, application), '')
  const salesLeave = store.getState().snapshot.requests.at(-1)!
  assert.equal(await submitLeave(store, hrManager, application), '')
  const hrLeave = store.getState().snapshot.requests.at(-1)!
  assert.equal(await submitLeave(store, administrator, application), '')
  const adminLeave = store.getState().snapshot.requests.at(-1)!
  assert.deepEqual(pendingLeaveRequests(store.getState().snapshot, salesManager), [salesLeave])
  assert.deepEqual(pendingLeaveRequests(store.getState().snapshot, administrator), [hrLeave])
  assert.deepEqual(
    pendingLeaveRequests(store.getState().snapshot, hrManager)
      .map(({ employeeId }) => employeeId)
      .sort(),
    [1, 8, 9],
  )

  assert.match(await reviewRequest(store, hrManager, hrLeave.id, { status: 'approved' }), /無法審核/)
  assert.match(await reviewRequest(store, administrator, adminLeave.id, { status: 'approved' }), /無法審核/)
  assert.match(await reviewRequest(store, administrator, salesLeave.id, { status: 'approved' }), /無法審核/)
  assert.match(await reviewRequest(store, salesManager, hrLeave.id, { status: 'approved' }), /無法審核/)
  assert.equal(await reviewRequest(store, hrManager, salesLeave.id, { status: 'approved' }), '')
  assert.equal(await reviewRequest(store, administrator, hrLeave.id, { status: 'approved' }), '')
  assert.equal(await reviewRequest(store, hrManager, adminLeave.id, { status: 'rejected', reason: '請補充資料。' }), '')
  const decisions = store.getState().snapshot.requests
  assert.equal(decisions.find(({ id }) => id === hrLeave.id)?.decision?.status, 'approved')
  assert.equal(decisions.find(({ id }) => id === adminLeave.id)?.decision?.status, 'rejected')

  assert.equal(await submitLeave(store, administrator, application), '')
  const replacement = store.getState().snapshot.requests.at(-1)!
  assert.equal(await withdrawLeave(store, administrator, replacement.id), '')
  assert.equal(store.getState().snapshot.requests.at(-1)?.decision?.status, 'withdrawn')
})

test('a review from a stale tab preserves new requests and the first review decision', async () => {
  const storage = memoryStorage()
  const employeeTab = createAttendanceStore(storage)
  const managerTab = createAttendanceStore(storage)
  const secondManagerTab = createAttendanceStore(storage)
  const original = managerTab.getState().snapshot.requests[0]
  assert.equal(original.application.type, 'leave')
  const employee = mockUsers.find((user) => user.id === original.employeeId)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const application = { ...original.application, start: '2026-11-26T09:00', end: '2026-11-26T18:00', reason: '新申請' }

  assert.equal(await submitLeave(employeeTab, employee, application), '')
  const submitted = employeeTab.getState().snapshot.requests.at(-1)!
  assert.equal(await reviewRequest(managerTab, manager, original.id, { status: 'approved' }), '')
  assert.match(await reviewRequest(secondManagerTab, manager, original.id, { status: 'rejected', reason: '重複審核' }), /已完成審核/)

  await employeeTab.refresh()
  const requests = employeeTab.getState().snapshot.requests
  assert.equal(requests[0].decision?.status, 'approved')
  assert.deepEqual(requests[1], submitted)
})

test('withdrawal is limited to the applicant and preserves the winning review or withdrawal', async () => {
  const storage = memoryStorage()
  const employeeTab = createAttendanceStore(storage)
  const managerTab = createAttendanceStore(storage)
  const employee = mockUsers.find((user) => user.id === 9)!
  const coworker = mockUsers.find((user) => user.id === 10)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const original = employeeTab.getState().snapshot.requests[0]
  assert.equal(original.application.type, 'leave')

  assert.match(await withdrawLeave(employeeTab, coworker, original.id), /無法撤回/)
  assert.match(await withdrawLeave(managerTab, manager, original.id), /無法撤回/)
  assert.equal(
    await submitCorrection(employeeTab, employee, { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' }),
    '',
  )
  const correction = employeeTab.getState().snapshot.requests.at(-1)!
  assert.match(await withdrawLeave(employeeTab, employee, correction.id), /無法撤回/)
  assert.match(await withdrawApplication(managerTab, manager, correction.id, 'correction'), /無法撤回/)
  assert.equal(await withdrawApplication(employeeTab, employee, correction.id, 'correction'), '')
  const reopened = createAttendanceStore(storage)
  await reopened.refresh()
  assert.equal(reopened.getState().snapshot.requests.find((item) => item.id === correction.id)?.decision?.status, 'withdrawn')
  assert.match(await reviewRequest(managerTab, manager, correction.id, { status: 'approved' }), /已撤回/)
  assert.ok(correction.application.type === 'correction')
  assert.equal(await submitCorrection(employeeTab, employee, correction.application), '')

  const reviewed = { ...original.application, start: '2026-11-26T09:00', end: '2026-11-26T10:00' }
  assert.equal(await submitLeave(employeeTab, employee, reviewed), '')
  const reviewedId = employeeTab.getState().snapshot.requests.at(-1)!.id
  assert.equal(await reviewRequest(managerTab, manager, reviewedId, { status: 'approved' }), '')
  assert.match(await withdrawLeave(employeeTab, employee, reviewedId), /已完成審核/)
  assert.equal(employeeTab.getState().snapshot.requests.find((request) => request.id === reviewedId)?.decision?.status, 'approved')

  assert.equal(await withdrawLeave(employeeTab, employee, original.id), '')
  const saved = employeeTab.getState().snapshot.requests.find((request) => request.id === original.id)!
  assert.equal(saved.decision?.status, 'withdrawn')
  assert.deepEqual(saved.application, original.application)
  assert.match(await reviewRequest(managerTab, manager, original.id, { status: 'approved' }), /已撤回/)
  assert.match(await withdrawLeave(employeeTab, employee, original.id), /已撤回/)
  assert.deepEqual(
    employeeTab.getState().snapshot.requests.find((request) => request.id === original.id),
    saved,
  )
})

test('withdrawal releases both quotas and overlap, survives reload, and leaves attendance unchanged', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const employee = mockUsers.find((user) => user.id === 9)!
  const familyCare = {
    type: 'leave',
    leaveType: '家庭照顧假',
    start: '2026-12-01T09:00',
    end: '2026-12-09T18:00',
    reason: '',
    proof: null,
  } as const
  const nextHour = { ...familyCare, start: '2026-12-10T09:00', end: '2026-12-10T10:00' }
  const personalLeave = { ...nextHour, leaveType: '事假', end: '2026-12-18T18:00' } as const
  assert.equal(await submitLeave(store, employee, familyCare), '')
  const submitted = store.getState().snapshot.requests.at(-1)!
  const before = attendanceForEmployee(store.getState().snapshot, employee.id).records.count
  assert.match(await submitLeave(store, employee, nextHour), /家庭照顧假時數超過/)
  assert.match(await submitLeave(store, employee, personalLeave), /合計時數超過/)
  assert.equal(await withdrawLeave(store, employee, submitted.id), '')

  const restored = createAttendanceStore(storage)
  await restored.refresh()
  const snapshot = restored.getState().snapshot
  const attendance = attendanceForEmployee(snapshot, employee.id)
  assert.equal(attendance.withdrawn[0]?.id, submitted.id)
  assert.equal(
    attendance.pending.some((request) => request.id === submitted.id),
    false,
  )
  assert.equal(attendance.records.count, before)
  assert.deepEqual(attendanceNotificationsForUser(snapshot, employee.id), [])
  assert.equal(await submitLeave(restored, employee, personalLeave), '')
  assert.equal(await submitLeave(restored, employee, { ...familyCare, end: '2026-12-01T10:00' }), '')
})

// spectra-scenario: attendance-management / Reject overlapping leave
test('overlap checks the latest pending or approved leave for the same employee', async () => {
  const storage = memoryStorage()
  const firstTab = createAttendanceStore(storage)
  const secondTab = createAttendanceStore(storage)
  const employee = mockUsers.find((user) => user.id === 9)!
  const coworker = mockUsers.find((user) => user.id === 10)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const application = {
    type: 'leave',
    leaveType: '事假',
    start: '2026-11-26T09:00',
    end: '2026-11-26T12:00',
    reason: '',
    proof: null,
  } as const

  assert.equal(await submitLeave(firstTab, employee, application), '')
  const pending = firstTab.getState().snapshot.requests.at(-1)!
  const overlap = { ...application, start: '2026-11-26T11:00', end: '2026-11-26T14:00' }
  assert.match(await submitLeave(secondTab, employee, overlap), /申請重疊/)
  assert.equal(await submitLeave(secondTab, coworker, overlap), '')
  assert.equal(await reviewRequest(firstTab, manager, pending.id, { status: 'rejected', reason: '需補件' }), '')
  assert.equal(await submitLeave(secondTab, employee, application), '')
  const replacement = secondTab.getState().snapshot.requests.at(-1)!
  assert.equal(await reviewRequest(firstTab, manager, replacement.id, { status: 'approved' }), '')
  assert.match(await submitLeave(secondTab, employee, overlap), /申請重疊/)
  assert.equal(await submitLeave(secondTab, employee, { ...application, start: application.end, end: overlap.end }), '')
})

test('loading an older approval preserves its original personal leave period', async () => {
  const employee = mockUsers.find((user) => user.id === 9)!
  const legacyLeave = {
    type: 'leave',
    leaveType: '事假',
    start: '2026-11-28T09:00',
    end: '2026-11-28T10:00',
    reason: '',
    proof: null,
  } as const
  const snapshot: AttendanceSnapshot = {
    version: 1,
    records: [],
    requests: [
      {
        id: 'legacy-weekend-leave',
        employeeId: employee.id,
        submittedAt: '2026-11-20T02:00:00Z',
        application: legacyLeave,
        decision: { status: 'approved', reviewerId: 8, decidedAt: '2026-11-21T02:00:00Z' },
      },
    ],
  }
  const stored = JSON.stringify(snapshot)
  const storage = memoryStorage(stored)
  const store = createAttendanceStore(storage)
  await store.refresh()

  const restored = store.getState().snapshot
  assert.deepEqual(restored, snapshot)
  assert.equal(storage.readRaw(), stored)
  const { records } = attendanceForEmployee(restored, employee.id)
  assert.equal(records.indexOf('2026-11-28'), 0)
  assert.deepEqual(records.slice(0, 1)[0]?.leave, [{ leaveType: '事假', start: '09:00', end: '10:00' }])
  assert.match(await submitLeave(store, employee, { ...legacyLeave, leaveType: '病假' }), /時段.*重疊/)
})

test('approved family care marks only working hours and leaves the weekend available for sick leave', async () => {
  const store = createAttendanceStore(memoryStorage())
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const familyCare = {
    type: 'leave',
    leaveType: '家庭照顧假',
    start: '2026-11-27T17:00',
    end: '2026-11-30T10:00',
    reason: '',
    proof: null,
  } as const
  const weekendSickLeave = { ...familyCare, leaveType: '病假', start: '2026-11-28T09:00', end: '2026-11-28T10:00' } as const
  const overlappingSickLeave = { ...weekendSickLeave, start: '2026-11-30T09:00', end: '2026-11-30T09:30' }

  assert.equal(demoWorkHours(familyCare.start, familyCare.end), 2)
  assert.equal(await submitLeave(store, employee, familyCare), '')
  const familyCareId = store.getState().snapshot.requests.at(-1)!.id
  assert.match(await submitLeave(store, employee, overlappingSickLeave), /時段.*重疊/)
  assert.equal(await reviewRequest(store, manager, familyCareId, { status: 'approved' }), '')

  const { records } = attendanceForEmployee(store.getState().snapshot, employee.id)
  const firstDays = records.slice(0, 2).map(({ date, leave }) => ({ date, leave }))
  assert.deepEqual(firstDays, [
    { date: '2026-11-30', leave: [{ leaveType: '家庭照顧假', start: '09:00', end: '10:00' }] },
    { date: '2026-11-27', leave: [{ leaveType: '家庭照顧假', start: '17:00', end: '18:00' }] },
  ])
  assert.equal(records.indexOf('2026-11-28'), -1)
  assert.equal(records.indexOf('2026-11-29'), -1)
  assert.equal(records.indexOf('2026-11-27'), 1)
  assert.match(await submitLeave(store, employee, overlappingSickLeave), /時段.*重疊/)
  assert.equal(await submitLeave(store, employee, weekendSickLeave), '')
  const weekendId = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(await reviewRequest(store, manager, weekendId, { status: 'approved' }), '')
  const withWeekendLeave = attendanceForEmployee(store.getState().snapshot, employee.id).records
  assert.deepEqual(withWeekendLeave.slice(withWeekendLeave.indexOf('2026-11-28'), 1)[0]?.leave, [
    { leaveType: '病假', start: '09:00', end: '10:00' },
  ])
})

test('personal leave excludes the lunch break from overlap and attendance intervals', async () => {
  const store = createAttendanceStore(memoryStorage())
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const sickLeave = {
    type: 'leave',
    leaveType: '病假',
    start: '2026-12-01T12:00',
    end: '2026-12-01T13:00',
    reason: '',
    proof: null,
  } as const
  const personalLeave = { ...sickLeave, leaveType: '事假', start: '2026-12-01T11:00', end: '2026-12-01T14:00' } as const
  assert.equal(await submitLeave(store, employee, sickLeave), '')
  const sickLeaveId = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(await submitLeave(store, employee, personalLeave), '')
  const id = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(await reviewRequest(store, manager, id, { status: 'approved' }), '')
  assert.equal(await reviewRequest(store, manager, sickLeaveId, { status: 'approved' }), '')

  const { records } = attendanceForEmployee(store.getState().snapshot, employee.id)
  assert.deepEqual(records.slice(records.indexOf('2026-12-01'), 1)[0]?.leave, [
    { leaveType: '事假', start: '11:00', end: '12:00' },
    { leaveType: '病假', start: '12:00', end: '13:00' },
    { leaveType: '事假', start: '13:00', end: '14:00' },
  ])
})

test('family care uses working hours, reserves both quotas, and frees the hours on rejection', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const base = { type: 'leave', leaveType: '家庭照顧假', reason: '', proof: null } as const
  const familyCare = { ...base, start: '2026-12-01T09:00', end: '2026-12-09T18:00' }
  const nextHour = { ...base, start: '2026-12-10T09:00', end: '2026-12-10T10:00' }
  assert.equal(demoWorkHours(familyCare.start, familyCare.end), 56)
  assert.equal(demoWorkHours('2026-12-01T11:30', '2026-12-01T13:30'), 1)
  assert.match(await submitLeave(store, employee, { ...nextHour, end: '2026-12-10T09:30' }), /整小時/)
  assert.equal(await submitLeave(store, employee, familyCare), '')
  const familyCareRequest = store.getState().snapshot.requests.at(-1)!

  const freshStore = createAttendanceStore(storage)
  await freshStore.refresh()
  assert.deepEqual(freshStore.getState().snapshot.requests.at(-1), familyCareRequest)
  assert.match(await submitLeave(freshStore, employee, nextHour), /家庭照顧假時數超過.*事假（照顧家庭成員）/)
  const carePersonalLeave = { ...nextHour, leaveType: CARE_PERSONAL_LEAVE }
  assert.equal(await submitLeave(freshStore, employee, carePersonalLeave), '')
  const caseReload = createAttendanceStore(storage)
  await caseReload.refresh()
  assert.deepEqual(caseReload.getState().snapshot.requests.at(-1)?.application, {
    ...carePersonalLeave,
    scheduleVersion: LEAVE_SCHEDULE_VERSION,
  })
  const personalLeave = { ...base, leaveType: '事假', start: '2026-12-10T10:00', end: '2026-12-18T18:00' } as const
  assert.match(await submitLeave(freshStore, employee, personalLeave), /合計時數超過/)
  assert.equal(await reviewRequest(freshStore, manager, familyCareRequest.id, { status: 'rejected', reason: '日期需更正' }), '')
  assert.equal(await submitLeave(freshStore, employee, personalLeave), '')
  assert.equal(await submitLeave(freshStore, employee, { ...nextHour, start: '2027-01-04T09:00', end: '2027-01-04T10:00' }), '')
})

test('personal leave rejects empty working periods and caregiving personal leave supports hours', () => {
  assert.match(validateLeave('事假', '2026-12-05T09:00', '2026-12-05T18:00'), /沒有示範班表的工時/)
  assert.match(validateLeave('事假', '2026-12-01T12:00', '2026-12-01T13:00'), /沒有示範班表的工時/)
  assert.match(validateLeave(CARE_PERSONAL_LEAVE, '2026-12-01T10:00', '2026-12-01T10:30'), /整小時/)
  assert.equal(validateLeave(CARE_PERSONAL_LEAVE, '2026-12-01T10:00', '2026-12-01T11:00'), '')
})

test('named holidays are excluded from leave validation and workdays across complete weeks', () => {
  assert.match(validateLeave('事假', '2026-12-25T09:00', '2026-12-25T12:00'), /沒有示範班表的工時/)
  assert.equal(demoWorkHours('2026-12-20T00:00', '2027-01-04T00:00'), 64)
  assert.equal(countDemoWorkdays(Date.parse('2026-12-21') / DAY_MS, Date.parse('2027-01-03') / DAY_MS), 8)
  assert.equal(demoWorkHours('2028-01-03T09:00', '2028-01-03T18:00'), 8)
})

test('stored holiday leave keeps its original hours after approval and reload alongside new requests', async () => {
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const approved = { status: 'approved', reviewerId: 8, decidedAt: '2026-12-26T00:00:00Z' } as const
  const legacy = {
    type: 'leave',
    leaveType: '事假',
    start: '2026-12-25T09:00',
    end: '2026-12-25T18:00',
    reason: '',
    proof: null,
    workHoursOnly: true,
  } as const
  const newLeave = { ...legacy, start: '2026-12-24T17:00', end: '2026-12-28T10:00' }
  const seed = { id: 'legacy-holiday', employeeId: employee.id, submittedAt: '2026-12-20T00:00:00Z', application: legacy, decision: null }
  const snapshot: AttendanceSnapshot = { version: 1, records: [], requests: [seed] }

  for (const initialDecision of [null, approved]) {
    const storage = memoryStorage(JSON.stringify({ ...snapshot, requests: [{ ...seed, decision: initialDecision }] }))
    const store = createAttendanceStore(storage)
    await store.refresh()
    assert.equal(store.getState().error, '')
    assert.match(await submitLeave(store, employee, legacy), /沒有示範班表的工時/)
    assert.equal(await submitLeave(store, employee, newLeave), '')
    const current = store.getState().snapshot.requests.at(-1)!
    assert.equal(current.application.type, 'leave')
    assert.equal(current.application.scheduleVersion, LEAVE_SCHEDULE_VERSION)
    assert.match(await submitLeave(store, employee, { ...newLeave, start: '2026-12-28T09:30' }), /時段.*重疊/)
    if (!initialDecision) assert.equal(await reviewRequest(store, manager, seed.id, { status: 'approved' }), '')
    assert.equal(await reviewRequest(store, manager, current.id, { status: 'approved' }), '')

    const reloaded = createAttendanceStore(storage)
    await reloaded.refresh()
    const saved = reloaded.getState().snapshot
    const [oldRequest, newRequest] = saved.requests
    assert.deepEqual(oldRequest.application, legacy)
    assert.deepEqual(newRequest.application, { ...newLeave, scheduleVersion: LEAVE_SCHEDULE_VERSION })
    assert.equal(formatLeaveQuotaHours(legacy), '8 小時')
    assert.equal(formatLeaveQuotaHours({ ...newLeave, scheduleVersion: LEAVE_SCHEDULE_VERSION }), '2 小時')
    const { records } = attendanceForEmployee(saved, employee.id)
    assert.deepEqual(
      records.slice(0, 3).map(({ date, leave }) => [date, leave.map(({ start, end }) => `${start}–${end}`)]),
      [
        ['2026-12-28', ['09:00–10:00']],
        ['2026-12-25', ['09:00–12:00', '13:00–18:00']],
        ['2026-12-24', ['17:00–18:00']],
      ],
    )
    assert.equal(records.count, 3)
    assert.equal(records.indexOf('2026-12-25'), 1)
  }

  const older = { ...seed, id: 'prior-quota', application: { ...legacy, start: '2026-12-01T09:00', end: '2026-12-17T18:00' } }
  const quota = { ...snapshot, requests: [seed, older] }
  const versioned = { ...newLeave, scheduleVersion: LEAVE_SCHEDULE_VERSION }
  assert.equal(validateLeaveQuota({ ...quota, requests: [older] }, employee.id, versioned), '')
  assert.match(validateLeaveQuota(quota, employee.id, versioned), /合計時數超過/)
})

test('holiday rules are separate from personal quotas and preserve calendar-day leave', async () => {
  const store = createAttendanceStore(memoryStorage())
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  const leave = { type: 'leave', start: '2026-12-25T09:00', end: '2026-12-25T18:00', reason: '', proof: null } as const
  for (const leaveType of ['病假', '特休', '補休'] as const) {
    assert.match(validateLeave(leaveType, leave.start, leave.end), /放假日/)
    assert.match(await submitLeave(store, employee, { ...leave, leaveType }), /放假日/)
  }
  assert.equal(validateLeave('育兒假', '2027-01-01T00:00', '2027-01-02T00:00'), '')
  assert.equal(validateLeave('產假', leave.start, leave.end), '')
  assert.equal(await submitLeave(store, employee, { ...leave, leaveType: '特休', start: '2026-12-24T17:00', end: '2026-12-26T10:00' }), '')
  const id = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(await reviewRequest(store, manager, id, { status: 'approved' }), '')
  const { records } = attendanceForEmployee(store.getState().snapshot, employee.id, '2026-12')
  assert.equal(records.indexOf('2026-12-25'), -1)
  assert.deepEqual(
    records.slice(0, 2).map(({ date }) => date),
    ['2026-12-26', '2026-12-24'],
  )
})

test('caregiving leave requires whole working hours in each year it covers', async () => {
  const employee = mockUsers.find((user) => user.id === 9)!
  const start = '2026-12-31T17:30'
  const end = '2027-01-04T09:30'
  assert.equal(demoWorkHours(start, end), 1)

  for (const leaveType of ['家庭照顧假', CARE_PERSONAL_LEAVE] as const) {
    const store = createAttendanceStore(memoryStorage())
    const before = store.getState().snapshot
    const application = { type: 'leave', leaveType, start, end, reason: '', proof: null } as const
    assert.match(validateLeave(leaveType, start, end), /2026 年.*整小時/)
    assert.match(await submitLeave(store, employee, application), /2026 年.*整小時/)
    assert.deepEqual(store.getState().snapshot, before)

    const wholeHours = { ...application, start: '2026-12-31T17:00', end: '2027-01-04T10:00' }
    assert.match(validateLeave(leaveType, wholeHours.start, end), /2027 年.*整小時/)
    assert.equal(await submitLeave(store, employee, wholeHours), '')
    assert.deepEqual(store.getState().snapshot.requests.at(-1)?.application, { ...wholeHours, scheduleVersion: LEAVE_SCHEDULE_VERSION })
  }

  assert.equal(validateLeave('家庭照顧假', '2026-12-31T17:00', '2027-01-01T00:00'), '')
  assert.equal(validateLeave('事假', start, '2027-01-01T09:45'), '')
})

test('missing childcare leave fields ask for dates while timed leave asks for times', () => {
  assert.equal(validateLeave('育兒假', '', ''), '請輸入有效的開始與結束日期。')
  assert.equal(validateLeave('育兒假', '', '2027-01-05T00:00'), '請輸入有效的開始與結束日期。')
  assert.equal(validateLeave('育兒假', '2027-01-04T00:00', ''), '請輸入有效的開始與結束日期。')
  assert.equal(validateLeave('事假', '', ''), '請輸入有效的開始與結束時間。')
})

test('childcare leave takes whole days from its start date and displays the inclusive period', () => {
  assert.match(validateLeave('育兒假', '2026-12-31T00:00', '2027-01-01T00:00'), /2027\/01\/01/)
  assert.match(validateLeave('育兒假', '2027-01-01T09:00', '2027-01-01T12:00'), /整日/)
  const start = '2027-01-04T00:00'
  const end = '2027-01-05T00:00'
  assert.equal(validateLeave('育兒假', start, end), '')
  const application = { type: 'leave', leaveType: '育兒假', start, end, reason: '', proof: null } as const
  assert.equal(applicationPeriod(application), '2027/01/04')
  assert.equal(applicationPeriod({ ...application, end: '2027-01-06T00:00' }), '2027/01/04–2027/01/05')
  assert.match(leavePolicyNote('婚假'), /登記日及已休日數/)
  assert.match(leavePolicyNote('產假'), /8 週延長為 14 週.*跨新制/)
})

test('saving never replaces an unreadable stored snapshot with demo data', async () => {
  const value = '{"version":2}'
  const storage = memoryStorage(value)
  const store = createAttendanceStore(storage)
  assert.match(await store.update((snapshot) => snapshot), /無法儲存/)
  assert.equal(storage.readRaw(), value)
})

test('approved leave displays each covered day, preserves punches, and excludes midnight at the end', () => {
  const store = createAttendanceStore(memoryStorage())
  const initial = store.getState().snapshot
  const seed = initial.requests[0]
  assert.equal(seed.application.type, 'leave')
  const sickLeave = { ...seed.application, leaveType: '病假' } as const
  const approved = { status: 'approved', reviewerId: 8, decidedAt: '2026-11-30T02:00:00Z' } as const
  const sample = {
    ...initial,
    requests: [
      { ...seed, decision: approved, application: { ...sickLeave, start: '2026-11-19T13:00', end: '2026-11-22T00:00' } },
      {
        ...seed,
        id: 'overlap',
        decision: approved,
        application: { ...sickLeave, start: '2026-11-20T14:00', end: '2026-11-20T16:00' },
      },
    ],
  }
  const { records, completedDays, anomalies } = attendanceForEmployee(sample, 9)
  assert.equal(records.count, 9)
  const [saturday, friday, thursday] = records.slice(0, 3)
  assert.equal(saturday.date, '2026-11-21')
  assert.deepEqual(saturday.leave, [{ leaveType: '病假', start: '00:00', end: '24:00' }])
  assert.equal(friday.clockIn, '09:02')
  assert.deepEqual(friday.leave, [
    { leaveType: '病假', start: '00:00', end: '24:00' },
    { leaveType: '病假', start: '14:00', end: '16:00' },
  ])
  assert.equal(thursday.clockOut, '18:10')
  assert.deepEqual(thursday.leave, [{ leaveType: '病假', start: '13:00', end: '24:00' }])
  assert.equal(records.indexOf('2026-11-22'), -1)
  assert.equal(completedDays, 6)
  assert.equal(anomalies, 2)
})

test('managers and administrators follow leave routing for corrections and cannot review their own requests', async () => {
  const store = createAttendanceStore(memoryStorage())
  const admin = mockUsers.find((user) => user.id === 1)!
  const hr = mockUsers.find((user) => user.id === 2)!
  const manager = mockUsers.find((user) => user.id === 8)!
  const clockIn = { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' } as const
  const clockOut = { type: 'correction', date: '2026-11-18', punch: 'clockOut', time: '18:00' } as const
  const approve = { status: 'approved' } as const

  assert.equal(await submitCorrection(store, manager, clockIn), '')
  const managerRequest = store.getState().snapshot.requests.at(-1)!
  assert.match(await submitCorrection(store, manager, clockIn), /已有待審核/)
  assert.match(await reviewRequest(store, admin, managerRequest.id, approve), /無法審核/)
  assert.equal(await reviewRequest(store, hr, managerRequest.id, approve), '')

  assert.equal(await submitCorrection(store, hr, clockOut), '')
  const hrRequest = store.getState().snapshot.requests.at(-1)!
  assert.match(await reviewRequest(store, hr, hrRequest.id, approve), /無法審核/)
  assert.match(await reviewRequest(store, manager, hrRequest.id, approve), /無法審核/)
  assert.equal(await submitCorrection(store, admin, clockIn), '')
  const adminRequest = store.getState().snapshot.requests.at(-1)!
  assert.match(await reviewRequest(store, admin, adminRequest.id, approve), /無法審核/)
  assert.match(await reviewRequest(store, manager, adminRequest.id, approve), /無法審核/)
  assert.equal(await reviewRequest(store, hr, adminRequest.id, approve), '')
  assert.equal(await reviewRequest(store, admin, hrRequest.id, approve), '')
  const { snapshot } = store.getState()
  assert.equal(attendanceForEmployee(snapshot, admin.id).records.slice(0, 1)[0].clockIn, '09:00')
  assert.equal(attendanceForEmployee(snapshot, manager.id).records.slice(0, 1)[0].clockIn, '09:00')
  assert.equal(attendanceForEmployee(snapshot, hr.id).records.slice(1, 1)[0].clockOut, '18:00')
})

test('an approved correction cannot be resubmitted against the original missing record', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const application = { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' } as const
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 2)!
  assert.equal(await submitCorrection(store, employee, application), '')
  const id = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(await reviewRequest(store, manager, id, { status: 'approved' }), '')
  assert.match(await submitCorrection(store, employee, application), /已完成補登/)
  assert.equal(store.getState().snapshot.requests.length, 2)
})

test('local proofs reject an oversized or mismatched file before decoding it', async () => {
  const bytes = new Uint8Array(PROOF_LIMIT)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  await assert.rejects(readProof(new File([bytes, 'x'], '證明.png', { type: 'image/png' })), /256 KiB/)
  await assert.rejects(readProof(new File([bytes], '證明.pdf', { type: 'application/pdf' })), /PDF、PNG 或 JPEG/)
})

// 單頁測試 PDF 的開啟密碼為 attendance-test。
test('password-protected PDF proof prompts for an unprotected copy', async () => {
  const bytes = await readFile(new URL('./fixtures/attendance-password-protected.pdf', import.meta.url))
  const proof = new File([bytes], '加密證明.pdf', { type: 'application/pdf' })
  await assert.rejects(readProof(proof), { message: '請選擇無密碼保護的 PDF。' })
})

test('previously stored large proofs remain readable and cannot be submitted with new requests', async () => {
  const store = createAttendanceStore(memoryStorage())
  const { snapshot } = store.getState()
  const request = snapshot.requests[0]
  assert.equal(request.application.type, 'leave')
  const bytes = Buffer.alloc(PROOF_LIMIT + 1)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  const application = {
    ...request.application,
    proof: { name: '舊證明.png', type: 'image/png', data: bytes.toString('base64') },
  } as const
  const stored = JSON.stringify({ ...snapshot, requests: [{ ...request, application }] })
  const reloaded = createAttendanceStore(memoryStorage(stored))
  await reloaded.refresh()
  assert.equal(reloaded.getState().error, '')
  assert.deepEqual(reloaded.getState().snapshot.requests[0].application, application)

  const employee = mockUsers.find((user) => user.id === request.employeeId)!
  assert.match(await submitLeave(reloaded, employee, application), /有效的證明文件/)
  assert.equal(reloaded.getState().snapshot.requests.length, 1)
})

// spectra-scenario: attendance-management / Reject without changing attendance
test('only the applicant receives the persisted decision and its rejection reason', async () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(storage)
  const request = store.getState().snapshot.requests[0]
  const hrManager = mockUsers.find((user) => user.id === 2)!
  assert.deepEqual(attendanceNotificationsForUser(store.getState().snapshot, 9), [])
  assert.equal(await reviewRequest(store, hrManager, request.id, { status: 'rejected', reason: '請補充證明。' }), '')

  const reloaded = createAttendanceStore(storage)
  await reloaded.refresh()
  const snapshot = reloaded.getState().snapshot
  const notices = attendanceNotificationsForUser(snapshot, 9)
  assert.equal(notices.length, 1)
  assert.equal(notices[0].id, request.id)
  assert.equal(notices[0].title, '請假｜事假已駁回')
  assert.equal(notices[0].message, '駁回原因：請補充證明。')
  assert.deepEqual(attendanceNotificationsForUser(snapshot, 10), [])
})
