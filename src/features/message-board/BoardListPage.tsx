import { Pin, SearchX } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusTag } from '../../components/ui/StatusTag'
import { Pagination } from '../../components/ui/Pagination'
import { TextField } from '../../components/ui/TextField'
import { departmentLabels } from '../../types'
import { SEARCH_MAX, clipSearch, formatDateTime, scopeLabel } from './format'
import { BoardTabs } from './BoardTabs'
import { useListSearch } from './listSearchContext'
import { ListTruncatedNotice, LoadFailed, Loading } from './LoadState'
import { useBoardList, useMessageBoard } from './messageBoardContext'
import { Avatar, AuthorLine, PostStats } from './parts'
import { ALL_DEPARTMENTS, listPosts, repliersText } from './selectors'
import type { BoardScope, PostSummary } from './types'

const PAGE_SIZE = 3

type Board = 'company' | 'dept'

/** showScope：所有部門頁籤在標題旁顯示部門標籤。未讀時標題旁顯示紅色「未讀」，有新提及時顯示「@ 提及你」 */
function PostCard({ post, showScope = false }: { post: PostSummary; showScope?: boolean }) {
  const repliers = repliersText(post)
  const unread = post.is_unread
  const mentioned = post.has_new_mention
  return (
    <Link
      to={`/message-board/${post.id}`}
      className="flex flex-col gap-2 rounded-lg border border-line bg-white p-6 text-ink outline-offset-2 hover:border-ink-3 focus-visible:outline focus-visible:outline-ink"
      aria-label={[post.title, unread && '未讀', mentioned && '有人提及你'].filter(Boolean).join('，')}
    >
      <div className="flex items-center gap-2">
        <h2 className="flex items-center gap-2 text-[16px] leading-6 font-bold">
          {post.is_pinned && <Pin className="size-4 shrink-0" strokeWidth={1.5} aria-label="置頂" />}
          {post.title}
          {showScope && <StatusTag type="範圍">{scopeLabel(post.scope)}</StatusTag>}
        </h2>
        {unread && <StatusTag type="退回錯誤">未讀</StatusTag>}
        {mentioned && <StatusTag type="需我處理">@ 提及你</StatusTag>}
      </div>
      <AuthorLine name={post.author_name} time={formatDateTime(post.created_at)} />
      <p className="line-clamp-2 text-[15px] leading-6 whitespace-pre-line">{post.body}</p>
      <div className="flex items-center justify-between gap-4">
        {repliers ? (
          <div className="flex items-center gap-2">
            <span className="flex -space-x-1">
              {post.latest_repliers.slice(0, 3).map((person) => (
                <Avatar key={person.id} name={person.name} />
              ))}
            </span>
            <span className="text-[13px] leading-5 text-ink-2">{repliers}</span>
          </div>
        ) : (
          <span />
        )}
        <PostStats replies={post.reply_count} views={post.view_count} />
      </div>
    </Link>
  )
}

/** 留言列表（畫板「留言板（公司留言板）」「留言板（部門留言板）」） */
export function BoardListPage({ board }: { board: Board }) {
  const { currentUser } = useCurrentUser()
  const { unread, reloadBoard } = useMessageBoard()
  const { query, setQuery } = useListSearch()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(query)
  const [page, setPage] = useState(1)

  const department = currentUser.department
  // 管理員沒有部門，第二個頁籤是「所有部門」
  const allDepartments = currentUser.role === 'admin'
  const scopes: BoardScope[] = board !== 'dept' ? ['company'] : allDepartments ? ALL_DEPARTMENTS : [department ?? 'company']
  // 範圍與搜尋字交給資料層（後端模式由後端篩選）；這裡再篩一次，資料層回來的是哪一種都顯示一樣的結果
  const boardList = useBoardList(scopes, query)
  if (board === 'dept' && !department && !allDepartments) return <Navigate to="/message-board" replace />

  const list = listPosts(boardList.posts, scopes, query)
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visible = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const tabs: { value: Board; label: string; dot: boolean }[] = [{ value: 'company', label: '公司留言板', dot: unread.company }]
  if (allDepartments) tabs.push({ value: 'dept', label: '所有部門', dot: unread.dept })
  else if (department) tabs.push({ value: 'dept', label: departmentLabels[department], dot: unread.dept })

  const applySearch = (text: string) => {
    const clipped = clipSearch(text)
    // 超過上限被截掉時，搜尋框也改成實際拿去搜尋的文字
    setDraft(clipped === text.trim() ? text : clipped)
    setQuery(clipped)
    setPage(1)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    applySearch(draft)
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <div className="flex items-start justify-between gap-6">
        <h1 className="text-[28px] leading-9 font-black text-ink">留言板</h1>
        <Button onClick={() => navigate(board === 'dept' ? '/message-board/new?board=dept' : '/message-board/new')}>＋ 新增留言</Button>
      </div>

      <BoardTabs
        label="留言板"
        tabs={tabs}
        value={board}
        onChange={(value) => navigate(value === 'dept' ? '/message-board/dept' : '/message-board')}
      />

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-[13px] leading-5 text-ink-2">
          未讀留言數：<span className="font-mono font-medium">{unread.total}</span>｜被提及留言：
          <span className="font-mono font-medium">{unread.mentioned}</span>
        </p>
        <form className="ml-auto flex max-w-full min-w-0 items-center gap-3" role="search" onSubmit={onSubmit}>
          <TextField
            className="w-80 min-w-0 shrink"
            placeholder="搜尋留言標題或內容"
            aria-label="搜尋留言"
            maxLength={SEARCH_MAX}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="secondary">
            搜尋
          </Button>
        </form>
      </div>

      {boardList.status === 'loading' ? (
        <Loading />
      ) : boardList.status === 'error' ? (
        <LoadFailed onRetry={() => reloadBoard(scopes, query)} />
      ) : list.length === 0 ? (
        query ? (
          <EmptyState
            icon={SearchX}
            title={`查無符合「${query}」的留言`}
            description="請試試其他關鍵字，或切換到另一個頁籤"
            action={
              <Button variant="secondary" onClick={() => applySearch('')}>
                清除搜尋
              </Button>
            }
          />
        ) : (
          <EmptyState title="這個留言板還沒有留言" />
        )
      ) : (
        <>
          {boardList.truncated && <ListTruncatedNotice hint="請用搜尋" merged={scopes.length > 1} />}
          <div className="flex flex-col gap-6">
            {visible.map((post) => (
              <PostCard key={post.id} post={post} showScope={board === 'dept' && allDepartments} />
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <p className="text-[13px] leading-5 text-ink-2">
              共 <span className="font-mono font-medium">{list.length}</span> 則留言
            </p>
            <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />
          </div>
        </>
      )}
    </section>
  )
}
