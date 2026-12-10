import { toLocalInputValue } from './format'
import type { Broadcast } from './types'
import type { BroadcastFormValues } from './validation'

/** 廣播目前的內容轉成編輯表單的值 */
export function toFormValues(broadcast: Broadcast): BroadcastFormValues {
  return {
    message: broadcast.message,
    button_text: broadcast.button_text ?? '',
    link_url: broadcast.link_url ?? '',
    start_mode: 'scheduled',
    start_at: toLocalInputValue(new Date(broadcast.start_at)),
    end_at: toLocalInputValue(new Date(broadcast.end_at)),
  }
}

export function sameValues(a: BroadcastFormValues, b: BroadcastFormValues): boolean {
  return (Object.keys(a) as (keyof BroadcastFormValues)[]).every((key) => a[key] === b[key])
}

/**
 * 把表單值換到新的原始值上：使用者改過的欄位（和 base 不同）保留，沒改過的改用 latest。
 * 其他分頁已經存過同一則廣播時，用來只套用這份表單實際修改的欄位。
 */
export function rebaseFormValues(values: BroadcastFormValues, base: BroadcastFormValues, latest: BroadcastFormValues): BroadcastFormValues {
  const next: Record<string, string> = { ...latest }
  for (const key of Object.keys(values) as (keyof BroadcastFormValues)[]) {
    if (values[key] !== base[key]) next[key] = values[key]
  }
  return next as unknown as BroadcastFormValues
}
