import { describe, expect, it } from 'vitest'
import {
  CONFIRM_MISMATCH_ERROR,
  EMAIL_FORMAT_ERROR,
  NEW_PASSWORD_RULE_ERROR,
  PHONE_FORMAT_ERROR,
  avatarFileError,
  isCurrentPassword,
  normalizePhone,
  unmetRules,
  validateEmail,
  validatePasswordForm,
} from './validation'

describe('Email and phone validation', () => {
  it.each([
    ['', '請輸入 Email'],
    ['name@company', EMAIL_FORMAT_ERROR],
    ['a b@company.com', EMAIL_FORMAT_ERROR],
  ])('Email %j → %s', (input, error) => {
    expect(validateEmail(input)).toEqual({ ok: false, error })
  })

  it('valid Email is trimmed', () => {
    expect(validateEmail('  name@company.com ')).toEqual({ ok: true, value: 'name@company.com' })
  })

  it.each([
    ['', '請輸入電話'],
    ['0212345678', PHONE_FORMAT_ERROR],
    ['091234567', PHONE_FORMAT_ERROR],
  ])('phone %j → %s', (input, error) => {
    expect(normalizePhone(input)).toEqual({ ok: false, error })
  })

  it.each(['0912345678', '0912-345-678', '0912 345 678'])('phone %j is saved as 0912-345-678', (input) => {
    expect(normalizePhone(input)).toEqual({ ok: true, value: '0912-345-678' })
  })
})

describe('Password rules checklist', () => {
  const history = ['Passw0rd!']
  it.each([
    ['Abcdef1!', []],
    ['abcdef1!', ['包含大寫英文字母']],
    ['Abcdefg!', ['包含數字']],
    ['Abcdefg1', ['包含特殊符號']],
    ['Ab1!', ['至少 8 個字元']],
    ['Passw0rd!', ['不可與前 3 次密碼相同']],
    ['abc1234', ['至少 8 個字元', '包含大寫英文字母', '包含特殊符號']],
  ])('%s → unmet %j', (password, unmet) => {
    expect(unmetRules(password, history).map((rule) => rule.shortLabel)).toEqual(unmet)
  })

  it('whitespace is not a special symbol', () => {
    expect(unmetRules('Abcdef1 x', history).map((rule) => rule.id)).toEqual(['symbol'])
  })
})

describe('Change password validation', () => {
  const history = ['Passw0rd!']

  it('each empty field gets its own message', () => {
    expect(validatePasswordForm({ current: '', next: '', confirm: '' }, history)).toEqual({
      current: '請輸入舊密碼',
      next: '請輸入新密碼',
      confirm: '請再次輸入新密碼',
    })
  })

  it('new password breaking rules shows the field error and the banner', () => {
    expect(validatePasswordForm({ current: 'x', next: 'abcdef1', confirm: 'abcdef1' }, history)).toEqual({
      next: NEW_PASSWORD_RULE_ERROR,
      banner: { title: '新密碼不符合規則', message: '尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號', field: 'next' },
    })
  })

  it('confirmation mismatch', () => {
    expect(validatePasswordForm({ current: 'x', next: 'Abcdef1!', confirm: 'Abcdef1?' }, history)).toEqual({
      confirm: CONFIRM_MISMATCH_ERROR,
    })
  })

  it('a valid form has no errors; the old password is checked separately', () => {
    expect(validatePasswordForm({ current: 'wrong', next: 'Abcdef1!', confirm: 'Abcdef1!' }, history)).toEqual({})
    expect(isCurrentPassword('wrong', history)).toBe(false)
    expect(isCurrentPassword('Passw0rd!', history)).toBe(true)
    expect(isCurrentPassword('Passw0rd!', ['Abcdef1!', 'Passw0rd!'])).toBe(false)
  })
})

describe('Avatar file selection', () => {
  it.each([
    [{ name: 'a.jpg', type: 'image/jpeg', size: 1.2 * 1024 * 1024 }, true],
    [{ name: 'a.png', type: 'image/png', size: 2_097_152 }, true],
    [{ name: 'a.png', type: 'image/png', size: 2_097_153 }, false],
    [{ name: 'a.gif', type: 'image/gif', size: 0.1 * 1024 * 1024 }, false],
  ])('%j accepted: %s', (file, accepted) => {
    expect(avatarFileError(file) === null).toBe(accepted)
  })

  it('error message names the file and its size', () => {
    expect(avatarFileError({ name: 'avatar_wang.heic', type: 'image/heic', size: 3.6 * 1024 * 1024 })).toBe(
      '無法使用此檔案：avatar_wang.heic（3.6 MB）。頭像僅支援 JPG / PNG，且檔案大小須在 2MB 以內，請重新選擇。',
    )
  })
})
