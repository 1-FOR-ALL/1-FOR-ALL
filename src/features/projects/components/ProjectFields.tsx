import { Select } from '../../../components/ui/Select'
import { TextArea } from '../../../components/ui/TextArea'
import { TextField } from '../../../components/ui/TextField'
import { departmentOptions } from '../directory'
import { MAX_DATE, MIN_DATE } from '../store'
import type { ProjectFormErrors, ProjectFormValues } from '../types'

/** 新增專案和專案設定共用的欄位：專案名稱、隸屬部門、描述、開始日、結束日 */
export function ProjectFields({
  values,
  errors,
  onChange,
  departmentLocked,
  disabled = false,
  requiredDates = true,
}: {
  values: ProjectFormValues
  errors: ProjectFormErrors
  onChange: (values: ProjectFormValues) => void
  /** 主管的部門固定為自己的部門，不能改 */
  departmentLocked: boolean
  disabled?: boolean
  /** 欄位標題要不要加「*」（設計稿的專案設定沒有） */
  requiredDates?: boolean
}) {
  const set = (patch: Partial<ProjectFormValues>) => onChange({ ...values, ...patch })
  const star = requiredDates ? ' *' : ''
  return (
    <>
      <TextField
        label="專案名稱 *"
        placeholder="輸入專案名稱"
        value={values.name}
        error={errors.name}
        disabled={disabled}
        maxLength={50}
        onChange={(event) => set({ name: event.target.value })}
      />
      <Select
        label="隸屬部門 *"
        className="w-62"
        placeholder="選擇部門"
        value={values.department}
        options={departmentOptions}
        error={errors.department}
        disabled={disabled || departmentLocked}
        onChange={(department) => set({ department })}
      />
      <TextArea
        label="描述"
        placeholder="輸入專案描述（選填）"
        value={values.description}
        disabled={disabled}
        maxLength={200}
        style={{ height: 72 }}
        onChange={(event) => set({ description: event.target.value })}
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label={`開始日${star}`}
          type="date"
          min={MIN_DATE}
          max={MAX_DATE}
          value={values.startDate}
          error={errors.startDate}
          disabled={disabled}
          onChange={(event) => set({ startDate: event.target.value })}
        />
        <TextField
          label={`結束日${star}`}
          type="date"
          min={MIN_DATE}
          max={MAX_DATE}
          value={values.endDate}
          error={errors.endDate}
          disabled={disabled}
          onChange={(event) => set({ endDate: event.target.value })}
        />
      </div>
    </>
  )
}
