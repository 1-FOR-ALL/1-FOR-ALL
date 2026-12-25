import { TextField } from '../../components/ui/TextField'
import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceRequestTable } from './AttendanceRequestTable'
import { AttendanceSummary } from './AttendanceSummary'
import { useAttendance } from './attendanceContext'
import { DEMO_MONTH, isDate } from './model'
import { attendanceForEmployee, newestApplicationFirst } from './queries'

export interface OverviewFilters {
  department: string
  employeeId: string
  month: string
}

const departmentOptions = [
  { value: '', label: '請選擇部門' },
  { value: 'all', label: '全公司' },
  ...Object.entries(departmentLabels).map(([value, label]) => ({ value, label })),
]

export function AdminAttendance({
  filters,
  onFiltersChange,
}: {
  filters: OverviewFilters
  onFiltersChange: (filters: OverviewFilters) => void
}) {
  const { snapshot } = useAttendance()
  const { department, employeeId, month } = filters
  const departmentEmployees = mockUsers.filter((employee) => department === 'all' || employee.department === department)
  const selectedEmployee = departmentEmployees.find((employee) => String(employee.id) === employeeId)
  const validMonth = isDate(`${month}-01`)
  const showResults = department !== '' && (employeeId === 'all' || selectedEmployee !== undefined) && validMonth
  const visibleEmployees = selectedEmployee ? [selectedEmployee] : departmentEmployees
  const attendance = showResults ? visibleEmployees.map((employee) => attendanceForEmployee(snapshot, employee.id, month)) : []
  const requests = attendance.flatMap((employee) => employee.applications).sort(newestApplicationFirst)
  const completedDays = attendance.reduce((sum, employee) => sum + employee.completedDays, 0)
  const anomalies = attendance.reduce((sum, employee) => sum + employee.anomalies, 0)
  const pending = requests.filter((request) => !request.decision).length

  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤管理首頁</h1>
      <section className="mt-6">
        <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">出缺勤總覽</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:max-w-3xl sm:grid-cols-3">
          <AttendanceFilterSelect
            label="部門"
            name="department"
            value={department}
            options={departmentOptions}
            onChange={(value) => onFiltersChange({ ...filters, department: value, employeeId: '' })}
          />
          <AttendanceFilterSelect
            label="員工"
            name="employee"
            value={employeeId}
            disabled={department === ''}
            options={[
              { value: '', label: '請選擇員工' },
              { value: 'all', label: '全部員工' },
              ...departmentEmployees.map((employee) => ({ value: String(employee.id), label: employee.name })),
            ]}
            onChange={(value) => onFiltersChange({ ...filters, employeeId: value })}
          />
          <TextField
            label="月份"
            type="month"
            placeholder="YYYY-MM"
            value={month}
            error={month && !validMonth ? '請輸入有效月份（YYYY-MM）。' : undefined}
            onChange={({ currentTarget: { value } }) => onFiltersChange({ ...filters, month: value })}
            required
          />
        </div>
        {showResults ? (
          <>
            <div className="mt-3 grid grid-cols-1 divide-y divide-line rounded-lg border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <AttendanceSummary label={`${month} 完整打卡`} value={`${completedDays} ${selectedEmployee ? '天' : '人日'}`} />
              <AttendanceSummary label="異常紀錄" value={`${anomalies} 筆`} />
              <AttendanceSummary label="待審核申請" value={`${pending} 筆`} />
            </div>
            {selectedEmployee ? (
              <AttendanceRecords
                key={`${selectedEmployee.id}-${month}`}
                records={attendance[0].records}
                stackOnNarrow
                title={`${selectedEmployee.name}的出缺勤紀錄`}
              />
            ) : (
              <p className="mt-3 text-sm text-ink-2">選擇個別員工即可查看個人的出缺勤紀錄。</p>
            )}
            <section className="mt-7">
              <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">請假與補登申請</h2>
              <AttendanceRequestTable label="請假與補登申請" requests={requests} showDepartment />
            </section>
          </>
        ) : (
          <p className="mt-3 text-sm text-ink-2">請選擇部門、員工與月份，即可查看出缺勤結果。示範資料可先查看 {DEMO_MONTH}。</p>
        )}
      </section>
    </>
  )
}

function AttendanceFilterSelect({
  label,
  name,
  value,
  disabled,
  options,
  onChange,
}: {
  label: string
  name: string
  value: string
  disabled?: boolean
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs leading-4 font-bold text-ink">{label}</span>
      <select
        className="h-9 w-full min-w-0 rounded border border-ink-3 bg-white px-3 text-sm text-ink focus:border-ink disabled:cursor-not-allowed disabled:border-line disabled:bg-paper-soft disabled:text-ink-3"
        name={name}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
