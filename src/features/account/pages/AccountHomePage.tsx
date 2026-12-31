import { ArrowRight, FileText } from 'lucide-react'
import { startTransition } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../../auth/authContext'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Avatar, Card, Page } from '../components/ui'
import { profileOf, useProfile } from '../data/useProfile'
import { departmentText, subtitleOf } from '../profileText'
import type { SectionKey } from '../routes'
import { sectionTarget } from '../tabs/openTabs'
import { useAccountTabs } from '../tabs/useAccountTabs'

const entries: { key: SectionKey; title: string; description: string }[] = [
  { key: 'profile', title: '個人資訊', description: '查看與編輯個人資料' },
  { key: 'security', title: '密碼與隱私', description: '變更密碼、查看登入紀錄' },
]

/** 帳號資訊首頁：個人摘要、登出、兩張入口卡片 */
export function AccountHomePage() {
  const { currentUser } = useCurrentUser()
  // 職稱副標：後端模式讀取中、失敗時只顯示部門；頭像在讀取中、失敗時顯示姓名第一個字
  const view = useProfile(currentUser.id)
  const profile = profileOf(view)
  const { tabs } = useAccountTabs()
  const { signOut } = useAuth()
  const navigate = useNavigate()

  // 登出後到登入頁，不帶原本頁面：下一位登入者回首頁，不會被帶到前一位的帳號資訊。
  // 登出與換頁要在同一次更新生效：路由的換頁是 transition，登出也放進 transition 才會一起畫出來；
  // 否則登出先生效時，需登入守衛會在還停在 /account 時把它記成原本要去的頁面。
  const logout = () => {
    navigate('/login', { replace: true })
    startTransition(() => signOut())
  }

  return (
    <Page>
      <Card className="flex items-center gap-6">
        <Avatar
          name={currentUser.name}
          src={profile?.avatarUrl ?? null}
          size={64}
          onError={view.reportAvatarError}
          onLoad={view.reportAvatarLoad}
        />
        <div className="min-w-0 flex-1">
          <p className="text-[20px] leading-7 font-bold">{currentUser.name}</p>
          <p className="text-[13px] leading-5 text-ink-2">
            {profile ? subtitleOf(currentUser, profile.jobTitle) : departmentText(currentUser)}
          </p>
        </div>
        <Button variant="secondary" className="h-11 px-4" onClick={logout}>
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
    </Page>
  )
}
