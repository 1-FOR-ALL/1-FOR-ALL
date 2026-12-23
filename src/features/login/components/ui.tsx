import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

/** 登入相關頁面的全版背景，內容置中（不在側欄版面裡） */
export function AuthScreen({ children }: { children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center bg-paper-soft p-6 text-ink">{children}</main>
}

/** 登入卡片：一般寬 440，表單較多的頁面寬 520；inert 時（例如完成對話框開啟）背景表單無法操作或取得焦點 */
export function AuthCard({ wide = false, inert = false, children }: { wide?: boolean; inert?: boolean; children: ReactNode }) {
  return (
    <section
      inert={inert}
      className={`flex w-full flex-col gap-6 rounded-lg border border-line bg-paper p-8 ${wide ? 'max-w-[520px]' : 'max-w-[440px]'}`}
    >
      {children}
    </section>
  )
}

/** 品牌標題：logo／企業資訊入口（置中）；圖片載入失敗時仍有螢幕閱讀器讀得到的文字 */
export function Brand() {
  return (
    <header className="flex flex-col items-center gap-3 text-center">
      <h1>
        <img src="/assets/brand/logo-full-symbol-plus-15.svg" alt="" width={240} height={49} className="block h-auto w-60" />
        <span className="sr-only">1 FOR ALL</span>
      </h1>
      <p className="text-[13px] leading-5 text-ink-2">企業資訊入口</p>
    </header>
  )
}

/** 卡片標題（靠左） */
export function CardTitle({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="text-[28px] leading-9 font-black">{title}</h1>
      {subtitle && <p className="text-[13px] leading-5 text-ink-2">{subtitle}</p>}
    </header>
  )
}

export type NoticeTone = 'error' | 'info' | 'success'

const noticeStyles: Record<NoticeTone, string> = {
  error: 'bg-warning-soft text-warning-strong',
  info: 'bg-paper-soft text-ink',
  success: 'border border-line bg-paper text-ink',
}

const noticeIcons = { error: TriangleAlert, info: Info, success: CircleCheck }

/** 提示列：類型（粗體）＋訊息 */
export function Notice({ tone, title, message }: { tone: NoticeTone; title: string; message?: string }) {
  const Icon = noticeIcons[tone]
  return (
    <div
      data-notice={tone}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded p-4 ${noticeStyles[tone]}`}
    >
      <Icon className="mt-1 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-[15px] leading-6">
        <strong className="font-bold">{title}</strong>
        {message && <span className="ml-3">{message}</span>}
      </p>
    </div>
  )
}
