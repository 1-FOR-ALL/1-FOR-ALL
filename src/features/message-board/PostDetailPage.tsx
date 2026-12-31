import { FileQuestion } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { FieldError } from '../../components/ui/FieldError'
import { useConfirm } from './confirmState'
import { boardPath, formatDateTime, scopeLabel } from './format'
import { LoadFailed, Loading, PostGoneNotice } from './LoadState'
import { useMessageBoard, usePostState } from './messageBoardContext'
import { MentionText } from './MentionText'
import { useHeldPost } from './useHeldPost'
import { useMentionField } from './useMentionField'
import { AuthorLine, Avatar, BackLink, PostStats } from './parts'
import { useListSearch } from './listSearchContext'
import { canArchiveAsManager, canDeleteOwn, canEdit, canSeePost } from './selectors'
import { validateReply } from './store'
import type { PostDetail as PostDetailData, ReplyView } from './types'

/** 找不到留言（不存在，或是其他部門的留言） */
export function PostNotFound() {
  const navigate = useNavigate()
  return (
    <section className="px-8 py-8">
      <EmptyState
        icon={FileQuestion}
        title="找不到這則留言"
        description="這則留言可能已被刪除，或不在你可以查看的留言板。"
        action={
          <Button variant="secondary" onClick={() => navigate('/message-board')}>
            返回留言板
          </Button>
        }
      />
    </section>
  )
}

function ReplyItem({
  post,
  reply,
  onDelete,
  onKeep,
}: {
  post: PostDetailData
  reply: ReplyView
  onDelete: () => void
  /** 這則回覆正在編輯、儲存或有沒存成功的修改（true）時，請詳情頁留住畫面與這則回覆 */
  onKeep: (reply: ReplyView, on: boolean) => void
}) {
  const { currentUser } = useCurrentUser()
  const { updateReply } = useMessageBoard()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(reply.body)
  /** 儲存沒有完成（超過字數、被拒絕或無法確認）：保留編輯框與輸入的文字，並顯示提示 */
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const mine = canEdit(currentUser, reply)
  // 儲存期間鎖定編輯框與提及選單：這時多打的字不會送出，成功後編輯框關閉就消失了
  const editField = useMentionField(text, setText, post.scope, undefined, saving)
  const unsaved = editing || saving || error !== null
  useEffect(() => {
    onKeep(reply, unsaved)
    // 元件移除時清掉標記，詳情頁才不會一直留住畫面
    return () => onKeep(reply, false)
  }, [onKeep, reply, unsaved])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim() || saving) return
    const tooLong = validateReply(text)
    if (tooLong) return setError(tooLong)
    setSaving(true)
    const result = await updateReply(post.id, reply.id, text)
    setSaving(false)
    setError(result.ok ? null : result.message)
    if (result.ok) setEditing(false)
  }
  const stopEditing = () => {
    setError(null)
    setEditing(false)
  }

  return (
    <li className="flex gap-3 border-b border-line py-4" aria-label={`回覆｜${reply.id}`}>
      <Avatar name={reply.author_name} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <AuthorLine name={reply.author_name} time={formatDateTime(reply.created_at)} hideAvatar />
          {mine && !editing && (
            <div className="flex shrink-0 gap-2 text-[13px] leading-5">
              <button
                type="button"
                className="text-ink-2 hover:text-ink"
                onClick={() => {
                  setText(reply.body)
                  setEditing(true)
                }}
              >
                編輯
              </button>
              <span className="text-line" aria-hidden="true">
                ｜
              </span>
              <button type="button" className="text-warning hover:text-warning-strong" onClick={onDelete}>
                刪除
              </button>
            </div>
          )}
        </div>
        {editing ? (
          <>
            <form className="flex items-start gap-2" onSubmit={save}>
              <div className="relative flex-1">
                <TextField aria-label="編輯回覆" {...editField.fieldProps} autoFocus />
                {editField.menu}
              </div>
              {/* 儲存期間不能取消：結果回來時才不會影響已經關掉或重新打開的編輯框 */}
              <Button variant="secondary" disabled={saving} onClick={stopEditing}>
                取消
              </Button>
              <Button type="submit" disabled={!text.trim() || saving}>
                儲存
              </Button>
            </form>
            {error && <FieldError>{error}</FieldError>}
          </>
        ) : (
          <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
            <MentionText text={reply.body} names={reply.mention_names} />
          </p>
        )}
      </div>
    </li>
  )
}

function PostDetail({ post, gone, onKeep }: { post: PostDetailData; gone: boolean; onKeep: (on: boolean) => void }) {
  const { currentUser } = useCurrentUser()
  const { addReply, deletePost, deleteReply, setStatus } = useMessageBoard()
  const { showToast } = useListSearch()
  const navigate = useNavigate()
  const [replyText, setReplyText] = useState('')
  const [confirmDeletePost, setConfirmDeletePost] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [deletingReply, setDeletingReply] = useState<ReplyView | null>(null)
  const { state: confirming, run: confirm, reset: resetConfirm } = useConfirm()
  const replies = post.replies.filter((reply) => !reply.deleted)
  const isAuthor = canEdit(currentUser, post)
  const canArchive = canArchiveAsManager(currentUser, post)
  const canDelete = canDeleteOwn(currentUser, post)
  const replyField = useMentionField(replyText, setReplyText, post.scope)
  /** 回覆沒有完成（超過字數、被拒絕或無法確認）：保留輸入的文字，並顯示提示 */
  const [replyError, setReplyError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  /** 正在編輯、儲存或有沒存成功修改的回覆 */
  const [unsavedEdits, setUnsavedEdits] = useState<readonly ReplyView[]>([])
  const keepEdit = useCallback(
    (reply: ReplyView, on: boolean) =>
      setUnsavedEdits((kept) =>
        kept.some((item) => item.id === reply.id) === on ? kept : on ? [...kept, reply] : kept.filter((item) => item.id !== reply.id),
      ),
    [],
  )
  // 編輯中的回覆被別人刪除時，重讀後清單裡已經沒有它：仍依原本的順序顯示，編輯框、打好的字和被拒絕的提示才不會消失；
  // 使用者取消編輯後才移除。回覆數只算還在的回覆
  const shownReplies = [...replies]
  for (const kept of unsavedEdits) {
    if (replies.some((reply) => reply.id === kept.id)) continue
    const after = shownReplies.findIndex((reply) => reply.created_at > kept.created_at)
    shownReplies.splice(after === -1 ? shownReplies.length : after, 0, kept)
  }
  // 回覆框有字、有編輯中的回覆、正在送出，或有沒送成功的回覆或確認對話框時留住畫面：
  // 留言這時被別人封存或刪除，提示、對話框和打好的字才不會跟著消失；
  // 自己刪除或封存成功時，也留到換頁為止，不會先閃出「找不到這則留言」
  const unsent =
    replyText.trim() !== '' || sending || replyError !== null || unsavedEdits.length > 0 || confirming.busy || confirming.error !== null
  useEffect(() => onKeep(unsent), [onKeep, unsent])

  const sendReply = async (event: FormEvent) => {
    event.preventDefault()
    if (!replyText.trim() || sending) return
    const tooLong = validateReply(replyText)
    if (tooLong) return setReplyError(tooLong)
    setSending(true)
    // 送出的是按下時的文字；等結果的期間使用者可能已經開始打下一則，成功時只在文字沒再改過才清空
    const submitted = replyText
    const result = await addReply(post.id, submitted)
    setSending(false)
    setReplyError(result.ok ? null : result.message)
    if (result.ok) setReplyText((current) => (current === submitted ? '' : current))
  }

  /** 交給對話框的 Esc：送出期間不能關閉 */
  const closeDialog = confirming.busy ? undefined : closeDialogs
  function closeDialogs() {
    resetConfirm()
    setConfirmDeletePost(false)
    setConfirmArchive(false)
    setDeletingReply(null)
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <div className="flex flex-col gap-2">
        <BackLink to={boardPath(post.scope)}>{scopeLabel(post.scope)}</BackLink>
        <div className="flex items-start justify-between gap-6">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="text-[28px] leading-9 font-black break-words text-ink">{post.title}</h1>
            <StatusTag type="範圍">{scopeLabel(post.scope)}</StatusTag>
          </div>
          {(isAuthor || canArchive) && (
            <div className="flex shrink-0 gap-2">
              {isAuthor && (
                <Button variant="secondary" onClick={() => navigate(`/message-board/${post.id}/edit`)}>
                  編輯留言
                </Button>
              )}
              {canArchive && (
                <Button variant="danger" onClick={() => setConfirmArchive(true)}>
                  封存留言
                </Button>
              )}
              {canDelete && (
                <Button variant="danger" onClick={() => setConfirmDeletePost(true)}>
                  刪除留言
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 自己刪除或封存、結果還沒回來時不顯示：成功後就會換頁 */}
      {gone && !confirming.busy && <PostGoneNotice />}

      <div className="flex items-center justify-between gap-4">
        <AuthorLine name={post.author_name} time={formatDateTime(post.created_at)} />
        <PostStats replies={replies.length} views={post.view_count} />
      </div>

      <div className="rounded-lg border border-line bg-white px-6 py-5">
        <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
          <MentionText text={post.body} names={post.mention_names} />
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-[16px] leading-6 font-bold text-ink">回覆（{replies.length}）</h2>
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
        {replyError && <FieldError>{replyError}</FieldError>}
        <ul className="flex flex-col">
          {shownReplies.map((reply) => (
            <ReplyItem key={reply.id} post={post} reply={reply} onDelete={() => setDeletingReply(reply)} onKeep={keepEdit} />
          ))}
        </ul>
      </div>

      {confirmDeletePost && (
        <Dialog
          title="確定刪除留言？"
          onClose={closeDialog}
          actions={
            <>
              <Button variant="secondary" disabled={confirming.busy} onClick={closeDialogs}>
                取消
              </Button>
              <Button
                variant="danger"
                disabled={confirming.busy}
                onClick={() =>
                  confirm(
                    () => deletePost(post.id),
                    () => navigate(boardPath(post.scope)),
                  )
                }
              >
                確定刪除
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">留言將移至已刪除區，如需復原請聯絡管理員。</p>
          {confirming.error && <FieldError>{confirming.error}</FieldError>}
        </Dialog>
      )}

      {confirmArchive && (
        <Dialog
          title="確定封存留言？"
          onClose={closeDialog}
          actions={
            <>
              <Button variant="secondary" disabled={confirming.busy} onClick={closeDialogs}>
                取消
              </Button>
              <Button
                variant="danger"
                disabled={confirming.busy}
                onClick={() =>
                  confirm(
                    () => setStatus(post.id, 'archived'),
                    () => {
                      navigate('/message-board/dept')
                      showToast(`已封存「${post.title}」`)
                    },
                  )
                }
              >
                確定封存
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">封存後部門同仁將看不到這則留言，只有管理員可以取消封存。</p>
          {confirming.error && <FieldError>{confirming.error}</FieldError>}
        </Dialog>
      )}

      {deletingReply && (
        <Dialog
          title="確定刪除回覆？"
          onClose={closeDialog}
          actions={
            <>
              <Button variant="secondary" disabled={confirming.busy} onClick={closeDialogs}>
                取消
              </Button>
              <Button
                variant="danger"
                disabled={confirming.busy}
                onClick={() => confirm(() => deleteReply(post.id, deletingReply.id), closeDialogs)}
              >
                確定刪除
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">回覆刪除後，如需復原請聯絡管理員。</p>
          {confirming.error && <FieldError>{confirming.error}</FieldError>}
        </Dialog>
      )}
    </section>
  )
}

/**
 * 留言詳情（畫板「留言區打開」「確定刪除留言」「確定刪除回覆」）。
 * 標已讀與點擊數由 MessageBoardLayout 處理（新開頁籤計一次點擊；使用者正在看這一頁時標已讀）。
 */
export function PostDetailPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { reloadPost } = useMessageBoard()
  const state = usePostState(id)
  // 不存在、已封存或刪除、或是自己看不到的留言板（管理員向後端讀得到封存的留言，這裡一樣當作找不到）
  const { post, keep, gone } = useHeldPost(id, state.status === 'ready' && canSeePost(currentUser, state.post) ? state.post : null)

  // 以留言 id 當 key：切換到另一則留言時重建元件，回覆草稿、編輯中的回覆與對話框不會帶到新留言
  if (post) return <PostDetail key={post.id} post={post} gone={gone} onKeep={keep} />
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
  return <PostNotFound />
}
