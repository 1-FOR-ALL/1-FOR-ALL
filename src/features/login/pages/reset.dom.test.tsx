// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoginService, READ_RETRY_MS } from '../data/loginService'
import {
  banners,
  memoryStorage,
  byText,
  click,
  dialog,
  field,
  fieldError,
  mountLogin,
  pageText,
  path,
  ruleStates,
  type,
  unmountLogin,
} from '../test/mountLogin'

// 固定系統時間，測試結果不隨當天日期改變（個別測試可再改時間）
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

async function requestFor(email: string, service?: ReturnType<typeof createLoginService>) {
  const app = await mountLogin('/forgot-password', { service })
  await type(field('公司 Email *'), email)
  await click(byText('建立示範重設連結'))
  return app
}

describe('Request a reset link', () => {
  it('Known email', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    expect(path(app)).toBe('/forgot-password/sent')
    expect(app.service.resetInfo('t1', new Date())).toMatchObject({ userId: 9 })
    expect(pageText()).toContain('重設密碼')
    expect(pageText()).not.toContain('垃圾郵件匣')
    expect(banners()).toEqual([
      '已建立示範信件示範版本不會寄出真實郵件，請按下方「開啟重設信件（demo）」查看寄給 x************@company.com 的信件，連結 30 分鐘內有效。',
    ])
  })

  it('Unknown email', async () => {
    const app = await requestFor('nobody@company.com')
    expect(fieldError('公司 Email *')).toBe('此 Email 未綁定任何帳號')
    expect(path(app)).toBe('/forgot-password')
  })

  it('format errors', async () => {
    await requestFor('')
    expect(fieldError('公司 Email *')).toBe('請輸入 Email')
    await type(field('公司 Email *'), 'abc')
    await click(byText('建立示範重設連結'))
    expect(fieldError('公司 Email *')).toBe('Email 格式不正確，例：name@company.com')
  })

  it('back to login', async () => {
    const app = await mountLogin('/forgot-password')
    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
  })

  // spectra-scenario: login-password-reset / Storage banner clears on the next request
  it('a storage banner clears when the next request is stopped by the email format check', async () => {
    const storage = memoryStorage(true)
    await requestFor('xiaoming.wang@company.com', createLoginService({ storage }))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    storage.failWrites = false
    await type(field('公司 Email *'), 'abc')
    await click(byText('建立示範重設連結'))
    expect(fieldError('公司 Email *')).toBe('Email 格式不正確，例：name@company.com')
    expect(banners()).toEqual([])
  })
})

describe('Link sent page', () => {
  // spectra-scenario: login-password-reset / Resend invalidates the old link
  it('Resend invalidates the old link', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await click(byText('重新產生示範連結'))
    await click(byText('開啟重設信件（demo）'))
    expect(path(app)).toBe('/forgot-password/mail?token=t2')
    expect(pageText()).toContain('【1 FOR ALL】重設您的密碼')

    await mountLogin('/forgot-password/mail?token=t1', { service: app.service })
    expect(pageText()).toContain('連結已失效')
  })

  // spectra-scenario: login-password-reset / Sent page without a request
  it('Sent page without a request', async () => {
    const app = await mountLogin('/forgot-password/sent')
    expect(path(app)).toBe('/forgot-password')
  })
})

describe('Reset mail preview', () => {
  it('Preview for user 9', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await click(byText('開啟重設信件（demo）'))
    expect(pageText()).toContain('信件預覽（demo）')
    expect(pageText()).toContain('寄件者：1 FOR ALL 企業資訊入口 <no-reply@company.com>')
    expect(pageText()).toContain('收件者：xiaoming.wang@company.com')
    expect(pageText()).toContain('王小明 您好：')
    expect(pageText()).toContain('帳號（user009）')
    expect(pageText()).toContain('此連結自建立起 30 分鐘內有效。')
    await click(byText('重設密碼'))
    expect(path(app)).toBe('/reset-password?token=t1')
  })
})

describe('Set a new password', () => {
  // spectra-scenario: login-password-reset / Reset then sign in
  it('Reset then sign in', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(pageText()).toContain('設定新密碼')
    expect(pageText()).toContain('帳號：user009')
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(dialog()?.textContent).toContain('請使用新密碼重新登入。')
    expect(Object.values(ruleStates())).toEqual(Array(6).fill('met'))

    // 用過的連結再打開：顯示「密碼已重設」，不能再設定一次
    await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(app.service.resetPassword('t1', 'Bcdefg2@', new Date())).toEqual({ ok: false, reason: 'token' })

    expect(app.service.signIn('user009', 'Passw0rd!', new Date()).status).toBe('invalid')
    expect(app.service.signIn('user009', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('return to login after the reset', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    const page = await mountLogin('/reset-password?token=t1', { service: app.service })
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    await click(byText('返回登入', dialog()!))
    expect(path(page)).toBe('/login')
  })

  it('expired token after 30 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await requestFor('xiaoming.wang@company.com')
    vi.setSystemTime(new Date(2026, 11, 8, 10, 29))
    await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(pageText()).toContain('設定新密碼')
    vi.setSystemTime(new Date(2026, 11, 8, 10, 30))
    await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(pageText()).toContain('連結已失效')
    await mountLogin('/forgot-password/mail?token=t1', { service: app.service })
    expect(pageText()).toContain('連結已失效')
  })
})

describe('error handling in the reset flow', () => {
  it('storage failure when requesting a link', async () => {
    const app = await requestFor('xiaoming.wang@company.com', createLoginService({ storage: memoryStorage(true) }))
    expect(banners()).toEqual(['無法儲存，瀏覽器儲存空間不足'])
    expect(path(app)).toBe('/forgot-password')
  })

  it('storage failure when resending', async () => {
    const storage = memoryStorage()
    const app = await requestFor('xiaoming.wang@company.com', createLoginService({ storage }))
    storage.failWrites = true
    await click(byText('重新產生示範連結'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(path(app)).toBe('/forgot-password/sent')
  })

  it('storage failure when saving the new password', async () => {
    const storage = memoryStorage()
    let n = 0
    const service = createLoginService({ storage, createToken: () => `t${++n}` })
    await requestFor('xiaoming.wang@company.com', service)
    await mountLogin('/reset-password?token=t1', { service })
    storage.failWrites = true
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(dialog()).toBeNull()
  })

  it('a token that expired before submitting shows 連結已失效', async () => {
    // 另一個分頁重新寄送、這個分頁還沒收到 storage 事件：送出時才發現連結已被取代
    const storage = memoryStorage()
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    const otherTab = createLoginService({ storage, events: null, createToken: () => 't2' })
    service.requestReset('xiaoming.wang@company.com', new Date())
    await mountLogin('/reset-password?token=t1', { service })
    otherTab.requestReset('xiaoming.wang@company.com', new Date())
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    expect(pageText()).toContain('連結已失效')
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('a token replaced by a resend on the same page shows 連結已失效 without submitting', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await mountLogin('/reset-password?token=t1', { service: app.service })
    await act(async () => {
      app.service.requestReset('xiaoming.wang@company.com', new Date())
    })
    expect(pageText()).toContain('連結已失效')
    expect(app.service.passwordHistory(9)).toEqual(['Passw0rd!'])
  })
})

describe('tokens that match built-in object properties', () => {
  it.each(['/reset-password?token=constructor', '/forgot-password/mail?token=toString', '/reset-password?token=__proto__'])(
    '%s shows 連結已失效',
    async (url) => {
      await mountLogin(url)
      expect(pageText()).toContain('連結已失效')
    },
  )
})

describe('Set a new password: completion and storage messages', () => {
  async function resetWith(service: ReturnType<typeof createLoginService>, password = 'Abcdef1!') {
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), password)
    await type(field('確認新密碼 *'), password)
    await click(byText('確認重設'))
  }

  // spectra-scenario: login-password-reset / Reload after a successful reset / token validity
  // spectra-scenario: login-password-reset / Reload after a successful reset
  it('Reload after a successful reset', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await resetWith(app.service)
    expect(dialog()?.textContent).toContain('密碼已重設')
    // 重新整理
    await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(pageText()).not.toContain('連結已失效')
    await click(byText('返回登入', dialog()!))
    expect(pageText()).toContain('1 FOR ALL')
    // 信件預覽對已使用的連結仍顯示連結已失效
    await mountLogin('/forgot-password/mail?token=t1', { service: app.service })
    expect(pageText()).toContain('連結已失效')
  })

  // spectra-scenario: login-signin / Blocked storage does not pretend to reset
  it('Blocked storage does not pretend to reset', async () => {
    const service = createLoginService({ storage: null, createToken: () => 't1' })
    await requestFor('xiaoming.wang@company.com', service)
    await resetWith(service)
    expect(banners()).toContain('無法儲存，瀏覽器已封鎖本機儲存')
    expect(dialog()).toBeNull()
    expect(service.signIn('user009', 'Passw0rd!', new Date()).status).toBe('ok')
  })

  // spectra-scenario: login-signin / Error clears after a successful retry
  it('a storage message is cleared on the next submit', async () => {
    const storage = memoryStorage()
    let n = 0
    const service = createLoginService({ storage, createToken: () => `t${++n}` })
    await requestFor('xiaoming.wang@company.com', service)
    storage.failWrites = true
    await resetWith(service)
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    storage.failWrites = false
    // 下一次送出被規則擋下時，不再同時顯示無法儲存
    await type(field('新密碼 *'), 'Passw0rd!')
    await type(field('確認新密碼 *'), 'Passw0rd!')
    await click(byText('確認重設'))
    expect(banners()).toContain('新密碼不符合規則尚未符合：不可與前 3 次密碼相同')
    expect(banners().some((text) => text.startsWith('無法儲存'))).toBe(false)
  })
})

describe('link expired page', () => {
  it('a superseded link shows 連結已失效 and 重新申請 goes to /forgot-password', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    app.service.requestReset('xiaoming.wang@company.com', new Date())
    const page = await mountLogin('/reset-password?token=t1', { service: app.service })
    expect(pageText()).toContain('連結已失效')
    await click(byText('重新申請'))
    expect(path(page)).toBe('/forgot-password')
  })
})

describe('sent page after the link expires', () => {
  // spectra-scenario: login-password-reset / Returning to the sent page after the link expires
  it('going back to 已寄出 after 30 minutes shows 連結已失效 and only allows resending', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    const state = app.router.state.location.state
    // 31 分鐘後按上一頁回到「已寄出」
    vi.setSystemTime(new Date(2026, 11, 16, 10, 31))
    const back = await mountLogin('/forgot-password/sent', { service: app.service, state })
    expect(banners()).toEqual(['連結已失效請重新產生示範連結。'])
    expect(pageText()).not.toContain('30 分鐘內有效')
    expect((byText('開啟重設信件（demo）') as HTMLButtonElement).disabled).toBe(true)
    // 重新寄送後可開啟新連結
    await click(byText('重新產生示範連結'))
    expect(banners()).toEqual([
      '已建立示範信件示範版本不會寄出真實郵件，請按下方「開啟重設信件（demo）」查看寄給 x************@company.com 的信件，連結 30 分鐘內有效。',
    ])
    await click(byText('開啟重設信件（demo）'))
    expect(path(back)).toBe('/forgot-password/mail?token=t2')
    expect(pageText()).not.toContain('連結已失效')
  })
})

describe('completion dialog focus', () => {
  // spectra-scenario: login-password-reset / Reset completion dialog takes focus
  it('the 密碼已重設 dialog takes focus and the form behind it is inert', async () => {
    const app = await requestFor('xiaoming.wang@company.com')
    await mountLogin('/reset-password?token=t1', { service: app.service })
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    expect(document.activeElement).toBe(byText('返回登入', dialog()!))
    expect(byText('確認重設').closest('[inert]')).not.toBeNull()
  })
})

describe('staying on the sent page', () => {
  // spectra-scenario: login-password-reset / Staying on the sent page until the link expires
  it('停在「已寄出」直到連結過期，提示與按鈕自動更新；重新寄送後依新連結重新計時', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
    await requestFor('xiaoming.wang@company.com')
    const openMail = () => byText('開啟重設信件（demo）') as HTMLButtonElement

    await act(async () => vi.advanceTimersByTime(29 * 60_000))
    expect(openMail().disabled).toBe(false)
    await act(async () => vi.advanceTimersByTime(61_000))
    expect(banners()).toEqual(['連結已失效請重新產生示範連結。'])
    expect(openMail().disabled).toBe(true)

    await click(byText('重新產生示範連結'))
    expect(openMail().disabled).toBe(false)
    await act(async () => vi.advanceTimersByTime(29 * 60_000))
    expect(openMail().disabled).toBe(false)
    await act(async () => vi.advanceTimersByTime(61_000))
    expect(openMail().disabled).toBe(true)
  })

  // spectra-scenario: login-password-reset / Resend error clears after a successful retry
  it('重新寄送失敗後恢復儲存再重寄，舊的「無法儲存」提示會消失', async () => {
    const storage = memoryStorage()
    const app = await requestFor(
      'xiaoming.wang@company.com',
      createLoginService({
        storage,
        createToken: (() => {
          let n = 0
          return () => `t${++n}`
        })(),
      }),
    )
    storage.failWrites = true
    await click(byText('重新產生示範連結'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')

    storage.failWrites = false
    await click(byText('重新產生示範連結'))
    expect(banners()).toEqual([
      '已建立示範信件示範版本不會寄出真實郵件，請按下方「開啟重設信件（demo）」查看寄給 x************@company.com 的信件，連結 30 分鐘內有效。',
    ])
    await click(byText('開啟重設信件（demo）'))
    // 寫入失敗的那次已產生 t2（沒有存下來），成功重寄的是 t3
    expect(path(app)).toBe('/forgot-password/mail?token=t3')
  })
})

// 開啟重設連結的頁面時剛好讀不到登入資料：不可當成「連結已失效」卡住，讀取恢復後自動換成實際的連結狀態
describe('Reset link while the login data is temporarily unreadable', () => {
  /** 先放行 state.passFirst 次讀取，接下來 state.failNext 次讀取登入資料時拋錯 */
  function flakyService() {
    const real = memoryStorage()
    const state = { failNext: 0, passFirst: 0 }
    const storage = {
      getItem: (key: string) => {
        if (state.failNext > 0 && state.passFirst > 0) state.passFirst--
        else if (state.failNext > 0) {
          state.failNext--
          throw new DOMException('The operation is insecure.', 'SecurityError')
        }
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
    }
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    service.requestReset('xiaoming.wang@company.com', new Date())
    return { state, service, real }
  }

  const recover = () =>
    act(async () => {
      vi.advanceTimersByTime(READ_RETRY_MS)
    })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
  })

  it('設定新密碼：讀取失敗一次時顯示讀取提示，恢復後同一頁顯示「設定新密碼」並能重設', async () => {
    const { state, service } = flakyService()
    state.failNext = 1
    await mountLogin('/reset-password?token=t1', { service })
    expect(pageText()).toContain('讀取失敗')
    expect(pageText()).not.toContain('連結已失效')

    await recover()
    expect(pageText()).toContain('設定新密碼')
    expect(pageText()).not.toContain('讀取失敗')
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')
    await click(byText('確認重設'))
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(service.signIn('user009', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('信件預覽：讀取失敗一次時顯示讀取提示，恢復後顯示信件', async () => {
    const { state, service } = flakyService()
    state.failNext = 1
    await mountLogin('/forgot-password/mail?token=t1', { service })
    expect(pageText()).toContain('讀取失敗')
    expect(pageText()).not.toContain('連結已失效')

    await recover()
    expect(byText('重設密碼')).toBeTruthy()
  })

  it('收信提示：讀取失敗一次時不顯示「連結已失效」，恢復後顯示已寄出', async () => {
    const { state, service } = flakyService()
    state.failNext = 1
    await mountLogin('/forgot-password/sent', {
      service,
      state: { email: 'xiaoming.wang@company.com', maskedEmail: 'x************@company.com', token: 't1' },
    })
    expect(banners().join()).toContain('讀取失敗')
    expect(banners().join()).not.toContain('連結已失效')
    expect(byText('開啟重設信件（demo）').closest('button')?.disabled).toBe(true)

    await recover()
    expect(banners()).toEqual([
      '已建立示範信件示範版本不會寄出真實郵件，請按下方「開啟重設信件（demo）」查看寄給 x************@company.com 的信件，連結 30 分鐘內有效。',
    ])
    expect(byText('開啟重設信件（demo）').closest('button')?.disabled).toBe(false)
  })

  // 已顯示表單後才讀不到（例如 pageshow 重讀時）：表單不卸載，輸入保留；恢復後依實際的連結狀態處理
  const reread = () =>
    act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
  const submitButton = () => byText('確認重設').closest('button') as HTMLButtonElement

  it('設定新密碼：填寫中讀取失敗一次時保留輸入並停用送出，恢復後可直接送出', async () => {
    const { state, service } = flakyService()
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')

    state.failNext = 1
    await reread()
    expect(pageText()).toContain('讀取失敗')
    expect(pageText()).toContain('設定新密碼')
    expect(submitButton().disabled).toBe(true)
    expect(field('新密碼 *').value).toBe('Abcdef1!')
    expect(field('確認新密碼 *').value).toBe('Abcdef1!')
    // 讀不到密碼紀錄：歷史規則先顯示中性，其他規則照常判斷
    expect(ruleStates()).toMatchObject({ history: 'neutral', length: 'met' })

    await recover()
    expect(pageText()).not.toContain('讀取失敗')
    expect(submitButton().disabled).toBe(false)
    expect(field('新密碼 *').value).toBe('Abcdef1!')
    expect(field('確認新密碼 *').value).toBe('Abcdef1!')
    expect(ruleStates().history).toBe('met')
    await click(submitButton())
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(service.signIn('user009', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('設定新密碼：填寫中讀不到、期間連結被重新寄送取代時，恢復後顯示「連結已失效」並清掉輸入', async () => {
    const { state, service, real } = flakyService()
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')

    state.failNext = 1
    await reread()
    expect(submitButton().disabled).toBe(true)
    // 另一個分頁重新寄送（還沒收到 storage 事件）：這個連結已被取代
    createLoginService({ storage: real, events: null, createToken: () => 't2' }).requestReset('xiaoming.wang@company.com', new Date())
    await recover()
    expect(pageText()).toContain('連結已失效')
    expect(document.querySelector('input[type="password"]')).toBeNull()
  })

  it('設定新密碼：連結讀得到、密碼紀錄這次讀不到時，歷史規則顯示中性並停用送出，恢復後照常判斷', async () => {
    const { state, service } = flakyService()
    // 先把密碼改成 Abcdef1!：之後輸入同一組密碼時，歷史規則應該是不符合
    service.changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date())
    service.requestReset('xiaoming.wang@company.com', new Date())
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), 'Abcdef1!')
    expect(ruleStates().history).toBe('unmet')

    // 重讀時第一次讀取（連結）成功，第二次讀取（密碼紀錄）拋錯
    state.passFirst = 1
    state.failNext = 1
    await reread()
    expect(pageText()).toContain('設定新密碼')
    expect(pageText()).toContain('讀取失敗')
    expect(ruleStates().history).toBe('neutral')
    expect(submitButton().disabled).toBe(true)

    await recover()
    expect(pageText()).not.toContain('讀取失敗')
    expect(ruleStates().history).toBe('unmet')
    expect(submitButton().disabled).toBe(false)
  })

  it('設定新密碼：連結確認失效後再讀不到，仍顯示「連結已失效」，不會把表單掛回來', async () => {
    const { state, service, real } = flakyService()
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), 'Abcdef1!')
    // 另一個分頁重新寄送取代連結，這個頁面重讀後確認失效
    createLoginService({ storage: real, events: null, createToken: () => 't2' }).requestReset('xiaoming.wang@company.com', new Date())
    await reread()
    expect(pageText()).toContain('連結已失效')

    state.failNext = 1
    await reread()
    expect(pageText()).toContain('連結已失效')
    expect(document.querySelector('input[type="password"]')).toBeNull()
    await recover()
    expect(pageText()).toContain('連結已失效')
    expect(document.querySelector('input[type="password"]')).toBeNull()
  })

  it('設定新密碼：按下確認重設時才讀不到，顯示讀取提示並保留輸入，恢復後提示消失、可直接送出', async () => {
    const { state, service } = flakyService()
    await mountLogin('/reset-password?token=t1', { service })
    await type(field('新密碼 *'), 'Abcdef1!')
    await type(field('確認新密碼 *'), 'Abcdef1!')

    state.failNext = 1
    await click(submitButton())
    expect(dialog()).toBeFalsy()
    expect(pageText()).toContain('讀取失敗')
    expect(pageText()).not.toContain('無法儲存')
    expect(submitButton().disabled).toBe(true)
    expect(field('新密碼 *').value).toBe('Abcdef1!')

    await recover()
    expect(pageText()).not.toContain('讀取失敗')
    expect(submitButton().disabled).toBe(false)
    expect(field('確認新密碼 *').value).toBe('Abcdef1!')
    await click(submitButton())
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(service.signIn('user009', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('連結真的失效時，恢復後仍顯示「連結已失效」', async () => {
    const { state, service } = flakyService()
    state.failNext = 1
    await mountLogin('/reset-password?token=t9', { service })
    expect(pageText()).toContain('讀取失敗')
    await recover()
    expect(pageText()).toContain('連結已失效')
  })
})
