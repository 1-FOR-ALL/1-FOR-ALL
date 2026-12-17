import type { Stage } from './types'

/** 「新關卡將成為第 N 關，原『X』順延為第 N+1 關」；插在最後時沒有順延 */
export function renumberHint(stages: readonly Stage[], insertAt: number, name: string): string {
  const label = name.trim() || '新關卡'
  const displaced = stages[insertAt]
  if (!displaced) return `「${label}」將成為第 ${insertAt + 1} 關（最後一關）`
  return `新關卡將成為第 ${insertAt + 1} 關，原「${displaced.name}」順延為第 ${insertAt + 2} 關`
}

/** 在 insertAt（0 起算）插入新關卡，回傳新陣列 */
export function insertStage(stages: readonly Stage[], stage: Stage, insertAt: number): Stage[] {
  const next = [...stages]
  next.splice(insertAt, 0, stage)
  return next
}
