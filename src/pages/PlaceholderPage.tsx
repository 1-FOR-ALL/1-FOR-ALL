/** 尚未完成的功能頁共用的「建置中」頁面 */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="p-8">
      <h1 className="text-2xl font-bold text-ink">{title}</h1>
      <p className="mt-2 text-ink-2">建置中，敬請期待。</p>
    </section>
  )
}
