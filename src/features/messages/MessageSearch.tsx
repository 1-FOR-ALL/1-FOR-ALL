import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'
import { contactName, messagePreview, type Message } from './messagesData'
import type { SearchPage } from './messagesContext'

/** 後端規定的關鍵字長度上限 */
export const SEARCH_QUERY_LIMIT = 100
/** 停止輸入這麼久才送出搜尋 */
const SEARCH_DELAY_MS = 300
const SEARCH_FAILED = '無法搜尋訊息，請稍後再試。'

/** id 是後端的 bigint 字串：位數多的比較新，位數相同時照字串比 */
const newestFirst = (a: Message, b: Message) => b.id.length - a.id.length || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)

/**
 * 後端模式的搜尋：搜尋整個聊天室，不只已經讀進畫面的訊息。
 * 停止輸入後才送出；較早送出的搜尋比較晚回來時不顯示它的結果。
 */
export function RemoteMessageSearch({
  search,
  onSelect,
}: {
  search: (query: string, before?: string) => Promise<SearchPage | null>
  onSelect: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  // 某個關鍵字的搜尋結果；關鍵字改了之後，舊的結果不再顯示
  const [outcome, setOutcome] = useState<{ term: string; results: Message[]; hasMore: boolean; failed: boolean }>()
  const [more, setMore] = useState<{ term: string; state: 'loading' | 'failed' }>()
  // 每送出一次搜尋就加一：回來的結果不是最新這一次的就丟掉
  const latest = useRef(0)
  const term = query.trim()
  const current = outcome?.term === term ? outcome : undefined
  const results = current?.results ?? []
  const status = !term ? 'idle' : !current ? 'searching' : current.failed ? 'failed' : 'ready'
  const moreState = more?.term === term ? more.state : 'idle'

  useEffect(() => {
    const request = ++latest.current
    if (!term) return
    const timer = window.setTimeout(async () => {
      const page = await search(term)
      if (request !== latest.current) return
      setOutcome({ term, results: page ? [...page.messages].sort(newestFirst) : [], hasMore: page?.hasMore ?? false, failed: !page })
    }, SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
    // search 每次重新繪製都是新的函式，只在關鍵字改變時重新搜尋
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term])

  useEffect(
    () => () => {
      latest.current++
    },
    [],
  )

  async function loadMore() {
    const oldest = results.at(-1)
    if (!oldest || moreState === 'loading') return
    const request = latest.current
    setMore({ term, state: 'loading' })
    const page = await search(term, oldest.id)
    if (request !== latest.current) {
      // 這期間關鍵字改過：結果不用了，但要放掉「載入中」，改回同一個關鍵字時才能再按
      setMore((current) => (current?.term === term ? undefined : current))
      return
    }
    if (!page) return setMore({ term, state: 'failed' })
    setOutcome((previous) => {
      if (previous?.term !== term) return previous
      const known = new Set(previous.results.map(({ id }) => id))
      const added = page.messages.filter(({ id }) => !known.has(id)).sort(newestFirst)
      return { ...previous, results: [...previous.results, ...added], hasMore: page.hasMore }
    })
    setMore(undefined)
  }

  return (
    <>
      <TextField
        autoFocus
        type="search"
        label="搜尋關鍵字"
        maxLength={SEARCH_QUERY_LIMIT}
        value={query}
        onChange={(event) => setQuery(event.target.value.slice(0, SEARCH_QUERY_LIMIT))}
      />
      {status === 'searching' && (
        <p role="status" className="text-sm text-ink-2">
          正在搜尋…
        </p>
      )}
      {(status === 'failed' || moreState === 'failed') && <FieldError>{SEARCH_FAILED}</FieldError>}
      <ul className="max-h-64 divide-y divide-line overflow-auto">
        {results.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className="block w-full rounded p-3 text-left text-sm wrap-anywhere hover:bg-teal-50 focus-visible:outline focus-visible:outline-ink"
              onClick={() => onSelect(entry.id)}
            >
              <span className="block font-bold">{entry.authorName ?? contactName(entry.authorId)}</span>
              {messagePreview(entry)}
            </button>
          </li>
        ))}
        {status === 'ready' && !results.length && <li className="py-2 text-sm text-ink-2">找不到符合的訊息</li>}
      </ul>
      {current?.hasMore && status === 'ready' && (
        <Button variant="secondary" className="w-fit" disabled={moreState === 'loading'} onClick={() => void loadMore()}>
          載入更多結果
        </Button>
      )}
    </>
  )
}
