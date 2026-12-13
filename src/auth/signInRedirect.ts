/** 導向登入頁時放在 router location state 的資料：原本要去的完整路徑（path + query + hash） */
export interface SignInRedirectState {
  from: string
}

/** 登入後要回去的頁面：只接受站內路徑（以 / 開頭且不是 //），其他一律回首頁 */
export function safeRedirectTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}
