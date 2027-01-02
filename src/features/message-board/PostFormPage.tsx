import { Bold, Image, Italic, List, ListOrdered, Underline, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { StatusTag } from '../../components/ui/StatusTag'
import { TextField } from '../../components/ui/TextField'
import { departmentLabels, type Department } from '../../types'
import { boardPath, scopeLabel } from './format'
import { LoadFailed, Loading, PostGoneNotice } from './LoadState'
import { useMessageBoard, usePostState, type WriteResult } from './messageBoardContext'
import { useHeldPost } from './useHeldPost'
import { useMentionField } from './useMentionField'
import { BackLink } from './parts'
import { PostNotFound } from './PostDetailPage'
import { ALL_DEPARTMENTS, canEdit, canSeePost } from './selectors'
import { validatePostForm } from './store'
import type { BoardScope, Member, PostDetail, PostFormValues } from './types'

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
  onKeep,
  notice,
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
  /** 寫入沒有完成（被拒絕或無法確認）時留在表單、保留內容並顯示結果裡的提示；成功時由呼叫端換頁（表單已經不在畫面上時不換頁，見 useOnScreen） */
  onSubmit: (values: PostFormValues, department?: Department) => Promise<WriteResult<unknown>>
  onCancel: () => void
  /** 內容改過還沒送出、正在送出或有沒解決的錯誤（true）時，請頁面留住表單 */
  onKeep?: (on: boolean) => void
  /** 顯示在標題下方的提示（留言已經不能使用時） */
  notice?: ReactNode
}) {
  const { findUnreachable } = useMessageBoard()
  const bodyId = useId()
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [department, setDepartment] = useState<Department | ''>('')
  /** 結果回來前不能重複送出，標題、內文與「發布到」也鎖定：這時改的內容不會送出，成功後換頁就消失了 */
  const [submitting, setSubmitting] = useState(false)
  /** 這個表單經由「@」選單插入過的同事：發布到部門前用來確認他們看得到該部門的留言 */
  const [picked, setPicked] = useState<Member[]>([])
  const changed = values.title !== initial.title || values.body !== initial.body
  const unsent = changed || submitting || Object.values(errors).some(Boolean)
  useEffect(() => onKeep?.(unsent), [onKeep, unsent])

  const change = (field: keyof PostFormValues, value: string) => {
    if (submitting) return
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }
  // 管理員從「所有部門」發文：選了部門後，只能提及該部門成員與管理員；還沒選時可提及所有人
  const mentionScope: BoardScope = pickDepartment && department ? department : scope
  const body = useMentionField(
    values.body,
    (value) => change('body', value),
    mentionScope,
    (member) => setPicked((current) => (current.some((item) => item.id === member.id) ? current : [...current, member])),
    submitting,
  )

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    const found: Errors = validatePostForm(values)
    if (pickDepartment && !department) found.department = '請選擇要發布的部門'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // 「發布到」只在顯示下拉時採用：表單開著時切換成非管理員，下拉會隱藏，先前選的部門不能再用
    const target = pickDepartment && department ? department : undefined
    setSubmitting(true)
    const failure = await send(target)
    setSubmitting(false)
    if (failure) setErrors(failure)
  }

  /** 送出；沒有完成時回傳要顯示的錯誤 */
  const send = async (target: Department | undefined): Promise<Errors | null> => {
    // 先 @ 再選部門時，可能提及了看不到該部門留言的人：擋下並請使用者移除或改選部門
    if (target) {
      const checked = await findUnreachable(target, values.body, picked)
      if (!checked.ok) return { form: checked.message }
      if (checked.value.length > 0) {
        return {
          body: `${checked.value.map((name) => `@${name}`).join('、')} 看不到${departmentLabels[target]}的留言，請移除提及或改選部門`,
        }
      }
    }
    const result = await onSubmit(values, target)
    if (result.ok) return null
    return result.field ? { [result.field]: result.message } : { form: result.message }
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

      {notice}

      {pickDepartment && (
        <Select
          label="發布到 *"
          placeholder="請選擇部門"
          value={department}
          options={departmentOptions}
          error={errors.department}
          disabled={submitting}
          onChange={(value) => {
            if (submitting) return
            setDepartment(value)
            setErrors((current) => ({ ...current, department: undefined }))
          }}
        />
      )}

      <TextField
        label="標題 *"
        value={values.title}
        error={errors.title}
        disabled={submitting}
        onChange={(event) => change('title', event.target.value)}
      />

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
            className="h-[360px] resize-y px-4 py-4 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 disabled:bg-paper-soft disabled:text-ink-3"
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
          {/* 送出期間不能取消：結果回來後才知道留言有沒有發布或儲存 */}
          <Button variant="secondary" disabled={submitting} onClick={onCancel}>
            取消
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}

/**
 * 表單是不是還在畫面上。送出後使用者可能已經去了別的頁面（後端喚醒要等一陣子），
 * 這時結果回來不可以再換頁，否則會把人從別的頁面拉走。
 */
function useOnScreen() {
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])
  return onScreen
}

/**
 * 新增留言：?board=dept 且使用者有部門時發到部門留言板，其餘發到公司留言板。
 * 管理員從「所有部門」（?board=dept）新增時，在表單選擇要發布的部門。
 */
export function NewPostPage() {
  const { currentUser } = useCurrentUser()
  const { createPost } = useMessageBoard()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const onScreen = useOnScreen()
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
      onSubmit={async (values, department) => {
        const result = await createPost(values, department ?? scope)
        if (result.ok && onScreen.current) void navigate(`/message-board/${encodeURIComponent(result.value.id)}`)
        return result
      }}
      onCancel={() => navigate(back)}
    />
  )
}

function EditPostForm({ post, gone, onKeep }: { post: PostDetail; gone: boolean; onKeep: (on: boolean) => void }) {
  const { updatePost } = useMessageBoard()
  // 打開表單時的內容：之後留言在背景重讀也不變，送出時用它判斷哪些欄位改過
  const [original] = useState<PostFormValues>(() => ({ title: post.title, body: post.body }))
  const navigate = useNavigate()
  const onScreen = useOnScreen()
  const detail = `/message-board/${post.id}`
  return (
    <PostForm
      scope={post.scope}
      heading="編輯留言"
      scopeTag={scopeLabel(post.scope)}
      backTo={detail}
      backLabel={post.title}
      submitLabel="儲存"
      initial={original}
      onSubmit={async (values) => {
        const result = await updatePost(post.id, values, original)
        if (result.ok && onScreen.current) void navigate(detail)
        return result
      }}
      onCancel={() => navigate(detail)}
      onKeep={onKeep}
      notice={gone && <PostGoneNotice />}
    />
  )
}

/** 編輯留言：只有作者本人可以進入，其他人導回詳情頁 */
export function EditPostPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { reloadPost } = useMessageBoard()
  const state = usePostState(id)
  // 內容改過、送出中或有沒解決的錯誤時留住表單：重讀到留言已被封存或刪除，改過的內容和提示才不會跟著消失
  const { post, keep, gone } = useHeldPost(id, state.status === 'ready' && canSeePost(currentUser, state.post) ? state.post : null)
  if (post) {
    if (!canEdit(currentUser, post)) return <Navigate to={`/message-board/${post.id}`} replace />
    // 以留言 id 當 key：在兩則留言的編輯頁籤之間切換時重建表單，避免把 A 的內容存進 B
    return <EditPostForm key={post.id} post={post} gone={gone} onKeep={keep} />
  }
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
