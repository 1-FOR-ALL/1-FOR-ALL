import { TextField } from '../../components/ui/TextField'
import { BroadcastRow } from './BroadcastBar'
import { formatDateTime, toLocalInputValue } from './format'
import { BUTTON_TEXT_MAX, countChars, MESSAGE_MAX, type BroadcastFormErrors, type BroadcastFormValues } from './validation'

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
    <label className={`flex h-6 items-center gap-2 text-[15px] leading-6 ${disabled ? 'text-ink-3' : 'cursor-pointer text-ink'}`}>
      <input type="radio" checked={checked} onChange={onChange} disabled={disabled} className="size-4 accent-ink" />
      {label}
    </label>
  )
}

/**
 * 廣播表單欄位（畫板 2、2-2、3、6-1 共用）：即時預覽、廣播文字、按鈕文字、跳轉連結、開始、結束、顯示範圍。
 * lockedStart 有值時為播放中的廣播，開始時間停用並顯示原開始時間。
 */
export function BroadcastFormFields({
  values,
  errors,
  setField,
  now,
  lockedStart,
  variant = 'page',
}: {
  values: BroadcastFormValues
  errors: BroadcastFormErrors
  setField: <K extends keyof BroadcastFormValues>(key: K, value: BroadcastFormValues[K]) => void
  /** 時間選擇器最早可選的時間；null 表示不限制（後端模式：是否早於現在由後端判斷，不用這台電腦的時間擋） */
  now: Date | null
  lockedStart?: string
  /** dialog：重新發布彈窗（畫板 6-1）用，標題為「新的…」、按鈕文字欄較窄、顯示範圍一行 */
  variant?: 'page' | 'dialog'
}) {
  const inDialog = variant === 'dialog'
  const minValue = now ? toLocalInputValue(now) : undefined
  const messageCount = countChars(values.message.trim())
  const buttonCount = countChars(values.button_text.trim())

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline gap-4">
          <span className="text-[12px] leading-4 font-bold text-ink">即時預覽</span>
          <span className="text-[13px] leading-5 text-ink-2">邊輸入邊更新，實際顯示在全站最上方</span>
        </div>
        <BroadcastRow
          broadcast={{
            message: values.message.trim() || '（廣播文字）',
            button_text: values.button_text.trim() || null,
            link_url: values.link_url.trim() || null,
          }}
          previewClose
          className="rounded-sm"
        />
      </div>

      <TextField
        label="廣播文字 *"
        value={values.message}
        onChange={(event) => setField('message', event.target.value)}
        placeholder="例如：2027 年度尾牙報名開跑！請於 12/20 前完成線上報名"
        counter={`${messageCount} / ${MESSAGE_MAX}`}
        counterOver={messageCount > MESSAGE_MAX}
        error={errors.message}
      />

      <div className="flex gap-6">
        <TextField
          label="按鈕文字（選填）"
          className={`${inDialog ? 'w-60' : 'w-80'} shrink-0`}
          value={values.button_text}
          onChange={(event) => setField('button_text', event.target.value)}
          placeholder="例如：立即報名"
          counter={`${buttonCount} / ${BUTTON_TEXT_MAX}`}
          counterOver={buttonCount > BUTTON_TEXT_MAX}
          error={errors.button_text}
        />
        <TextField
          label="跳轉連結"
          className="min-w-0 flex-1"
          type="url"
          value={values.link_url}
          onChange={(event) => setField('link_url', event.target.value)}
          placeholder="https://"
          hint="填了按鈕文字就必須填連結；使用者點按鈕會以新分頁開啟"
          error={errors.link_url}
        />
      </div>

      <div className={`flex flex-wrap items-start gap-y-4 ${inDialog ? 'gap-x-8' : 'gap-x-14'}`}>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] leading-4 font-bold text-ink">{inDialog ? '新的開始時間 *' : '開始時間 *'}</span>
          {lockedStart ? (
            <TextField
              className="w-60"
              inputClassName="font-mono text-[13px]"
              value={formatDateTime(lockedStart)}
              disabled
              readOnly
              hint={<span className="text-warning">播放中：開始時間不可改</span>}
            />
          ) : (
            <div className="flex items-start gap-8">
              <div className="flex h-9 items-center gap-8" role="radiogroup" aria-label="開始時間">
                <RadioOption checked={values.start_mode === 'now'} label="立即上線" onChange={() => setField('start_mode', 'now')} />
                <RadioOption
                  checked={values.start_mode === 'scheduled'}
                  label="排程上線"
                  onChange={() => setField('start_mode', 'scheduled')}
                />
              </div>
              {values.start_mode === 'scheduled' && (
                <TextField
                  className="w-60"
                  inputClassName="font-mono text-[13px]"
                  type="datetime-local"
                  aria-label="排程開始時間"
                  min={minValue}
                  value={values.start_at}
                  onChange={(event) => setField('start_at', event.target.value)}
                  error={errors.start_at}
                />
              )}
              {values.start_mode === 'now' && errors.start_at && <p className="text-[13px] text-warning">{errors.start_at}</p>}
            </div>
          )}
        </div>
        <TextField
          label={inDialog ? '新的結束時間 *' : '結束時間 *'}
          className="w-60"
          inputClassName="font-mono text-[13px]"
          type="datetime-local"
          min={minValue}
          value={values.end_at}
          onChange={(event) => setField('end_at', event.target.value)}
          error={errors.end_at}
        />
      </div>

      {inDialog ? (
        <p className="text-[15px] leading-6 text-ink-2">顯示範圍：全公司（固定）</p>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-[12px] leading-4 font-bold text-ink">顯示範圍</span>
          <span className="text-[15px] leading-6 text-ink-2">全公司（固定，所有員工都會看到）</span>
        </div>
      )}
    </div>
  )
}
