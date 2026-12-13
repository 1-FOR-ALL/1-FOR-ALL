import { useLocation, useRoutes, type Location } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { accountChildRoutes } from './childRoutes'
import { ACCOUNT_PATH } from './routes'
import { ActiveTabContext } from './tabs/activeTab'
import { useAccountTabs } from './tabs/useAccountTabs'

const HOME_KEY = 'home'

function TabPage({ location }: { location: Location }) {
  return useRoutes(accountChildRoutes, location)
}

function locationOf(pathname: string, key: string): Location {
  return { pathname, search: '', hash: '', state: null, key }
}

/**
 * 帳號資訊的頁面容器（掛在 /account 的 index 與萬用子路由 '*'，網址在模組內怎麼換都是同一個元件，不會重新掛載）：
 * 首頁與每個已開區段各保持一份掛載的頁面，只顯示目前頁籤，
 * 切換頁籤時未存的表單輸入原樣保留；關閉頁籤即卸載。
 */
export function AccountTabsOutlet() {
  const location = useLocation()
  // 換使用者時重新掛載所有頁面，丟棄上一位使用者的未存輸入
  const { currentUser } = useCurrentUser()
  const { tabs, activeKey } = useAccountTabs()
  const currentKey: string = activeKey ?? HOME_KEY
  const entries: { key: string; path: string }[] = [{ key: HOME_KEY, path: ACCOUNT_PATH }, ...tabs]
  // 剛關閉的目前頁籤在換頁完成前不在清單裡，仍顯示它，避免畫面閃成空白
  if (!entries.some((tab) => tab.key === currentKey)) entries.push({ key: currentKey, path: location.pathname })

  return entries.map((tab) => {
    const active = tab.key === currentKey
    return (
      <div key={tab.key} data-tab={tab.key} hidden={!active}>
        <ActiveTabContext.Provider value={active}>
          <TabPage key={currentUser.id} location={active ? location : locationOf(tab.path, tab.key)} />
        </ActiveTabContext.Provider>
      </div>
    )
  })
}
