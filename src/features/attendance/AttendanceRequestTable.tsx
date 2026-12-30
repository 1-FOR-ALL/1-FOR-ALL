import type { ReactNode } from 'react'
import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import { AttendanceTag } from './AttendanceTag'
import { applicationPeriod, correctionLabel, DECISION_LABELS, formatSubmittedDate } from './format'
import type { AttendanceRequest } from './model'

export function AttendanceRequestTable({
  label,
  requests,
  action,
  showDepartment = false,
}: {
  label: string
  requests: AttendanceRequest[]
  action?: (request: AttendanceRequest) => ReactNode
  showDepartment?: boolean
}) {
  if (requests.length === 0) {
    return <p className="mt-3.5 rounded border border-line p-6 text-sm text-ink-2">目前沒有{label}。</p>
  }

  const rows = requests.map((request) => {
    const { application, decision } = request
    const employee = request.remote ? undefined : mockUsers.find((user) => user.id === request.employeeId)
    const kind = application.type === 'leave' ? '請假' : '補登'
    const subtype = application.type === 'leave' ? application.leaveType : correctionLabel(application)
    return {
      request,
      name: request.remote?.name ?? employee?.name ?? '未知員工',
      department: request.remote
        ? request.remote.department && request.remote.department in departmentLabels
          ? departmentLabels[request.remote.department as keyof typeof departmentLabels]
          : (request.remote.department ?? '—')
        : employee?.department
          ? departmentLabels[employee.department]
          : '—',
      type: decision || showDepartment ? `${kind}｜${subtype}` : kind,
      period: applicationPeriod(application, !showDepartment && !decision),
      submittedDate: formatSubmittedDate(request.submittedAt, !showDepartment),
    }
  })

  return (
    <div className="@container mt-3.5 min-w-0">
      <ul aria-label={label} className="divide-y divide-line rounded border border-line @[900px]:hidden">
        {rows.map(({ request, name, department, type, period, submittedDate }) => (
          <li key={request.id} className="attendance-card wrap-anywhere space-y-2 px-1 py-3 text-sm @[112px]:px-3">
            <div className="space-y-1 @[112px]:flex @[112px]:flex-wrap @[112px]:items-center @[112px]:justify-between @[112px]:gap-2 @[112px]:space-y-0">
              <span className="font-bold">{name}</span>
              <RequestStatus decision={request.decision} />
            </div>
            <p className="text-ink-2">
              {showDepartment && `${department} · `}
              {type}
            </p>
            <dl className="space-y-1">
              <div className="@[112px]:flex @[112px]:flex-wrap @[112px]:items-baseline @[112px]:gap-x-2">
                <dt className="text-ink-2">日期／時間</dt>
                <dd className="font-mono tabular-nums">{period}</dd>
              </div>
              <div className="@[112px]:flex @[112px]:flex-wrap @[112px]:items-baseline @[112px]:gap-x-2">
                <dt className="text-ink-2">送出日期</dt>
                <dd className="font-mono tabular-nums">{submittedDate}</dd>
              </div>
            </dl>
            {action && (
              <div className="flex justify-end [&_button]:h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:whitespace-normal">
                {action(request)}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden border-x border-t border-line @[900px]:block">
        <table
          aria-label={label}
          className="w-full table-fixed border-collapse [&_th]:bg-paper-soft [&_th]:font-bold [&_tr>*]:h-12 [&_tr>*]:border-b [&_tr>*]:border-line [&_tr>*]:px-3 [&_tr>*]:py-1 [&_tr>*]:text-left [&_tr>*]:align-middle [&_tr>*]:wrap-anywhere"
        >
          <thead>
            <tr>
              <th scope="col" className="w-24">
                申請人
              </th>
              {showDepartment && (
                <th scope="col" className="w-24">
                  部門
                </th>
              )}
              <th scope="col" className="w-[17%]">
                類型
              </th>
              <th scope="col">日期／時間</th>
              <th scope="col" className="w-32">
                送出日期
              </th>
              <th scope="col" className="w-28">
                狀態
              </th>
              {action && (
                <th scope="col" className="w-36">
                  操作
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ request, name, department, type, period, submittedDate }) => (
              <tr key={request.id}>
                <td className="font-bold">{name}</td>
                {showDepartment && <td>{department}</td>}
                <td>{type}</td>
                <td className="font-mono tabular-nums">{period}</td>
                <td className="font-mono tabular-nums">{submittedDate}</td>
                <td>
                  <RequestStatus decision={request.decision} />
                </td>
                {action && <td>{action(request)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const decisionTone = { approved: 'approved', rejected: 'missing', withdrawn: 'withdrawn' } as const

export function RequestStatus({ decision }: { decision: AttendanceRequest['decision'] | undefined }) {
  if (decision === undefined) return <span role="status">暫時無法確認</span>
  if (decision === null) return <AttendanceTag tone="pending">待審核</AttendanceTag>
  return <AttendanceTag tone={decisionTone[decision.status]}>{DECISION_LABELS[decision.status]}</AttendanceTag>
}
