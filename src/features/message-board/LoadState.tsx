import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

/** 資料讀到之前顯示在列表或詳情的位置 */
export function Loading() {
  return (
    <p role="status" className="py-12 text-center text-[15px] leading-6 text-ink-2">
      載入中…
    </p>
  )
}

/** 從未讀到而讀取失敗時顯示；按「重新載入」再讀一次 */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      title="留言載入失敗"
      description="請確認網路連線後再試一次。"
      action={
        <Button variant="secondary" onClick={onRetry}>
          重新載入
        </Button>
      }
    />
  )
}

/**
 * 列表讀到的則數到了後端一次回傳的上限：說明畫面上不是全部，以及怎麼找到較舊的留言。
 * merged：畫面是幾個留言板各讀一次再合併的（管理員的「所有部門」），上限是每個留言板各自算，畫面上可以超過 200 則，所以不說「這裡只顯示 200 則」
 */
export function ListTruncatedNotice({ hint, merged = false }: { hint: string; merged?: boolean }) {
  return (
    <p role="status" className="-mb-2 text-[13px] leading-5 text-ink-2">
      留言較多，{merged ? '部分部門留言板' : '這裡'}只顯示最近 200 則；要找較舊的留言，{hint}。
    </p>
  )
}

/** 畫面上是留住的舊內容、留言其實已經不能使用時的提示（見 useHeldPost） */
export function PostGoneNotice() {
  return (
    <p role="status" className="rounded border border-warning bg-white px-4 py-3 text-[13px] leading-5 text-warning-strong">
      這則留言已經無法使用（可能已被封存或刪除），沒辦法再送出。你輸入的內容還留在這裡，可以先複製起來。
    </p>
  )
}
