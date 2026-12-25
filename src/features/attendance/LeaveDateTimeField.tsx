import { TextField } from '../../components/ui/TextField'

const periodOptions: TimeOption<LeaveDateTime['period']>[] = [
  { value: 'am', label: '上午' },
  { value: 'pm', label: '下午' },
]
type TimeOption<Value extends string> = { value: Value; label: string }

function numberOption(number: number) {
  const value = String(number).padStart(2, '0')
  return { value, label: value }
}

const hours = Array.from({ length: 12 }, (_, index) => numberOption(index + 1))
const minutes = Array.from({ length: 60 }, (_, index) => numberOption(index))

export type LeaveDateTime = {
  date: string
  period: 'am' | 'pm'
  hour: string
  minute: string
}

export function LeaveDateTimeField({
  name,
  fullDay,
  min,
  value,
  onChange,
}: {
  name: 'start' | 'end'
  fullDay: boolean
  min?: string
  value: LeaveDateTime
  onChange: (value: LeaveDateTime) => void
}) {
  const label = name === 'start' ? '開始' : '結束'
  const dateField = (
    <TextField
      label={fullDay ? `${label}日期${name === 'end' ? '（含當日）' : ''} *` : '日期'}
      aria-label={fullDay ? undefined : `${label}日期`}
      name={name}
      type="date"
      className="min-w-0"
      inputClassName="font-mono tabular-nums"
      min={min}
      value={value.date}
      onChange={(event) => onChange({ ...value, date: event.target.value })}
      required
    />
  )

  if (fullDay) return dateField

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-sm font-bold">{label}時間 *</legend>
      {dateField}
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <TimePartSelect
          label="時段"
          ariaLabel={`${label}時段`}
          name={`${name}-period`}
          value={value.period}
          options={periodOptions}
          onChange={(period) => onChange({ ...value, period })}
        />
        <TimePartSelect
          label="時"
          placeholder="—"
          name={`${name}-hour`}
          options={hours}
          value={value.hour}
          onChange={(hour) => onChange({ ...value, hour })}
        />
        <TimePartSelect
          label="分"
          name={`${name}-minute`}
          options={minutes}
          value={value.minute}
          onChange={(minute) => onChange({ ...value, minute })}
        />
      </div>
    </fieldset>
  )
}

function TimePartSelect<Value extends string>({
  label,
  ariaLabel,
  name,
  options,
  placeholder,
  value,
  onChange,
}: {
  label: string
  ariaLabel?: string
  name: string
  options: TimeOption<Value>[]
  placeholder?: string
  value: Value | ''
  onChange: (value: Value) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] leading-4 font-bold text-ink">
      {label}
      <select
        className={`font-mono tabular-nums h-9 w-full min-w-0 rounded border bg-white ps-2 text-[15px] font-normal focus:border-ink focus:outline-none ${value ? 'border-ink-3' : 'border-line text-ink-3'}`}
        aria-label={ariaLabel}
        name={name}
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => option.value === event.currentTarget.value)
          if (selected) onChange(selected.value)
        }}
        required
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
