import { Checkbox } from '../../components/ui/Checkbox'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { TextArea } from '../../components/ui/TextArea'
import { TextField } from '../../components/ui/TextField'
import { departmentLabels, type Department } from '../../types'
import { formatDateTime, toLocalInputValue } from './format'
import { CONTENT_MAX, countChars, TITLE_MAX, type AnnouncementFormErrors, type AnnouncementFormValues } from './validation'

function RadioOption({
  checked,
  label,
  onChange,
  disabled,
}: {
  checked: boolean
  label: string
  onChange: () => void
  disabled?: boolean
}) {
  return (
    <label className={`flex h-6 shrink-0 items-center gap-2 text-[15px] leading-6 ${disabled ? 'text-ink-3' : 'cursor-pointer text-ink'}`}>
      <input type="radio" checked={checked} onChange={onChange} disabled={disabled} className="size-4 accent-ink" />
      {label}
    </label>
  )
}

function FieldLabel({ children, locked }: { children: string; locked?: boolean }) {
  return (
    <span className={`text-[12px] leading-4 font-bold ${locked ? 'text-ink-3' : 'text-ink'}`}>
      {children}
      {locked && ' 🔒'}
    </span>
  )
}

/**
 * 公告表單欄位（畫板 3、4-1、5-1 共用）：標題、公告範圍、發布時間、下架時間、置頂、內文。
 * lockedPublishAt 有值時為已發布公告的編輯：標題、範圍、發布時間、置頂停用並顯示 🔒。
 * variant=dialog 為重新發布彈窗：時間欄位標題為「新的…」、不顯示置頂、內文框高 224。
 */
export function AnnouncementFormFields({
  values,
  errors,
  setField,
  now,
  departments,
  lockedPublishAt,
  variant = 'page',
  disabled = false,
}: {
  values: AnnouncementFormValues
  errors: AnnouncementFormErrors
  setField: <K extends keyof AnnouncementFormValues>(key: K, value: AnnouncementFormValues[K]) => void
  /** 時間選擇器最早可選的時間；null 表示不限制（後端模式：是否早於現在由後端判斷，不用這台電腦的時間擋） */
  now: Date | null
  /** 部門下拉可選的部門：管理員全部、主管只有自己部門 */
  departments: Department[]
  lockedPublishAt?: string
  variant?: 'page' | 'dialog'
  /** 寫入進行中：所有欄位停用，送出的內容和畫面上的一致 */
  disabled?: boolean
}) {
  const locked = !!lockedPublishAt
  /** 鎖定欄位（已發布）或整份表單停用 */
  const off = locked || disabled
  const inDialog = variant === 'dialog'
  const minValue = now ? toLocalInputValue(now) : undefined
  const titleCount = countChars(values.title.trim())
  const contentCount = countChars(values.content.trim())

  return (
    <div className="flex flex-col gap-6">
      <TextField
        label={locked ? '標題 * 🔒' : '標題 *'}
        value={values.title}
        onChange={(event) => setField('title', event.target.value)}
        placeholder="請輸入公告標題"
        counter={`${titleCount} / ${TITLE_MAX}`}
        counterOver={titleCount > TITLE_MAX}
        disabled={off}
        error={errors.title}
      />

      <div className="flex flex-col gap-1">
        <FieldLabel locked={locked}>公告範圍 *</FieldLabel>
        <div className="flex items-start gap-8">
          <div className="flex h-9 items-center gap-8" role="radiogroup" aria-label="公告範圍">
            <RadioOption checked={values.scope === 'company'} label="全公司" disabled={off} onChange={() => setField('scope', 'company')} />
            <RadioOption
              checked={values.scope === 'department'}
              label="部門"
              disabled={off}
              onChange={() => setField('scope', 'department')}
            />
          </div>
          <Select<Department | ''>
            aria-label="部門"
            className="-ml-4 w-50"
            placeholder="請選擇部門"
            value={values.department_id}
            options={departments.map((value) => ({
              value,
              label: departmentLabels[value],
            }))}
            onChange={(value) => setField('department_id', value)}
            disabled={off || values.scope !== 'department'}
            error={errors.department_id}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-x-14 gap-y-4">
        <div className="flex flex-col gap-1">
          <FieldLabel locked={locked}>{inDialog ? '新的發布時間 *' : '發布時間 *'}</FieldLabel>
          {locked ? (
            <TextField
              className="w-60"
              inputClassName="font-mono text-[13px]"
              aria-label="發布時間"
              value={formatDateTime(lockedPublishAt)}
              disabled
              readOnly
            />
          ) : (
            <div className="flex items-start gap-8">
              <div className="flex h-9 items-center gap-8" role="radiogroup" aria-label="發布時間">
                <RadioOption
                  checked={values.publish_mode === 'now'}
                  label="立即發布"
                  disabled={disabled}
                  onChange={() => setField('publish_mode', 'now')}
                />
                <RadioOption
                  checked={values.publish_mode === 'scheduled'}
                  label="排程發布"
                  disabled={disabled}
                  onChange={() => setField('publish_mode', 'scheduled')}
                />
              </div>
              {values.publish_mode === 'scheduled' && (
                <TextField
                  className="w-60"
                  inputClassName="font-mono text-[13px]"
                  type="datetime-local"
                  aria-label="排程發布時間"
                  min={minValue}
                  value={values.publish_at}
                  onChange={(event) => setField('publish_at', event.target.value)}
                  disabled={disabled}
                  error={errors.publish_at}
                />
              )}
              {values.publish_mode === 'now' && errors.publish_at && <FieldError>{errors.publish_at}</FieldError>}
            </div>
          )}
        </div>
        <TextField
          label={inDialog ? '新的下架時間 *' : '下架時間 *'}
          className="w-60"
          inputClassName="font-mono text-[13px]"
          type="datetime-local"
          min={minValue}
          value={values.expire_at}
          onChange={(event) => setField('expire_at', event.target.value)}
          disabled={disabled}
          error={errors.expire_at}
        />
      </div>

      {/* 重新發布彈窗（畫板 5-1）沒有置頂 */}
      {!inDialog && (
        <Checkbox checked={values.is_pinned} disabled={off} onChange={(event) => setField('is_pinned', event.target.checked)}>
          置頂此公告（排在列表最前面）{locked && ' 🔒'}
        </Checkbox>
      )}

      <TextArea
        label="內文 *"
        className={inDialog ? '[&_textarea]:h-56' : ''}
        value={values.content}
        onChange={(event) => setField('content', event.target.value)}
        placeholder="請輸入內文"
        counter={`${contentCount} / ${CONTENT_MAX}`}
        disabled={disabled}
        error={errors.content}
      />
    </div>
  )
}
