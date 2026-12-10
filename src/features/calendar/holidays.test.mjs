import assert from 'node:assert/strict'
import test from 'node:test'
import { getHolidays, isHoliday, resolveHoliday } from './holidays.ts'

test('2026 國慶日補假與 2027 年底補假均取自官方資料', () => {
  for (const [date, name] of [
    ['2026-10-09', '國慶日補假'],
    ['2027-12-31', '開國紀念日補假'],
  ]) {
    assert.equal(isHoliday(date), true)
    assert.deepEqual(getHolidays(date, date), [{ date, name, type: '放假' }])
  }
})

test('平日、一般週末和假設的週末補班可分辨', () => {
  assert.equal(isHoliday('2026-10-08'), false)
  assert.equal(isHoliday('2026-10-11'), true)
  assert.equal(resolveHoliday(6, { date: '2026-10-03', name: '測試補班', type: '補班' }), false)
  assert.deepEqual(getHolidays('2026-10-11', '2026-10-11'), [])
})

test('跨年區間包含兩個端點，無效或未覆蓋日期回傳未知', () => {
  assert.deepEqual(
    getHolidays('2026-12-25', '2027-01-01')?.map(({ date }) => date),
    ['2026-12-25', '2027-01-01'],
  )
  assert.equal(isHoliday('2028-01-01'), undefined)
  assert.equal(isHoliday('2026-02-30'), undefined)
  assert.equal(getHolidays('2027-12-31', '2028-01-01'), undefined)
  assert.equal(getHolidays('2027-12-31', '2027-01-01'), undefined)
})
