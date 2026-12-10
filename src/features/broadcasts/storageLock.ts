/**
 * 讓跨分頁的「讀取存檔 → 套用變更 → 寫回」排隊執行（Web Locks）。
 * 兩個分頁同時儲存時，後拿到鎖的那個會讀到前一個已寫回的資料，不會各自用舊清單整份寫回。
 * 瀏覽器不支援或拒絕使用時（例如封鎖本機儲存），直接執行，行為和沒有鎖時相同。
 */
export async function withStorageLock<T>(name: string, run: () => T): Promise<T> {
  let started = false
  const once = () => {
    started = true
    return run()
  }
  try {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (locks) return await locks.request(name, once)
  } catch (error) {
    // run 本身出錯時照常拋出；只有拿不到鎖（還沒開始執行）才改成直接執行
    if (started) throw error
  }
  return once()
}
