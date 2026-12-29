import { Archive, FileQuestion, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { FieldError } from '../../components/ui/FieldError'
import { NOT_SAVED, formatDateTime, scopeLabel, userName, userNames } from './format'
import { DeletePostDialog, DeleteReplyDialog } from './ManageDialogs'
import { manageTabPath, useManage } from './manageContext'
import { MANAGE_BASE } from './tabs'
import { useLegacyMessageBoard } from './messageBoardContext'
import { MentionText } from './MentionText'
import { useMentionField } from './useMentionField'
import { ActionButton, AuthorLine, Avatar, BackLink, PostStats } from './parts'
import { visibleReplies } from './selectors'
import { validateReply } from './store'
import type { Post, Reply } from './types'

/** 管理員看到的回覆：未刪除的可刪除；已刪除的依刪除者顯示「此回覆已由作者刪除／管理員刪除」並可還原 */
function ManageReplyItem({ reply, onDelete, onRestore }: { reply: Reply; onDelete: () => void; onRestore: () => void }) {
  return (
    <li className="flex gap-3 border-b border-line py-4" aria-label={`回覆｜${userName(reply.author_id)}`}>
      <Avatar userId={reply.author_id} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <AuthorLine userId={reply.author_id} time={formatDateTime(reply.created_at)} hideAvatar />
          {reply.deleted ? (
            <ActionButton icon={RotateCcw} label="還原" onClick={onRestore} />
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
            <MentionText text={reply.body} names={userNames} />
          </p>
        )}
      </div>
    </li>
  )
}

function ManagePostDetail({ post }: { post: Post }) {
  const { currentUser } = useCurrentUser()
  const { addReply, setPinned, setStatus, setReplyDeleted } = useLegacyMessageBoard()
  const { showToast } = useManage()
  const navigate = useNavigate()
  const [replyText, setReplyText] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deletingReply, setDeletingReply] = useState<Reply | null>(null)
  const archived = post.status === 'archived'
  const tabPath = manageTabPath(post.status)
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
                onClick={() => {
                  if (setPinned(post.id, !post.is_pinned))
                    showToast(post.is_pinned ? `已取消置頂「${post.title}」` : `已置頂「${post.title}」`)
                }}
              >
                {post.is_pinned ? '取消置頂' : '置頂'}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                if (setStatus(post.id, archived ? 'normal' : 'archived'))
                  showToast(archived ? `已取消封存「${post.title}」` : `已封存「${post.title}」`)
              }}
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
        <AuthorLine userId={post.author_id} time={formatDateTime(post.created_at)} />
        <PostStats replies={visibleReplies(post).length} views={post.view_count} />
      </div>

      <div className="rounded-lg border border-line bg-white px-6 py-5">
        <p className="text-[15px] leading-6 whitespace-pre-wrap text-ink">
          <MentionText text={post.body} names={userNames} />
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-[16px] leading-6 font-bold text-ink">回覆（{visibleReplies(post).length}）</h2>
        {archived ? (
          // 封存的留言一般使用者看不到，回覆裡的提及也不會通知，所以不開放回覆
          <p className="rounded border border-line bg-paper-soft px-4 py-3 text-[13px] leading-5 text-ink-2">
            封存中的留言無法回覆，取消封存後才能回覆。
          </p>
        ) : (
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
        )}
        {replyNotSaved && !archived && <FieldError>{replyNotSaved}</FieldError>}
        <ul className="flex flex-col">
          {post.replies.map((reply) => (
            <ManageReplyItem
              key={reply.id}
              reply={reply}
              onDelete={() => setDeletingReply(reply)}
              onRestore={() => {
                if (setReplyDeleted(post.id, reply.id, false)) showToast(`已還原${userName(reply.author_id)}的回覆`)
              }}
            />
          ))}
        </ul>
      </div>

      {confirmDelete && (
        <DeletePostDialog
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            if (setStatus(post.id, 'deleted')) {
              navigate(tabPath)
              showToast(`已將「${post.title}」移至已刪除區`)
            } else setConfirmDelete(false)
          }}
        />
      )}

      {deletingReply && (
        <DeleteReplyDialog
          onCancel={() => setDeletingReply(null)}
          onConfirm={() => {
            if (setReplyDeleted(post.id, deletingReply.id, true)) showToast(`已刪除${userName(deletingReply.author_id)}的回覆`)
            setDeletingReply(null)
          }}
        />
      )}
    </section>
  )
}

/** 管理員留言詳情（畫板 4、4-1、4-2a、4-3a、4-3b）；顯示時標為已讀，點擊數由 ManageLayout 在新開頁籤時計算 */
export function ManagePostDetailPage() {
  const { id = '' } = useParams()
  const { posts, markRead } = useLegacyMessageBoard()
  const navigate = useNavigate()
  const post = posts.find((item) => item.id === id)
  const readable = post !== undefined && post.status !== 'deleted'
  useEffect(() => {
    if (readable) markRead(id)
  }, [readable, id, markRead])

  if (!post || post.status === 'deleted') {
    const deleted = post?.status === 'deleted'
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
  // 以留言 id 當 key：切換到另一則留言的管理頁籤時重建元件，回覆草稿與對話框不會帶過去
  return <ManagePostDetail key={post.id} post={post} />
}
