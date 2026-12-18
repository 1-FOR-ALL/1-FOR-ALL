import { Select, type SelectOption } from '../../components/ui/Select'
import { TextField } from '../../components/ui/TextField'

const periodOptions: SelectOption<LeaveDateTime['period']>[] = [
  { value: 'am', label: '上午' },
  { value: 'pm', label: '下午' },
]
const twoDigits = (value: number) => String(value).padStart(2, '0')
const hours = Array.from({ length: 12 }, (_, index) => twoDigits(index + 1))
const minutes = Array.from({ length: 60 }, (_, index) => twoDigits(index))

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
        <Select
          label="時段"
          className="min-w-0 [&_button]:gap-1 [&_button]:px-2 [&_[role=option]]:px-1"
          value={value.period}
          options={periodOptions}
          onChange={(period) => onChange({ ...value, period })}
        />
        <TimePartSelect
          label="時"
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

function TimePartSelect({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string
  name: string
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] leading-4 font-bold text-ink">
      {label}
      <select
        className={`font-mono tabular-nums h-9 w-full rounded border bg-white ps-2 text-[15px] font-normal focus:border-ink focus:outline-none ${value ? 'border-ink-3' : 'border-line text-ink-3'}`}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      >
        <option value="" disabled>
          —
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}
