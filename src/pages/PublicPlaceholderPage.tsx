import { Link } from 'react-router'

/** 沒有模組註冊的不需登入頁面（/login 以外）：顯示建置中與前往登入頁的連結 */
export function PublicPlaceholderPage({ title }: { title: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-paper-soft p-8">
      <section className="flex w-full max-w-sm flex-col gap-2 rounded-lg border border-line bg-white p-8">
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        <p className="text-ink-2">建置中，敬請期待。</p>
        <Link to="/login" className="mt-2 font-bold text-ink underline">
          前往登入頁
        </Link>
      </section>
    </main>
  )
}
