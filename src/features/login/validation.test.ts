import { describe, expect, it } from 'vitest'
import { emailFormatError, maskEmail, unmetRules, validateNewPassword } from './validation'

const history = ['Passw0rd!']

describe('rule evaluation with history [Passw0rd!]', () => {
  it.each([
    ['abc1234', ['至少 8 個字元', '包含大寫英文字母', '包含特殊符號']],
    ['ABCDEFGH', ['包含小寫英文字母', '包含數字', '包含特殊符號']],
    ['Abc1!', ['至少 8 個字元']],
    ['Abcdefg 1', ['包含特殊符號']],
    ['Passw0rd!', ['不可與前 3 次密碼相同']],
    ['Abcdef1!', []],
  ])('%s', (password, expected) => {
    expect(unmetRules(password, history).map((rule) => rule.shortLabel)).toEqual(expected)
  })
})

describe('new password form', () => {
  it('empty fields', () => {
    expect(validateNewPassword({ next: '', confirm: '' }, history)).toEqual({ next: '請輸入新密碼', confirm: '請再次輸入新密碼' })
  })

  it('rules banner lists unmet rules', () => {
    expect(validateNewPassword({ next: 'abcdef1', confirm: 'abcdef1' }, history)).toEqual({
      next: '新密碼未符合密碼規則，請參考下方說明',
      banner: { title: '新密碼不符合規則', message: '尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號' },
    })
  })

  it('mismatched confirmation', () => {
    expect(validateNewPassword({ next: 'Abcdef1!', confirm: 'Abcdef1?' }, history)).toEqual({ confirm: '兩次輸入的新密碼不一致' })
  })
})

describe('email', () => {
  // spectra-scenario: login-password-reset / Sent page without a request / email masking
  it.each([
    ['xiaoming.wang@company.com', 'x************@company.com'],
    ['ab@company.com', 'a*@company.com'],
    ['a@company.com', 'a@company.com'],
  ])('masks %s', (email, masked) => {
    expect(maskEmail(email)).toBe(masked)
  })

  it('format errors', () => {
    expect(emailFormatError(' ')).toBe('請輸入 Email')
    expect(emailFormatError('abc')).toBe('Email 格式不正確，例：name@company.com')
    expect(emailFormatError('nobody@company.com')).toBeNull()
  })
})
