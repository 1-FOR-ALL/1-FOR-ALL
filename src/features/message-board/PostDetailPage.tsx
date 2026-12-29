import { FileQuestion } from 'lucide-react'
import { useEffect, useState, type FormEvent, useSyncExternalStore } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { FieldError } from '../../components/ui/FieldError'
import { NOT_SAVED, boardPath, formatDateTime, scopeLabel } from './format'
import { useLegacyMessageBoard } from './messageBoardContext'
import { MentionText } from './MentionText'
import { useMentionField } from './useMentionField'
import { AuthorLine, Avatar, BackLink, PostStats } from './parts'
import { useListSearch } from './listSearchContext'
import { canArchiveAsManager, canDeleteOwn, canEdit, canSeePost, visibleReplies } from './selectors'
import { validateReply } from './store'
import type { Post, Reply } from './types'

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

function ReplyItem({ post, reply, onDelete }: { post: Post; reply: Reply; onDelete: () => void }) {
  const { currentUser } = useCurrentUser()
  const { updateReply } = useLegacyMessageBoard()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(reply.body)
  /** 儲存被擋下（超過字數，或寫入前重查權限沒通過）：保留編輯框與輸入的文字，並顯示提示 */
  const [notSaved, setNotSaved] = useState<string | null>(null)
  const mine = canEdit(currentUser, reply)
  const editField = useMentionField(text, setText, post.scope)

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    const tooLong = validateReply(text)
    if (tooLong) return setNotSaved(tooLong)
    const saved = updateReply(post.id, reply.id, text)
    setNotSaved(saved ? null : NOT_SAVED)
    if (saved) setEditing(false)
  }
  const stopEditing = () => {
    setNotSaved(null)
    setEditing(false)
  }

  return (
    <li className="flex gap-3 border-b border-line py-4" aria-label={`回覆｜${reply.id}`}>
      <Avatar userId={reply.author_id} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <AuthorLine userId={reply.author_id} time={formatDateTime(reply.created_at)} hideAvatar />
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
              <Button variant="secondary" onClick={stopEditing}>
                取消
              </Button>
              <Button type="submit" disabled={!text.trim()}>
                儲存
              </Button>
            </form>
            {notSaved && <FieldError>{notSaved}</FieldError>}
          </>
        ) : (
          <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
            <MentionText text={reply.body} />
          </p>
        )}
      </div>
    </li>
  )
}

function PostDetail({ post }: { post: Post }) {
  const { currentUser } = useCurrentUser()
  const { addReply, deletePost, deleteReply, setStatus } = useLegacyMessageBoard()
  const { showToast } = useListSearch()
  const navigate = useNavigate()
  const [replyText, setReplyText] = useState('')
  const [confirmDeletePost, setConfirmDeletePost] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [deletingReply, setDeletingReply] = useState<Reply | null>(null)
  const replies = visibleReplies(post)
  const isAuthor = canEdit(currentUser, post)
  const canArchive = canArchiveAsManager(currentUser, post)
  const canDelete = canDeleteOwn(currentUser, post)
  const replyField = useMentionField(replyText, setReplyText, post.scope)
  /** 回覆被擋下（超過字數，或寫入前重查權限沒通過）：保留輸入的文字，並顯示提示 */
  const [replyNotSaved, setReplyNotSaved] = useState<string | null>(null)

  const sendReply = (event: FormEvent) => {
    event.preventDefault()
    if (!replyText.trim()) return
    const tooLong = validateReply(replyText)
    if (tooLong) return setReplyNotSaved(tooLong)
    const saved = addReply(post.id, replyText)
    setReplyNotSaved(saved ? null : NOT_SAVED)
    if (saved) setReplyText('')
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

      <div className="flex items-center justify-between gap-4">
        <AuthorLine userId={post.author_id} time={formatDateTime(post.created_at)} />
        <PostStats replies={replies.length} views={post.view_count} />
      </div>

      <div className="rounded-lg border border-line bg-white px-6 py-5">
        <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
          <MentionText text={post.body} />
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-[16px] leading-6 font-bold text-ink">回覆（{replies.length}）</h2>
        <form className="flex items-center gap-3" onSubmit={sendReply}>
          <Avatar userId={currentUser.id} size="md" />
          <div className="relative flex-1">
            <TextField aria-label="回覆內容" placeholder="輸入回覆，可用 @ 提及同事" {...replyField.fieldProps} />
            {replyField.menu}
          </div>
          <Button type="submit" disabled={!replyText.trim()}>
            送出
          </Button>
        </form>
        {replyNotSaved && <FieldError>{replyNotSaved}</FieldError>}
        <ul className="flex flex-col">
          {replies.map((reply) => (
            <ReplyItem key={reply.id} post={post} reply={reply} onDelete={() => setDeletingReply(reply)} />
          ))}
        </ul>
      </div>

      {confirmDeletePost && (
        <Dialog
          title="確定刪除留言？"
          onClose={() => setConfirmDeletePost(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmDeletePost(false)}>
                取消
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  // 寫入前會重查權限；沒有刪除（例如開著視窗時切換了身分）就只關閉視窗
                  if (deletePost(post.id)) navigate(boardPath(post.scope))
                  else setConfirmDeletePost(false)
                }}
              >
                確定刪除
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">留言將移至已刪除區，如需復原請聯絡管理員。</p>
        </Dialog>
      )}

      {confirmArchive && (
        <Dialog
          title="確定封存留言？"
          onClose={() => setConfirmArchive(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmArchive(false)}>
                取消
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  // 寫入前會重查權限；沒有封存（例如開著視窗時切換了身分）就只關閉視窗，不顯示完成
                  if (setStatus(post.id, 'archived')) {
                    navigate('/message-board/dept')
                    showToast(`已封存「${post.title}」`)
                  } else setConfirmArchive(false)
                }}
              >
                確定封存
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">封存後部門同仁將看不到這則留言，只有管理員可以取消封存。</p>
        </Dialog>
      )}

      {deletingReply && (
        <Dialog
          title="確定刪除回覆？"
          onClose={() => setDeletingReply(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setDeletingReply(null)}>
                取消
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  deleteReply(post.id, deletingReply.id)
                  setDeletingReply(null)
                }}
              >
                確定刪除
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">回覆刪除後，如需復原請聯絡管理員。</p>
        </Dialog>
      )}
    </section>
  )
}

function subscribeToPageAttention(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  window.addEventListener('blur', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
    window.removeEventListener('blur', onChange)
  }
}

/**
 * 使用者是不是正在看這個分頁：分頁顯示在畫面上，而且視窗有焦點。
 * 切到其他分頁、視窗最小化，或視窗還看得到但正在操作另一個視窗（例如並排兩個視窗）時為 false。
 */
function usePageAttended(): boolean {
  return useSyncExternalStore(subscribeToPageAttention, () => document.visibilityState === 'visible' && document.hasFocus())
}

/** 留言詳情（畫板「留言區打開」「確定刪除留言」「確定刪除回覆」） */
export function PostDetailPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { posts, markRead } = useLegacyMessageBoard()
  const post = posts.find((item) => item.id === id)
  const visible = post !== undefined && canSeePost(currentUser, post)
  // 顯示時標為目前使用者已讀；點擊數由 MessageBoardLayout 在新開頁籤時計算。
  // 停在這一頁時有新回覆或內文被編輯（可能提及自己）也算看過，所以把這兩個值當成重新標記的條件。
  const replyCount = post?.replies.length
  const updatedAt = post?.updated_at
  // 分頁在背景或視窗沒有焦點時，使用者其實沒在看，不標已讀（新的提及提醒要留著）；切回來時再補標
  const attended = usePageAttended()
  useEffect(() => {
    if (visible && attended) markRead(id)
  }, [visible, attended, id, markRead, replyCount, updatedAt])

  if (!post || !visible) return <PostNotFound />
  // 以留言 id 當 key：切換到另一則留言時重建元件，回覆草稿、編輯中的回覆與對話框不會帶到新留言
  return <PostDetail key={post.id} post={post} />
}
