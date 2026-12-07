import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Avatar, Card, Page } from '../components/ui'
import { useAccount } from '../data/useAccount'
import { formatDate } from '../dates'
import { departmentText, subtitleOf } from '../profileText'
import { accountPaths } from '../routes'

/** 個人資訊：頁首摘要與「基本資料」七個欄位 */
export function ProfilePage() {
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const { account } = useAccount(currentUser.id)

  const rows: [string, string][] = [
    ['姓名', currentUser.name],
    ['員工編號', account.employeeNo],
    ['部門', departmentText(currentUser)],
    ['職稱', account.jobTitle || '—'],
    ['Email', account.email || '—'],
    ['電話', account.phone || '—'],
    ['到職日', formatDate(account.hireDate)],
  ]

  return (
    <Page title="個人資訊">
      <Card className="flex items-center gap-6">
        <Avatar name={currentUser.name} src={account.avatar} size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-[20px] leading-7 font-bold">{currentUser.name}</p>
          <p className="text-[13px] leading-5 text-ink-2">{subtitleOf(currentUser, account.jobTitle)}</p>
        </div>
        <Button className="h-11 px-4" onClick={() => navigate(accountPaths.profileEdit)}>
          編輯資料
        </Button>
      </Card>

      <Card>
        <h2 className="text-[16px] leading-6 font-bold">基本資料</h2>
        <dl className="mt-2">
          {rows.map(([label, value], index) => (
            <div key={label} className={`flex items-center py-5 ${index < rows.length - 1 ? 'border-b border-line' : ''}`}>
              <dt className="w-46 shrink-0 text-[12px] leading-4 font-bold text-ink-2">{label}</dt>
              <dd className="text-[15px] leading-6">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </Page>
  )
}
