import { Archive, FileQuestion, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { FieldError } from '../../components/ui/FieldError'
import { formatDateTime, scopeLabel } from './format'
import { LoadFailed, Loading } from './LoadState'
import { CONFIRM_IDLE, type ConfirmState } from './confirmState'
import { DeletePostDialog, DeleteReplyDialog } from './ManageDialogs'
import { manageTabPath, useManage } from './manageContext'
import { MANAGE_BASE } from './tabs'
import { useMessageBoard, usePostState, type WriteResult } from './messageBoardContext'
import { MentionText } from './MentionText'
import { useHeldPost } from './useHeldPost'
import { useMentionField } from './useMentionField'
import { ActionButton, AuthorLine, Avatar, BackLink, PostStats } from './parts'
import { validateReply } from './store'
import type { PostDetail, ReplyView } from './types'

/** 管理員看到的回覆：未刪除的可刪除；已刪除的依刪除者顯示「此回覆已由作者刪除／管理員刪除」並可還原 */
function ManageReplyItem({
  reply,
  busy,
  onDelete,
  onRestore,
}: {
  reply: ReplyView
  busy: boolean
  onDelete: () => void
  onRestore: () => void
}) {
  return (
    <li className="flex gap-3 border-b border-line py-4" aria-label={`回覆｜${reply.author_name}`}>
      <Avatar name={reply.author_name} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <AuthorLine name={reply.author_name} time={formatDateTime(reply.created_at)} hideAvatar />
          {reply.deleted ? (
            <ActionButton icon={RotateCcw} label="還原" onClick={onRestore} disabled={busy} />
          ) : (
            <ActionButton icon={Trash2} label="刪除" onClick={onDelete} />
          )}
        </div>
        {reply.deleted ? (
          <p className="text-[15px] leading-6 text-ink-3">
            {reply.deleted_by === 'author' ? '此回覆已由作者刪除' : '此回覆已由管理員刪除'}
          </p>
        ) : (
          <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
            <MentionText text={reply.body} names={reply.mention_names} />
          </p>
        )}
      </div>
    </li>
  )
}

function ManagePostDetail({ post, onKeep }: { post: PostDetail; onKeep: (on: boolean) => void }) {
  const { currentUser } = useCurrentUser()
  const { addReply, setPinned, setStatus, setReplyDeleted } = useMessageBoard()
  const { showToast, showError } = useManage()
  const navigate = useNavigate()
  const [replyText, setReplyText] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deletingReply, setDeletingReply] = useState<ReplyView | null>(null)
  const [confirming, setConfirming] = useState<ConfirmState>(CONFIRM_IDLE)
  /** 頁面上的按鈕（置頂、封存、還原回覆）送出後、結果回來前不能再按 */
  const [busy, setBusy] = useState(false)
  const archived = post.status === 'archived'
  const tabPath = manageTabPath(post.status)
  const visibleCount = post.replies.filter((reply) => !reply.deleted).length
  const replyField = useMentionField(replyText, setReplyText, post.scope)
  /** 回覆沒有完成（超過字數、被拒絕或無法確認）：保留輸入的文字，並顯示提示 */
  const [replyError, setReplyError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // 正在送出、或有沒送成功的回覆時留住畫面與回覆框：留言這時被別人封存或刪除，提示和打好的字才不會跟著消失
  const unsent = sending || replyError !== null
  // 確認對話框正在送出或有沒完成的提示時也留住畫面（對話框和提示留著；自己刪除成功時留到換頁為止）
  const held = unsent || confirming.busy || confirming.error !== null
  useEffect(() => onKeep(held), [onKeep, held])

  const sendReply = async (event: FormEvent) => {
    event.preventDefault()
    if (!replyText.trim() || sending) return
    const tooLong = validateReply(replyText)
    if (tooLong) return setReplyError(tooLong)
    setSending(true)
    const result = await addReply(post.id, replyText)
    setSending(false)
    setReplyError(result.ok ? null : result.message)
    if (result.ok) setReplyText('')
  }

  /** 頁面上的按鈕：成功顯示「完成」提示列，沒有完成顯示不會自動隱藏的「失敗」提示列 */
  const run = async (action: () => Promise<WriteResult>, doneMessage: string) => {
    if (busy) return
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (result.ok) showToast(doneMessage)
    else showError(result.message)
  }
  /** 確認對話框：成功時執行 onDone；沒有完成時把提示留在對話框內 */
  const confirm = async (action: () => Promise<WriteResult>, onDone: () => void) => {
    if (confirming.busy) return
    setConfirming({ busy: true, error: null })
    const result = await action()
    // 成功時不先解除 busy：onDone 換頁或關閉對話框之前，畫面要一直留著
    if (result.ok) return onDone()
    setConfirming({ busy: false, error: result.message })
  }
  const closeDialogs = () => {
    setConfirming(CONFIRM_IDLE)
    setConfirmDelete(false)
    setDeletingReply(null)
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <div className="flex flex-col gap-2">
        <BackLink to={tabPath}>留言板管理</BackLink>
        <div className="flex items-start justify-between gap-6">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="text-[28px] leading-9 font-black break-words text-ink">{post.title}</h1>
            <StatusTag type="範圍">{scopeLabel(post.scope)}</StatusTag>
            <StatusTag type="範圍">{archived ? '封存' : '一般'}</StatusTag>
          </div>
          <div className="flex shrink-0 gap-2">
            {/* 只有一般狀態的留言可以置頂或取消置頂（後端不允許對封存的留言置頂） */}
            {!archived && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  run(() => setPinned(post.id, !post.is_pinned), post.is_pinned ? `已取消置頂「${post.title}」` : `已置頂「${post.title}」`)
                }
              >
                {post.is_pinned ? '取消置頂' : '置頂'}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                run(
                  () => setStatus(post.id, archived ? 'normal' : 'archived'),
                  archived ? `已取消封存「${post.title}」` : `已封存「${post.title}」`,
                )
              }
            >
              {archived ? '取消封存' : '封存'}
            </Button>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              刪除留言
            </Button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <AuthorLine name={post.author_name} time={formatDateTime(post.created_at)} />
        <PostStats replies={visibleCount} views={post.view_count} />
      </div>

      <div className="rounded-lg border border-line bg-white px-6 py-5">
        <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
          <MentionText text={post.body} names={post.mention_names} />
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-[16px] leading-6 font-bold text-ink">回覆（{visibleCount}）</h2>
        {archived && !unsent ? (
          // 封存的留言一般使用者看不到，回覆裡的提及也不會通知，所以不開放回覆
          <p className="rounded border border-line bg-paper-soft px-4 py-3 text-[13px] leading-5 text-ink-2">
            封存中的留言無法回覆，取消封存後才能回覆。
          </p>
        ) : (
          <form className="flex items-center gap-3" onSubmit={sendReply}>
            <Avatar name={currentUser.name} size="md" />
            <div className="relative flex-1">
              <TextField aria-label="回覆內容" placeholder="輸入回覆，可用 @ 提及同事" {...replyField.fieldProps} />
              {replyField.menu}
            </div>
            <Button type="submit" disabled={!replyText.trim() || sending}>
              送出
            </Button>
          </form>
        )}
        {replyError && <FieldError>{replyError}</FieldError>}
        <ul className="flex flex-col">
          {post.replies.map((reply) => (
            <ManageReplyItem
              key={reply.id}
              reply={reply}
              busy={busy}
              onDelete={() => setDeletingReply(reply)}
              onRestore={() => run(() => setReplyDeleted(post.id, reply.id, false), `已還原${reply.author_name}的回覆`)}
            />
          ))}
        </ul>
      </div>

      {confirmDelete && (
        <DeletePostDialog
          state={confirming}
          onCancel={closeDialogs}
          onConfirm={() =>
            confirm(
              () => setStatus(post.id, 'deleted'),
              () => {
                navigate(tabPath)
                showToast(`已將「${post.title}」移至已刪除區`)
              },
            )
          }
        />
      )}

      {deletingReply && (
        <DeleteReplyDialog
          state={confirming}
          onCancel={closeDialogs}
          onConfirm={() =>
            confirm(
              () => setReplyDeleted(post.id, deletingReply.id, true),
              () => {
                showToast(`已刪除${deletingReply.author_name}的回覆`)
                closeDialogs()
              },
            )
          }
        />
      )}
    </section>
  )
}

/**
 * 管理員留言詳情（畫板 4、4-1、4-2a、4-3a、4-3b），包含已刪除的回覆。
 * 標已讀與點擊數由 ManageLayout 處理（新開頁籤計一次點擊；管理員正在看這一頁時標已讀）。
 */
export function ManagePostDetailPage() {
  const { id = '' } = useParams()
  const { reloadPost } = useMessageBoard()
  const state = usePostState(id, true)
  const navigate = useNavigate()
  const { post, keep } = useHeldPost(id, state.status === 'ready' && state.post.status !== 'deleted' ? state.post : null)

  // 以留言 id 當 key：切換到另一則留言的管理頁籤時重建元件，回覆草稿與對話框不會帶過去
  if (post) return <ManagePostDetail key={post.id} post={post} onKeep={keep} />
  if (state.status === 'loading') {
    return (
      <section className="px-8 py-8">
        <Loading />
      </section>
    )
  }
  if (state.status === 'error') {
    return (
      <section className="px-8 py-8">
        <LoadFailed onRetry={() => reloadPost(id)} />
      </section>
    )
  }
  const deleted = state.status === 'ready'
  return (
    <section className="px-8 py-8">
      <EmptyState
        icon={deleted ? Archive : FileQuestion}
        title={deleted ? '這則留言在已刪除區' : '找不到這則留言'}
        description={deleted ? '請到已刪除區還原後再查看。' : undefined}
        action={
          <Button variant="secondary" onClick={() => navigate(deleted ? manageTabPath('deleted') : MANAGE_BASE)}>
            {deleted ? '前往已刪除區' : '返回留言板管理'}
          </Button>
        }
      />
    </section>
  )
}
