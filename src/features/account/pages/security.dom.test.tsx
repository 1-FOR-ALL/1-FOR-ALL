// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLoginService, LOGIN_STORAGE_KEY, READ_RETRY_MS } from '../../login/data/loginService'
import { ACCOUNT_STORAGE_KEY } from '../data/accountStore'
import { byText, click, dialog, field, mainText, memoryStorage, mountAccount, type, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => {
  app?.unmount()
  vi.useRealTimers()
})

const path = () => app.router.state.location.pathname
const banners = () =>
  [...document.querySelectorAll('main [role="alert"]')].map((element) => element.textContent?.replace(/\s+/g, ' ').trim()).join(' | ')
const ruleStates = () =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('main [data-rule]')].map((element) => [element.dataset.rule, element.dataset.state]),
  )

async function fill(current: string, next: string, confirm = next) {
  await type(field('舊密碼 *'), current)
  await type(field('新密碼 *'), next)
  await type(field('確認新密碼 *'), confirm)
}

describe('Password status', () => {
  // spectra-scenario: account-security / Default status
  it('Default status', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0))
    app = await mountAccount('/account/security', 9)
    expect(mainText()).toContain('上次變更時間：2026 / 11 / 15 10:00')
    expect(mainText()).toContain('密碼每 3 個月須變更・下次到期日：2027 / 02 / 15')
    await click(byText('變更密碼'))
    expect(path()).toBe('/account/security/password')
  })

  // spectra-scenario: account-security / Changed on the login pages
  it('Changed on the login pages', async () => {
    const storage = memoryStorage()
    const login = createLoginService({ storage, events: null })
    const reset = login.requestReset('xiaoming.wang@company.com', new Date(2026, 11, 10, 9, 20))
    if (!reset.ok) throw new Error('request failed')
    expect(login.resetPassword(reset.token, 'Abcdef1!', new Date(2026, 11, 10, 9, 30))).toEqual({ ok: true })
    app = await mountAccount('/account/security', 9, { storage })
    expect(mainText()).toContain('上次變更時間：2026 / 12 / 10 09:30')
  })

  // spectra-scenario: account-security / Changed in another tab
  it('Changed in another tab', async () => {
    app = await mountAccount('/account/security', 9)
    // 另一個分頁：同一份 localStorage，寫入後瀏覽器只對其他分頁發出 storage 事件
    createLoginService({ storage: localStorage, events: null }).changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date(2026, 11, 12, 8, 0))
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: LOGIN_STORAGE_KEY }))
    })
    expect(mainText()).toContain('上次變更時間：2026 / 12 / 12 08:00')
  })
})

describe('Login records', () => {
  // spectra-scenario: account-security / Newest first
  // spectra-scenario: account-security / More than 7 records
  it('More than 7 records: 9 in the mock, only the 7 newest shown, newest first', async () => {
    app = await mountAccount('/account/security', 9)
    const rows = [...document.querySelectorAll('main [role="table"] [role="row"]')].slice(1)
    expect(rows).toHaveLength(7)
    expect(rows.map((row) => row.querySelector('[role="cell"]')?.textContent)).toEqual([
      '2026/11/24 09:12',
      '2026/11/23 18:40',
      '2026/11/23 08:57',
      '2026/11/22 22:05',
      '2026/11/22 09:03',
      '2026/11/21 08:49',
      '2026/11/20 09:10',
    ])
    expect(rows[3].textContent).toContain('失敗')
    expect(rows[0].textContent).toContain('成功')
    expect(mainText()).toContain('顯示最近 7 筆')
  })

  // spectra-scenario: account-security / Marked as demo data
  it('Marked as demo data: every account sees the same fixed records, so the section says so', async () => {
    app = await mountAccount('/account/security', 1)
    expect(mainText()).toContain('示範資料：以下為固定的範例紀錄，不會記錄實際登入。')
  })
})

describe('Password rules checklist', () => {
  it('neutral bullets while the new password is empty', async () => {
    app = await mountAccount('/account/security/password', 9)
    expect(Object.values(ruleStates())).toEqual(Array(6).fill('neutral'))
  })

  it('Live checklist', async () => {
    app = await mountAccount('/account/security/password', 9)
    await type(field('新密碼 *'), 'abc1234')
    expect(ruleStates()).toEqual({ length: 'unmet', upper: 'unmet', lower: 'met', digit: 'met', symbol: 'unmet', history: 'met' })
  })
})

describe('Change password validation', () => {
  it('empty fields', async () => {
    app = await mountAccount('/account/security/password', 9)
    await click(byText('送出'))
    for (const message of ['請輸入舊密碼', '請輸入新密碼', '請再次輸入新密碼']) expect(mainText()).toContain(message)
  })

  it('New password breaks rules', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'abcdef1')
    await click(byText('送出'))
    expect(mainText()).toContain('新密碼未符合密碼規則，請參考右側說明')
    expect(banners()).toContain('新密碼不符合規則尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號')
    expect(app.login.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('Wrong old password', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('wrong-one', 'Abcdef1!')
    await click(byText('送出'))
    expect(mainText()).toContain('舊密碼錯誤，請重新輸入')
    expect(banners()).toContain('舊密碼錯誤請確認舊密碼後重新輸入')
    expect(dialog()).toBeNull()
    expect(app.login.passwordHistory(9)).toEqual(['Passw0rd!'])
    await type(field('舊密碼 *'), 'Passw0rd!')
    expect(mainText()).not.toContain('舊密碼錯誤')
  })

  it('the banner only clears when its own field is edited', async () => {
    app = await mountAccount('/account/security/password', 9)
    await type(field('新密碼 *'), 'abc1234')
    await type(field('確認新密碼 *'), 'abc1234')
    await click(byText('送出'))
    expect(banners()).toContain('新密碼不符合規則')
    await type(field('舊密碼 *'), 'P')
    expect(banners()).toContain('新密碼不符合規則')
    await type(field('新密碼 *'), 'abc12345')
    expect(banners()).not.toContain('新密碼不符合規則')
  })

  it('Confirmation mismatch', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Abcdef1!', 'Abcdef1?')
    await click(byText('送出'))
    expect(mainText()).toContain('兩次輸入的新密碼不一致')
  })
})

describe('Successful password change', () => {
  // spectra-scenario: account-security / Change password
  it('Change password', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 14, 0))
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    expect(dialog()?.textContent).toContain('密碼已變更')
    expect(dialog()?.textContent).toContain('新密碼已生效，下次須變更日期為 2027 / 03 / 08。')
    expect(dialog()?.textContent).not.toContain('自動登出')
    // 對話框後面的規則面板不可因為新密碼已寫入紀錄而顯示 ✕
    expect(Object.values(ruleStates())).toEqual(Array(6).fill('met'))
    await click(byText('確定', dialog()!))
    expect(path()).toBe('/account/security')
    expect(mainText()).toContain('上次變更時間：2026 / 12 / 08 14:00')
    expect(mainText()).toContain('下次到期日：2027 / 03 / 08')
  })

  // spectra-scenario: account-security / Old password reused
  // spectra-scenario: account-security / New password becomes the old password
  it('Earlier password allowed / new password becomes the old password', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('確定', dialog()!))
    await click(byText('變更密碼'))
    expect(field('新密碼 *').value).toBe('')
    // 只比對目前密碼：改回更早的 Passw0rd! 可以，與目前的 Abcdef1! 相同則不行
    await type(field('新密碼 *'), 'Abcdef1!')
    expect(ruleStates().history).toBe('unmet')
    await type(field('新密碼 *'), 'Passw0rd!')
    expect(ruleStates().history).toBe('met')
    await fill('Abcdef1!', 'Passw0rd!')
    await click(byText('送出'))
    expect(dialog()?.textContent).toContain('密碼已變更')
    expect(app.login.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('cancel clears the form without saving', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('取消'))
    expect(path()).toBe('/account/security')
    expect(app.login.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  // spectra-scenario: account-security / Save fails
  it('Save fails', async () => {
    app = await mountAccount('/account/security/password', 9, { storage: memoryStorage(true) })
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    expect(dialog()).toBeNull()
    expect(banners()).toContain('儲存失敗無法儲存，瀏覽器儲存空間不足')
    expect(app.login.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  // spectra-scenario: account-security / Sign in with the new password
  it('Sign in with the new password, staying signed in', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('確定', dialog()!))
    expect(app.signOutCalls()).toBe(0)
    const login = createLoginService({ storage: localStorage, events: null })
    expect(login.signIn('user009', 'Passw0rd!', new Date()).status).toBe('invalid')
    expect(login.signIn('user009', 'Abcdef1!', new Date())).toEqual({ status: 'ok', userId: 9 })
  })

  // spectra-scenario: account-security / Password changed in another tab meanwhile
  it('Password changed in another tab meanwhile: the old password is checked against the latest data', async () => {
    app = await mountAccount('/account/security/password', 9)
    await fill('Passw0rd!', 'Bcdefg2@')
    createLoginService({ storage: localStorage, events: null }).changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date())
    await click(byText('送出'))
    expect(dialog()).toBeNull()
    expect(mainText()).toContain('舊密碼錯誤，請重新輸入')
    expect(app.login.passwordHistory(9)).toEqual(['Abcdef1!'])
  })

  it('Password changed in another tab meanwhile: the current password rule is checked against the latest data', async () => {
    app = await mountAccount('/account/security/password', 9)
    // 頁面讀到的目前密碼是 Passw0rd!，新密碼 Bcdefg2@ 看起來符合規則
    await fill('Bcdefg2@', 'Bcdefg2@')
    // 另一個分頁剛把密碼改成 Bcdefg2@：舊密碼對了，但新密碼與目前密碼相同
    createLoginService({ storage: localStorage, events: null }).changePassword(9, 'Passw0rd!', 'Bcdefg2@', new Date())
    await click(byText('送出'))
    expect(dialog()).toBeNull()
    expect(mainText()).toContain('新密碼未符合密碼規則，請參考右側說明')
    expect(banners()).toContain('新密碼不符合規則尚未符合：不可與目前密碼相同')
    expect(app.login.passwordHistory(9)).toEqual(['Bcdefg2@'])
  })

  // spectra-scenario: account-security / Earlier saved password ignored
  it('Earlier saved password ignored', async () => {
    const storage = memoryStorage()
    storage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify({ 9: { passwords: ['Old1234!'] } }))
    app = await mountAccount('/account/security/password', 9, { storage })
    await fill('Old1234!', 'Abcdef1!')
    await click(byText('送出'))
    expect(mainText()).toContain('舊密碼錯誤，請重新輸入')
    await type(field('舊密碼 *'), 'Passw0rd!')
    await click(byText('送出'))
    expect(dialog()?.textContent).toContain('密碼已變更')
  })
})

// #54：讀不到密碼資料時不顯示預設資料、不送出變更；讀取恢復後自動換回已存的資料
describe('Password data temporarily unreadable', () => {
  /** 只有登入模組的密碼資料讀取會拋錯（由 state.failing 控制），帳號資料照常 */
  function flakyLoginStorage() {
    const real = memoryStorage()
    const state = { failing: false, failNext: 0 }
    const storage = {
      getItem: (key: string) => {
        if (state.failNext > 0 && key === LOGIN_STORAGE_KEY) {
          state.failNext--
          throw new DOMException('The operation is insecure.', 'SecurityError')
        }
        if (state.failing && key === LOGIN_STORAGE_KEY) throw new DOMException('The operation is insecure.', 'SecurityError')
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
    }
    createLoginService({ storage: real, events: null }).changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date(2026, 11, 12, 8, 0))
    return { state, storage }
  }

  it('密碼與隱私：讀不到時顯示讀取訊息而不是預設的變更時間，恢復後自動顯示已存的時間', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0))
    const { state, storage } = flakyLoginStorage()
    state.failing = true
    app = await mountAccount('/account/security', 9, { storage })
    expect(mainText()).toContain('目前讀不到密碼資料')
    expect(mainText()).not.toContain('上次變更時間')

    state.failing = false
    await act(async () => {
      vi.advanceTimersByTime(READ_RETRY_MS)
    })
    expect(mainText()).toContain('上次變更時間：2026 / 12 / 12 08:00')
    expect(mainText()).not.toContain('目前讀不到密碼資料')
  })

  it('變更密碼：讀不到時顯示讀取失敗、送出不變更；恢復後以已存的密碼變更成功', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0))
    const { state, storage } = flakyLoginStorage()
    state.failing = true
    app = await mountAccount('/account/security/password', 9, { storage })
    expect(banners()).toContain('讀取失敗')

    // 舊密碼用已存的 Abcdef1!；讀不到時不能拿預設的 Passw0rd! 判斷
    await fill('Abcdef1!', 'Newpass9!')
    await click(byText('送出'))
    expect(banners()).toContain('目前讀不到密碼資料')
    expect(dialog()).toBeNull()

    state.failing = false
    await act(async () => {
      vi.advanceTimersByTime(READ_RETRY_MS)
    })
    expect(banners()).toBe('')
    await click(byText('送出'))
    expect(dialog()).not.toBeNull()
    expect(app.login.signIn('user009', 'Newpass9!', new Date(2026, 11, 15, 10, 5)).status).toBe('ok')
  })

  it('變更密碼：讀不到密碼紀錄時「不可與目前密碼相同」顯示中性，恢復後保留輸入並顯示不符合', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0))
    const { state, storage } = flakyLoginStorage()
    state.failing = true
    app = await mountAccount('/account/security/password', 9, { storage })
    // 已存的目前密碼是 Abcdef1!；讀不到時不能拿預設紀錄判成符合
    await type(field('新密碼 *'), 'Abcdef1!')
    expect(ruleStates()).toEqual({ length: 'met', upper: 'met', lower: 'met', digit: 'met', symbol: 'met', history: 'neutral' })

    state.failing = false
    await act(async () => {
      vi.advanceTimersByTime(READ_RETRY_MS)
    })
    expect(field('新密碼 *').value).toBe('Abcdef1!')
    expect(ruleStates().history).toBe('unmet')
  })

  it('變更密碼：按下送出時的讀取剛好失敗，不判成舊密碼錯誤；恢復後清除提示，用同一組輸入再送出成功', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0))
    const { state, storage } = flakyLoginStorage()
    app = await mountAccount('/account/security/password', 9, { storage })
    expect(banners()).toBe('')
    await fill('Abcdef1!', 'Newpass9!')

    state.failNext = 1
    await click(byText('送出'))
    expect(banners()).toContain('目前讀不到密碼資料')
    expect(banners()).not.toContain('舊密碼')
    expect(mainText()).not.toContain('舊密碼錯誤')
    expect(dialog()).toBeNull()
    expect(app.login.signIn('user009', 'Abcdef1!', new Date(2026, 11, 15, 10, 1)).status).toBe('ok')
    expect(field('舊密碼 *').value).toBe('Abcdef1!')

    await act(async () => {
      vi.advanceTimersByTime(READ_RETRY_MS)
    })
    expect(banners()).toBe('')
    await click(byText('送出'))
    expect(dialog()?.textContent).toContain('密碼已變更')
    expect(app.login.signIn('user009', 'Newpass9!', new Date(2026, 11, 15, 10, 5)).status).toBe('ok')
  })
})
