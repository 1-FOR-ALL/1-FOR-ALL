import { Bold, Image, Italic, List, ListOrdered, Underline, type LucideIcon } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { departmentLabels, type Department } from '../../types'
import { NOT_SAVED, boardPath, scopeLabel } from './format'
import { useLegacyMessageBoard } from './messageBoardContext'
import { unreachableMentions } from './mentions'
import { useMentionField } from './useMentionField'
import { BackLink } from './parts'
import { PostNotFound } from './PostDetailPage'
import { ALL_DEPARTMENTS, canEdit, canSeePost } from './selectors'
import { validatePostForm } from './store'
import type { BoardScope, Post, PostFormValues } from './types'

const COMING_SOON = '即將推出'

const toolbar: { icon: LucideIcon; label: string; gapBefore?: boolean }[] = [
  { icon: Bold, label: '粗體' },
  { icon: Italic, label: '斜體' },
  { icon: Underline, label: '底線' },
  { icon: List, label: '清單', gapBefore: true },
  { icon: ListOrdered, label: '編號清單' },
  { icon: Image, label: '圖片', gapBefore: true },
]

type Errors = Partial<Record<keyof PostFormValues | 'department' | 'form', string>>

const departmentOptions = ALL_DEPARTMENTS.map((value) => ({ value, label: departmentLabels[value] }))

/** 新增／編輯共用的表單（畫板「新增留言」）；內文為純文字，格式工具列與上傳先停用 */
function PostForm({
  scope,
  heading,
  scopeTag,
  backTo,
  backLabel,
  submitLabel,
  initial,
  pickDepartment = false,
  onSubmit,
  onCancel,
}: {
  scope: BoardScope
  heading: string
  scopeTag: string
  backTo: string
  backLabel: string
  submitLabel: string
  initial: PostFormValues
  /** 管理員從「所有部門」新增時，顯示必填的「發布到」下拉 */
  pickDepartment?: boolean
  /** 回傳 false 表示寫入被擋下（寫入前重查權限沒通過）：留在表單、保留內容並顯示提示 */
  onSubmit: (values: PostFormValues, department?: Department) => boolean | void
  onCancel: () => void
}) {
  const bodyId = useId()
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [department, setDepartment] = useState<Department | ''>('')

  const change = (field: keyof PostFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }
  // 管理員從「所有部門」發文：選了部門後，只能提及該部門成員與管理員；還沒選時可提及所有人
  const mentionScope: BoardScope = pickDepartment && department ? department : scope
  const body = useMentionField(values.body, (value) => change('body', value), mentionScope)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found: Errors = validatePostForm(values)
    if (pickDepartment && !department) found.department = '請選擇要發布的部門'
    // 先 @ 再選部門時，可能提及了看不到該部門留言的人：擋下並請使用者移除或改選部門
    if (pickDepartment && department && !found.body) {
      const unreachable = unreachableMentions(values.body, department, mockUsers)
      if (unreachable.length > 0) {
        found.body = `${unreachable.map((user) => `@${user.name}`).join('、')} 看不到${departmentLabels[department]}的留言，請移除提及或改選部門`
      }
    }
    setErrors(found)
    // 「發布到」只在顯示下拉時採用：表單開著時切換成非管理員，下拉會隱藏，先前選的部門不能再用
    const target = pickDepartment && department ? department : undefined
    if (Object.keys(found).length === 0 && onSubmit(values, target) === false) setErrors({ form: NOT_SAVED })
  }

  return (
    <form className="flex flex-col gap-6 px-8 py-8" onSubmit={submit} noValidate>
      <div className="flex flex-col gap-2">
        <BackLink to={backTo}>{backLabel}</BackLink>
        <div className="flex items-center gap-3">
          <h1 className="text-[28px] leading-9 font-black text-ink">{heading}</h1>
          <StatusTag type="範圍">{pickDepartment && department ? `發布到：${departmentLabels[department]}` : scopeTag}</StatusTag>
        </div>
      </div>

      {pickDepartment && (
        <Select
          label="發布到 *"
          placeholder="請選擇部門"
          value={department}
          options={departmentOptions}
          error={errors.department}
          onChange={(value) => {
            setDepartment(value)
            setErrors((current) => ({ ...current, department: undefined }))
          }}
        />
      )}

      <TextField label="標題 *" value={values.title} error={errors.title} onChange={(event) => change('title', event.target.value)} />

      <div className="relative flex flex-col gap-1">
        <label htmlFor={bodyId} className="text-[13px] leading-5 font-bold text-ink">
          內文 *
        </label>
        <div
          className={`flex flex-col overflow-hidden rounded border bg-white focus-within:border-ink ${errors.body ? 'border-warning' : 'border-ink'}`}
        >
          <div className="flex h-10 items-center gap-2 border-b border-line bg-paper-soft px-3" role="toolbar" aria-label="內文格式">
            {toolbar.map(({ icon: Icon, label, gapBefore }) => (
              <button
                key={label}
                type="button"
                disabled
                title={COMING_SOON}
                aria-label={`${label}（${COMING_SOON}）`}
                className={`flex size-7 items-center justify-center rounded text-ink-3 disabled:cursor-not-allowed ${gapBefore ? 'ml-3' : ''}`}
              >
                <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            ))}
            <span className="ml-auto text-[12px] leading-4 text-ink-3">格式工具{COMING_SOON}</span>
          </div>
          <textarea
            id={bodyId}
            {...body.fieldProps}
            aria-invalid={errors.body ? true : undefined}
            className="h-[360px] resize-y px-4 py-4 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3"
          />
        </div>
        {body.menu}
        {errors.body ? (
          <FieldError>{errors.body}</FieldError>
        ) : (
          <p className="text-[13px] leading-5 text-ink-2">可用 @ 提及同事，對方會收到通知</p>
        )}
      </div>

      {errors.form && <FieldError>{errors.form}</FieldError>}

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button variant="secondary" disabled title={COMING_SOON}>
            上傳圖片
          </Button>
          <Button variant="secondary" disabled title={COMING_SOON}>
            上傳檔案
          </Button>
          <span className="text-[13px] leading-5 text-ink-3">{COMING_SOON}</span>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button type="submit">{submitLabel}</Button>
        </div>
      </div>
    </form>
  )
}

/**
 * 新增留言：?board=dept 且使用者有部門時發到部門留言板，其餘發到公司留言板。
 * 管理員從「所有部門」（?board=dept）新增時，在表單選擇要發布的部門。
 */
export function NewPostPage() {
  const { currentUser } = useCurrentUser()
  const { createPost } = useLegacyMessageBoard()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const fromDept = params.get('board') === 'dept'
  const pickDepartment = fromDept && currentUser.role === 'admin'
  const scope: BoardScope = fromDept && currentUser.department ? currentUser.department : 'company'
  const back = pickDepartment ? '/message-board/dept' : boardPath(scope)
  const backLabel = pickDepartment ? '所有部門' : scopeLabel(scope)

  return (
    <PostForm
      scope={scope}
      heading="新增留言"
      scopeTag={pickDepartment ? '發布到：請選擇部門' : `發布到：${scopeLabel(scope)}`}
      backTo={back}
      backLabel={backLabel}
      submitLabel="發布"
      initial={{ title: '', body: '' }}
      pickDepartment={pickDepartment}
      onSubmit={(values, department) => {
        const created = createPost(values, department ?? scope)
        if (!created) return false
        void navigate(`/message-board/${created.id}`)
      }}
      onCancel={() => navigate(back)}
    />
  )
}

function EditPostForm({ post }: { post: Post }) {
  const { updatePost } = useLegacyMessageBoard()
  const navigate = useNavigate()
  const detail = `/message-board/${post.id}`
  return (
    <PostForm
      scope={post.scope}
      heading="編輯留言"
      scopeTag={scopeLabel(post.scope)}
      backTo={detail}
      backLabel={post.title}
      submitLabel="儲存"
      initial={{ title: post.title, body: post.body }}
      onSubmit={(values) => {
        if (!updatePost(post.id, values)) return false
        navigate(detail)
      }}
      onCancel={() => navigate(detail)}
    />
  )
}

/** 編輯留言：只有作者本人可以進入，其他人導回詳情頁 */
export function EditPostPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { posts } = useLegacyMessageBoard()
  const post = posts.find((item) => item.id === id)
  if (!post || !canSeePost(currentUser, post)) return <PostNotFound />
  if (!canEdit(currentUser, post)) return <Navigate to={`/message-board/${post.id}`} replace />
  // 以留言 id 當 key：在兩則留言的編輯頁籤之間切換時重建表單，避免把 A 的內容存進 B
  return <EditPostForm key={post.id} post={post} />
}
