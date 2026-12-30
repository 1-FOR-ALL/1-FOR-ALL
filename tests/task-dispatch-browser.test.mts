import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const browserExecutable = process.env.TASK_DISPATCH_BROWSER
const appUrl = process.env.TASK_DISPATCH_URL ?? 'http://127.0.0.1:5173/tasks'
// 未登入時需登入頁面會導到 /login，所以先開登入頁寫入登入者（管理員），再前往要測的頁面
const signInUrl = new URL('/login', appUrl).href
const skip = browserExecutable ? false : 'Set TASK_DISPATCH_BROWSER and run the Vite dev server'
let browser: ChildProcess
let profile: string
let socket: WebSocket
let nextId = 0

async function until<T>(read: () => Promise<T>, description: string) {
  let lastError: unknown
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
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

async function send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const id = ++nextId
  return new Promise((done, reject) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', receive)
      reject(new Error(`No response to ${method}`))
    }, 4000)
    function receive(event: MessageEvent) {
      const message = JSON.parse(String(event.data))
      if (message.id !== id) return
      clearTimeout(timeout)
      socket.removeEventListener('message', receive)
      if (message.error) reject(new Error(message.error.message))
      else done(message.result)
    }
    socket.addEventListener('message', receive)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate<Args extends unknown[], T>(callback: (...args: Args) => T, ...args: Args): Promise<Awaited<T>> {
  const result = await send('Runtime.evaluate', {
    expression: `(${callback.toString()})(...${JSON.stringify(args)})`,
    returnByValue: true,
    awaitPromise: true,
  })
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return (result.result as { value: Awaited<T> }).value
}

async function selectUser(id: number) {
  await evaluate((id) => {
    const select = Array.from(document.querySelectorAll<HTMLSelectElement>('label select')).find((element) =>
      element.closest('label')?.textContent?.startsWith('開發用角色切換'),
    )
    if (!select) throw new Error('Role switcher not found')
    select.value = String(id)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }, id)
}

async function click(label: string, scope = 'main') {
  await until(
    () =>
      evaluate(
        (label, scope) => {
          const root = document.querySelector(scope)
          const button = Array.from(root?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
            (element) => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
          )
          if (!button || button.disabled) return false
          button.click()
          return true
        },
        label,
        scope,
      ),
    `Button not found: ${label}`,
  )
}

async function filterTasks(status: string) {
  await until(
    () =>
      evaluate((status) => {
        const button = Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="依任務狀態篩選"] button')).find(
          (item) => item.textContent?.trim().split(/\s/)[0] === status,
        )
        button?.click()
        return Boolean(button)
      }, status),
    `Filter not found: ${status}`,
  )
}

async function field(name: string, value: string) {
  await evaluate(
    (name, value) => {
      const element = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[role="dialog"] [name="${name}"]`)
      if (!element) throw new Error(`Field not found: ${name}`)
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set?.call(element, value)
      element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    },
    name,
    value,
  )
}

const screenshotPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg=='

async function attach(name: string, mime: string, content: string) {
  await evaluate(
    (name, mime, content) => {
      const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="file"]')
      if (!input) throw new Error('Attachment input not found')
      const bytes = Uint8Array.from(atob(content), (byte) => byte.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], name, { type: mime }))
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    name,
    mime,
    content,
  )
}

function taskRecord(change?: { entry: unknown }) {
  return evaluate(
    (change) =>
      new Promise<unknown>((resolve, reject) => {
        const request = indexedDB.open('eip-task-dispatch', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('tasks')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const database = request.result
          const transaction = database.transaction('tasks', change ? 'readwrite' : 'readonly')
          const store = transaction.objectStore('tasks')
          const record = change
            ? change.entry === null
              ? store.delete('snapshot')
              : store.put(change.entry, 'snapshot')
            : store.get('snapshot')
          transaction.oncomplete = () => {
            database.close()
            resolve(change ? null : (record.result ?? null))
          }
          transaction.onabort = () => {
            database.close()
            reject(transaction.error)
          }
        }
      }),
    change ?? null,
  )
}

async function failTaskWrites() {
  await evaluate(() => {
    const put = IDBObjectStore.prototype.put
    Object.assign(window, {
      restoreTaskDispatchStorage: () => {
        IDBObjectStore.prototype.put = put
      },
    })
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.transaction.db.name === 'eip-task-dispatch' && this.name === 'tasks') {
        throw new DOMException('Storage is full', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
}

async function restoreTaskWrites() {
  await evaluate(() => {
    const page = window as Window & { restoreTaskDispatchStorage?: () => void }
    page.restoreTaskDispatchStorage?.()
    delete page.restoreTaskDispatchStorage
  })
}

async function dialogTitle(title: string) {
  await until(
    () => evaluate((title) => document.querySelector('[role="dialog"] h2')?.textContent === title, title),
    `Dialog not shown: ${title}`,
  )
}

async function openCreateConfirmation() {
  await click('建立', '[role="dialog"]')
  await dialogTitle('確定建立？')
}

async function mainTextIncludes(text: string) {
  return evaluate((text) => document.querySelector('main')?.textContent?.includes(text) ?? false, text)
}

async function dialogTextIncludes(text: string) {
  return evaluate((text) => document.querySelector('[role="dialog"]')?.textContent?.includes(text) ?? false, text)
}

async function reload() {
  await evaluate(() => {
    Object.assign(window, { taskDispatchReloadMarker: true })
  })
  await evaluate(() => location.reload())
  await until(
    () => evaluate(() => !('taskDispatchReloadMarker' in window) && Boolean(document.querySelector('main h1'))),
    'Task Dispatch did not reload',
  )
}

async function openReview(taskName: string) {
  await click(taskName)
  await click('主管審核', '[role="dialog"]')
  await dialogTitle('任務成果審核')
}

async function viewport(width: number, height: number) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
}

async function key(key: 'Tab' | 'Escape', shift = false) {
  const params = { key, code: key, windowsVirtualKeyCode: key === 'Tab' ? 9 : 27, modifiers: shift ? 8 : 0 }
  await send('Input.dispatchKeyEvent', { ...params, type: 'rawKeyDown' })
  await send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' })
}

async function capture(name: string) {
  if (!process.env.TASK_DISPATCH_SCREENSHOTS) return
  const response = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(process.env.TASK_DISPATCH_SCREENSHOTS, `${name}.png`), Buffer.from(String(response.data), 'base64'))
}

before(async () => {
  if (!browserExecutable) return
  profile = await mkdtemp(join(tmpdir(), 'eip-task-dispatch-browser-'))
  browser = spawn(
    browserExecutable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--disable-gpu',
      // Keep both tabs responsive while the tests switch DevTools targets.
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profile}`,
      signInUrl,
    ],
    { stdio: 'ignore', windowsHide: true },
  )
  const port = await until(async () => {
    if (browser.exitCode !== null) throw new Error(`Browser exited with ${browser.exitCode}`)
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]
  }, 'Browser did not publish a debugging port')
  const target = await until(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1500) })
    const tabs = (await response.json()) as { type: string; url: string; webSocketDebuggerUrl: string }[]
    return tabs.find((tab) => tab.type === 'page' && tab.url === signInUrl)
  }, 'Sign-in page did not open')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await once(socket, 'open', { signal: AbortSignal.timeout(4000) })
  await until(() => evaluate(() => location.pathname === '/login' && document.readyState !== 'loading'), 'Sign-in page did not load')
  await evaluate(() => localStorage.setItem('eip.auth.v1', '1'))
  await send('Page.navigate', { url: appUrl })
  await viewport(1440, 1024)
  try {
    await until(() => mainTextIncludes('所有任務'), 'Task Dispatch did not load')
  } catch (error) {
    const page = await evaluate(() => ({ url: location.href, text: document.body?.innerText.slice(0, 500) }))
    throw new Error(`Task Dispatch did not load: ${JSON.stringify(page)}`, { cause: error })
  }
})

// spectra-scenario: task-dispatch / Unreadable stored data is preserved
test('unreadable task data leaves demo tasks read-only until a successful reload', { skip }, async () => {
  await selectUser(8)
  const original = await taskRecord()
  const valid = original ?? { revision: 'restored-tasks', snapshot: { version: 1, tasks: [] } }
  const corrupt = '{不可解析的原始資料'
  try {
    await taskRecord({ entry: corrupt })
    await reload()
    assert.equal(await mainTextIncludes('唯讀'), true)
    assert.equal(await mainTextIncludes('新增任務'), false)
    assert.equal(await evaluate(() => Boolean(document.querySelector('main button[aria-label^="刪除"]'))), false)
    await click('首頁視覺設計')
    await dialogTitle('任務詳情')
    assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"] button[type="submit"]'))), false)
    await click('關閉', '[role="dialog"]')
    assert.equal(await taskRecord(), corrupt)
    await taskRecord({ entry: valid })
    await click('重新讀取')
    await until(() => mainTextIncludes('新增任務'), 'Create control did not return after reload')
    assert.equal(await mainTextIncludes('唯讀'), false)
    assert.deepEqual(await taskRecord(), valid)

    await click('新增任務')
    await field('title', '重新讀取後保留的草稿')
    await field('assigneeId', '9')
    await openCreateConfirmation()
    await taskRecord({ entry: corrupt })
    await click('確定建立', '[role="dialog"]')
    await until(() => dialogTextIncludes('唯讀'), 'Storage recovery was not offered in the dialog')
    assert.equal(await mainTextIncludes('新增任務'), false)
    assert.equal(await dialogTextIncludes('重新讀取後保留的草稿'), true)
    assert.equal(await taskRecord(), corrupt)
    await taskRecord({ entry: valid })
    await click('重新讀取', '[role="dialog"]')
    await until(async () => !(await dialogTextIncludes('唯讀')), 'The dialog did not recover')
    assert.deepEqual(await taskRecord(), valid)
    await click('確定建立', '[role="dialog"]')
    await dialogTitle('任務已建立')
    await click('確定', '[role="dialog"]')
    assert.equal(await mainTextIncludes('重新讀取後保留的草稿'), true)
  } finally {
    await taskRecord({ entry: original })
    await selectUser(1)
    await reload()
  }
})

after(async () => {
  socket?.close()
  if (browser?.pid && browser.exitCode === null) {
    browser.kill()
    await Promise.race([once(browser, 'exit'), delay(2000)])
  }
  if (profile && dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith('eip-task-dispatch-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

// spectra-scenario: task-dispatch / Employee cannot create a self-assigned task
// spectra-scenario: task-dispatch / Switch identities with an open form
test('role switching discards a manager draft and removes the create control', { skip }, async () => {
  // 管理員（預設使用者）看到「所有任務」，只能檢視、沒有新增任務
  assert.equal(await mainTextIncludes('所有任務'), true)
  await selectUser(8)
  await click('新增任務')
  await dialogTitle('新增任務')
  await field('title', '不應寫入的草稿')
  await selectUser(9)
  await until(() => mainTextIncludes('我的任務'), 'Employee view did not open')
  assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"]'))), false)
  assert.equal(await mainTextIncludes('新增任務'), false)
  assert.equal(await mainTextIncludes('不應寫入的草稿'), false)
  assert.equal(await mainTextIncludes('首頁視覺設計'), false)
  assert.equal(await mainTextIncludes('響應式切版'), true)
})

// spectra-scenario: task-dispatch / Create a project task
// spectra-scenario: task-dispatch / Project selection is required
// spectra-scenario: task-dispatch / Confirm a new task before saving
test('project creation validates the draft, preserves it on cancel, and saves exactly once on confirmation', { skip }, async () => {
  await selectUser(8)
  const savedDrafts = async () => JSON.stringify(((await taskRecord()) as { snapshot: unknown } | null)?.snapshot ?? null)
  const before = await savedDrafts()
  await click('新增任務')
  await field('title', '瀏覽器專案任務')
  await field('description', '確認後才派發')
  await field('assigneeId', '9')
  await field('deadline', '2026-11-01')
  await field('kind', 'project')
  await click('取消', '[role="dialog"]')
  await dialogTitle('放棄新增任務？')
  await click('繼續編輯', '[role="dialog"]')
  await click('建立', '[role="dialog"]')
  await dialogTitle('新增任務')
  assert.equal(await dialogTextIncludes('請選擇所屬專案'), true)
  assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('input[name="title"]')?.value), '瀏覽器專案任務')
  await field('projectId', 'website-refresh')
  await capture('manager-create-project')
  await openCreateConfirmation()
  assert.equal(await savedDrafts(), before)
  await click('取消', '[role="dialog"]')
  await dialogTitle('新增任務')
  assert.equal(await savedDrafts(), before)
  assert.deepEqual(
    await evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[role="dialog"] form [name]'),
        (input) => [input.name, input.value],
      ),
    ),
    [
      ['title', '瀏覽器專案任務'],
      ['description', '確認後才派發'],
      ['assigneeId', '9'],
      ['deadline', '2026-11-01'],
      ['kind', 'project'],
      ['projectId', 'website-refresh'],
    ],
  )
  await openCreateConfirmation()
  assert.equal(
    await evaluate(() => {
      const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(
        (button) => button.textContent?.trim() === '確定建立',
      )
      if (!confirm) return false
      confirm.click()
      confirm.click()
      return true
    }),
    true,
  )
  await dialogTitle('任務已建立')
  const saved = await savedDrafts()
  assert.ok(saved)
  const matches = JSON.parse(saved).tasks.filter((task: { title: string }) => task.title === '瀏覽器專案任務')
  assert.equal(matches.length, 1)
  assert.equal(matches[0]?.description, '確認後才派發')
  await click('確定', '[role="dialog"]')
  assert.equal(await mainTextIncludes('瀏覽器專案任務'), true)
  await selectUser(9)
  await until(() => mainTextIncludes('瀏覽器專案任務'), 'New assignment did not appear for the employee')
})

// spectra-scenario: task-dispatch / Cancel or confirm deletion
test('the manager can cancel a removal, then confirm it and update both lists', { skip }, async () => {
  await selectUser(8)
  await filterTasks('待執行')
  const taskCount = () => evaluate(() => Number(document.querySelector('main [aria-live="polite"]')?.textContent?.match(/\d+/)?.[0]))
  const before = await taskCount()
  await click('刪除「上線前測試」')
  await dialogTitle('刪除任務？')
  await click('取消', '[role="dialog"]')
  assert.equal(await mainTextIncludes('上線前測試'), true)
  assert.equal(await taskCount(), before)
  await click('刪除「上線前測試」')
  await click('刪除', '[role="dialog"]')
  await dialogTitle('任務已刪除')
  await click('確定', '[role="dialog"]')
  assert.equal(await mainTextIncludes('上線前測試'), false)
  assert.equal(await taskCount(), before - 1)
  await selectUser(9)
  await until(() => mainTextIncludes('我的任務'), 'Employee view did not open')
  assert.equal(await mainTextIncludes('上線前測試'), false)
})

// spectra-scenario: task-dispatch / Start and submit a result
// spectra-scenario: task-dispatch / Reject an empty description or invalid attachment
// spectra-scenario: task-dispatch / Storage write fails
// spectra-scenario: task-dispatch / Successful start retry clears its previous error
test('employee starts work, corrects attachment validation, and submits a result', { skip }, async () => {
  await selectUser(9)
  await click('驗證表單錯誤提示')
  await failTaskWrites()
  try {
    await click('開始執行', '[role="dialog"]')
    await until(() => dialogTextIncludes('無法儲存任務資料'), 'Start failure was not shown')
  } finally {
    await restoreTaskWrites()
  }
  await click('開始執行', '[role="dialog"]')
  await until(
    () =>
      evaluate(
        () =>
          document.querySelector('[role="dialog"]')?.textContent?.includes('進行中') &&
          !document.querySelector('[role="dialog"] [role="alert"]'),
      ),
    'Start retry did not clear the error',
  )
  assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"] [role="alert"]'))), false)
  assert.equal(await evaluate(() => document.querySelector('[role="dialog"]')?.textContent?.includes('進行中')), true)
  await click('提交任務成果', '[role="dialog"]')
  await click('送出審核', '[role="dialog"]')
  await until(() => dialogTextIncludes('請填寫成果說明'), 'Blank result was not reported')
  await field('description', '已測試必填欄位及錯誤提示。')
  await attach('截斷的附件.pdf', 'application/pdf', 'JVBERi0xLjQK')
  await until(() => dialogTextIncludes('附件內容不完整'), 'Truncated attachment was not reported')
  assert.equal(
    await evaluate(() => document.querySelector<HTMLTextAreaElement>('textarea[name="description"]')?.value),
    '已測試必填欄位及錯誤提示。',
  )
  await click('移除附件', '[role="dialog"]')
  const corruptPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLk0AAAAASUVORK5CYII='
  await attach('損毀的附件.png', 'image/png', corruptPng)
  await until(() => dialogTextIncludes('無法開啟圖片'), 'Image decoding did not reject the corrupted PNG')
  await click('移除附件', '[role="dialog"]')
  await attach('表單驗收紀錄.png', 'image/png', screenshotPng)
  await until(() => dialogTextIncludes('表單驗收紀錄.png'), 'Attachment preview did not appear')
  await capture('employee-submit')
  await failTaskWrites()
  try {
    await click('送出審核', '[role="dialog"]')
    await until(() => dialogTextIncludes('無法儲存任務資料'), 'Submission write failure was not shown')
    assert.equal(
      await evaluate(() => document.querySelector<HTMLTextAreaElement>('textarea[name="description"]')?.value),
      '已測試必填欄位及錯誤提示。',
    )
    assert.equal(await dialogTextIncludes('表單驗收紀錄.png'), true)
    assert.equal(
      await evaluate(() => {
        const row = Array.from(document.querySelectorAll('tbody tr')).find((item) => item.textContent?.includes('驗證表單錯誤提示'))
        return row?.textContent?.includes('進行中')
      }),
      true,
    )
  } finally {
    await restoreTaskWrites()
  }
  await click('送出審核', '[role="dialog"]')
  await dialogTitle('成果已送審')
  await click('確定', '[role="dialog"]')
  assert.equal(
    await evaluate(() => {
      const row = Array.from(document.querySelectorAll('tbody tr')).find((row) => row.textContent?.includes('驗證表單錯誤提示'))
      return row?.textContent?.includes('待審核')
    }),
    true,
  )
})

// spectra-scenario: task-dispatch / Department and assignment boundaries
// spectra-scenario: task-dispatch / Continue the workflow after reload
// spectra-scenario: task-dispatch / Require a return reason
// spectra-scenario: task-dispatch / Return and approve a revised submission
test('a dispatched task survives reload and can be returned, resubmitted and approved', { skip }, async () => {
  const taskName = '跨角色送審驗收'
  const reason = '請補上窄螢幕的驗收截圖。'
  await selectUser(8)
  await click('新增任務')
  await field('title', taskName)
  await field('assigneeId', '9')
  await field('deadline', '2026-11-02')
  await openCreateConfirmation()
  await click('確定建立', '[role="dialog"]')
  await dialogTitle('任務已建立')
  await click('確定', '[role="dialog"]')
  await selectUser(14)
  assert.equal(await mainTextIncludes(taskName), false)
  await selectUser(10)
  assert.equal(await mainTextIncludes(taskName), false)
  await selectUser(9)
  await click(taskName)
  await click('開始執行', '[role="dialog"]')
  await click('提交任務成果', '[role="dialog"]')
  await field('description', '已完成桌面版驗收。')
  await attach('導覽驗收.png', 'image/png', screenshotPng)
  await until(() => dialogTextIncludes('導覽驗收.png'), 'Attachment was not selected')
  await click('送出審核', '[role="dialog"]')
  await click('確定', '[role="dialog"]')

  await selectUser(8)
  await reload()
  await filterTasks('待審核')
  await openReview(taskName)
  assert.equal(await dialogTextIncludes('已完成桌面版驗收。'), true)
  assert.equal(
    await evaluate(async () => {
      const button = document.querySelector<HTMLButtonElement>('[aria-label="預覽附件 導覽驗收.png"]')
      if (!button) return null
      const open = window.open
      let preview = ''
      window.open = (url) => {
        preview = String(url)
        return null
      }
      try {
        button.click()
        return preview ? (await fetch(preview)).headers.get('content-type') : null
      } finally {
        window.open = open
      }
    }),
    'image/png',
  )
  await capture('manager-review')
  await click('退回修改', '[role="dialog"]')
  assert.equal(await dialogTextIncludes('請填寫退回原因'), true)
  await field('opinion', reason)
  await click('退回修改', '[role="dialog"]')
  await dialogTitle('確認退回修改？')
  await click('取消', '[role="dialog"]')
  await dialogTitle('任務成果審核')
  assert.equal(await evaluate(() => document.querySelector<HTMLTextAreaElement>('textarea[name="opinion"]')?.value), reason)
  await click('退回修改', '[role="dialog"]')
  await click('確認退回', '[role="dialog"]')
  await dialogTitle('已退回修改')
  await click('確定', '[role="dialog"]')

  await selectUser(9)
  await click(taskName)
  assert.equal(await dialogTextIncludes(reason), true)
  await click('重新提交成果', '[role="dialog"]')
  await field('description', '已補上窄螢幕的驗收結果。')
  await click('送出審核', '[role="dialog"]')
  await dialogTitle('已重新送審')
  await click('確定', '[role="dialog"]')
  await selectUser(8)
  await filterTasks('待審核')
  await openReview(taskName)
  assert.equal(await dialogTextIncludes('已補上窄螢幕的驗收結果。'), true)
  await click('審核通過', '[role="dialog"]')
  await dialogTitle('確認審核通過？')
  await capture('manager-approve-confirmation')
  await click('確認通過', '[role="dialog"]')
  await dialogTitle('審核已通過')
  await click('確定', '[role="dialog"]')
  await filterTasks('已完成')
  assert.equal(await mainTextIncludes(taskName), true)
  await selectUser(9)
  await reload()
  await filterTasks('已完成')
  assert.equal(await mainTextIncludes(taskName), true)
})

// spectra-scenario: task-dispatch / Storage write fails
test('a browser write error preserves the create draft and the task count', { skip }, async () => {
  await selectUser(8)
  const originalCount = await evaluate(() => document.querySelector('[aria-label="依任務狀態篩選"] button')?.textContent)
  await failTaskWrites()
  try {
    await click('新增任務')
    await field('title', '寫入失敗重試')
    await field('assigneeId', '9')
    await field('deadline', '2026-11-03')
    await openCreateConfirmation()
    await click('確定建立', '[role="dialog"]')
    await until(() => dialogTextIncludes('無法儲存任務資料'), 'Create write failure was not shown')
    await dialogTitle('確定建立？')
    assert.equal(await dialogTextIncludes('寫入失敗重試'), true)
    assert.equal(await evaluate(() => document.querySelector('[aria-label="依任務狀態篩選"] button')?.textContent), originalCount)
  } finally {
    await restoreTaskWrites()
  }
  await click('確定建立', '[role="dialog"]')
  await dialogTitle('任務已建立')
  await click('確定', '[role="dialog"]')
  assert.equal(await mainTextIncludes('寫入失敗重試'), true)
})

// spectra-scenario: task-dispatch / Open task details without a row menu
test('the desktop and narrow layouts keep the task controls reachable by keyboard', { skip }, async () => {
  await viewport(1440, 1024)
  await selectUser(9)
  assert.equal(
    await evaluate(() => {
      const headers = document.querySelectorAll('main thead th')
      const rows = Array.from(document.querySelectorAll('main tbody tr'))
      return (
        headers.length === 6 &&
        headers[5]?.textContent?.trim() === '截止日' &&
        rows.length > 0 &&
        rows.every((row) => row.children.length === 6)
      )
    }),
    true,
  )
  await click('響應式切版')
  await dialogTitle('任務詳情')
  await click('關閉', '[role="dialog"]')
  assert.equal(
    await evaluate(() => {
      const status = document.querySelector('button[aria-label="響應式切版的狀態：進行中"]')
      return Boolean(status) && status?.querySelector('svg') === null
    }),
    true,
  )
  await click('響應式切版的狀態：進行中')
  await dialogTitle('任務詳情')
  await click('關閉', '[role="dialog"]')
  await capture('employee-list')
  await selectUser(8)
  assert.equal(
    await evaluate(() => {
      const header = document.querySelector('main thead th:last-child')
      const cells = Array.from(document.querySelectorAll('main tbody td:last-child'))
      return (
        header?.textContent?.trim() === '刪除' &&
        cells.length > 0 &&
        cells.every((cell) => {
          const buttons = cell.querySelectorAll('button')
          return buttons.length === 1 && buttons[0]?.getAttribute('aria-label')?.startsWith('刪除「')
        })
      )
    }),
    true,
  )
  await click('響應式切版')
  await dialogTitle('任務詳情')
  await click('取消', '[role="dialog"]')
  await click('響應式切版的狀態：進行中')
  await dialogTitle('任務詳情')
  await click('取消', '[role="dialog"]')
  await capture('manager-list')
  if (process.env.TASK_DISPATCH_SCREENSHOTS) {
    const metrics = await evaluate(() => {
      const table = document.querySelector('main table')?.getBoundingClientRect()
      const heading = document.querySelector('main h1')?.getBoundingClientRect()
      return {
        heading: { x: heading?.x, y: heading?.y },
        table: { x: table?.x, y: table?.y, width: table?.width },
        headerHeight: document.querySelector('main thead')?.getBoundingClientRect().height,
        rowHeight: document.querySelector('main tbody tr')?.getBoundingClientRect().height,
      }
    })
    await writeFile(join(process.env.TASK_DISPATCH_SCREENSHOTS, 'layout.json'), JSON.stringify(metrics))
  }
  await click('2', 'nav[aria-label="分頁"]')
  assert.equal(await evaluate(() => document.querySelector('nav[aria-label="分頁"] [aria-current="page"]')?.textContent?.trim()), '2')
  await filterTasks('待審核')
  assert.equal(
    await evaluate(() => {
      const pagination = document.querySelector('nav[aria-label="分頁"]')
      return !pagination || pagination.querySelector('[aria-current="page"]')?.textContent?.trim() === '1'
    }),
    true,
  )
  await click('截止日')
  assert.equal(await evaluate(() => document.querySelector('th[aria-sort="descending"]') !== null), true)
  await filterTasks('全部')
  await evaluate(() => {
    const create = Array.from(document.querySelectorAll<HTMLButtonElement>('main button')).find(
      (button) => button.textContent?.trim() === '新增任務',
    )
    create?.focus()
  })
  await click('新增任務')
  await dialogTitle('新增任務')
  await key('Tab', true)
  assert.equal(await evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), true)
  await key('Tab')
  assert.equal(await evaluate(() => document.activeElement?.matches('[role="dialog"] [name="title"]')), true)
  await key('Escape')
  assert.equal(await evaluate(() => document.activeElement?.textContent?.trim()), '新增任務')

  await viewport(390, 740)
  await click('收合側欄', 'body')
  assert.equal(
    await evaluate(() => {
      const region = document.querySelector<HTMLElement>('[aria-label="任務清單"]')
      if (!region) return false
      region.focus()
      region.scrollLeft = region.scrollWidth
      const operation = region.querySelector('tbody tr button[aria-label^="刪除"]')?.getBoundingClientRect()
      return (
        document.activeElement === region &&
        region.scrollLeft > 0 &&
        Boolean(operation && operation.x >= 0 && operation.right <= innerWidth) &&
        document.documentElement.scrollWidth <= innerWidth
      )
    }),
    true,
  )
  await capture('manager-narrow-list')
  await click('新增任務')
  await field('kind', 'project')
  await dialogTitle('新增任務')
  await capture('manager-narrow-form')
  assert.equal(
    await evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')
      if (!button) return false
      const rect = button.getBoundingClientRect()
      return (
        rect.x >= 0 &&
        rect.right <= innerWidth &&
        rect.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      )
    }),
    true,
  )
  await selectUser(9)
  assert.equal(
    await evaluate(() => {
      const region = document.querySelector<HTMLElement>('[aria-label="任務清單"]')
      if (!region) return false
      region.scrollLeft = region.scrollWidth
      const deadline = region.querySelector('thead th[aria-sort]')?.getBoundingClientRect()
      return (
        region.scrollLeft > 0 && Boolean(deadline && deadline.right <= innerWidth) && document.documentElement.scrollWidth <= innerWidth
      )
    }),
    true,
  )
  await click('響應式切版')
  await click('提交任務成果', '[role="dialog"]')
  await capture('employee-narrow-submit')
  await click('取消', '[role="dialog"]')
  await click('關閉', '[role="dialog"]')
})

// spectra-scenario: task-dispatch / Reopen a completed submission as a manager
test('the department manager can view a completed result and its review after reload', { skip }, async () => {
  const taskName = '檢查行動版導覽'
  await viewport(1440, 1024)
  await selectUser(8)
  await filterTasks('待審核')
  await openReview(taskName)
  await field('opinion', '已核對手機版驗收紀錄。')
  await click('審核通過', '[role="dialog"]')
  await click('確認通過', '[role="dialog"]')
  await dialogTitle('審核已通過')
  await click('確定', '[role="dialog"]')
  await reload()
  await filterTasks('已完成')
  await click(taskName)
  await click('檢視成果', '[role="dialog"]')
  await dialogTitle('任務成果')
  assert.equal(await dialogTextIncludes('已檢查手機版導覽選單'), true)
  assert.equal(await dialogTextIncludes('已核對手機版驗收紀錄。'), true)
  assert.deepEqual(
    await evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      return {
        attachment: Boolean(dialog?.querySelector('[aria-label="預覽附件 行動版導覽驗收紀錄.pdf"]')),
        actions: Array.from(dialog?.querySelectorAll('button:not([aria-label])') ?? [], (button) => button.textContent?.trim()),
      }
    }),
    { attachment: true, actions: ['關閉'] },
  )
  await click('關閉', '[role="dialog"]')
  await dialogTitle('任務詳情')
  await selectUser(14)
  await filterTasks('已完成')
  assert.equal(await mainTextIncludes(taskName), false)

  await selectUser(8)
  await filterTasks('待執行')
  await click('彙整上線檢查清單')
  await field('status', 'completed')
  await click('儲存', '[role="dialog"]')
  await dialogTitle('儲存成功')
  await click('確定', '[role="dialog"]')
  await filterTasks('已完成')
  await click('彙整上線檢查清單')
  assert.equal(await dialogTextIncludes('檢視成果'), false)
  await click('取消', '[role="dialog"]')

  await filterTasks('退回修改')
  await click('表單串接 API')
  await field('status', 'completed')
  await click('儲存', '[role="dialog"]')
  await dialogTitle('儲存成功')
  await click('確定', '[role="dialog"]')
  await filterTasks('已完成')
  await click('表單串接 API')
  await click('檢視成果', '[role="dialog"]')
  await dialogTitle('任務成果')
  assert.equal(await dialogTextIncludes('已完成'), true)
  assert.equal(await dialogTextIncludes('最近一次成果的審核結果'), true)
  assert.equal(await dialogTextIncludes('退回修改'), true)
  await click('關閉', '[role="dialog"]')
  await click('取消', '[role="dialog"]')
})

/** 在登入頁填入管理員示範帳密並按下登入 */
async function signInAsAdmin() {
  assert.equal(await evaluate(() => location.pathname), '/login')
  await evaluate(() => {
    const fill = (selector: string, value: string) => {
      const input = document.querySelector<HTMLInputElement>(selector)
      if (!input) throw new Error(`Sign-in field not found: ${selector}`)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    fill('main input[autocomplete="username"]', 'user001')
    fill('main input[autocomplete="current-password"]', 'Passw0rd!')
  })
  await click('登入')
}

/**
 * 每次開新頁面都先執行 source（模擬瀏覽器封鎖儲存），重新整理後執行 run。
 * 結束時移除腳本、清掉這個分頁的登出標記並寫回登入者，再開回任務派發，後面的案例才不會被導到登入頁
 */
async function withBlockedStorage(source: string, run: () => Promise<void>) {
  await viewport(1440, 1024)
  await send('Page.enable')
  const script = await send('Page.addScriptToEvaluateOnNewDocument', { source })
  try {
    await reload()
    await run()
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier })
    // 測試中途失敗時可能還停在登入頁，所以直接開登入頁重設狀態，再開任務派發，不用重新整理。
    // 登入者還讀得到時登入頁會自動轉走，所以不等網址，用標記判斷新頁面已載入（同網站的任何一頁都能重設）
    await evaluate(() => {
      Object.assign(window, { taskDispatchReloadMarker: true })
    })
    await send('Page.navigate', { url: signInUrl })
    await until(
      () => evaluate(() => !('taskDispatchReloadMarker' in window) && document.readyState !== 'loading'),
      'Sign-in page did not load',
    )
    await evaluate(() => {
      // 封鎖儲存時登入，登入者存不進 localStorage，這個分頁會記下「已登出、只在目前頁面登入」（src/auth/signOutMarker.ts）
      sessionStorage.removeItem('eip.auth.signedOut.v1')
      window.name = window.name.replace(/^eip\.auth\.signedOut\.v1=[01]:\d+(?:\n|$)/, '')
      localStorage.setItem('eip.auth.v1', '1')
      Object.assign(window, { taskDispatchReloadMarker: true })
    })
    await send('Page.navigate', { url: appUrl })
    await until(
      () =>
        evaluate(
          () => !('taskDispatchReloadMarker' in window) && location.pathname === '/tasks' && Boolean(document.querySelector('main h1')),
        ),
      'Task Dispatch did not reload',
    )
  }
}

// 讀取恢復後的登入與失敗次數由 src/features/login/pages/unreadable.dom.test.tsx 驗證（login-signin / Sign-in is not checked while unreadable）
test('when stored sign-in records cannot be read, sign-in shows the read failure without checking the password', { skip }, async () => {
  // 取得得到 localStorage，但讀寫都拋錯：讀不到既有的登入紀錄，不比對密碼，提示稍後再試
  await withBlockedStorage(
    `const denyStorage = () => { throw new DOMException('Storage access denied', 'SecurityError') }
      Storage.prototype.getItem = denyStorage
      Storage.prototype.setItem = denyStorage`,
    async () => {
      await signInAsAdmin()
      await until(() => mainTextIncludes('目前讀不到瀏覽器裡的登入資料'), 'Sign-in did not show the read failure')
      assert.equal(await evaluate(() => location.pathname), '/login')
      assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('main input[autocomplete="username"]')?.value), 'user001')
    },
  )
})

// spectra-scenario: task-dispatch / Open the task page when browser storage is blocked
test('blocked browser storage still allows task fallback, role selection and sidebar toggling', { skip }, async () => {
  // 完全取得不到 localStorage：登入改在記憶體比對，任務派發顯示唯讀
  await withBlockedStorage(
    `Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage access denied', 'SecurityError') },
    })`,
    async () => {
      // 讀不到登入者，會先到登入頁；用管理員示範帳密登入後（只在這次開啟的頁面有效）回到任務派發
      await signInAsAdmin()
      // 網址會比畫面先換，所以等到標題換成任務派發的「所有任務」
      await until(
        () => evaluate(() => location.pathname === '/tasks' && document.querySelector('main h1')?.textContent === '所有任務'),
        'Sign-in did not return to Task Dispatch',
      )
      assert.equal(await mainTextIncludes('唯讀'), true)
      await selectUser(8)
      await until(() => mainTextIncludes('任務管理'), 'In-memory role change did not take effect')
      assert.equal(await mainTextIncludes('新增任務'), false)
      await click('收合側欄', 'body')
      await click('展開側欄', 'body')
      assert.equal(await evaluate(() => Boolean(document.querySelector('[aria-label="收合側欄"]'))), true)
    },
  )
})

// spectra-scenario: task-dispatch / A stale tab cannot overwrite newer tasks
test('two open task lists refresh across tabs and preserve a stale edit draft', { skip }, async () => {
  await selectUser(8)
  const firstSocket = socket
  const port = new URL(firstSocket.url).port
  const { targetId } = await send('Target.createTarget', { url: appUrl })
  let secondSocket: WebSocket | undefined
  const firstTitle = '第一分頁完成儲存'
  const secondTitle = '第二分頁保留草稿'

  async function fillTask(title: string) {
    await click('新增任務')
    await field('title', title)
    await field('assigneeId', '9')
    await field('deadline', '2026-11-01')
    await openCreateConfirmation()
  }

  async function releaseWriteLock() {
    await evaluate(() => {
      const page = window as Window & { releaseTaskWriteLock?: () => void }
      page.releaseTaskWriteLock?.()
      delete page.releaseTaskWriteLock
    })
  }

  try {
    const target = await until(async () => {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const tabs = (await response.json()) as { id: string; webSocketDebuggerUrl: string }[]
      return tabs.find((tab) => tab.id === targetId)
    }, 'Second tab did not open')
    secondSocket = new WebSocket(target.webSocketDebuggerUrl)
    await once(secondSocket, 'open', { signal: AbortSignal.timeout(4000) })
    socket = secondSocket
    await until(() => mainTextIncludes('任務管理'), 'Second task list did not load')
    await fillTask(secondTitle)

    socket = firstSocket
    await fillTask(firstTitle)
    await click('確定建立', '[role="dialog"]')
    await dialogTitle('任務已建立')
    await click('確定', '[role="dialog"]')
    await evaluate(
      () =>
        new Promise<void>((acquired) => {
          void navigator.locks.request(
            'eip.taskDispatch.v1',
            () =>
              new Promise<void>((release) => {
                Object.assign(window, { releaseTaskWriteLock: release })
                acquired()
              }),
          )
        }),
    )

    socket = secondSocket
    await until(() => mainTextIncludes(firstTitle), 'The new task did not appear in the second tab')
    assert.equal(await dialogTextIncludes(secondTitle), true)
    await click('確定建立', '[role="dialog"]')
    await until(() => dialogTextIncludes('處理中…'), 'Second write did not wait for the task lock')
    assert.equal(JSON.stringify(await taskRecord()).includes(secondTitle), false)
    socket = firstSocket
    await releaseWriteLock()

    socket = secondSocket
    await dialogTitle('任務已建立')
    await click('確定', '[role="dialog"]')
    assert.equal(await mainTextIncludes(firstTitle), true)
    assert.equal(await mainTextIncludes(secondTitle), true)

    await click(firstTitle)
    const editedTitle = '第二分頁修改任務名稱'
    await field('title', editedTitle)

    socket = firstSocket
    await until(() => mainTextIncludes(secondTitle), 'The new task did not appear in the first tab')
    await click(firstTitle)
    const editedDescription = '第一分頁更新說明'
    await field('description', editedDescription)
    await click('儲存', '[role="dialog"]')
    await dialogTitle('儲存成功')
    await click('確定', '[role="dialog"]')

    socket = secondSocket
    await until(() => dialogTextIncludes('載入新版並保留草稿'), 'The background update did not offer an in-place refresh')
    await click('載入新版並保留草稿', '[role="dialog"]')
    assert.equal(await evaluate(() => document.querySelector<HTMLInputElement>('[role="dialog"] [name="title"]')?.value), editedTitle)
    assert.equal(
      await evaluate(() => document.querySelector<HTMLTextAreaElement>('[role="dialog"] [name="description"]')?.value),
      editedDescription,
    )
    await click('儲存', '[role="dialog"]')
    await dialogTitle('儲存成功')
    const saved = (await taskRecord()) as { snapshot: { tasks: { title: string; description: string }[] } }
    assert.ok(saved.snapshot.tasks.some((task) => task.title === editedTitle && task.description === editedDescription))
  } finally {
    socket = firstSocket
    await releaseWriteLock()
    secondSocket?.close()
    await send('Target.closeTarget', { targetId })
  }
})

test('legacy task snapshots migrate with their attachments and free the localStorage entry', { skip }, async () => {
  const original = await taskRecord()
  try {
    await taskRecord({ entry: null })
    const migrated = await evaluate(async () => {
      const { demoTaskSnapshot } = await import('/src/features/task-dispatch/demo.ts')
      const snapshot = demoTaskSnapshot()
      const task = snapshot.tasks.find((task) => task.id === 'demo-07')!
      task.title = '搬移前已儲存的任務'
      const legacy = JSON.stringify(snapshot)
      localStorage.setItem('eip.taskDispatch.v1', legacy)
      return legacy
    })
    await failTaskWrites()
    try {
      const failed = await evaluate(async () => {
        const { indexedTaskStorage } = await import('/src/features/task-dispatch/indexedTaskStorage.ts')
        return indexedTaskStorage.read().then(
          () => false,
          () => true,
        )
      })
      assert.equal(failed, true)
      assert.equal(await taskRecord(), null)
      assert.equal(await evaluate(() => localStorage.getItem('eip.taskDispatch.v1')), migrated)
    } finally {
      await restoreTaskWrites()
    }
    await reload()
    await selectUser(8)
    assert.equal(await mainTextIncludes('搬移前已儲存的任務'), true)
    const record = (await taskRecord()) as { snapshot: unknown }
    assert.deepEqual(record.snapshot, JSON.parse(migrated))
    assert.equal(await evaluate(() => localStorage.getItem('eip.taskDispatch.v1')), null)
    await openReview('搬移前已儲存的任務')
    assert.equal(await evaluate(() => Boolean(document.querySelector('[aria-label="預覽附件 行動版導覽驗收紀錄.pdf"]'))), true)
  } finally {
    await taskRecord({ entry: original })
    await reload()
  }
})

test('the fourth 1 MiB submission survives a reload without using localStorage quota', { skip }, async () => {
  const original = await taskRecord()
  try {
    await taskRecord({ entry: null })
    const saved = await evaluate(async () => {
      const { submitTask, reviewTask } = await import('/src/features/task-dispatch/actions.ts')
      const { indexedTaskStorage } = await import('/src/features/task-dispatch/indexedTaskStorage.ts')
      const { createTaskStore } = await import('/src/features/task-dispatch/storage.ts')
      const { readProof } = await import('/src/features/task-dispatch/proof.ts')
      const store = createTaskStore(indexedTaskStorage)
      await store.reload()
      const target = () => store.getState().snapshot.tasks.find((task) => task.id === 'demo-04')!
      const sample = store.getState().snapshot.tasks.find((task) => task.id === 'demo-07')!.submissions[0].attachment!
      const pdf = atob(sample.data)
      const padding = 1024 * 1024 - pdf.length
      const comments = ('%' + ' '.repeat(78) + '\n').repeat(Math.floor(padding / 80))
      const remainder = padding % 80
      const tail = remainder < 2 ? '\n'.repeat(remainder) : '%' + ' '.repeat(remainder - 2) + '\n'
      const file = new File([pdf.replace('startxref', comments + tail + 'startxref')], '驗收附件.pdf', { type: 'application/pdf' })
      const attachment = await readProof(file)
      for (let index = 1; index <= 4; index += 1) {
        const submitted = await submitTask(store, 9, target(), '驗收成果 ' + index, attachment)
        if (!submitted.ok) throw new Error(submitted.message)
        if (index === 4) break
        const task = target()
        const reviewed = await reviewTask(store, 8, { ...task, submissionId: task.pendingSubmissionId! }, 'returned', '請補件')
        if (!reviewed.ok) throw new Error(reviewed.message)
      }
      return { attachmentBytes: file.size, legacy: localStorage.getItem('eip.taskDispatch.v1') }
    })
    assert.deepEqual(saved, { attachmentBytes: 1024 * 1024, legacy: null })
    await reload()
    await selectUser(8)
    await openReview('響應式切版')
    assert.equal(await dialogTextIncludes('驗收成果 4'), true)
    assert.equal(await evaluate(() => Boolean(document.querySelector('[aria-label="預覽附件 驗收附件.pdf"]'))), true)
  } finally {
    await taskRecord({ entry: original })
    await reload()
  }
})

test('cancelling a stale submission after reassignment does not reopen task details', { skip }, async () => {
  const original = await taskRecord()
  try {
    await taskRecord({ entry: null })
    await reload()
    await selectUser(9)
    await click('響應式切版')
    await click('提交任務成果', '[role="dialog"]')
    await field('description', '尚未送出的成果')
    await evaluate(async () => {
      const { updateTask } = await import('/src/features/task-dispatch/actions.ts')
      const { indexedTaskStorage } = await import('/src/features/task-dispatch/indexedTaskStorage.ts')
      const { createTaskStore } = await import('/src/features/task-dispatch/storage.ts')
      const otherTab = createTaskStore(indexedTaskStorage)
      await otherTab.reload()
      const task = otherTab.getState().snapshot.tasks.find((task) => task.id === 'demo-04')!
      const updated = await updateTask(otherTab, 8, task, {
        ...task,
        assigneeId: 10,
        deadline: task.deadline ?? '',
        projectId: task.projectId ?? '',
      })
      if (!updated.ok) throw new Error(updated.message)
    })
    await until(() => dialogTextIncludes('這筆任務已無法存取'), 'The lost assignment was not detected')
    await click('取消', '[role="dialog"]')
    await dialogTitle('放棄成果草稿？')
    await click('繼續編輯', '[role="dialog"]')
    assert.equal(await evaluate(() => document.querySelector<HTMLTextAreaElement>('textarea[name="description"]')?.value), '尚未送出的成果')
    await click('取消', '[role="dialog"]')
    await dialogTitle('放棄成果草稿？')
    await click('放棄', '[role="dialog"]')
    assert.equal(await evaluate(() => Boolean(document.querySelector('[role="dialog"]'))), false)
    assert.equal(await mainTextIncludes('響應式切版'), false)
  } finally {
    await taskRecord({ entry: original })
    await reload()
  }
})

test('a stale review keeps its opinion and can only continue on the same pending submission', { skip }, async () => {
  const original = await taskRecord()
  const dialog = '[role="dialog"]'
  const opinion = '請補上驗收截圖'

  async function updateElsewhere(title: string, status: 'pendingReview' | 'inProgress') {
    await evaluate(
      async (title, status) => {
        const { updateTask } = await import('/src/features/task-dispatch/actions.ts')
        const { indexedTaskStorage } = await import('/src/features/task-dispatch/indexedTaskStorage.ts')
        const { createTaskStore } = await import('/src/features/task-dispatch/storage.ts')
        const otherTab = createTaskStore(indexedTaskStorage)
        await otherTab.reload()
        const task = otherTab.getState().snapshot.tasks.find((task) => task.title === title)!
        const updated = await updateTask(
          otherTab,
          8,
          task,
          {
            ...task,
            deadline: '2027-01-15',
            projectId: task.projectId ?? '',
          },
          { status, reason: '' },
        )
        if (!updated.ok) throw new Error(updated.message)
      },
      title,
      status,
    )
  }

  const draftOpinion = () => evaluate(() => document.querySelector<HTMLTextAreaElement>('[role="dialog"] [name="opinion"]')?.value)

  try {
    await taskRecord({ entry: null })
    await reload()
    await selectUser(8)
    await openReview('檢查行動版導覽')
    await field('opinion', opinion)
    await click('退回修改', dialog)
    await dialogTitle('確認退回修改？')
    await updateElsewhere('檢查行動版導覽', 'pendingReview')
    await dialogTitle('任務成果審核')
    assert.equal(await draftOpinion(), opinion)
    await click('載入新版並保留意見', dialog)
    await until(() => dialogTextIncludes('2027/01/15'), 'The review did not show the updated deadline')
    assert.equal(await draftOpinion(), opinion)
    await click('退回修改', dialog)
    await dialogTitle('確認退回修改？')
    assert.equal(await dialogTextIncludes(opinion), true)
    await click('確認退回', dialog)
    await dialogTitle('已退回修改')
    await click('確定', dialog)

    await openReview('產品頁文案撰寫')
    await field('opinion', opinion)
    await click('審核通過', dialog)
    await dialogTitle('確認審核通過？')
    await updateElsewhere('產品頁文案撰寫', 'inProgress')
    await dialogTitle('任務成果審核')
    assert.equal(await dialogTextIncludes('這份成果已無法審核'), true)
    assert.equal(await draftOpinion(), opinion)
    assert.equal(
      await evaluate(() => {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))
        return ['審核通過', '退回修改'].every((label) => buttons.find((button) => button.textContent?.trim() === label)?.disabled)
      }),
      true,
    )
    assert.equal(await dialogTextIncludes('載入新版並保留意見'), false)
  } finally {
    await taskRecord({ entry: original })
    await reload()
  }
})
