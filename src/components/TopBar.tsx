import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { navItems } from '../config/navItems'
import { getTabAccent } from '../lib/navigation'
import { getPageTitle } from '../lib/pageTitle'
import { FolderTab } from './topBar/FolderTab'
import { useTopBarTabsContext } from './topBar/topBarTabsContext'

/** 滾輪以「行」為單位時，一行換算成的像素 */
const WHEEL_LINE_PX = 16

/** 把滾輪的上下滾動量換算成像素：單位（deltaMode）可能是像素、行或頁（一頁＝頁籤列的可視寬度） */
function wheelDeltaToPx(deltaMode: number, deltaY: number, pageWidth: number): number {
  if (deltaMode === 1) return deltaY * WHEEL_LINE_PX
  if (deltaMode === 2) return deltaY * pageWidth
  return deltaY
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

  // 頁籤、頂部列寬度或任一頁籤的寬度改變時，把選中的頁籤捲進可視範圍（只動頁籤列自己的捲動位置，不捲動整頁）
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
    // 頁籤本身變寬時也要重新確認（例如字型較晚載入，頁籤列的寬度沒變、頁籤卻變寬，選中的頁籤被擠出可視範圍）
    for (const tab of list.children) observer.observe(tab)
    return () => observer.disconnect()
  }, [tabs, pathname])

  // 頁籤放不下時，滑鼠滾輪的上下滾動改成左右捲動頁籤列（沒有捲軸，一般滑鼠才捲得到）。
  // 只在頁籤列真的能往那個方向捲時才攔截；Ctrl＋滾輪（瀏覽器縮放）和捲到底之後的滾動都交還給瀏覽器。
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    // 瀏覽器會把捲動位置取整（依螢幕解析度取到整數或 0.5px），每次不到 1px 的滾動可能完全沒有移動：
    // 把沒套用到的零頭留到下一次同方向的滾動
    let carry = 0
    let carryDirection = 0
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return
      // 先讀單位、再讀滾動量：Firefox 在先讀滾動量的情況下會把行、頁單位直接換成像素，單位就讀不到了
      const deltaMode = event.deltaMode
      const deltaY = event.deltaY
      if (deltaY === 0 || Math.abs(event.deltaX) > Math.abs(deltaY)) return
      const max = list.scrollWidth - list.clientWidth
      if (max <= 0) return
      // 往這個方向還能捲多少；不到 1px 視為已經在盡頭（縮放比例不是整數時 scrollLeft 會有小數），交還給瀏覽器
      const room = deltaY > 0 ? max - list.scrollLeft : list.scrollLeft
      if (room < 1) return
      event.preventDefault()
      if (carryDirection !== Math.sign(deltaY)) carry = 0
      carryDirection = Math.sign(deltaY)
      const target = Math.min(max, Math.max(0, list.scrollLeft + carry + wheelDeltaToPx(deltaMode, deltaY, list.clientWidth)))
      list.scrollLeft = target
      const missed = target - list.scrollLeft
      carry = Math.abs(missed) < 1 ? missed : 0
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
