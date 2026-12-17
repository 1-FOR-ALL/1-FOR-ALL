import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 瀏覽器預設可用 Tab 移過去的元素；iframe 等內嵌內容也要算進去，Tab 循環的頭尾才會和瀏覽器的順序一致 */
const FOCUSABLE = [
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'button',
  'a[href]',
  'area[href]',
  'iframe',
  'object',
  'embed',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[tabindex]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
].join(', ')

/** 明確設了負數 tabindex 的元素可以用程式聚焦，但不在 Tab 順序裡 */
const outOfTabOrder = (element: HTMLElement) => Number(element.getAttribute('tabindex') ?? 0) < 0

/** 看得到、可以用鍵盤移過去的元素：略過停用、hidden、display: none、visibility: hidden 與 inert 的元素 */
function isTabbable(element: HTMLElement): boolean {
  if (element.matches(':disabled') || element.closest('[hidden], [inert]')) return false
  return typeof element.checkVisibility !== 'function' || element.checkVisibility({ visibilityProperty: true })
}

/** 對話框內依 Tab 順序可以操作的元素；同名的單選鈕只算一個（已選的，沒選時取第一個） */
function tabbablesIn(dialog: HTMLElement): HTMLElement[] {
  const all = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !outOfTabOrder(element) && isTabbable(element))
  return all.filter((element) => {
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || !element.name) return true
    const group = all.filter(
      (other): other is HTMLInputElement => other instanceof HTMLInputElement && other.type === 'radio' && other.name === element.name,
    )
    return element === (group.find((radio) => radio.checked) ?? group[0])
  })
}

/** iframe 等內嵌內容：焦點在裡面時按鍵送進內嵌的文件，對話框收不到 Esc 和 Tab */
const isEmbedded = (element: HTMLElement) => element.matches('iframe, object, embed')

/**
 * 聚焦 target；沒有 target，或焦點沒有落在對話框裡仍可操作的元素上時，改聚焦對話框本身。
 * 剛被隱藏或設為 inert 的元素，瀏覽器可能還沒把焦點移走，所以不能只看焦點是否還在對話框裡
 */
function focusOrDialog(dialog: HTMLElement, target: HTMLElement | undefined) {
  target?.focus()
  const active = document.activeElement
  if (active === dialog) return
  if (!(active instanceof HTMLElement) || !dialog.contains(active) || !isTabbable(active)) dialog.focus()
}

/**
 * 焦點移到對話框內第一個可操作的元素：先找內容與按鈕列（內嵌內容排在後面，開啟後才能直接按 Esc），
 * 再來是標題旁的 ✕，都沒有則移到對話框本身
 */
function focusFirst(dialog: HTMLElement) {
  const tabbables = tabbablesIn(dialog)
  const inContent = tabbables.filter((element) => !element.hasAttribute('data-dialog-close'))
  focusOrDialog(dialog, inContent.find((element) => !isEmbedded(element)) ?? inContent[0] ?? tabbables[0])
}

/** 焦點移到對話框內 Tab 順序的第一個或最後一個元素（內嵌內容也算），沒有則移到對話框本身 */
function focusEdge(dialog: HTMLElement, edge: 'first' | 'last') {
  const tabbables = tabbablesIn(dialog)
  focusOrDialog(dialog, edge === 'first' ? tabbables[0] : tabbables.at(-1))
}

/** 焦點移到 from 之後的下一個可操作元素；後面沒有時從頭找（見 focusFirst） */
function focusNext(dialog: HTMLElement, from: HTMLElement) {
  const next = tabbablesIn(dialog).find((element) => from.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
  if (next) next.focus()
  if (!next || document.activeElement !== next) focusFirst(dialog)
}

const focusLost = () => !document.activeElement || document.activeElement === document.body

/** 開啟中的一個對話框；opener 是關閉後要還原焦點的元素 */
interface OpenDialog {
  overlay: HTMLElement
  dialog: HTMLElement
  opener: HTMLElement | null
}

/** 開啟中的對話框，依開啟順序排列；只有最後一個可以操作 */
const openDialogs: OpenDialog[] = []
/** 由對話框設為 inert 的元素（原本就是 inert 的不在這裡，關閉後也不會被解除） */
const inertedByDialogs = new Set<HTMLElement>()
/** 對話框開啟期間監看 body：之後才加進來的元素也要設為 inert */
let bodyObserver: MutationObserver | null = null

const isTopDialog = (dialog: HTMLElement | null) => dialog !== null && openDialogs.at(-1)?.dialog === dialog

/** 讓 body 底下最上層對話框以外的元素都是 inert；沒有開啟中的對話框時全部恢復。只改需要改的元素 */
function syncInert() {
  const top = openDialogs.at(-1)?.overlay
  const shouldInert = new Set<HTMLElement>()
  if (top) {
    for (const child of document.body.children) {
      if (child instanceof HTMLElement && child !== top && (inertedByDialogs.has(child) || !child.inert)) shouldInert.add(child)
    }
  }
  for (const element of inertedByDialogs) {
    if (!shouldInert.has(element)) {
      element.inert = false
      inertedByDialogs.delete(element)
    }
  }
  for (const element of shouldInert) {
    if (!inertedByDialogs.has(element)) {
      element.inert = true
      inertedByDialogs.add(element)
    }
  }
  if (top && !bodyObserver) {
    bodyObserver = new MutationObserver(syncInert)
    bodyObserver.observe(document.body, { childList: true })
  } else if (!top && bodyObserver) {
    bodyObserver.disconnect()
    bodyObserver = null
  }
}

/**
 * 對話框開啟期間的焦點：
 * - 開啟時焦點移進對話框（內容裡已有 autoFocus 的元素就保留它，否則見 focusFirst）
 * - Tab 只在對話框內循環：最後一個元素按 Tab 回到第一個，第一個按 Shift+Tab 到最後一個
 * - 內容切換（例如同一個對話框換成另一個畫面）讓有焦點的元素消失時，焦點移到新內容的第一個可操作元素
 * - body 底下最上層對話框以外的元素設為 inert（包括開啟後才加進來的），背景不能點選或用 Tab 移過去；
 *   多個對話框疊開時，下層的也是 inert
 * - 關閉後恢復背景，焦點回到開啟前的元素；那個元素已不在畫面上時，改到仍開著的最上層對話框
 */
function useDialogFocus(dialogRef: React.RefObject<HTMLDivElement | null>) {
  // 在 render 時記下開啟前的焦點：子元素的 autoFocus 在 effect 執行前就會把焦點移進對話框
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const overlay = [...document.body.children].find(
      (child): child is HTMLElement => child instanceof HTMLElement && child.contains(dialog),
    )
    const entry: OpenDialog | null = overlay ? { overlay, dialog, opener } : null
    if (entry) {
      openDialogs.push(entry)
      syncInert()
    }

    if (!dialog.contains(document.activeElement)) focusFirst(dialog)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return
      const tabbables = tabbablesIn(dialog)
      const active = document.activeElement
      if (tabbables.length === 0) {
        event.preventDefault()
        dialog.focus()
      } else if (event.shiftKey && (active === tabbables[0] || active === dialog)) {
        event.preventDefault()
        tabbables.at(-1)!.focus()
      } else if (!event.shiftKey && (active === tabbables.at(-1) || active === dialog)) {
        event.preventDefault()
        tabbables[0].focus()
      }
    }
    dialog.addEventListener('keydown', onKeyDown)

    // 只有最上層的對話框會把焦點拉回來，避免和上層對話框搶焦點
    // 有焦點的元素被隱藏或停用時，瀏覽器可能在這個回呼之後才把焦點移到 body，所以直接檢查它還能不能取得焦點
    const contentObserver = new MutationObserver(() => {
      if (!isTopDialog(dialog)) return
      const active = document.activeElement
      if (focusLost()) focusFirst(dialog)
      else if (active instanceof HTMLElement && active !== dialog && dialog.contains(active) && !isTabbable(active))
        focusNext(dialog, active)
    })
    contentObserver.observe(dialog, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'inert', 'style', 'class'],
    })

    return () => {
      dialog.removeEventListener('keydown', onKeyDown)
      contentObserver.disconnect()
      const index = entry ? openDialogs.indexOf(entry) : -1
      if (entry && index !== -1) {
        openDialogs.splice(index, 1)
        // 先關下層：從這個對話框裡開啟的上層對話框，改把焦點還給這個對話框的開啟者
        for (const above of openDialogs.slice(index)) {
          if (above.opener && dialog.contains(above.opener)) above.opener = entry.opener
        }
        syncInert()
      }
      // StrictMode 開發模式會立刻重跑 effect，這時對話框還在畫面上，不要把焦點移走；
      // 焦點已在別處（例如上層還開著的對話框）時也不搶回來
      if (dialog.isConnected || !focusLost()) return
      const target = entry?.opener ?? opener
      if (target?.isConnected && !target.closest('[inert]')) target.focus()
      const top = openDialogs.at(-1)
      if (focusLost() && top) focusFirst(top.dialog)
    }
  }, [dialogRef, opener])
}

/**
 * Design System「對話框」：預設寬 480、白底、圓角 8、內距 24、區塊間距 16；
 * 標題 700 20 加 2px ink 粗底線；按鈕列靠右、間距 8。遮罩 ink 不透明度 0.4。
 */
export function Dialog({
  title,
  children,
  actions,
  onClose,
  width = 480,
  showClose = false,
}: {
  title: string
  children?: ReactNode
  actions: ReactNode
  /** 按 Esc 時呼叫；不傳則 Esc 無作用 */
  onClose?: () => void
  width?: number
  /** 標題右側顯示 ✕（按下呼叫 onClose） */
  showClose?: boolean
}) {
  const dialogRef = useRef<HTMLDivElement>(null)

  // Esc 只交給最上層的對話框：最上層沒有 onClose 時也不關下層；內部元件已處理（preventDefault）的 Esc 不再處理
  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopDialog(dialogRef.current)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useDialogFocus(dialogRef)

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6">
      {/* 邊界：焦點由瀏覽器原生移出對話框（例如從 iframe 裡按 Tab）時接住，送回對話框的另一端 */}
      <span
        tabIndex={0}
        data-dialog-focus-guard
        className="sr-only"
        onFocus={() => dialogRef.current && focusEdge(dialogRef.current, 'last')}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full flex-col gap-4 overflow-y-auto rounded-lg bg-white p-6 text-ink outline-none"
        style={{ width }}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-[20px] leading-7 font-bold">{title}</h2>
            {showClose && onClose && (
              <button type="button" onClick={onClose} aria-label="關閉" data-dialog-close className="rounded p-1 hover:bg-black/5">
                <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="h-0.5 bg-ink" />
        </div>
        {children}
        <div className="flex justify-end gap-2">{actions}</div>
      </div>
      <span
        tabIndex={0}
        data-dialog-focus-guard
        className="sr-only"
        onFocus={() => dialogRef.current && focusEdge(dialogRef.current, 'first')}
      />
    </div>,
    document.body,
  )
}
