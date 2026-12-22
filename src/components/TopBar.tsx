import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { navItems } from '../config/navItems'
import { getTabAccent } from '../lib/navigation'
import { getPageTitle } from '../lib/pageTitle'
import { FolderTab } from './topBar/FolderTab'
import { useTopBarTabsContext } from './topBar/topBarTabsContext'

/** 滾輪以「行」為單位時，一行換算成的像素 */
const WHEEL_LINE_PX = 16

/** 把滾輪的上下滾動量換算成像素：deltaMode 可能是像素、行或頁（一頁＝頁籤列的可視寬度） */
function wheelDeltaToPx(event: WheelEvent, pageWidth: number): number {
  if (event.deltaMode === 1) return event.deltaY * WHEEL_LINE_PX
  if (event.deltaMode === 2) return event.deltaY * pageWidth
  return event.deltaY
}

/**
 * 內容區上方的頂部列：功能模組有提供頁籤時顯示模組頁籤，
 * 否則顯示一個目前頁面名稱的資料夾頁籤。選中頁籤的頂端色條依網址所屬的側欄群組決定。
 * 頁籤比頂部列寬時在頁籤列內左右捲動（不顯示捲軸），不會把整頁撐寬；選中的頁籤會自動捲進可視範圍。
 * 單一頁籤最寬只到頁籤列的可視寬度，標題太長時以省略號截斷（見 FolderTab）。
 */
export function TopBar() {
  const { pathname } = useLocation()
  const { tabs } = useTopBarTabsContext()
  const accent = getTabAccent(navItems, pathname)
  const listRef = useRef<HTMLDivElement>(null)

  // 頁籤或頂部列寬度改變時，把選中的頁籤捲進可視範圍（只動頁籤列自己的捲動位置，不捲動整頁）
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const reveal = () => {
      const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      if (!selected) return
      const listRect = list.getBoundingClientRect()
      const tabRect = selected.getBoundingClientRect()
      if (tabRect.left < listRect.left) list.scrollLeft -= listRect.left - tabRect.left
      else if (tabRect.right > listRect.right) list.scrollLeft += tabRect.right - listRect.right
    }
    reveal()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    return () => observer.disconnect()
  }, [tabs, pathname])

  // 頁籤放不下時，滑鼠滾輪的上下滾動改成左右捲動頁籤列（沒有捲軸，一般滑鼠才捲得到）。
  // 只在頁籤列真的能往那個方向捲時才攔截；Ctrl＋滾輪（瀏覽器縮放）和捲到底之後的滾動都交還給瀏覽器。
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const max = list.scrollWidth - list.clientWidth
      if (max <= 0) return
      const target = Math.min(max, Math.max(0, list.scrollLeft + wheelDeltaToPx(event, list.clientWidth)))
      // 差距不到 1px 視為已經在盡頭（縮放比例不是整數時 scrollLeft 會有小數）
      if (Math.abs(target - list.scrollLeft) < 1) return
      event.preventDefault()
      list.scrollLeft = target
    }
    list.addEventListener('wheel', onWheel, { passive: false })
    return () => list.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <header className="flex h-16 shrink-0 items-end border-b border-line bg-white">
      {/* -mb-px pb-px：頁籤本身有 -mb-px 蓋住下方框線，這裡多留 1px，可捲動時才不會被裁掉 */}
      <div
        ref={listRef}
        className="-mb-px flex min-w-0 [scrollbar-width:none] items-end overflow-x-auto pb-px [&::-webkit-scrollbar]:hidden"
        role="tablist"
      >
        {tabs ? (
          tabs.map((tab) => (
            <FolderTab
              key={tab.id}
              label={tab.label}
              selected={tab.selected}
              onSelect={tab.onSelect}
              onClose={tab.onClose}
              accent={accent}
            />
          ))
        ) : (
          <FolderTab label={getPageTitle(pathname)} selected accent={accent} />
        )}
      </div>
    </header>
  )
}
