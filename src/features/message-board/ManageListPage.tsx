import { Archive, ArchiveRestore, Pin, PinOff, RotateCcw, SearchX, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ContentTabs } from '../../components/ui/ContentTabs'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { Select, type SelectOption } from '../../components/ui/Select'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { departmentLabels, type Department } from '../../types'
import { SEARCH_MAX, clipSearch, formatDateTime, scopeLabel } from './format'
import { ListTruncatedNotice, LoadFailed, Loading } from './LoadState'
import { manageTabPath, useManage } from './manageContext'
import { MANAGE_BASE } from './tabs'
import { useManageList, useMessageBoard, type WriteResult } from './messageBoardContext'
import { ActionButton, Avatar, AuthorLine, PostStats } from './parts'
import { useConfirm } from './confirmState'
import { DeletePostDialog } from './ManageDialogs'
import { listManagedPosts, repliersText } from './selectors'
import type { PostStatus, PostSummary, ScopeFilter } from './types'

const PAGE_SIZE = 3

const statusTabs: { value: PostStatus; label: string }[] = [
  { value: 'normal', label: '一般' },
  { value: 'archived', label: '封存' },
  { value: 'deleted', label: '已刪除' },
]

const scopeOptions: SelectOption<ScopeFilter>[] = [
  { value: 'all', label: '全部範圍' },
  { value: 'company', label: '公司留言板' },
  ...(Object.entries(departmentLabels) as [Department, string][]).map(([value, label]) => ({ value, label })),
]

const emptyText: Record<PostStatus, string> = {
  normal: '目前沒有留言',
  archived: '目前沒有封存的留言',
  deleted: '已刪除區沒有留言',
}

/** 管理卡片：一般留言卡的內容＋範圍標籤＋依頁籤不同的操作；已刪除的卡片不能點開 */
function ManagePostCard({ post, onDelete }: { post: PostSummary; onDelete: (post: PostSummary) => void }) {
  const { setPinned, setStatus, restorePost } = useMessageBoard()
  const { showToast, showError } = useManage()
  const repliers = repliersText(post)
  const openable = post.status !== 'deleted'
  /** 送出後、結果回來前，這張卡片的按鈕不能再按 */
  const [busy, setBusy] = useState(false)

  /** 成功顯示「完成」提示列（文字可依結果決定），沒有完成顯示不會自動隱藏的「失敗」提示列 */
  const run = async <T,>(action: () => Promise<WriteResult<T>>, doneMessage: (value: T) => string) => {
    if (busy) return
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (result.ok) showToast(doneMessage(result.value))
    else showError(result.message)
  }
  const togglePin = () =>
    run(
      () => setPinned(post.id, !post.is_pinned),
      () => (post.is_pinned ? `已取消置頂「${post.title}」` : `已置頂「${post.title}」`),
    )
  const setArchived = (archived: boolean) =>
    run(
      () => setStatus(post.id, archived ? 'archived' : 'normal'),
      () => (archived ? `已封存「${post.title}」` : `已取消封存「${post.title}」`),
    )
  // 還原回到刪除前的狀態，提示依資料層回報的還原後狀態
  const restore = () =>
    run(
      () => restorePost(post.id),
      (status) => (status === 'archived' ? `已還原「${post.title}」至封存區` : `已還原「${post.title}」至一般留言`),
    )

  return (
    <article
      aria-label={post.title}
      className={`relative flex flex-col gap-2 rounded-lg border border-line bg-white p-6 text-ink ${openable ? 'hover:border-ink-3' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-[16px] leading-6 font-bold">
          {post.is_pinned && <Pin className="size-4 shrink-0" strokeWidth={1.5} aria-label="置頂" />}
          {openable ? (
            <Link
              to={`${MANAGE_BASE}/${encodeURIComponent(post.id)}`}
              className="truncate outline-offset-2 after:absolute after:inset-0 after:rounded-lg focus-visible:outline focus-visible:outline-ink"
            >
              {post.title}
            </Link>
          ) : (
            <span className="truncate">{post.title}</span>
          )}
          <StatusTag type="範圍">{scopeLabel(post.scope)}</StatusTag>
        </h2>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {post.status === 'normal' && (
            <>
              <ActionButton
                icon={post.is_pinned ? PinOff : Pin}
                label={post.is_pinned ? '取消置頂' : '置頂'}
                onClick={togglePin}
                disabled={busy}
              />
              <ActionButton icon={Archive} label="封存" onClick={() => setArchived(true)} disabled={busy} />
              <ActionButton icon={Trash2} label="刪除" onClick={() => onDelete(post)} />
            </>
          )}
          {post.status === 'archived' && (
            <>
              <ActionButton icon={ArchiveRestore} label="取消封存" onClick={() => setArchived(false)} disabled={busy} />
              <ActionButton icon={Trash2} label="刪除" onClick={() => onDelete(post)} />
            </>
          )}
          {post.status === 'deleted' && <ActionButton icon={RotateCcw} label="還原" onClick={restore} disabled={busy} />}
        </div>
      </div>
      <AuthorLine name={post.author_name} time={formatDateTime(post.created_at)} />
      <p className="line-clamp-2 text-[15px] leading-6 whitespace-pre-line">{post.body}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
          <span className="text-[13px] leading-5 text-ink-2">尚無回覆</span>
        )}
        <PostStats replies={post.reply_count} views={post.view_count} />
      </div>
    </article>
  )
}

/** 留言板管理列表（畫板 1、2-1、2-2a、2-2b、2-3、3-1、5、5-1） */
export function ManageListPage({ status }: { status: PostStatus }) {
  const { setStatus, reloadManage } = useMessageBoard()
  const { scope, setScope, query, setQuery, showToast } = useManage()
  // 範圍與搜尋字交給資料層（後端模式由後端篩選）；下面再篩一次，資料層回來的是哪一種都顯示一樣的結果
  const manageList = useManageList(status, scope, query)
  const navigate = useNavigate()
  const [draft, setDraft] = useState(query)
  const [page, setPage] = useState(1)
  const [deleting, setDeleting] = useState<PostSummary | null>(null)
  const confirm = useConfirm()

  const list = listManagedPosts(manageList.posts, { status, scope, query }, (post) => post.author_name)
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visible = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const closeDialog = () => {
    confirm.reset()
    setDeleting(null)
  }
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
      <h1 className="text-[28px] leading-9 font-black text-ink">留言板管理</h1>

      <ContentTabs label="留言狀態" tabs={statusTabs} value={status} onChange={(value) => navigate(manageTabPath(value))} />

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Select
          aria-label="範圍"
          value={scope}
          options={scopeOptions}
          onChange={(value) => {
            setScope(value)
            setPage(1)
          }}
        />
        <form className="ml-auto flex max-w-full min-w-0 items-center gap-3" role="search" onSubmit={onSubmit}>
          <TextField
            className="w-80 min-w-0 shrink"
            placeholder="搜尋留言標題、內容或發文者"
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

      {manageList.status === 'loading' ? (
        <Loading />
      ) : manageList.status === 'error' ? (
        <LoadFailed onRetry={() => reloadManage(status, scope, query)} />
      ) : list.length === 0 ? (
        query ? (
          <div className="wrap-anywhere">
            <EmptyState
              icon={SearchX}
              title={`查無符合「${query}」的留言`}
              description="請試試其他關鍵字，或切換狀態篩選。"
              action={
                <Button variant="secondary" onClick={() => applySearch('')}>
                  清除搜尋
                </Button>
              }
            />
          </div>
        ) : (
          <EmptyState title={emptyText[status]} />
        )
      ) : (
        <>
          {manageList.truncated && <ListTruncatedNotice hint="請用範圍篩選或搜尋" />}
          {query && (
            <p className="-mb-2 text-[13px] leading-5 wrap-anywhere text-ink-2">
              搜尋「{query}」共 <span className="font-mono font-medium">{list.length}</span> 筆結果
            </p>
          )}
          <div className="flex flex-col gap-6">
            {visible.map((post) => (
              <ManagePostCard key={post.id} post={post} onDelete={setDeleting} />
            ))}
          </div>
          {/* 內容區較窄時，筆數和分頁上下排列；分頁按鈕一列放不下時換列 */}
          <div className="@container">
            <div className="grid items-center justify-items-center gap-4 @md:grid-cols-[1fr_auto_1fr] @md:justify-items-stretch [&>nav]:flex-wrap [&>nav]:justify-center">
              <p className="text-[13px] leading-5 text-ink-2">
                共 <span className="font-mono font-medium">{list.length}</span> 則留言
              </p>
              <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />
            </div>
          </div>
        </>
      )}

      {deleting && (
        <DeletePostDialog
          state={confirm.state}
          onCancel={closeDialog}
          onConfirm={() =>
            // 沒有完成時提示留在對話框內，對話框不關閉
            confirm.run(
              () => setStatus(deleting.id, 'deleted'),
              () => {
                showToast(`已將「${deleting.title}」移至已刪除區`)
                closeDialog()
              },
            )
          }
        />
      )}
    </section>
  )
}
