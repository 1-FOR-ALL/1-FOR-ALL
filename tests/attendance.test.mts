import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../src/mocks/users.ts'
import { reviewRequest, submitCorrection, submitLeave } from '../src/features/attendance/actions.ts'
import { PROOF_LIMIT, STORAGE_KEY } from '../src/features/attendance/model.ts'
import { attendanceNotificationsForUser } from '../src/features/attendance/notifications.ts'
import { readProof } from '../src/features/attendance/proof.ts'
import { attendanceForEmployee } from '../src/features/attendance/queries.ts'
import { createAttendanceStore } from '../src/features/attendance/storage.ts'

function memoryStorage(initial: string | null = null) {
  let saved = initial
  let failWrites = false
  return {
    getItem: (key: string) => (key === STORAGE_KEY ? saved : null),
    setItem(key: string, value: string) {
      assert.equal(key, STORAGE_KEY)
      if (failWrites) throw new Error('quota')
      saved = value
    },
    rejectWrites() {
      failWrites = true
    },
  }
}

test('demo fixtures leave both missing punches available for submission', () => {
  const store = createAttendanceStore(() => memoryStorage())
  const { records, requests } = store.getState().snapshot
  assert.equal(records.length, 8)
  assert.equal(records.find((record) => record.date === '2026-11-19')?.clockIn, null)
  assert.equal(records.find((record) => record.date === '2026-11-18')?.clockOut, null)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].decision, null)
})

test('loads and preserves the most recently committed snapshot', () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(() => storage)
  const edited = { ...store.getState().snapshot, requests: [] }
  const observed: unknown[] = []
  const unsubscribe = store.subscribe(() => observed.push(store.getState().snapshot))
  assert.equal(store.commit(edited), true)
  unsubscribe()
  assert.deepEqual(observed, [edited])
  assert.deepEqual(createAttendanceStore(() => storage).getState(), { snapshot: edited, error: '' })
})

// spectra-scenario: attendance-management / Save failure leaves the request uncommitted
test('a failed save retains the previous active and persisted state and reports failure', () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(() => storage)
  const previous = { ...store.getState().snapshot, requests: [] }
  assert.equal(store.commit(previous), true)
  storage.rejectWrites()
  assert.equal(store.commit({ ...previous, records: [] }), false)
  assert.deepEqual(store.getState().snapshot, previous)
  assert.ok(store.getState().error)
  assert.deepEqual(createAttendanceStore(() => storage).getState().snapshot, previous)
})

test('unreadable and unsupported snapshots fall back to fixtures with an error', () => {
  for (const value of ['{', '{"version":2}', '{"version":1,"records":[null],"requests":[]}']) {
    const { snapshot, error } = createAttendanceStore(() => memoryStorage(value)).getState()
    assert.equal(snapshot.records.length, 8)
    assert.ok(error)
  }
  assert.ok(
    createAttendanceStore(() => {
      throw new Error('storage unavailable')
    }).getState().error,
  )
})

// spectra-scenario: attendance-management / Repeat the same review confirmation
test('review commits one eligible final decision and rejects any repeated decision', () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(() => storage)
  const { id } = store.getState().snapshot.requests[0]
  const salesManager = mockUsers.find((user) => user.id === 8)!
  const financeManager = mockUsers.find((user) => user.id === 5)!
  assert.ok(reviewRequest(store, financeManager, id, { status: 'approved' }))
  assert.equal(store.getState().snapshot.requests[0].decision, null)
  assert.ok(reviewRequest(store, salesManager, id, { status: 'rejected', reason: '   ' }))
  assert.equal(store.getState().snapshot.requests[0].decision, null)
  assert.equal(reviewRequest(store, salesManager, id, { status: 'rejected', reason: ' 請補充資料。 ' }), '')
  const given = store.getState().snapshot.requests[0].decision
  assert.equal(given?.status, 'rejected')
  if (given?.status === 'rejected') assert.equal(given.reason, '請補充資料。')
  assert.ok(reviewRequest(store, salesManager, id, { status: 'approved' }))
  assert.deepEqual(store.getState().snapshot.requests[0].decision, given)
  assert.deepEqual(createAttendanceStore(() => storage).getState().snapshot.requests[0].decision, given)
})

test('approved leave displays each covered day, preserves punches, and excludes midnight at the end', () => {
  const store = createAttendanceStore(() => memoryStorage())
  const initial = store.getState().snapshot
  const seed = initial.requests[0]
  assert.equal(seed.application.type, 'leave')
  const approved = { status: 'approved', reviewerId: 8, decidedAt: '2026-11-30T02:00:00Z' } as const
  const sample = {
    ...initial,
    requests: [
      { ...seed, decision: approved, application: { ...seed.application, start: '2026-11-19T13:00', end: '2026-11-22T00:00' } },
      {
        ...seed,
        id: 'overlap',
        decision: approved,
        application: { ...seed.application, start: '2026-11-20T14:00', end: '2026-11-20T16:00' },
      },
    ],
  }
  const { records, completedDays, anomalies } = attendanceForEmployee(sample, 9)
  assert.equal(records.count, 9)
  const [saturday, friday, thursday] = records.slice(0, 3)
  assert.equal(saturday.date, '2026-11-21')
  assert.deepEqual(saturday.leave, [{ leaveType: '事假', start: '00:00', end: '24:00' }])
  assert.equal(friday.clockIn, '09:02')
  assert.deepEqual(friday.leave, [
    { leaveType: '事假', start: '00:00', end: '24:00' },
    { leaveType: '事假', start: '14:00', end: '16:00' },
  ])
  assert.equal(thursday.clockOut, '18:10')
  assert.deepEqual(thursday.leave, [{ leaveType: '事假', start: '13:00', end: '24:00' }])
  assert.equal(records.indexOf('2026-11-22'), -1)
  assert.equal(completedDays, 6)
  assert.equal(anomalies, 2)
})

test('an approved correction cannot be resubmitted against the original missing record', () => {
  const store = createAttendanceStore(() => memoryStorage())
  const application = { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' } as const
  const employee = mockUsers.find((user) => user.id === 9)!
  const manager = mockUsers.find((user) => user.id === 8)!
  assert.equal(submitCorrection(store, employee, application), '')
  const id = store.getState().snapshot.requests.at(-1)!.id
  assert.equal(reviewRequest(store, manager, id, { status: 'approved' }), '')
  assert.ok(submitCorrection(store, employee, application))
  assert.equal(store.getState().snapshot.requests.length, 2)
})

test('local proofs accept exactly the size limit and reject an oversized or mismatched file', async () => {
  const bytes = new Uint8Array(PROOF_LIMIT)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  const proof = await readProof(new File([bytes], '證明.png', { type: 'image/png' }))
  assert.equal(proof.type, 'image/png')
  assert.equal(atob(proof.data).length, PROOF_LIMIT)
  await assert.rejects(readProof(new File([bytes, 'x'], '證明.png', { type: 'image/png' })), /256 KiB/)
  await assert.rejects(readProof(new File([bytes], '證明.pdf', { type: 'application/pdf' })), /PDF、PNG 或 JPEG/)
})

test('previously stored large proofs remain readable and cannot be submitted with new requests', () => {
  const store = createAttendanceStore(() => memoryStorage())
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
  const reloaded = createAttendanceStore(() => memoryStorage(stored))
  assert.equal(reloaded.getState().error, '')
  assert.deepEqual(reloaded.getState().snapshot.requests[0].application, application)

  const employee = mockUsers.find((user) => user.id === request.employeeId)!
  assert.match(submitLeave(reloaded, employee, application), /有效的證明文件/)
  assert.equal(reloaded.getState().snapshot.requests.length, 1)
})

// spectra-scenario: attendance-management / Reject without changing attendance
test('only the applicant receives the persisted decision and its rejection reason', () => {
  const storage = memoryStorage()
  const store = createAttendanceStore(() => storage)
  const request = store.getState().snapshot.requests[0]
  const salesManager = mockUsers.find((user) => user.id === 8)!
  assert.deepEqual(attendanceNotificationsForUser(store.getState().snapshot, 9), [])
  assert.equal(reviewRequest(store, salesManager, request.id, { status: 'rejected', reason: '請補充證明。' }), '')

  const snapshot = createAttendanceStore(() => storage).getState().snapshot
  const notices = attendanceNotificationsForUser(snapshot, 9)
  assert.equal(notices.length, 1)
  assert.equal(notices[0].id, request.id)
  assert.equal(notices[0].title, '請假｜事假已駁回')
  assert.equal(notices[0].message, '駁回原因：請補充證明。')
  assert.deepEqual(attendanceNotificationsForUser(snapshot, 10), [])
})
