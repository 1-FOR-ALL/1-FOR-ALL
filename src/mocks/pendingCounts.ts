/**
 * 各選單項目的待處理數量（以路由路徑為 key），大於 0 時側欄顯示紅點。
 * 目前全部先不顯示；各功能需要紅點時，在這裡加上自己的路徑，例如：
 *   '/messages': 3,
 * 後端完成後改由 API 回傳相同形狀的資料。
 */
export const mockPendingCounts: Record<string, number> = {}
