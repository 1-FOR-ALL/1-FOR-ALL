export const PAGE_SIZE = 10

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE))
}

/** 資料變少（切換身分、其他分頁修改）時，頁碼不超過最後一頁 */
export function clampPage(page: number, total: number): number {
  return Math.min(Math.max(1, page), pageCount(total))
}

export function pageSlice<T>(items: readonly T[], page: number): T[] {
  return items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
}
