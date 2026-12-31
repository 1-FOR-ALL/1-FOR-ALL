/**
 * 後端模式下看過的人員姓名（員工 id → 姓名）：申請回應裡的申請人、簽核人、歷程操作人。
 * 停用的帳號不在通訊錄裡，但舊申請的歷程仍要顯示他的名字，所以姓名以申請回應為準（見 format.ts 的 userName）。
 */
const names = new Map<number, string>()

export function rememberNames(entries: Iterable<[number, string]>) {
  for (const [id, name] of entries) names.set(id, name)
}

export function nameOf(id: number): string | undefined {
  return names.get(id)
}

/** 換人登入時清掉，避免上一位看過的姓名留在記憶體 */
export function forgetNames() {
  names.clear()
}
