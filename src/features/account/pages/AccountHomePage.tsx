import { ArrowRight, FileText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Avatar, Card, Page } from '../components/ui'
import { useAccount } from '../data/useAccount'
import { LogoutPendingDialog } from '../logout'
import { subtitleOf } from '../profileText'
import type { SectionKey } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import { sectionTarget } from '../tabs/openTabs'
import { useAccountTabs } from '../tabs/useAccountTabs'

const entries: { key: SectionKey; title: string; description: string }[] = [
  { key: 'profile', title: '個人資訊', description: '查看與編輯個人資料' },
  { key: 'security', title: '密碼與隱私', description: '變更密碼、查看登入紀錄' },
]

/** 帳號資訊首頁：個人摘要、登出、兩張入口卡片 */
export function AccountHomePage() {
  const { currentUser } = useCurrentUser()
  const { account } = useAccount(currentUser.id)
  const { tabs } = useAccountTabs()
  const active = useIsActiveTab()
  const [logoutOpen, setLogoutOpen] = useState(false)

  return (
    <Page>
      <Card className="flex items-center gap-6">
        <Avatar name={currentUser.name} src={account.avatar} size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-[20px] leading-7 font-bold">{currentUser.name}</p>
          <p className="text-[13px] leading-5 text-ink-2">{subtitleOf(currentUser, account.jobTitle)}</p>
        </div>
        <Button variant="secondary" className="h-11 px-4" onClick={() => setLogoutOpen(true)}>
          登出
        </Button>
      </Card>

      <div className="grid grid-cols-2 gap-6">
        {entries.map((entry) => (
          <Link
            key={entry.key}
            to={sectionTarget({ tabs }, entry.key)}
            className="flex items-center gap-3 rounded-lg border border-line bg-paper px-4 py-4 hover:bg-yellow-50"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded bg-teal-100">
              <FileText className="size-5" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] leading-6 font-bold">{entry.title}</span>
              <span className="block text-[13px] leading-5 text-ink-2">{entry.description}</span>
            </span>
            <ArrowRight className="size-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        ))}
      </div>

      {active && logoutOpen && <LogoutPendingDialog onClose={() => setLogoutOpen(false)} />}
    </Page>
  )
}
