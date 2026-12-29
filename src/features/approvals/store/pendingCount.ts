import { fetchPendingCount } from '../api/approvalsApi'

/**
 * 後端模式的側欄紅點：GET /api/approvals/pending-count 的 count。
 * 登入（setViewer）、分頁重新顯示、核准／退回／駁回／撤回成功後重新讀取（reload）；
 * 讀不到時保留上次的數字，還沒讀到過就是 null（不顯示紅點）。
 */
export interface PendingCountStore {
  getSnapshot(): number | null
  subscribe(listener: () => void): () => void
  setViewer(userId: number | null): void
  reload(): void
}

let singleton: PendingCountStore | null = null

export function getPendingCountStore(): PendingCountStore {
  singleton ??= createPendingCountStore()
  return singleton
}

export function createPendingCountStore(load: () => Promise<number> = fetchPendingCount): PendingCountStore {
  const listeners = new Set<() => void>()
  let viewer: number | null = null
  let count: number | null = null
  // 每次換人或重新讀取加 1；晚到的舊回應不覆蓋新的
  let generation = 0

  function set(next: number | null) {
    if (next === count) return
    count = next
    for (const listener of listeners) listener()
  }

  function reload() {
    if (viewer === null) return
    const started = ++generation
    load().then(
      (loaded) => {
        if (started === generation) set(loaded)
      },
      () => {},
    )
  }

  return {
    getSnapshot: () => count,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setViewer(userId) {
      if (userId === viewer) return
      viewer = userId
      generation++
      set(null)
      reload()
    },
    reload,
  }
}
