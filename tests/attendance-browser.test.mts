import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { crc32 } from 'node:zlib'
import {
  LEAVE_SCHEDULE_VERSION,
  PROOF_LIMIT,
  STORAGE_KEY,
  type Application,
  type AttendanceRequest,
} from '../src/features/attendance/model.ts'
import { readStoredSnapshot } from '../src/features/attendance/storage.ts'

const browserExecutable = process.env.ATTENDANCE_BROWSER
const appUrl = process.env.ATTENDANCE_URL ?? 'http://127.0.0.1:5173/attendance'
// 未登入時需登入頁面會導到 /login，所以先開登入頁寫入登入者（管理員），再前往要測的頁面
const signInUrl = new URL('/login', appUrl).href
const AUTH_STORAGE_KEY = 'eip.auth.v1'
let browser: ReturnType<typeof spawn>
let profile: string
let debugPort: string
let socket: WebSocket
let browserSocket: WebSocket | undefined
let requestId = 0
type DevToolsResult = Record<string, unknown>

async function waitFor<T>(read: () => Promise<T>, description: string): Promise<NonNullable<T>> {
  let lastError: unknown
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const value = await read()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await delay(100)
  }
  throw new Error(description, { cause: lastError })
}

async function send(method: string, params: DevToolsResult = {}, connection = socket): Promise<DevToolsResult> {
  const id = ++requestId
  return new Promise((resolveResult, reject) => {
    const timeout = setTimeout(() => {
      connection.removeEventListener('message', receive)
      reject(new Error(`Browser did not respond to ${method}`))
    }, 20000)
    function receive(event: MessageEvent) {
      const message = JSON.parse(String(event.data))
      if (message.id !== id) return
      clearTimeout(timeout)
      connection.removeEventListener('message', receive)
      if (message.error) reject(new Error(message.error.message))
      else resolveResult(message.result)
    }
    connection.addEventListener('message', receive)
    connection.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate<T>(callback: (label: string) => T, label = ''): Promise<Awaited<T>> {
  const response = await send('Runtime.evaluate', {
    expression: `(${callback.toString()})(${JSON.stringify(label)})`,
    returnByValue: true,
    awaitPromise: true,
  })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
  return (response.result as { value: Awaited<T> }).value
}

async function chooseUser(id: number) {
  await send('Runtime.evaluate', {
    expression: `(() => {
      const control = Array.from(document.querySelectorAll('label select'))
        .find((item) => item.closest('label').textContent.trim().startsWith('開發用角色切換'));
      control.value = ${id};
      control.dispatchEvent(new Event('change', { bubbles: true }));
    })()`,
  })
}

async function mainHeading() {
  return evaluate(() => document.querySelector('main h1')?.textContent ?? '')
}

async function capture(name: string) {
  const folder = process.env.ATTENDANCE_SCREENSHOTS
  if (!folder) return
  const response = await send('Page.captureScreenshot', { format: 'png' })
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, `${name}.png`), Buffer.from(String(response.data), 'base64'))
}

async function connectToPage(matches: (tab: { id: string; url: string }) => boolean) {
  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
    const tabs = (await response.json()) as { id: string; type: string; url: string; webSocketDebuggerUrl: string }[]
    return tabs.find((tab) => tab.type === 'page' && matches(tab))
  }, 'Browser did not start a page')
  return connect(target.webSocketDebuggerUrl)
}

async function connect(url: string) {
  const connection = new WebSocket(url)
  await once(connection, 'open')
  return connection
}

before(async () => {
  if (!browserExecutable) return
  profile = await mkdtemp(join(tmpdir(), 'eip-attendance-browser-'))
  browser = spawn(
    browserExecutable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profile}`,
      signInUrl,
    ],
    { stdio: 'ignore', windowsHide: true },
  )
  debugPort = await waitFor(async () => {
    if (browser.exitCode !== null) throw new Error(`Browser exited with ${browser.exitCode}`)
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]
  }, 'Browser did not publish its debugging port')
  const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
  browserSocket = await connect((await version.json()).webSocketDebuggerUrl)
  socket = await connectToPage((tab) => tab.url === signInUrl)
  await waitFor(
    async () => evaluate(() => location.pathname === '/login' && document.readyState !== 'loading'),
    'Sign-in page did not load',
  )
  await send('Runtime.evaluate', { expression: `localStorage.setItem(${JSON.stringify(AUTH_STORAGE_KEY)}, '1')` })
  await send('Page.navigate', { url: appUrl })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1024,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await waitFor(async () => evaluate(() => Boolean(document.querySelector('label:has(select) select'))), 'App did not load')
})

after(async () => {
  if (browser?.pid && browser.exitCode === null) {
    if (browserSocket?.readyState === WebSocket.OPEN) {
      const exited = once(browser, 'exit')
      browserSocket.send(JSON.stringify({ id: ++requestId, method: 'Browser.close' }))
      await Promise.race([exited, delay(3000)])
    }
    if (browser.exitCode === null) {
      browser.kill()
      await Promise.race([once(browser, 'exit'), delay(2000)])
    }
  }
  browserSocket?.close()
  socket?.close()
  if (profile && dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith('eip-attendance-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

const skip = browserExecutable ? false : 'Set ATTENDANCE_BROWSER to a Chromium browser and run the Vite dev server'
const skipSharedNotifications =
  skip ||
  (process.env.ATTENDANCE_SHARED_NOTIFICATIONS !== '1' &&
    'Set ATTENDANCE_SHARED_NOTIFICATIONS=1 with the shared notification branch applied')
const proofName = '事假證明.png'
const pngContent = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4+vXrfwAJoQPf1gvoUgAAAABJRU5ErkJggg=='

function pngAtProofLimit() {
  const png = Buffer.from(pngContent, 'base64')
  const chunk = Buffer.alloc(PROOF_LIMIT - png.length, 'a')
  chunk.writeUInt32BE(chunk.length - 12, 0)
  chunk.write('tEXtproof\0', 4, 'ascii')
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
  // Put the text chunk immediately before IEND so the image stays valid.
  return Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]).toString('base64')
}

function proofPdfContent(middlePage: 'readable' | 'damaged') {
  const page = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    page,
    middlePage === 'damaged' ? '<< /Type /Pages /Count 1 /Kids [7 0 R] >>' : page,
    page,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'ascii').toString('base64')
}

function pendingRequest(id: string, application: Application): AttendanceRequest {
  return { id, application, employeeId: 9, submittedAt: '2026-11-28T09:00:00.000Z', decision: null }
}

const missingClockIn = pendingRequest('test-clock-in', { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' })
const missingClockOut = pendingRequest('test-clock-out', { type: 'correction', date: '2026-11-18', punch: 'clockOut', time: '18:05' })
const leaveWithProof = pendingRequest('test-leave-with-proof', {
  type: 'leave',
  leaveType: '事假',
  start: '2026-11-27T13:00',
  end: '2026-11-27T18:00',
  reason: '',
  proof: { name: proofName, type: 'image/png', data: pngContent },
})
const leaveWithoutProof = pendingRequest('test-leave-without-proof', {
  type: 'leave',
  leaveType: '事假',
  start: '2026-11-26T13:00',
  end: '2026-11-26T18:00',
  reason: '',
  proof: null,
})
const pendingReviews = [missingClockIn, missingClockOut, leaveWithProof, leaveWithoutProof]
const decision = { reviewerId: 2, decidedAt: '2026-11-30T10:00:00.000Z' }
const approvedClockIn: AttendanceRequest = { ...missingClockIn, decision: { ...decision, status: 'approved' } }
const rejectedClockOut: AttendanceRequest = {
  ...missingClockOut,
  decision: { ...decision, status: 'rejected', reason: '請核對實際時間。' },
}

/**
 * 清掉這個分頁的登出標記（sessionStorage 與 window.name 的備援，見 src/auth/signOutMarker.ts）。
 * 封鎖 localStorage 時切換角色存不進登入者，會在這個分頁記下「已登出、只在目前頁面登入」；
 * 不清掉的話，之後的案例即使重寫登入者，重新整理後還是會被導到登入頁
 */
async function resetSignOutMarker() {
  await evaluate(() => {
    sessionStorage.removeItem('eip.auth.signedOut.v1')
    window.name = window.name.replace(/^eip\.auth\.signedOut\.v1=[01]:\d+(?:\n|$)/, '')
  })
}

async function startAttendanceReload() {
  await evaluate(() => {
    Object.assign(window, { attendanceReloadMarker: true })
  })
  await send('Page.reload')
}

async function reloadAttendance() {
  await startAttendanceReload()
  await waitFor(
    async () => evaluate(() => !('attendanceReloadMarker' in window) && Boolean(document.querySelector('main h1'))),
    'Attendance did not reload',
  )
}

async function seedAttendance(...requests: AttendanceRequest[]) {
  await evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('eip-attendance')
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
      }),
  )
  const demo = readStoredSnapshot(undefined)
  const snapshot = JSON.stringify({ ...demo, requests: [...demo.requests, ...requests] })
  const response = await send('Runtime.evaluate', {
    expression: `localStorage.setItem(${JSON.stringify(AUTH_STORAGE_KEY)}, '1');
      localStorage.setItem(${JSON.stringify(STORAGE_KEY)}, ${JSON.stringify(snapshot)});`,
  })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
  await resetSignOutMarker()
  await reloadAttendance()
  await waitFor(
    () => evaluate(() => localStorage.getItem('eip.attendance.v1') === null),
    'Attendance did not migrate records from localStorage',
  )
}

async function persistedRequests(): Promise<AttendanceRequest[]> {
  const response = await send('Runtime.evaluate', {
    expression: `import('/src/features/attendance/indexedAttendanceStorage.ts').then(({ indexedAttendanceStorage }) =>
      indexedAttendanceStorage.transact((snapshot) => snapshot.requests))`,
    returnByValue: true,
    awaitPromise: true,
  })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
  return (response.result as { value: AttendanceRequest[] }).value
}

async function approvePersistedRequest(id: string) {
  const response = await send('Runtime.evaluate', {
    expression: `(async () => {
      const [{ reviewRequest }, { createAttendanceStore }, { indexedAttendanceStorage }, { mockUsers }] = await Promise.all([
        import('/src/features/attendance/actions.ts'),
        import('/src/features/attendance/storage.ts'),
        import('/src/features/attendance/indexedAttendanceStorage.ts'),
        import('/src/mocks/users.ts'),
      ])
      const manager = mockUsers.find((user) => user.id === ${decision.reviewerId});
      if (!manager) throw new Error('The test manager was not found');
      return reviewRequest(createAttendanceStore(indexedAttendanceStorage), manager, ${JSON.stringify(id)}, { status: 'approved' });
    })()`,
    awaitPromise: true,
    returnByValue: true,
  })
  assert.equal(response.exceptionDetails, undefined)
  assert.equal((response.result as { value?: string }).value, '')
}

async function clickAttendanceButton(label: string) {
  const expression = `(() => {
    const scope = document.querySelector('[role="dialog"]') ?? document.querySelector('main');
    const button = Array.from(scope.querySelectorAll('button')).find(
      (item) => (item.getAttribute('aria-label') || item.textContent.trim()) === ${JSON.stringify(label)}
    );
    if (!button || button.disabled) throw new Error('Attendance button unavailable');
    button.focus();
    button.click();
  })()`
  const response = await send('Runtime.evaluate', { expression })
  assert.equal(response.exceptionDetails, undefined, `Could not click "${label}"`)
  await waitFor(async () => evaluate(() => !document.querySelector('[role="dialog"] [aria-busy="true"]')), 'Attendance save did not finish')
}

async function chooseLeaveType(label: string) {
  await clickAttendanceButton('假別')
  const expression = `(() => {
    const options = document.querySelectorAll('[role="dialog"] [role="option"]');
    const option = Array.from(options).find((item) => item.textContent.trim() === ${JSON.stringify(label)});
    if (!option) throw new Error('Leave type unavailable');
    option.click();
  })()`
  const response = await send('Runtime.evaluate', { expression })
  assert.equal(response.exceptionDetails, undefined, `Could not choose "${label}"`)
}

async function clickRequestAction(rowText: string, action: string) {
  const expression = `Array.from(document.querySelectorAll('main tbody tr'))
    .find((row) => row.textContent.includes(${JSON.stringify(rowText)}))
    ?.querySelectorAll('button')
    .values().find((button) => button.textContent.trim() === ${JSON.stringify(action)})?.click()`
  const response = await send('Runtime.evaluate', { expression })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
}

async function setField(selector: string, value: string) {
  const expression = `(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set;
    setter.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    if (field.tagName !== 'SELECT') field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`
  const response = await send('Runtime.evaluate', { expression })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
}

async function clickControl(selector: string) {
  const response = await send('Runtime.evaluate', {
    expression: `(() => {
      const control = document.querySelector(${JSON.stringify(selector)});
      control.focus();
      control.click();
    })()`,
  })
  assert.equal(response.exceptionDetails, undefined, `Could not click ${selector}`)
}

async function setLeaveDateTime(name: 'start' | 'end', value: string) {
  const [date, time] = value.split('T')
  const [hour, minute] = time.split(':')
  const period = Number(hour) < 12 ? 'am' : 'pm'
  await setField(`[role="dialog"] input[name="${name}"]`, date)
  await setField(`[role="dialog"] select[name="${name}-period"]`, period)
  await setField(`[role="dialog"] select[name="${name}-hour"]`, String(Number(hour) % 12 || 12).padStart(2, '0'))
  await setField(`[role="dialog"] select[name="${name}-minute"]`, minute)
}

async function readLeaveFields() {
  return evaluate(() =>
    ['start', 'end'].map((name) => {
      const dialog = document.querySelector('[role="dialog"]')!
      const date = dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
      const hour = dialog.querySelector<HTMLSelectElement>(`select[name="${name}-hour"]`)
      const minute = dialog.querySelector<HTMLSelectElement>(`select[name="${name}-minute"]`)
      const period = dialog.querySelector<HTMLSelectElement>(`select[name="${name}-period"]`)?.selectedOptions[0]?.label
      return { date: date.value, ...(hour && { period, hour: hour.value, minute: minute?.value }) }
    }),
  )
}

async function selectProof(name: string, type: string, base64: string) {
  const expression = `(() => {
    const field = document.querySelector('[role="dialog"] input[type="file"]');
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(base64)}), (byte) => byte.charCodeAt(0))],
      ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
    field.files = transfer.files;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`
  const response = await send('Runtime.evaluate', { expression })
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails))
}

// spectra-scenario: attendance-management / Open attendance as an administrator
test('existing route opens the current role’s attendance view', { skip }, async () => {
  await seedAttendance()
  assert.equal(await mainHeading(), '出缺勤管理首頁')
  assert.match(await evaluate(() => document.querySelector('main h2')?.textContent ?? ''), /出缺勤總覽/)
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('main select[name="department"]')?.value), '')
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('main select[name="employee"]')?.value), '')
  assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('main input[type="month"]')?.value), '')
  await assertAdminResultsHidden()
  assert.equal(await evaluate(() => document.querySelectorAll('main table button, main button[aria-label="請假申請"]').length), 0)
  await chooseUser(9)
  assert.equal(await mainHeading(), '出缺勤管理首頁')
  await clickAttendanceButton('待審核申請')
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"]'))))
  await chooseUser(2)
  assert.equal(await mainHeading(), '出缺勤審核管理（人資主管）')
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"]').length), 0)
})

test('administrator attendance tabs can be scrolled into view and clicked at 320 px', { skip }, async () => {
  await seedAttendance()
  const viewports = { width: 320, height: 800, deviceScaleFactor: 1, mobile: false }
  const views = [
    { tab: '出缺勤審核', heading: '待審核申請' },
    { tab: '我的出缺勤', heading: '我的出缺勤' },
    { tab: '總覽', heading: '出缺勤總覽' },
  ]

  try {
    await send('Emulation.setDeviceMetricsOverride', viewports)
    for (const sidebarExpanded of [true, false]) {
      for (const { tab, heading } of views) {
        await evaluate((label) => {
          const button = [...document.querySelectorAll<HTMLButtonElement>('header [role="tab"] button')].find(
            (item) => item.textContent === label,
          )
          button?.scrollIntoView({ block: 'nearest', inline: 'center' })
        }, tab)
        const layout = await evaluate(() => ({
          width: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          sidebarExpanded: Boolean(document.querySelector('aside')),
          activeTab: document.querySelector('header [role="tab"][aria-selected="true"]')?.textContent,
          tabs: [...document.querySelectorAll('header [role="tab"] button')].map((button) => {
            const { left, right, top, bottom } = button.parentElement!.getBoundingClientRect()
            const x = (left + right) / 2
            const y = (top + bottom) / 2
            return { label: button.textContent, left, right, x, y, clickable: document.elementFromPoint(x, y) === button }
          }),
        }))
        assert.equal(layout.sidebarExpanded, sidebarExpanded)
        assert.deepEqual(
          layout.tabs.map(({ label }) => label),
          ['總覽', '出缺勤審核', '我的出缺勤'],
        )
        for (const bounds of layout.tabs.filter((item) => item.label === tab)) {
          assert.ok(bounds.left >= 0 && bounds.right <= layout.width && bounds.clickable, JSON.stringify({ ...bounds, sidebarExpanded }))
        }
        assert.equal(
          layout.scrollWidth,
          layout.width,
          `Unexpected horizontal scroll in ${layout.activeTab} (sidebar expanded: ${sidebarExpanded})`,
        )

        const { x, y } = layout.tabs.find(({ label }) => label === tab)!
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
        await waitFor(async () => {
          const activeView = await evaluate(() => ({
            tab: document.querySelector('header [role="tab"][aria-selected="true"]')?.textContent,
            heading: document.querySelector('main h2')?.textContent,
          }))
          return activeView.tab === tab && activeView.heading === heading
        }, `The ${tab} tab did not open`)
      }
      if (sidebarExpanded) await clickControl('button[aria-label="收合側欄"]')
    }
  } finally {
    if (await evaluate(() => Boolean(document.querySelector('button[aria-label="展開側欄"]')))) {
      await clickControl('button[aria-label="展開側欄"]')
    }
    await send('Emulation.setDeviceMetricsOverride', { ...viewports, width: 1440, height: 1024 })
  }
})

test('administrator personal attendance paginates without overflowing the content area at 320 px', { skip }, async () => {
  await seedAttendance({
    ...leaveWithoutProof,
    employeeId: 1,
    application: { type: 'leave', leaveType: '病假', start: '2026-12-01T00:00', end: '2026-12-11T00:00', reason: '', proof: null },
    decision: { ...decision, status: 'approved' },
  })
  await clickControl('header [role="tab"]:last-child button')
  await waitFor(
    () => evaluate(() => document.querySelector('main h2')?.textContent === '我的出缺勤'),
    'Administrator personal attendance did not open',
  )
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false })
    const layout = await evaluate(() => {
      const main = document.querySelector('main')!
      const pagination = main.querySelector('nav[aria-label="分頁"]')!
      const records = main.querySelector('ul[aria-label="出缺勤紀錄"]')!
      return {
        sidebarExpanded: Boolean(document.querySelector('aside')),
        contentFits: main.scrollWidth <= main.clientWidth,
        paginationFits: pagination.scrollWidth <= pagination.clientWidth,
        rows: records.children.length,
        recordsVisible: records.getBoundingClientRect().width > 0,
      }
    })
    assert.deepEqual(layout, { sidebarExpanded: true, contentFits: true, paginationFits: true, rows: 5, recordsVisible: true })
    await clickAttendanceButton('下一頁')
    assert.equal(await evaluate(() => document.querySelector('main [aria-current="page"]')?.textContent), '2')
    assert.match(await evaluate(() => document.querySelector('main ul[aria-label="出缺勤紀錄"]')?.textContent ?? ''), /12\/01/)
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
    await clickControl('header [role="tab"]:first-child button')
  }
})

test('the whole-company overview includes administrators and keeps its filters across tabs', { skip }, async () => {
  await seedAttendance({
    ...leaveWithoutProof,
    employeeId: 1,
    application: {
      type: 'leave',
      leaveType: '病假',
      start: '2026-12-03T09:00',
      end: '2026-12-03T10:00',
      reason: '',
      proof: null,
    },
  })
  const department = 'main select[name="department"]'
  const employee = 'main select[name="employee"]'
  const month = 'main input[type="month"]'
  await setField(department, 'all')
  await setField(employee, 'all')
  await setField(month, '2026-12')
  const requests = () => evaluate(() => document.querySelector('main table[aria-label="請假與補登申請"] tbody')?.textContent ?? '')
  assert.match(await requests(), /張雅婷.*病假.*待審核/)
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /待審核申請1 筆/)
  await setField(employee, '1')
  assert.match(await requests(), /張雅婷/)
  assert.ok(await evaluate(() => Boolean(document.querySelector('main table[aria-label="張雅婷的出缺勤紀錄"]'))))

  await clickControl('header [role="tab"]:nth-child(2) button')
  await waitFor(async () => (await mainHeading()) === '出缺勤審核管理（管理員）', 'The administrator review tab did not open')
  await clickControl('header [role="tab"]:last-child button')
  await waitFor(
    () => evaluate(() => document.querySelector('main h2')?.textContent === '我的出缺勤'),
    'Administrator personal attendance did not open',
  )
  assert.ok(await evaluate(() => document.querySelector('main button[aria-label^="申請補登"]') !== null))
  await clickControl('header [role="tab"]:first-child button')
  await waitFor(
    () => evaluate(() => document.querySelector('main h2')?.textContent === '出缺勤總覽'),
    'Administrator overview did not reopen',
  )
  assert.deepEqual(
    await evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('main select, main input[type="month"]')].map(
        (field) => field.value,
      ),
    ),
    ['all', '1', '2026-12'],
  )
  assert.match(await requests(), /張雅婷/)
  await setField(department, 'sales')
  assert.equal(await evaluate(() => Boolean(document.querySelector('main select[name="employee"] option[value="1"]'))), false)
  await assertAdminResultsHidden()
  await chooseUser(2)
  await waitFor(async () => (await mainHeading()) === '出缺勤審核管理（人資主管）', 'The HR review tab did not open')
  await chooseUser(1)
  await waitFor(() => evaluate(() => document.querySelector('main h2')?.textContent === '出缺勤總覽'), 'The overview did not reopen')
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('main select[name="department"]')?.value), '')
})

async function assertAdminResultsHidden() {
  const content = await evaluate(() => document.querySelector('main')?.textContent ?? '')
  assert.doesNotMatch(content, /完整打卡|異常紀錄|待審核申請|請假與補登申請|的出缺勤紀錄/)
  assert.match(content, /請選擇部門、員工與月份，即可查看出缺勤結果。/)
  assert.match(content, /示範資料可先查看 2026-11。/)
}

// spectra-scenario: attendance-management / Filter the administrator overview
test('administrator filters requests and records across departments and sees the manager’s decision', { skip }, async () => {
  const financeLeave: AttendanceRequest = {
    ...leaveWithoutProof,
    employeeId: 6,
    application: { type: 'leave', leaveType: '事假', start: '2026-11-30T13:00', end: '2026-12-01T12:00', reason: '', proof: null },
    decision: { ...decision, status: 'approved', reviewerId: 5 },
  }
  await seedAttendance(missingClockIn, financeLeave)
  const departmentSelect = 'main select[name="department"]'
  const employeeSelect = 'main select[name="employee"]'
  const monthField = 'main input[type="month"]'
  await setField(departmentSelect, 'all')
  await setField(employeeSelect, 'all')
  await assertAdminResultsHidden()
  await setField(monthField, '2026-11')
  assert.doesNotMatch(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /即可查看出缺勤結果/)
  assert.ok(await evaluate(() => document.querySelector<HTMLTableElement>('main table[aria-label="請假與補登申請"]')?.clientWidth))
  assert.match(await evaluate(() => document.querySelector('main tbody')?.textContent ?? ''), /王小明.*業務部.*待審核.*蔡佩珊.*財務部/s)
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /2026-11 完整打卡6 人日/)
  await setField(departmentSelect, 'hr')
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('main select[name="department"]')?.value), 'hr')
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('main select[name="employee"]')?.value), '')
  await assertAdminResultsHidden()
  await setField(departmentSelect, 'finance')
  await setField(employeeSelect, 'all')
  assert.equal(await evaluate(() => document.querySelectorAll('main tbody tr').length), 1)
  assert.match(await evaluate(() => document.querySelector('main tbody')?.textContent ?? ''), /蔡佩珊/)
  await setField(employeeSelect, '6')
  await setField(monthField, '')
  assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('main input[type="month"]')?.value), '')
  await assertAdminResultsHidden()
  await evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('main input[type="month"]')!
    input.type = 'text'
    // Emulate the native text fallback when the browser does not support month fields.
    Object.defineProperty(input, 'type', { get: () => 'text', set: () => undefined })
  })
  await setField('main input[placeholder="YYYY-MM"]', '2026-1')
  assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('main input[placeholder="YYYY-MM"]')?.value), '2026-1')
  assert.match(await evaluate(() => document.querySelector('main [role="alert"]')?.textContent ?? ''), /請輸入有效月份/)
  await assertAdminResultsHidden()
  await setField('main input[placeholder="YYYY-MM"]', '2026-12')
  assert.equal(await evaluate(() => document.querySelector('main [role="alert"]')), null)
  assert.match(
    await evaluate(() => document.querySelector('main table[aria-label="蔡佩珊的出缺勤紀錄"] tbody')?.textContent ?? ''),
    /12\/01.*事假｜00:00–12:00/s,
  )
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="蔡佩珊的出缺勤紀錄"] tbody tr').length), 1)

  await chooseUser(2)
  await clickRequestAction('11/19', '查看詳情')
  await clickAttendanceButton('核准')
  await clickAttendanceButton('確認核准')
  await chooseUser(1)
  await setField(departmentSelect, 'all')
  await setField(employeeSelect, 'all')
  await setField(monthField, '2026-11')
  assert.match(await evaluate(() => document.querySelector('main tbody')?.textContent ?? ''), /王小明.*2026\/11\/19.*已核准/s)
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /2026-11 完整打卡7 人日/)
  assert.equal(await evaluate(() => document.querySelectorAll('main table button').length), 0)
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false })
    const narrowView = await evaluate(() => {
      const list = document.querySelector<HTMLUListElement>('main ul[aria-label="請假與補登申請"]')!
      const table = document.querySelector<HTMLTableElement>('main table[aria-label="請假與補登申請"]')!
      return {
        cardsVisible: list.clientWidth > 0,
        tableVisible: table.clientWidth > 0,
        scrollsHorizontally: list.scrollWidth > list.clientWidth,
        firstCard: list.firstElementChild?.textContent,
      }
    })
    assert.equal(narrowView.cardsVisible, true)
    assert.equal(narrowView.tableVisible, false)
    assert.equal(narrowView.scrollsHorizontally, false)
    assert.match(narrowView.firstCard ?? '', /王小明.*已核准.*業務部.*補登.*11\/19/s)

    await setField(employeeSelect, '9')
    const narrowRecords = await evaluate(() => {
      const list = document.querySelector<HTMLUListElement>('main ul[aria-label="王小明的出缺勤紀錄"]')!
      const table = document.querySelector<HTMLTableElement>('main table[aria-label="王小明的出缺勤紀錄"]')!
      const panel = list.closest('section')!
      return {
        listVisible: list.clientWidth > 0,
        tableVisible: table.clientWidth > 0,
        scrollsHorizontally: panel.scrollWidth > panel.clientWidth,
        cards: [...list.children].map((card) => card.textContent ?? ''),
        hasCorrectionAction: Boolean(list.querySelector('button')),
      }
    })
    assert.equal(narrowRecords.listVisible, true)
    assert.equal(narrowRecords.tableVisible, false)
    assert.equal(narrowRecords.scrollsHorizontally, false)
    assert.equal(narrowRecords.hasCorrectionAction, false)
    assert.equal(narrowRecords.cards.length, 5)
    assert.ok(narrowRecords.cards.some((card) => /11\/19.*上班09:00.*下班18:10.*補登已核准/s.test(card)))
    assert.ok(narrowRecords.cards.some((card) => /11\/18.*異常.*缺下班打卡/s.test(card)))

    for (const width of [360, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      const layout = await evaluate(() => {
        const lists = document.querySelectorAll('main ul[aria-label="王小明的出缺勤紀錄"], main ul[aria-label="請假與補登申請"]')
        return {
          sidebarExpanded: Boolean(document.querySelector('aside')?.getClientRects().length),
          panels: [...lists].map((list) => {
            const panel = list.closest('section')!
            return { label: list.getAttribute('aria-label'), width: panel.clientWidth, contentWidth: panel.scrollWidth }
          }),
        }
      })
      assert.equal(layout.sidebarExpanded, true)
      assert.equal(layout.panels.length, 2)
      for (const panel of layout.panels) {
        assert.ok(panel.width > 0 && panel.contentWidth <= panel.width, 'Unexpected width at ' + width + ' px: ' + JSON.stringify(panel))
      }
    }

    await clickAttendanceButton('下一頁')
    assert.equal(await evaluate(() => document.querySelector('main ul[aria-label="王小明的出缺勤紀錄"]')?.children.length), 3)
    await setField(monthField, '2026-10')
    assert.ok(
      await evaluate(() =>
        [...document.querySelectorAll('main section p')].some(
          (paragraph) => paragraph.textContent === '目前沒有出缺勤紀錄。' && paragraph.getClientRects().length > 0,
        ),
      ),
    )
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
  }
})

test('reload shows a loading status until the saved attendance is ready', { skip }, async () => {
  await seedAttendance(leaveWithProof)
  await chooseUser(9)
  const holdAttendanceRead = () => {
    const gate = Promise.withResolvers<void>()
    Object.assign(window, { finishAttendanceRead: gate.resolve })
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, version) {
      const request = open.call(this, name, version)
      if (name === 'eip-attendance') {
        Object.defineProperty(request, 'onsuccess', {
          set(handler: (event: Event) => void) {
            request.addEventListener('success', (event) => void gate.promise.then(() => handler.call(request, event)), { once: true })
          },
        })
      }
      return request
    }
  }
  await send('Page.enable')
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${holdAttendanceRead})()` })
  try {
    await startAttendanceReload()
    await waitFor(() => evaluate(() => 'finishAttendanceRead' in window), 'The reload did not install the attendance read gate')
    await waitFor(
      () => evaluate(() => document.querySelector('main [role="status"]')?.textContent?.includes('正在讀取出缺勤資料')),
      'Attendance did not show a loading status',
    )
    assert.equal(await evaluate(() => Boolean(document.querySelector('main table, main button[aria-label="待審核申請"]'))), false)
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    await evaluate(() => (window as Window & { finishAttendanceRead?: () => void }).finishAttendanceRead?.())
  }
  await waitFor(
    () => evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent?.includes('2 筆')),
    'The saved pending count did not appear',
  )
})

// spectra-scenario: attendance-management / Read a later page of attendance
// spectra-scenario: attendance-management / Inspect pending applications
test('employee records paginate and the pending summary matches its dialog', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  assert.equal(await evaluate(() => document.querySelectorAll('main tbody tr').length), 5)
  await capture('employee-attendance')
  await clickAttendanceButton('2')
  assert.equal(await evaluate(() => document.querySelectorAll('main tbody tr').length), 3)
  assert.equal(await evaluate(() => document.querySelector('main tbody tr td')?.textContent), '11/13（五）')
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /第 6–8 筆，共 8 筆/)
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /1 筆/)
  await clickAttendanceButton('待審核申請')
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"] li').length), 1)
  await clickAttendanceButton('關閉')
  await chooseUser(10)
  assert.equal(await evaluate(() => document.querySelectorAll('main tbody tr').length), 0)
  await clickAttendanceButton('待審核申請')
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"] li').length), 0)
  await clickAttendanceButton('關閉')
})

test('long attendance histories support a direct page jump with a bounded number of controls', { skip }, async () => {
  const longLeave = pendingRequest('long-leave', {
    type: 'leave',
    leaveType: '事假',
    start: '2026-06-01T09:00',
    end: '2026-08-01T18:00',
    reason: '',
    proof: null,
  })
  await seedAttendance({ ...longLeave, decision: { ...decision, status: 'approved' } })
  await chooseUser(9)
  assert.equal(await evaluate(() => document.querySelectorAll('main nav button').length), 3)
  await setField('main input[name="page"]', '7')
  await clickAttendanceButton('前往')
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /第 31–35 筆/)
  await clickAttendanceButton('上一頁')
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /第 26–30 筆/)
})

// spectra-scenario: attendance-management / Submit a missing clock-in
// spectra-scenario: attendance-management / Duplicate submission and opposite punch direction
// spectra-scenario: attendance-management / Duplicate submission and opposite punch direction / Two eligible dates with one pending correction
test('employee submits each missing punch without changing attendance before approval', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await clickAttendanceButton('申請補登 11/19（四） 上班')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] input[readonly]')?.getAttribute('value') ?? ''), /2026\/11\/19/)
  await setField('[role="dialog"] input[type="time"]', '09:00')
  await clickAttendanceButton('送出申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /補登申請已送出/)
  await clickAttendanceButton('完成')
  assert.equal(
    await evaluate(() => {
      const row = [...document.querySelectorAll('main tbody tr')].find((item) => item.textContent.includes('11/19'))
      return row?.children[1]?.textContent
    }),
    '—',
  )
  assert.equal(await evaluate(() => Boolean(document.querySelector('main button[aria-label="申請補登 11/19（四） 上班"]'))), false)
  await clickAttendanceButton('申請補登 11/18（三） 下班')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] input[readonly]')?.getAttribute('value') ?? ''), /2026\/11\/18/)
  await setField('[role="dialog"] input[type="time"]', '18:05')
  await clickAttendanceButton('送出申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /補登申請已送出/)
  await clickAttendanceButton('完成')
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /3 筆/)
})

// spectra-scenario: attendance-management / Correct invalid leave data or return from confirmation
// spectra-scenario: attendance-management / Correct invalid leave data or return from confirmation / Zero-duration leave
// spectra-scenario: attendance-management / Confirm leave with proof
// spectra-scenario: attendance-management / Confirm leave with no proof
// spectra-scenario: attendance-management / Switch from an employee form to the manager view
test('leave validates its draft, supports optional proof and confirms before it commits', { skip }, async () => {
  await seedAttendance(missingClockIn, missingClockOut)
  await chooseUser(9)
  await clickAttendanceButton('請假申請')
  await clickAttendanceButton('假別')
  await evaluate(() => {
    const option = document.querySelector<HTMLElement>('[role="option"]')
    option?.focus()
    option?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"] [role="listbox"]').length), 0)
  assert.equal(await evaluate(() => document.activeElement?.getAttribute('aria-label')), '假別')
  await chooseLeaveType('事假')
  await setLeaveDateTime('start', '2026-11-27T13:00')
  await setLeaveDateTime('end', '2026-11-27T13:00')
  const draftBeforeValidation = await readLeaveFields()
  await clickAttendanceButton('送出申請')
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] form [role="alert"]'))))
  assert.deepEqual(await readLeaveFields(), draftBeforeValidation)
  await setLeaveDateTime('end', '2026-11-27T18:00')
  const draftBeforeConfirmation = await readLeaveFields()
  await capture('leave-form')
  await selectProof('unsafe.txt', 'text/plain', 'dGVzdA==')
  await waitFor(
    async () => evaluate(() => Boolean(document.querySelector('[role="dialog"] form [role="alert"]'))),
    'Invalid proof did not show an error',
  )
  await selectProof(proofName, 'image/png', pngContent)
  await waitFor(
    async () => evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))),
    'Proof was not selected',
  )
  await evaluate(() => {
    const observed = { url: '' }
    Object.assign(window, { attendancePreview: observed })
    window.open = (url) => {
      observed.url = String(url)
      return null
    }
  })
  await clickAttendanceButton('預覽附件 事假證明.png')
  assert.equal(
    await evaluate(async () => {
      const state = (window as unknown as { attendancePreview: { url: string } }).attendancePreview
      return (await fetch(state.url)).headers.get('content-type')
    }),
    'image/png',
  )
  await clickAttendanceButton('移除附件')
  assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))), false)
  await selectProof(proofName, 'image/png', pngContent)
  await waitFor(
    async () => evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))),
    'Proof was not reselected',
  )
  await clickAttendanceButton('送出申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /確定送出/)
  await capture('leave-confirmation')
  await clickAttendanceButton('取消')
  assert.deepEqual(await readLeaveFields(), draftBeforeConfirmation)
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /3 筆/)
  await clickAttendanceButton('送出申請')
  await clickAttendanceButton('確定送出')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /請假申請已送出/)
  await clickAttendanceButton('完成')
  await clickAttendanceButton('待審核申請')
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"] li').length), 4)
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] ul')?.textContent ?? ''), /請假.*補登/s)
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))))
  await clickAttendanceButton('關閉')
  await clickAttendanceButton('請假申請')
  await chooseLeaveType('事假')
  await setLeaveDateTime('start', '2026-11-26T13:00')
  await setLeaveDateTime('end', '2026-11-26T18:00')
  await clickAttendanceButton('送出申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /確定送出/)
  await clickAttendanceButton('確定送出')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /請假申請已送出/)
  await clickAttendanceButton('完成')
  await clickAttendanceButton('請假申請')
  await chooseUser(2)
  assert.equal(await evaluate(() => document.querySelectorAll('[role="dialog"]').length), 0)
  await chooseUser(9)
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /5 筆/)
})

test('leave rejects unreadable proof and preserves the draft when a file is replaced', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await clickAttendanceButton('請假申請')
  await chooseLeaveType('事假')
  await setLeaveDateTime('start', '2026-11-27T13:00')
  await setLeaveDateTime('end', '2026-11-27T18:00')

  for (const [name, type, content] of [
    ['截斷.png', 'image/png', 'iVBORw0KGgo='],
    ['截斷.jpg', 'image/jpeg', '/9j/'],
    ['截斷.pdf', 'application/pdf', 'JVBERi0xLjQK'],
    ['第二頁損壞.pdf', 'application/pdf', proofPdfContent('damaged')],
  ]) {
    await selectProof(name, type, content)
    await waitFor(
      async () => evaluate(() => /無法開啟此證明文件/.test(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '')),
      `Unreadable proof was not rejected: ${name}`,
    )
    assert.doesNotMatch(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /已附檔/)
  }
  const encryptedPdf = await readFile(new URL('./fixtures/attendance-password-protected.pdf', import.meta.url))
  await selectProof('加密證明.pdf', 'application/pdf', encryptedPdf.toString('base64'))
  await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"] [role="alert"]')?.textContent?.includes('請選擇無密碼保護的 PDF。')),
    'The password-protected PDF did not show its dedicated error',
  )
  assert.doesNotMatch(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /已附檔/)
  await clickAttendanceButton('送出申請')
  assert.equal(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent), '請假申請')
  assert.deepEqual((await readLeaveFields())[0], { date: '2026-11-27', period: '下午', hour: '01', minute: '00' })

  const jpeg = await evaluate(() => {
    const image = document.createElement('canvas')
    image.width = image.height = 1
    return image.toDataURL('image/jpeg').split(',')[1]
  })
  for (const [name, type, content] of [
    ['事假證明.jpg', 'image/jpeg', jpeg],
    [proofName, 'image/png', pngAtProofLimit()],
    ['事假證明.pdf', 'application/pdf', proofPdfContent('readable')],
  ]) {
    await selectProof(name, type, content)
    await waitFor(
      async () => evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label^="預覽附件"]:not(:disabled)'))),
      `Readable proof was not accepted: ${name}`,
    )
    assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /已附檔/)
    if (type !== 'application/pdf') await clickAttendanceButton('移除附件')
  }
  await clickAttendanceButton('送出申請')
  await clickAttendanceButton('確定送出')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /請假申請已送出/)
  await clickAttendanceButton('完成')
  await clickAttendanceButton('待審核申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /事假證明\.pdf/)
})

// spectra-scenario: attendance-management / Employee and department manager leave goes to HR managers
test('a department manager can request leave and HR can review employees and managers', { skip }, async () => {
  await seedAttendance(...pendingReviews)
  await chooseUser(8)
  assert.equal(await mainHeading(), '出缺勤管理首頁')
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="待審核申請"]').length), 0)
  await clickAttendanceButton('請假申請')
  await chooseLeaveType('病假')
  await setLeaveDateTime('start', '2026-12-02T00:05')
  await setLeaveDateTime('end', '2026-12-02T12:30')
  await clickAttendanceButton('送出申請')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /00:05–12:30/)
  await clickAttendanceButton('確定送出')
  await clickAttendanceButton('完成')
  const managerRequest = (await persistedRequests()).at(-1)!
  assert.equal(managerRequest.employeeId, 8)

  await chooseUser(1)
  await setField('main select[name="department"]', 'all')
  await setField('main select[name="employee"]', 'all')
  await setField('main input[type="month"]', '2026-12')
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /待審核申請1 筆/)
  const companyRequests = await evaluate(() => document.querySelector('main table[aria-label="請假與補登申請"] tbody')?.textContent)
  assert.match(companyRequests ?? '', /陳志豪.*業務部.*病假.*待審核/)

  await setField('main select[name="department"]', 'sales')
  await setField('main select[name="employee"]', '8')
  assert.ok(await evaluate(() => document.querySelector('main table[aria-label="陳志豪的出缺勤紀錄"]') !== null))
  assert.equal(await evaluate(() => document.querySelector('main table[aria-label="請假與補登申請"] tbody')?.textContent), companyRequests)

  await chooseUser(2)
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="待審核申請"] tbody tr').length), 6)
  await clickControl('header [role="tab"][aria-selected="false"] button')
  await waitFor(async () => (await mainHeading()) === '出缺勤管理首頁', 'The personal attendance tab did not open')
  await clickAttendanceButton('請假申請')
  await clickAttendanceButton('取消')
  await waitFor(() => evaluate(() => !document.querySelector('[role="dialog"]')), 'The leave form did not close')
  await clickControl('header [role="tab"][aria-selected="false"] button')
  await waitFor(async () => (await mainHeading()) === '出缺勤審核管理（人資主管）', 'The HR review tab did not open')
  await capture('manager-queue')
  await clickRequestAction('11/27', '查看詳情')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /王小明.*請假/s)
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))))
  await clickAttendanceButton('關閉')
  await clickRequestAction('12/02', '查看詳情')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /陳志豪.*請假/s)
  await clickAttendanceButton('核准')
  await clickAttendanceButton('確認核准')
  assert.equal((await persistedRequests()).find(({ id }) => id === managerRequest.id)?.decision?.status, 'approved')
  await clickAttendanceButton('返回審核清單')
  await clickRequestAction('11/19', '查看詳情')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /缺上班打卡/)
  await chooseUser(5)
  // 部門主管有自己的打卡紀錄；切換後只能看到個人出勤，不能保留原審核清單或詳情。
  await waitFor(
    () => evaluate(() => Boolean(document.querySelector('main table[aria-label="出缺勤紀錄"] tbody tr'))),
    'The new manager’s personal attendance did not load',
  )
  assert.equal(
    await evaluate(() => document.querySelectorAll('main table:not([aria-label="出缺勤紀錄"]) tbody tr, [role="dialog"]').length),
    0,
  )
  assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label^="預覽附件"]'))), false)
})

// spectra-scenario: attendance-management / Reject with a documented reason
test('manager confirms rejection and approval and can reopen the saved rejection reason', { skip }, async () => {
  await seedAttendance(...pendingReviews)
  await chooseUser(2)
  await clickRequestAction('11/18', '查看詳情')
  await clickAttendanceButton('駁回')
  await setField('[role="dialog"] textarea[name="rejectionReason"]', '   ')
  await clickAttendanceButton('確認駁回')
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] [role="alert"]'))))
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="待審核申請"] tbody tr').length), 5)
  await setField('[role="dialog"] textarea[name="rejectionReason"]', ' 請核對實際時間。 ')
  await clickAttendanceButton('確認駁回')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /確定駁回/)
  await clickAttendanceButton('確定駁回')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /已駁回.*請核對實際時間。/s)
  await clickAttendanceButton('返回審核清單')
  await clickRequestAction('11/18', '查看駁回原因')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /請核對實際時間。/)
  await clickAttendanceButton('返回審核清單')
  await clickRequestAction('11/19', '查看詳情')
  await clickAttendanceButton('核准')
  await capture('manager-approval')
  await clickAttendanceButton('確認核准')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /已核准/)
  await capture('manager-result')
  await clickAttendanceButton('返回審核清單')
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="待審核申請"] tbody tr').length), 3)
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="審核紀錄"] tbody tr').length), 2)
})

test('HR review actions fit in the visible table or request cards without horizontal scrolling', { skip }, async () => {
  await seedAttendance(approvedClockIn, rejectedClockOut, {
    ...leaveWithProof,
    decision: { status: 'withdrawn', decidedAt: decision.decidedAt },
  })
  await chooseUser(2)

  try {
    for (const [width, expectedTag] of [
      [1895, 'TABLE'],
      [1200, 'TABLE'],
      [1080, 'UL'],
      [390, 'UL'],
    ] as const) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1024, deviceScaleFactor: 1, mobile: false })
      const lists = await evaluate(() =>
        ['待審核申請', '審核紀錄'].map((label) => {
          const visible = [...document.querySelectorAll<HTMLElement>(`main [aria-label="${label}"]`)].find(
            (list) => list.getClientRects().length,
          )!
          const container = visible.closest<HTMLElement>('[class~="@container"]')!
          const bounds = container.getBoundingClientRect()
          const actions = [...visible.querySelectorAll('button')]
          return {
            tag: visible.tagName,
            fits: container.scrollWidth <= container.clientWidth,
            actionsFit: actions.every((action) => {
              const box = action.getBoundingClientRect()
              return box.width > 0 && box.left >= bounds.left && box.right <= Math.min(bounds.right, window.innerWidth)
            }),
            actions: actions.map((action) => action.textContent?.trim()).sort(),
          }
        }),
      )
      assert.deepEqual(
        lists,
        [
          { tag: expectedTag, fits: true, actionsFit: true, actions: ['查看詳情'] },
          { tag: expectedTag, fits: true, actionsFit: true, actions: ['查看出勤紀錄', '查看撤回紀錄', '查看駁回原因'].sort() },
        ],
        `The review layout did not fit at ${width}px`,
      )
    }

    await clickControl('main ul[aria-label="待審核申請"] button')
    await clickAttendanceButton('核准')
    await clickAttendanceButton('確認核准')
    await clickAttendanceButton('返回審核清單')
    assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /目前沒有待審核申請/)
    assert.equal(await evaluate(() => document.querySelector('main [aria-label="待審核申請"]')), null)
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
  }
})

// spectra-scenario: attendance-management / Approve and inspect the result
// spectra-scenario: attendance-management / Approved correction updates only the missing punch
// spectra-scenario: attendance-management / Approved leave is visible in attendance
test('approved review updates employee attendance and managers can only preview it', { skip }, async () => {
  await seedAttendance(approvedClockIn, rejectedClockOut, leaveWithProof, leaveWithoutProof)
  await chooseUser(2)
  await clickRequestAction('11/19', '查看出勤紀錄')
  assert.match(await mainHeading(), /王小明/)
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /人資主管唯讀預覽/)
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('body label.fixed select')?.value), '2')
  assert.equal(
    await evaluate(() => document.querySelectorAll('main button[aria-label^="申請補登"], main button[aria-label="請假申請"]').length),
    0,
  )
  assert.deepEqual(
    await evaluate(() => {
      const row = [...document.querySelectorAll('main tbody tr')].find((item) => item.textContent.includes('11/19'))
      return row ? [...row.children].map((cell) => cell.textContent?.trim()) : []
    }),
    ['11/19（四）', '09:00', '18:10', '正常補登已核准'],
  )
  await clickAttendanceButton('返回審核清單')
  await clickRequestAction('11/25', '查看詳情')
  await clickAttendanceButton('核准')
  await clickAttendanceButton('確認核准')
  await clickAttendanceButton('預覽出勤結果')
  const approvedLeaveRow = await evaluate(
    () =>
      [...document.querySelectorAll('main tbody tr')].find((row) => row.firstElementChild?.textContent?.startsWith('11/25'))?.textContent ??
      '',
  )
  assert.match(approvedLeaveRow, /事假｜09:00–12:00.*事假｜13:00–18:00/s)
  await clickAttendanceButton('返回審核清單')
  await chooseUser(9)
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /2 筆/)
  assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /異常紀錄1 筆/)
  assert.match(await evaluate(() => document.querySelector('main tbody')?.textContent ?? ''), /11\/18.*09:00.*缺下班打卡/s)
})

// spectra-scenario: attendance-management / Reject without changing attendance
// spectra-scenario: attendance-management / Reload an approved request
test('reloaded attendance preserves the review results and pending proof', { skip }, async () => {
  await seedAttendance(approvedClockIn, rejectedClockOut, leaveWithProof)
  await chooseUser(9)
  await reloadAttendance()
  await waitFor(
    () => evaluate(() => /11\/19.*09:00.*18:10.*補登已核准/s.test(document.querySelector('main tbody')?.textContent ?? '')),
    'The approved correction did not load from IndexedDB',
  )
  assert.match(await evaluate(() => document.querySelector('main tbody')?.textContent ?? ''), /11\/18.*09:00.*缺下班打卡/s)
  await clickAttendanceButton('待審核申請')
  assert.doesNotMatch(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /11\/19|11\/18/)
  assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))))
  await clickAttendanceButton('關閉')
})

// spectra-scenario: attendance-management / Reject without changing attendance
// spectra-scenario: attendance-management / Reload an approved request
test('shared bell shows persisted review notices only to the applicant', { skip: skipSharedNotifications }, async () => {
  await seedAttendance(approvedClockIn, rejectedClockOut)
  await chooseUser(9)
  await reloadAttendance()
  await evaluate(() => document.querySelector<HTMLButtonElement>('aside button[aria-label^="通知"]')?.click())
  const notices = await waitFor(
    () =>
      evaluate(() => {
        const text = document.querySelector('[aria-label="通知清單"]')?.textContent ?? ''
        return /補登｜缺上班打卡已核准/.test(text) && /請核對實際時間。/.test(text) ? text : ''
      }),
    'The review results did not reach the applicant’s notification list',
  )
  assert.match(notices, /年終尾牙報名開始/)
  await chooseUser(10)
  assert.equal(await evaluate(() => Boolean(document.querySelector('[aria-label="通知清單"]'))), false)
  await evaluate(() => document.querySelector<HTMLButtonElement>('aside button[aria-label^="通知"]')?.click())
  const otherNotices = await evaluate(() => document.querySelector('[aria-label="通知清單"]')?.textContent ?? '')
  assert.doesNotMatch(otherNotices, /補登｜缺上班打卡已核准|請核對實際時間。/)
  assert.match(otherNotices, /年終尾牙報名開始/)
})

async function blockAttendanceWrites() {
  await evaluate(() => {
    const original = IDBObjectStore.prototype.put
    Object.assign(window, {
      restoreAttendanceStorage: () => {
        IDBObjectStore.prototype.put = original
        Reflect.deleteProperty(window, 'restoreAttendanceStorage')
      },
    })
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'attendance') throw new DOMException('Storage quota exceeded', 'QuotaExceededError')
      return original.call(this, value, key)
    }
  })
}

async function restoreAttendanceWrites() {
  await evaluate(() => (window as Window & { restoreAttendanceStorage?: () => void }).restoreAttendanceStorage?.())
}

// spectra-scenario: attendance-management / Save failure leaves the request uncommitted
test('the leave confirmation reports a failed save and can retry the same draft once', { skip }, async () => {
  await seedAttendance(leaveWithProof)
  await chooseUser(9)
  const before = await persistedRequests()
  await clickAttendanceButton('請假申請')
  await chooseLeaveType('事假')
  await setLeaveDateTime('start', '2026-11-30T09:00')
  await setLeaveDateTime('end', '2026-11-30T18:00')
  await clickAttendanceButton('送出申請')
  await blockAttendanceWrites()
  try {
    await clickAttendanceButton('確定送出')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /確定送出/)
    assert.ok(await evaluate(() => Boolean(document.querySelector('[role="dialog"] [role="alert"]'))))
    assert.deepEqual(await persistedRequests(), before)
  } finally {
    await restoreAttendanceWrites()
  }
  await clickAttendanceButton('確定送出')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /請假申請已送出/)
  await clickAttendanceButton('完成')
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /3 筆/)
})

test('withdrawal mentions released hours only for leave that reserves working time', { skip }, async () => {
  const legacyWeekendLeave = pendingRequest('legacy-weekend-leave', {
    type: 'leave',
    leaveType: '事假',
    start: '2026-11-28T09:00',
    end: '2026-11-28T10:00',
    reason: '',
    proof: null,
  })
  await seedAttendance(legacyWeekendLeave)
  await chooseUser(9)
  await clickAttendanceButton('待審核申請')
  await clickAttendanceButton('撤回請假 事假 2026/11/25 09:00–18:00')
  const confirmationText = () => evaluate(() => document.querySelector('[role="dialog"][aria-label="確定撤回請假？"]')?.textContent ?? '')
  assert.match(await confirmationText(), /預留的請假時數會釋回/)
  await clickAttendanceButton('取消')

  await clickAttendanceButton('撤回請假 事假 2026/11/28 09:00–10:00')
  const weekendText = await confirmationText()
  assert.match(weekendText, /這筆請假申請會從待審核清單移除/)
  assert.doesNotMatch(weekendText, /預留的請假時數會釋回/)
  await clickAttendanceButton('確認撤回')
  await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"] [role="status"]')?.textContent?.includes('請假已撤回')),
    'The legacy weekend leave was not withdrawn',
  )
  assert.equal((await persistedRequests()).find((request) => request.id === legacyWeekendLeave.id)?.decision?.status, 'withdrawn')
  await clickAttendanceButton('關閉')
})

test('withdrawal can retry a failed save and its history is available with zero pending requests', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  const before = await persistedRequests()
  await clickAttendanceButton('待審核申請')
  await clickAttendanceButton('撤回請假 事假 2026/11/25 09:00–18:00')
  await blockAttendanceWrites()
  try {
    await clickAttendanceButton('確認撤回')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? ''), /無法儲存/)
    assert.deepEqual(await persistedRequests(), before)
  } finally {
    await restoreAttendanceWrites()
  }
  await clickAttendanceButton('確認撤回')
  await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent === '待審核申請'),
    'Withdrawal did not finish',
  )
  await clickAttendanceButton('關閉')
  assert.match(await evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent ?? ''), /0 筆/)
  await clickAttendanceButton('查看撤回紀錄')
  const history = await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
  assert.match(history, /撤回紀錄.*共 1 筆.*2026\/11\/25.*已撤回/)
  await clickAttendanceButton('關閉')
})

async function blockLocalStorage() {
  await evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.assign(window, {
      restoreAttendanceLocalStorage: () => {
        if (original) Object.defineProperty(window, 'localStorage', original)
        else Reflect.deleteProperty(window, 'localStorage')
        Reflect.deleteProperty(window, 'restoreAttendanceLocalStorage')
      },
    })
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked for this test', 'SecurityError')
      },
    })
  })
}

async function restoreLocalStorage() {
  await evaluate(() => (window as Window & { restoreAttendanceLocalStorage?: () => void }).restoreAttendanceLocalStorage?.())
  await resetSignOutMarker()
}

test('more leave types fits a narrow screen and Escape keeps the draft open', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true })
  try {
    await clickAttendanceButton('請假申請')
    await setField('[role="dialog"] textarea', '草稿原因')
    await clickAttendanceButton('假別')
    assert.ok(await evaluate(() => document.querySelector('[role="dialog"] [role="listbox"]') !== null))
    await clickAttendanceButton('更多假別')
    assert.ok(await evaluate(() => document.querySelector('[role="dialog"] [role="listbox"]') === null))
    await clickAttendanceButton('假別')
    assert.equal(
      await evaluate(() => document.querySelector('[role="dialog"] button[aria-controls]')?.getAttribute('aria-expanded')),
      'false',
    )
    await clickAttendanceButton('更多假別')
    const openState = await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')!
      const toggle = dialog.querySelector<HTMLButtonElement>('button[aria-controls]')!
      const options = document.getElementById(toggle.getAttribute('aria-controls')!)!
      Array.from(options.querySelectorAll('button'))
        .find((button) => button.textContent.includes('照顧家庭成員'))
        ?.focus()
      return { expanded: toggle.getAttribute('aria-expanded'), fits: dialog.scrollWidth <= dialog.clientWidth, height: toggle.offsetHeight }
    })
    assert.deepEqual(openState, { expanded: 'true', fits: true, height: 44 })
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    const closeState = await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const toggle = dialog?.querySelector('button[aria-controls]')
      return {
        expanded: toggle?.getAttribute('aria-expanded'),
        focused: document.activeElement === toggle,
        draft: dialog?.querySelector('textarea')?.value,
      }
    })
    assert.deepEqual(closeState, { expanded: 'false', focused: true, draft: '草稿原因' })

    await clickAttendanceButton('更多假別')
    await evaluate(() => document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.focus())
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    const closedFromReason = await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const toggle = dialog?.querySelector('button[aria-controls]')
      return {
        expanded: toggle?.getAttribute('aria-expanded'),
        focused: document.activeElement === toggle,
        draft: dialog?.querySelector('textarea')?.value,
      }
    })
    assert.deepEqual(closedFromReason, { expanded: 'false', focused: true, draft: '草稿原因' })

    await clickAttendanceButton('更多假別')
    await clickAttendanceButton('家庭照顧假')
    const selectedState = await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const toggle = dialog?.querySelector('button[aria-controls]')
      return {
        selected: dialog?.querySelector('button[aria-label="假別"]')?.textContent.trim(),
        expanded: toggle?.getAttribute('aria-expanded'),
        focused: document.activeElement === toggle,
      }
    })
    assert.deepEqual(selectedState, { selected: '家庭照顧假', expanded: 'false', focused: true })

    await clickAttendanceButton('更多假別')
    await clickAttendanceButton('育嬰留職停薪申請')
    const hrEntry = await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      const link = dialog?.querySelector('a')
      return { text: dialog?.textContent ?? '', href: link?.getAttribute('href'), target: link?.target }
    })
    assert.match(hrEntry.text, /人資部的李美玲.*加入好友.*搜尋「李美玲」/)
    assert.equal(hrEntry.href, '/messages')
    assert.equal(hrEntry.target, '_blank')
    await clickAttendanceButton('返回請假表單')
    const returnedState = await evaluate(() => ({
      focused: document.activeElement?.textContent.trim(),
      draft: document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value,
    }))
    assert.deepEqual(returnedState, { focused: '育嬰留職停薪申請', draft: '草稿原因' })
    await clickAttendanceButton('取消')
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
  }
})

test('switching between timed and full-day leave requires a new period', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await clickAttendanceButton('請假申請')
  await chooseLeaveType('事假')
  await setLeaveDateTime('start', '2027-01-04T09:00')
  await setLeaveDateTime('end', '2027-01-04T12:00')
  await setField('[role="dialog"] textarea', '請假草稿')

  await chooseLeaveType('病假')
  assert.deepEqual(await readLeaveFields(), [
    { date: '2027-01-04', period: '上午', hour: '09', minute: '00' },
    { date: '2027-01-04', period: '下午', hour: '12', minute: '00' },
  ])

  await clickAttendanceButton('更多假別')
  await clickAttendanceButton('育兒假')
  assert.deepEqual(await readLeaveFields(), [{ date: '' }, { date: '' }])
  await clickAttendanceButton('送出申請')
  assert.equal(await evaluate(() => document.querySelector('[role="dialog"] [role="alert"]')?.textContent), '請輸入有效的開始與結束日期。')

  await setField('[role="dialog"] input[name="start"]', '2027-01-04')
  await setField('[role="dialog"] input[name="end"]', '2027-01-04')
  await chooseLeaveType('事假')
  assert.deepEqual(await readLeaveFields(), [
    { date: '', period: '上午', hour: '', minute: '00' },
    { date: '', period: '上午', hour: '', minute: '00' },
  ])
  assert.equal(await evaluate(() => document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value), '請假草稿')
  await clickAttendanceButton('取消')
})

// spectra-scenario: attendance-management / Reopen the time picker
test('both time pickers keep AM first, expose their current values, and fit below dates in a narrow dialog', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false })
  try {
    await clickAttendanceButton('請假申請')
    await chooseLeaveType('病假')
    const periodOptions = () =>
      evaluate(() =>
        [...document.querySelectorAll<HTMLSelectElement>('[role="dialog"] select[name$="-period"]')].map((select) =>
          [...select.options].map((option) => option.label),
        ),
      )
    const expectedOptions = [
      ['上午', '下午'],
      ['上午', '下午'],
    ]
    assert.deepEqual(await periodOptions(), expectedOptions)
    await setLeaveDateTime('start', '2026-12-02T02:45')
    await setLeaveDateTime('end', '2026-12-02T14:45')
    assert.deepEqual(await periodOptions(), expectedOptions)

    const { nodes } = await send('Accessibility.getFullAXTree')
    const accessibilityNodes = nodes as { name?: { value: string }; role?: { value: string }; value?: { value: string } }[]
    const periodValues = ['開始時段', '結束時段'].map(
      (name) => accessibilityNodes.find((node) => node.role?.value === 'combobox' && node.name?.value === name)?.value?.value,
    )
    assert.deepEqual(periodValues, ['上午', '下午'])
    assert.ok(
      await evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]')!
        const dates = [...dialog.querySelectorAll('input[type="date"]')]
        return (
          dates.length === 2 &&
          dates.every((date) => {
            const group = date.closest('fieldset')!
            const dateBox = date.getBoundingClientRect()
            return [...group.querySelectorAll('button, select')].every((control) => {
              const controlBox = control.getBoundingClientRect()
              return controlBox.top >= dateBox.bottom && controlBox.right <= group.getBoundingClientRect().right
            })
          })
        )
      }),
    )
    assert.deepEqual(await readLeaveFields(), [
      { date: '2026-12-02', period: '上午', hour: '02', minute: '45' },
      { date: '2026-12-02', period: '下午', hour: '02', minute: '45' },
    ])
    await clickAttendanceButton('取消')
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
  }
})

test('childcare leave submits an inclusive calendar day on a holiday without a time field', { skip }, async () => {
  await seedAttendance()
  await chooseUser(9)
  await clickAttendanceButton('請假申請')
  await clickAttendanceButton('更多假別')
  await clickAttendanceButton('育兒假')
  const dateFields = await evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="date"]')].map((field) => field.name),
  )
  assert.deepEqual(dateFields, ['start', 'end'])
  await setField('[role="dialog"] input[name="start"]', '2027-01-01')
  await setField('[role="dialog"] input[name="end"]', '2027-01-01')
  await clickAttendanceButton('送出申請')
  const confirmation = await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
  assert.match(confirmation, /2027\/01\/01/)
  assert.doesNotMatch(confirmation, /2027\/01\/02|00:00/)
  await clickAttendanceButton('確定送出')
  assert.deepEqual((await persistedRequests()).at(-1)?.application, {
    type: 'leave',
    leaveType: '育兒假',
    start: '2027-01-01T00:00',
    end: '2027-01-02T00:00',
    reason: '',
    proof: null,
    scheduleVersion: LEAVE_SCHEDULE_VERSION,
  })
  await clickAttendanceButton('完成')
})

// spectra-scenario: attendance-management / Use the prototype without localStorage
test('with localStorage blocked, another open tab receives and reviews family care leave with its proof', { skip }, async () => {
  await seedAttendance()
  const employeeTab = socket
  let targetId: unknown
  let managerTab: WebSocket | undefined
  // 封鎖後的設定也放在 try 裡：這段失敗時仍會還原 localStorage，後面的案例才寫得進資料
  try {
    await blockLocalStorage()
    await chooseUser(9)
    assert.match(await evaluate(() => document.querySelector('main')?.textContent ?? ''), /11 月出勤/)
    const managerTarget = await send('Target.createTarget', { url: appUrl }, browserSocket)
    targetId = managerTarget.targetId
    socket = managerTab = await connectToPage((tab) => tab.id === targetId)
    await waitFor(() => evaluate(() => Boolean(document.querySelector('label:has(select) select'))), 'Manager tab did not load')
    await blockLocalStorage()
    await chooseUser(2)
    await waitFor(async () => /出缺勤審核管理/.test(await mainHeading()), 'Manager attendance did not finish loading')
    assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="待審核申請"] tbody tr').length), 1)

    socket = employeeTab
    await clickAttendanceButton('請假申請')
    await clickAttendanceButton('假別')
    assert.deepEqual(
      await evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="option"]')].map((option) => option.textContent.trim())),
      ['事假', '病假', '特休'],
    )
    await clickAttendanceButton('更多假別')
    await clickAttendanceButton('育嬰留職停薪申請')
    assert.equal(await evaluate(() => document.querySelector('[role="dialog"] a')?.getAttribute('href')), '/messages')
    await clickAttendanceButton('返回請假表單')
    await clickAttendanceButton('家庭照顧假')
    await setLeaveDateTime('start', '2026-12-01T09:00')
    await setLeaveDateTime('end', '2026-12-01T12:00')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /本次申請 3 小時，計入事假額度/)
    await selectProof(proofName, 'image/png', pngAtProofLimit())
    await waitFor(
      () => evaluate(() => Boolean(document.querySelector('[role="dialog"] button[aria-label="預覽附件 事假證明.png"]'))),
      'The maximum-sized proof did not validate',
    )
    await clickAttendanceButton('送出申請')
    await clickAttendanceButton('確定送出')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /請假申請已送出/)
    await clickAttendanceButton('完成')
    const { id } = (await persistedRequests()).at(-1)!

    socket = managerTab
    await waitFor(
      () =>
        evaluate(() =>
          [...document.querySelectorAll('main table[aria-label="待審核申請"] tbody tr')].some((row) => row.textContent.includes('12/01')),
        ),
      'The new request did not reach the open manager tab',
    )
    await clickRequestAction('12/01', '查看詳情')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /家庭照顧假/)
    await evaluate(() => {
      window.open = (url) => {
        Object.assign(window, { previewedProof: String(url) })
        return null
      }
    })
    await clickAttendanceButton('預覽附件 事假證明.png')
    assert.equal(
      await evaluate(async () => {
        const { previewedProof } = window as unknown as { previewedProof: string }
        return (await (await fetch(previewedProof)).blob()).size
      }),
      PROOF_LIMIT,
    )
    await clickAttendanceButton('核准')
    await clickAttendanceButton('確認核准')
    assert.equal((await persistedRequests()).find((request) => request.id === id)?.decision?.status, 'approved')

    socket = employeeTab
    await waitFor(
      () => evaluate(() => document.querySelector('main button[aria-label="待審核申請"]')?.textContent?.includes('1 筆')),
      'The review did not reach the open employee tab',
    )
  } finally {
    socket = employeeTab
    managerTab?.close()
    await restoreLocalStorage()
    if (targetId) await send('Target.closeTarget', { targetId }, browserSocket)
  }
})

test('an employee can withdraw a pending leave while a manager has its review open', { skip }, async () => {
  await seedAttendance(leaveWithProof, missingClockIn)
  await chooseUser(9)
  const employeeTab = socket
  let managerTab: WebSocket | undefined
  let targetId: unknown
  try {
    const target = await send('Target.createTarget', { url: appUrl }, browserSocket)
    targetId = target.targetId
    socket = managerTab = await connectToPage((tab) => tab.id === targetId)
    await waitFor(() => evaluate(() => Boolean(document.querySelector('label:has(select) select'))), 'Manager tab did not load')
    await blockLocalStorage()
    await chooseUser(2)
    await waitFor(async () => /出缺勤審核管理/.test(await mainHeading()), 'Manager attendance did not finish loading')
    await clickRequestAction('11/27', '查看詳情')
    await clickAttendanceButton('核准')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent ?? ''), /確認核准/)

    socket = employeeTab
    await blockLocalStorage()
    await clickAttendanceButton('待審核申請')
    const buttonLabels = await evaluate(() =>
      [...document.querySelectorAll('[role="dialog"] button[aria-label^="撤回請假"]')].map((button) => button.getAttribute('aria-label')),
    )
    assert.equal(buttonLabels.length, 2)
    const targetLabel = buttonLabels.find((label) => label?.includes('11/27'))!
    await clickAttendanceButton(targetLabel)
    await clickAttendanceButton('取消')
    assert.equal(await evaluate(() => document.activeElement?.getAttribute('aria-label')), targetLabel)
    assert.equal((await persistedRequests()).find((request) => request.id === leaveWithProof.id)?.decision, null)
    await clickAttendanceButton(targetLabel)
    await clickAttendanceButton('確認撤回')
    await waitFor(
      () => evaluate(() => document.querySelector('[role="dialog"] [role="status"]')?.textContent?.includes('請假已撤回')),
      'The employee did not see the withdrawal confirmation',
    )
    const withdrawn = (await persistedRequests()).find((request) => request.id === leaveWithProof.id)!
    assert.equal(withdrawn.decision?.status, 'withdrawn')
    assert.deepEqual(withdrawn.application, leaveWithProof.application)

    socket = managerTab
    await waitFor(
      () => evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent === '已撤回'),
      'The open manager review did not reflect the withdrawal',
    )
    await clickAttendanceButton('返回審核清單')
    const managerLists = await evaluate(() => ({
      pending: document.querySelector('main table[aria-label="待審核申請"] tbody')?.textContent,
      history: document.querySelector('main table[aria-label="審核紀錄"] tbody')?.textContent,
    }))
    assert.doesNotMatch(managerLists.pending ?? '', /11\/27/)
    assert.match(managerLists.history ?? '', /11\/27.*已撤回/)

    socket = employeeTab
    await restoreLocalStorage()
    await reloadAttendance()
    await clickAttendanceButton('查看撤回紀錄')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /撤回紀錄.*2026\/11\/27.*已撤回/)
    await clickAttendanceButton('關閉')

    await clickAttendanceButton('待審核申請')
    await clickAttendanceButton('撤回請假 事假 2026/11/25 09:00–18:00')
    socket = managerTab
    await clickRequestAction('11/25', '查看詳情')
    await clickAttendanceButton('駁回')
    await setField('[role="dialog"] textarea[name="rejectionReason"]', '請確認請假日期。')
    await clickAttendanceButton('確認駁回')
    await clickAttendanceButton('確定駁回')

    socket = employeeTab
    await waitFor(
      () => evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent === '已駁回'),
      'The withdrawal confirmation did not reflect the manager’s decision',
    )
    const reviewDialog = await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
    assert.match(reviewDialog, /駁回原因.*請確認請假日期。/)
    assert.doesNotMatch(reviewDialog, /確認撤回/)
    await clickAttendanceButton('返回清單')
    await clickAttendanceButton('關閉')
  } finally {
    socket = employeeTab
    managerTab?.close()
    await restoreLocalStorage()
    if (targetId) await send('Target.closeTarget', { targetId }, browserSocket)
  }

  await chooseUser(1)
  await setField('main select[name="department"]', 'all')
  await setField('main select[name="employee"]', 'all')
  await setField('main input[type="month"]', '2026-11')
  assert.match(
    await evaluate(() => document.querySelector('main table[aria-label="請假與補登申請"] tbody')?.textContent ?? ''),
    /11\/27.*已撤回/,
  )
  assert.equal(await evaluate(() => document.querySelectorAll('main table[aria-label="請假與補登申請"] button').length), 0)
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false })
    assert.match(await evaluate(() => document.querySelector('main ul[aria-label="請假與補登申請"]')?.textContent ?? ''), /已撤回.*11\/27/s)
  } finally {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false })
  }
})

const homeLink = 'nav[aria-label="主選單"] a[href="/"]'
const attendanceLink = 'nav[aria-label="主選單"] a[href="/attendance"]'
const homeLeaveLink = '[aria-labelledby="home-pending"] a[href="/attendance?show=pending-leave"]'
const homePersonalLeaveLink = '[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave"]'

async function clickLink(selector: string) {
  const href = await waitFor(async () => {
    const response = await send('Runtime.evaluate', {
      expression: `(() => {
        const link = document.querySelector(${JSON.stringify(selector)});
        if (!link?.getClientRects().length) return;
        link.click();
        return link.href;
      })()`,
      returnByValue: true,
    })
    assert.equal(response.exceptionDetails, undefined, `Could not click ${selector}`)
    return (response.result as { value?: string }).value
  }, `Could not find a visible link for ${selector}`)
  await waitFor(async () => (await evaluate(() => location.href)) === href, `Could not navigate to ${href}`)
}

test('home leave entries preserve withdrawal, full attendance lists, and a completed review', { skip }, async () => {
  await seedAttendance(leaveWithProof, missingClockIn)
  await chooseUser(9)

  await clickLink(homeLink)
  const homeLeaveCount = await waitFor(
    () =>
      evaluate(() => {
        const row = document.querySelector<HTMLElement>('[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave"]')
        const text = row?.innerText ?? ''
        if (row?.getClientRects().length && /等候人資審核 \d+ 筆/.test(text)) return text
      }),
    'The home leave row did not show its pending count',
  )
  assert.match(homeLeaveCount, /等候人資審核 2 筆/)
  await clickLink(homePersonalLeaveLink)
  const homeDialog = await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"][aria-label="待審核請假"]')?.textContent),
    'The employee leave dialog did not render',
  )
  assert.match(homeDialog, /待審核請假.*共 2 筆/)
  assert.doesNotMatch(homeDialog, /補登/)
  await clickAttendanceButton('撤回請假 事假 2026/11/27 13:00–18:00')
  await clickAttendanceButton('確認撤回')
  const filteredAfterWithdrawal = await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
  assert.match(filteredAfterWithdrawal, /待審核請假.*請假已撤回。.*共 1 筆/)
  assert.doesNotMatch(filteredAfterWithdrawal, /11\/27|補登/)
  await clickAttendanceButton('關閉')
  assert.equal(await evaluate(() => location.search), '')

  await clickLink(homeLink)
  await clickLink(attendanceLink)
  await waitFor(
    () => evaluate(() => [...document.querySelectorAll('main button')].some((button) => button.textContent?.trim() === '查看撤回紀錄')),
    'The employee attendance page did not show the withdrawal history entry',
  )
  await clickAttendanceButton('查看撤回紀錄')
  assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), /11\/27.*已撤回/)
  await clickAttendanceButton('關閉')
  await clickAttendanceButton('待審核申請')
  const fullEmployeeList = await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
  assert.match(fullEmployeeList, /待審核申請.*共 2 筆.*補登/)
  await clickAttendanceButton('撤回請假 事假 2026/11/25 09:00–18:00')
  await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"][aria-label="確定撤回請假？"]') !== null),
    'The employee withdrawal confirmation did not open',
  )

  const pending = (await persistedRequests()).find(
    ({ application }) => application.type === 'leave' && application.start === '2026-11-25T09:00',
  )
  assert.ok(pending)
  assert.equal(pending.decision, null)
  // 透過既有審核與儲存流程寫入結果，保留員工視窗的登入身分。
  await approvePersistedRequest(pending.id)
  await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"] h2')?.textContent === '已核准'),
    'The open withdrawal confirmation did not show the approval',
  )
  assert.equal(await evaluate(() => document.querySelector<HTMLSelectElement>('body label.fixed select')?.value), '9')
  assert.equal(
    await evaluate(() =>
      [...document.querySelectorAll('[role="dialog"] button')].some((button) => button.textContent?.trim() === '確認撤回'),
    ),
    false,
  )
  await clickAttendanceButton('返回清單')
  await clickAttendanceButton('關閉')
  await clickLink(homeLink)
  assert.equal(
    await evaluate(() => document.querySelector('[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave"]')),
    null,
  )
})

test('HR home links separate personal leave progress from reviews and show withdrawal history', { skip }, async () => {
  await seedAttendance({ ...leaveWithProof, decision: { status: 'withdrawn', decidedAt: decision.decidedAt } }, missingClockIn, {
    ...leaveWithoutProof,
    employeeId: 2,
  })
  await chooseUser(2)
  await clickLink(homeLink)
  await clickLink('[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave&view=personal"]')
  const personalLeave = await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"][aria-label="待審核請假"]')?.textContent),
    'The HR manager’s personal leave dialog did not render',
  )
  assert.match(personalLeave, /11\/26/)
  assert.doesNotMatch(personalLeave, /11\/25/)
  await clickAttendanceButton('關閉')
  await clickLink(homeLink)
  await clickLink(homeLeaveLink)
  const filteredManagerList = await waitFor(
    () => evaluate(() => document.querySelector('main table[aria-label="待審核請假"] tbody')?.textContent),
    'The manager leave list did not render',
  )
  assert.match(filteredManagerList, /11\/25/)
  assert.doesNotMatch(filteredManagerList, /11\/2[67]|補登/)
  assert.equal(await evaluate(() => document.querySelector('main table[aria-label="審核紀錄"]') !== null), false)

  await clickAttendanceButton('查看全部待審核申請')
  const fullManagerList = await waitFor(
    () => evaluate(() => document.querySelector('main table[aria-label="待審核申請"] tbody')?.textContent),
    'The full manager attendance list did not render',
  )
  assert.equal(await evaluate(() => location.search), '')
  assert.match(fullManagerList, /補登/)
  await clickRequestAction('11/27', '查看撤回紀錄')
  const withdrawnDetails = await waitFor(
    () => evaluate(() => document.querySelector('[role="dialog"][aria-label="已撤回"]')?.textContent),
    'The withdrawal details did not render',
  )
  assert.match(withdrawnDetails, /已撤回.*撤回時間.*2026\/11\/30 18:00:00（台灣時間）/)
  await clickAttendanceButton('返回審核清單')
})

// spectra-scenario: attendance-management / Route administrator and HR manager leave for cross-review
test('HR and administrator submit leave and review each other from the home task list', { skip }, async () => {
  await seedAttendance()
  await chooseUser(2)
  if (await evaluate(() => location.pathname !== '/attendance')) await clickLink(attendanceLink)

  async function openPersonalAttendance() {
    await waitFor(
      () =>
        evaluate(() => {
          const tab = [...document.querySelectorAll<HTMLButtonElement>('header [role="tab"] button')].find(
            (button) => button.textContent === '我的出缺勤',
          )
          tab?.click()
          return Boolean(tab)
        }),
      'The personal attendance tab was unavailable',
    )
    await waitFor(
      () => evaluate(() => Boolean(document.querySelector('main button[aria-label="請假申請"]'))),
      'The personal attendance page did not load',
    )
  }

  async function applyForLeave(date: string, reviewer: string) {
    await clickAttendanceButton('請假申請')
    await chooseLeaveType('病假')
    await setLeaveDateTime('start', `${date}T09:00`)
    await setLeaveDateTime('end', `${date}T10:00`)
    await clickAttendanceButton('送出申請')
    assert.match(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent ?? ''), new RegExp(`由${reviewer}審核`))
    await clickAttendanceButton('確定送出')
    await clickAttendanceButton('完成')
    return (await persistedRequests()).at(-1)!.id
  }

  await openPersonalAttendance()
  const hrRequest = await applyForLeave('2026-12-02', '管理員')
  await clickLink(homeLink)
  const hrProgress = await waitFor(
    () =>
      evaluate(
        () =>
          document.querySelector('[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave&view=personal"]')?.textContent,
      ),
    'The HR manager’s personal leave entry did not load',
  )
  assert.match(hrProgress, /等候管理員審核 1 筆/)

  await chooseUser(1)
  await clickLink(attendanceLink)
  await openPersonalAttendance()
  const adminRequest = await applyForLeave('2026-12-03', '人資主管')
  await clickLink(homeLink)
  await clickLink(homeLeaveLink)
  const adminQueue = await waitFor(
    () => evaluate(() => document.querySelector('main table[aria-label="待審核請假"] tbody')?.textContent),
    'The administrator review queue did not load',
  )
  assert.equal(await mainHeading(), '出缺勤審核管理（管理員）')
  assert.match(adminQueue, /李美玲.*12\/02/)
  assert.doesNotMatch(adminQueue, /張雅婷|王小明/)
  await clickAttendanceButton('查看全部待審核申請')
  assert.equal(await mainHeading(), '出缺勤審核管理（管理員）')
  await clickRequestAction('12/02', '查看詳情')
  await clickAttendanceButton('核准')
  await clickAttendanceButton('確認核准')
  await clickAttendanceButton('返回審核清單')

  await chooseUser(2)
  await clickLink(homeLink)
  await clickLink(homeLeaveLink)
  const hrQueue = await waitFor(
    () => evaluate(() => document.querySelector('main table[aria-label="待審核請假"] tbody')?.textContent),
    'The HR review queue did not load',
  )
  assert.match(hrQueue, /張雅婷.*12\/03/)
  assert.doesNotMatch(hrQueue, /李美玲/)
  await clickRequestAction('12/03', '查看詳情')
  await clickAttendanceButton('核准')
  await clickAttendanceButton('確認核准')
  await clickAttendanceButton('返回審核清單')

  const requests = await persistedRequests()
  for (const [id, reviewerId] of [
    [hrRequest, 1],
    [adminRequest, 2],
  ] as const) {
    const result = requests.find((request) => request.id === id)?.decision
    assert.equal(result?.status, 'approved')
    assert.equal(result.reviewerId, reviewerId)
  }
})

test('closing the homepage leave dialog with Escape focuses the pending applications button', { skip }, async () => {
  await seedAttendance(leaveWithProof, missingClockIn)
  await chooseUser(9)
  await clickLink(homeLink)
  await waitFor(
    () =>
      evaluate(() => {
        const link = document.querySelector<HTMLAnchorElement>('[aria-labelledby="home-progress"] a[href="/attendance?show=pending-leave"]')
        link?.focus()
        return link !== null && document.activeElement === link
      }),
    'The home leave link did not receive focus',
  )
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await waitFor(
    () => evaluate(() => document.activeElement === document.querySelector('[role="dialog"][aria-label="待審核請假"]')),
    'The pending leave dialog did not receive focus',
  )

  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor(
    () =>
      evaluate(
        () =>
          !document.querySelector('[role="dialog"]') &&
          !new URLSearchParams(location.search).has('show') &&
          document.activeElement === document.querySelector('main button[aria-label="待審核申請"]'),
      ),
    'Closing the homepage leave dialog did not focus the pending applications button',
  )
})
