import { TriangleAlert } from 'lucide-react'

/** 欄位下方的錯誤訊息：alert-triangle 16 圖示＋紅字 400 13（Design System「輸入框」錯誤狀態） */
export function FieldError({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-1 text-[13px] leading-5 text-warning" role="alert">
      <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {children}
    </p>
  )
}
