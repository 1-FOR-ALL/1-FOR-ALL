import { useLocation, useRoutes, type Location } from 'react-router'
import { approvalChildRoutes } from './approvalRoutes'
import { ApprovalsLoadGate } from './components/LoadState'
import { APPROVALS_PATH } from './routes'
import { ActiveTabContext } from './tabs/activeTab'
import { useOpenTabs } from './tabs/useOpenTabs'

const HOME_KEY = APPROVALS_PATH

function TabPage({ location }: { location: Location }) {
  return useRoutes(approvalChildRoutes, location)
}

/**
 * 文件簽核的頁面容器（掛在 /approvals 的萬用子路由 '*'，網址在模組內怎麼換都是同一個元件，不會重新掛載）：
 * 模組首頁與每個已開頁籤各保持一份掛載的頁面，只顯示目前頁籤，
 * 切換頁籤時搜尋文字、篩選、頁碼與未存的表單輸入都原樣保留；關閉頁籤即卸載。
 */
export function ApprovalTabsOutlet() {
  const location = useLocation()
  const { tabs, activeKey } = useOpenTabs({ track: false })
  const currentKey = activeKey ?? HOME_KEY
  const entries = [{ key: HOME_KEY, path: APPROVALS_PATH }, ...tabs]
  // 剛關閉的目前頁籤在換頁完成前不在清單裡，仍顯示它，避免畫面閃成空白
  if (!entries.some((tab) => tab.key === currentKey)) entries.push({ key: currentKey, path: location.pathname })

  return (
    <ApprovalsLoadGate>
      {entries.map((tab) => {
        const active = tab.key === currentKey
        const tabLocation: Location = active ? location : { pathname: tab.path, search: '', hash: '', state: null, key: tab.key }
        return (
          <div key={tab.key} data-tab={tab.key} hidden={!active}>
            <ActiveTabContext.Provider value={active}>
              <TabPage location={tabLocation} />
            </ActiveTabContext.Provider>
          </div>
        )
      })}
    </ApprovalsLoadGate>
  )
}
