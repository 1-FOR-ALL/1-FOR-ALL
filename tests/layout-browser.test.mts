import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

/*
 * 版面測試：側欄展開、視窗較窄、Chrome 預設字級調大時，管理頁不能讓整頁水平捲動。
 * 需要真正的瀏覽器計算版面，沒有指定 LAYOUT_BROWSER 時略過。
 */
const browserExecutable = process.env.LAYOUT_BROWSER
const appUrl = process.env.LAYOUT_URL ?? 'http://127.0.0.1:5173'
const skip = browserExecutable ? false : 'Set LAYOUT_BROWSER and run the Vite dev server'

const FONT_SIZES = [16, 20, 24]
const WIDTHS = [640, 800, 1024, 1280]
const LONG_QUERY = 'Abcdefgh'.repeat(8)

async function until<T>(read: () => Promise<T>, description: string) {
  let lastError: unknown
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    try {
      const value = await read()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await delay(50)
  }
  throw new Error(description, { cause: lastError })
}

/** 以指定的預設字級開啟瀏覽器並登入管理員；測試結束時自動關閉 */
async function openBrowser(t: TestContext, fontSize: number) {
  const profile = await mkdtemp(join(tmpdir(), 'eip-layout-browser-'))
  // 和使用者在 Chrome 設定裡調整「字型大小」相同
  await mkdir(join(profile, 'Default'))
  await writeFile(join(profile, 'Default', 'Preferences'), JSON.stringify({ webkit: { webprefs: { default_font_size: fontSize } } }))
  const signInUrl = new URL('/login', appUrl).href
  const browser: ChildProcess = spawn(
    browserExecutable!,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profile}`,
      signInUrl,
    ],
    { stdio: 'ignore', windowsHide: true },
  )
  let socket: WebSocket | undefined
  t.after(async () => {
    const closed = browser.exitCode === null ? once(browser, 'exit') : null
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }))
    else browser.kill()
    await Promise.race([closed, delay(5000)])
    if (browser.exitCode === null) browser.kill()
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })

  const port = await until(async () => {
    if (browser.exitCode !== null) throw new Error(`Browser exited with ${browser.exitCode}`)
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]
  }, 'Browser did not publish a debugging port')
  const target = await until(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1500) })
    const tabs = (await response.json()) as { type: string; url: string; webSocketDebuggerUrl: string }[]
    return tabs.find((tab) => tab.type === 'page' && tab.url.startsWith(appUrl))
  }, 'Sign-in page did not open')
  const connection = new WebSocket(target.webSocketDebuggerUrl)
  socket = connection
  await once(connection, 'open', { signal: AbortSignal.timeout(4000) })

  let nextId = 0
  const pending = new Map<number, { done: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>()
  connection.addEventListener('message', (event: MessageEvent) => {
    const message = JSON.parse(String(event.data))
    const waiting = pending.get(message.id)
    if (!waiting) return
    pending.delete(message.id)
    if (message.error) waiting.reject(new Error(message.error.message))
    else waiting.done(message.result)
  })
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((done, reject) => {
      const id = ++nextId
      pending.set(id, { done, reject })
      connection.send(JSON.stringify({ id, method, params }))
    })

  async function evaluate<Args extends unknown[], T>(callback: (...args: Args) => T, ...args: Args): Promise<Awaited<T>> {
    const result = await send('Runtime.evaluate', {
      expression: `(${callback.toString()})(...${JSON.stringify(args)})`,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return (result.result as { value: Awaited<T> }).value
  }

  const resize = (width: number) => send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false })

  /** 開啟頁面並等到指定的元素出現 */
  async function open(path: string, ready: string) {
    // 換頁前先做記號，避免把舊頁面的元素當成新頁面
    await evaluate(() => void document.documentElement.setAttribute('data-stale', ''))
    await send('Page.navigate', { url: new URL(path, appUrl).href })
    await until(
      () => evaluate((ready) => !document.documentElement.hasAttribute('data-stale') && !!document.querySelector(ready), ready),
      `${path} did not load`,
    )
  }

  /** 逐一切換視窗寬度，確認整頁沒有水平捲動，指定的元素也都在內容區裡 */
  async function assertFits(label: string, selector?: string) {
    for (const width of WIDTHS) {
      await resize(width)
      const result = await evaluate((selector) => {
        const right = document.documentElement.clientWidth
        const left = document.querySelector('aside')!.getBoundingClientRect().right
        const elements = selector ? [...document.querySelectorAll(selector)] : []
        return {
          overflow: document.documentElement.scrollWidth - right,
          found: elements.length,
          outside: elements.filter((element) => {
            const box = element.getBoundingClientRect()
            return box.left < left - 1 || box.right > right + 1
          }).length,
        }
      }, selector ?? null)
      const where = `${label}，字級 ${fontSize}px，寬 ${width}px`
      assert.ok(result.overflow <= 0, `${where}：整頁超出 ${result.overflow}px`)
      if (selector) assert.ok(result.found > 0, `${where}：找不到 ${selector}`)
      assert.equal(result.outside, 0, `${where}：有元素超出內容區`)
    }
    await resize(WIDTHS[0])
  }

  /** 把存檔換成指定筆數：以現有的第一筆符合條件的資料為範本複製 */
  const fillStorage = (key: string, count: number) =>
    evaluate(
      (key, count) => {
        const list = JSON.parse(localStorage.getItem(key)!) as Record<string, string>[]
        const now = Date.now()
        const sample = list.find((item) =>
          item.expire_at ? Date.parse(item.publish_at) < now && Date.parse(item.expire_at) > now : (item.status ?? 'normal') === 'normal',
        )!
        localStorage.setItem(
          key,
          JSON.stringify(
            Array.from({ length: count }, (_, index) => ({ ...sample, id: `layout-${index}`, title: `版面測試 ${index + 1}` })),
          ),
        )
      },
      key,
      count,
    )

  const search = (value: string) =>
    evaluate((value) => {
      const input = document.querySelector<HTMLInputElement>('main input[type="search"], main form[role="search"] input')!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      if (input.form) input.form.requestSubmit()
      else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    }, value)

  await until(() => evaluate(() => document.readyState !== 'loading' && location.pathname === '/login'), 'Sign-in page did not load')
  await evaluate(() => localStorage.setItem('eip.auth.v1', '1'))
  await resize(WIDTHS[0])
  return { evaluate, open, assertFits, fillStorage, search }
}

const PAGINATION = 'nav[aria-label="分頁"] button'

for (const fontSize of FONT_SIZES) {
  test(`management pages fit the window at a ${fontSize}px default font size`, { skip }, async (t) => {
    const page = await openBrowser(t, fontSize)

    await t.test('change password form', async () => {
      await page.open('/account/security/password', 'main input[type="password"]')
      await page.assertFits('變更密碼', 'main input')
    })

    for (const { name, path, key, counts } of [
      { name: '公告管理', path: '/announcements/manage', key: 'eip.announcements', counts: [90, 240] },
      { name: '留言板管理', path: '/message-board/manage', key: 'eip.messageBoard', counts: [18, 48, 90] },
    ]) {
      await t.test(`${name}: long search text`, async () => {
        await page.open(path, PAGINATION)
        await page.search(LONG_QUERY)
        await until(() => page.evaluate(() => document.querySelector('main')!.innerText.includes('查無符合')), '沒有顯示查無結果')
        await page.assertFits(`${name}搜尋長字串`)
      })

      for (const count of counts) {
        await t.test(`${name}: pagination with ${count} items`, async () => {
          await page.open(path, PAGINATION)
          await page.fillStorage(key, count)
          await page.open(path, PAGINATION)
          await page.assertFits(`${name} ${count} 筆`, PAGINATION)
          // 最後一頁的按鈕換到其他列後仍可操作
          const last = await page.evaluate((selector) => {
            const button = [...document.querySelectorAll<HTMLButtonElement>(selector)].at(-2)!
            button.click()
            return button.textContent
          }, PAGINATION)
          await until(
            () =>
              page
                .evaluate((selector) => document.querySelector(`${selector}[aria-current="page"]`)?.textContent, PAGINATION)
                .then((text) => text === last),
            `沒有切到第 ${last} 頁`,
          )
        })
      }
    }

    await t.test('message board: success message', async () => {
      await page.open('/message-board/manage', 'main article')
      await page.evaluate(() => {
        const button = [...document.querySelectorAll('main article button')].find((element) => element.textContent?.trim() === '封存')
        ;(button as HTMLButtonElement).click()
      })
      const toast = 'main [role="status"]'
      await until(() => page.evaluate((toast) => !!document.querySelector(toast), toast), '沒有顯示成功提示')
      await page.assertFits('留言板管理成功提示', toast)
    })
  })
}
