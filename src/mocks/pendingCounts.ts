/**
 * 各選單項目的待處理數量（以路由路徑為 key），大於 0 時側欄顯示紅點。
 * 這是共用的佔位資料，模組 PR 不要修改；模組需要紅點時，在 featureModule 加上 usePendingCount 回報
 * （見 docs/conventions/module-guide.md「回報側欄紅點」），模組回報的值會覆蓋這裡同一路徑的值。
 * 後端完成後改由 API 回傳相同形狀的資料。
 */
export const mockPendingCounts: Record<string, number> = {}
