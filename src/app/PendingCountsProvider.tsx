import { useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { featureModules } from './featureModules'
import { PendingCountsContext } from './pendingCountsContext'

const warnedForeignPaths = new Set<string>()

function sameCounts(a: Record<string, number> | undefined, b: Record<string, number>): boolean {
  if (!a) return false
  const aKeys = Object.keys(a)
  return aKeys.length === Object.keys(b).length && aKeys.every((key) => a[key] === b[key])
}

/**
 * 每個有 usePendingCount 的模組各建立一個看不見的回報元件：在元件頂層呼叫該模組的 hook，
 * 只保留本模組 routes 的路徑，再交給 PendingCountsContext。模組清單在建置時就固定。
 */
const reporters: { name: string; Reporter: ComponentType }[] = featureModules.flatMap((mod) => {
  if (!mod.usePendingCount) return []
  const usePendingCount: () => Record<string, number> = mod.usePendingCount
  function Reporter() {
    const reported = usePendingCount()
    const { report } = useContext(PendingCountsContext)
    // 以內容當依賴，數量沒變就不重新回報，避免每次渲染都更新 context
    const reportedKey = JSON.stringify(reported)
    useEffect(() => {
      const counts: Record<string, number> = {}
      for (const [path, count] of Object.entries(JSON.parse(reportedKey) as Record<string, number>)) {
        if (Object.hasOwn(mod.routes, path)) {
          counts[path] = count
        } else if (import.meta.env.DEV && !warnedForeignPaths.has(`${mod.name} ${path}`)) {
          warnedForeignPaths.add(`${mod.name} ${path}`)
          console.warn(`[featureModules] ${mod.name} 回報了不屬於自己的路徑 ${path}，已略過`)
        }
      }
      report(mod.name, counts)
    }, [reportedKey, report])
    useEffect(() => () => report(mod.name, null), [report])
    return null
  }
  return [{ name: mod.name, Reporter }]
})

/** 收集各模組回報的側欄紅點數量；main.tsx 把它放在所有模組 Provider 之內，回報元件才讀得到模組狀態 */
export function PendingCountsProvider({ children }: { children: ReactNode }) {
  const [moduleCounts, setModuleCounts] = useState<Record<string, Record<string, number>>>({})
  const report = useCallback((moduleName: string, counts: Record<string, number> | null) => {
    setModuleCounts((prev) => {
      if (counts === null) {
        if (!(moduleName in prev)) return prev
        const next = { ...prev }
        delete next[moduleName]
        return next
      }
      return sameCounts(prev[moduleName], counts) ? prev : { ...prev, [moduleName]: counts }
    })
  }, [])
  const value = useMemo(() => ({ moduleCounts, report }), [moduleCounts, report])

  return (
    <PendingCountsContext.Provider value={value}>
      {reporters.map(({ name, Reporter }) => (
        <Reporter key={name} />
      ))}
      {children}
    </PendingCountsContext.Provider>
  )
}
