import { describe, expect, it } from 'vitest'
import { characterCount, groupNameLengthError, messageLengthError } from './messageLimits'

describe('通訊管理字數規則', () => {
  it('忽略頭尾空白與換行，保留中間空白與 Unicode 字元的計數', () => {
    expect(characterCount(' \t中 文🙂\n ')).toBe(4)
    expect(characterCount(' \n\t ')).toBe(0)
  })

  it.each([
    [5000, messageLengthError],
    [20, groupNameLengthError],
  ] as const)('以去除頭尾空白後的內容判斷 %i 字上限', (limit, validate) => {
    const valid = '字'.repeat(limit - 1) + '🙂'
    expect(validate(` ${valid}\n`)).toBeUndefined()
    expect(validate(` ${valid}字\n`)).toBeDefined()
    expect(validate(`字 ${valid.slice(1)}`)).toBeDefined()
  })
})
