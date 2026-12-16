import type { ReactNode } from 'react'
import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import { AttendanceTag } from './AttendanceTag'
import { applicationPeriod, DECISION_LABELS, formatSubmittedDate } from './format'
import { PUNCH_LABELS, type AttendanceRequest } from './model'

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
  const rows = requests.map((request) => {
    const { application, decision } = request
    const employee = mockUsers.find((user) => user.id === request.employeeId)
    const kind = application.type === 'leave' ? '請假' : '補登'
    const subtype = application.type === 'leave' ? application.leaveType : PUNCH_LABELS[application.punch]
    return {
      request,
      name: employee?.name ?? '未知員工',
      department: employee?.department ? departmentLabels[employee.department] : '—',
      type: decision || showDepartment ? `${kind}｜${subtype}` : kind,
      period: applicationPeriod(application, !showDepartment && !decision),
      submittedDate: formatSubmittedDate(request.submittedAt, !showDepartment),
    }
  })

  return (
    <div className="@container mt-3.5">
      {showDepartment && rows.length > 0 && (
        <ul aria-label={label} className="divide-y divide-line rounded border border-line @[902px]:hidden">
          {rows.map(({ request, name, department, type, period, submittedDate }) => (
            <li key={request.id} className="attendance-card wrap-anywhere space-y-2 px-1 py-3 text-sm @[112px]:px-3">
              <div className="space-y-1 @[112px]:flex @[112px]:flex-wrap @[112px]:items-center @[112px]:justify-between @[112px]:gap-2 @[112px]:space-y-0">
                <span className="font-bold">{name}</span>
                <RequestStatus status={request.decision?.status} />
              </div>
              <p className="text-ink-2">
                {department} · {type}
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
              {action?.(request)}
            </li>
          ))}
        </ul>
      )}
      <div className={`overflow-x-auto border-x border-t border-line ${showDepartment ? 'hidden @[902px]:block' : ''}`}>
        <table
          aria-label={label}
          className="w-full border-collapse [&_th]:bg-paper-soft [&_th]:font-bold [&_tr>*]:h-12 [&_tr>*]:border-b [&_tr>*]:border-line [&_tr>*]:px-4 [&_tr>*]:py-1 [&_tr>*]:text-left [&_tr>*]:align-middle min-w-[900px] table-fixed"
        >
          <thead>
            <tr>
              <th scope="col" className="w-[14.7%]">
                申請人
              </th>
              {showDepartment && (
                <th scope="col" className="w-[12%]">
                  部門
                </th>
              )}
              <th scope="col" className={showDepartment ? 'w-[18%]' : 'w-[12.2%]'}>
                類型
              </th>
              <th scope="col" className="w-[23.1%]">
                日期／時間
              </th>
              <th scope="col" className="w-[16.4%]">
                送出日期
              </th>
              <th scope="col" className="w-[14%]">
                狀態
              </th>
              {action && <th scope="col">操作</th>}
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
                  <RequestStatus status={request.decision?.status} />
                </td>
                {action && <td>{action(request)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <p className={`border border-line p-6 text-sm text-ink-2 ${showDepartment ? '@[902px]:border-t-0' : 'border-t-0'}`}>
          目前沒有{label}。
        </p>
      )}
    </div>
  )
}

const decisionTone = { approved: 'approved', rejected: 'missing', withdrawn: 'withdrawn' } as const

function RequestStatus({ status }: { status: keyof typeof DECISION_LABELS | undefined }) {
  if (!status) return <AttendanceTag tone="pending">待審核</AttendanceTag>
  return <AttendanceTag tone={decisionTone[status]}>{DECISION_LABELS[status]}</AttendanceTag>
}
