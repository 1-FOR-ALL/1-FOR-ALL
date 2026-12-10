import { Navigate, useLocation, useRoutes, type Location } from 'react-router'
import { filesChildRoutes } from './childRoutes'
import { FILES_PATH } from './routes'
import { normalizePath } from './tabs/openTabs'
import { ActiveTabContext } from './tabs/activeTab'
import { useFilesTabs } from './tabs/useFilesTabs'

const HOME_KEY = FILES_PATH

function TabPage({ location }: { location: Location }) {
  return useRoutes(filesChildRoutes, location)
}

function locationOf(path: string, key: string): Location {
  const [pathname, search = ''] = path.split('?')
  return { pathname, search: search ? `?${search}` : '', hash: '', state: null, key }
}

/**
 * 檔案管理的頁面容器（掛在 /files 的 index 與萬用子路由 '*'，網址在模組內怎麼換都是同一個元件，不會重新掛載）：
 * 首頁與每個已開頁籤各保持一份掛載的頁面，只顯示目前頁籤，
 * 切換頁籤時搜尋、頁碼、勾選與未存的表單輸入都原樣保留；關閉頁籤即卸載。
 */
export function FilesTabsOutlet() {
  const location = useLocation()
  const { home, tabs, activeKey } = useFilesTabs()
  // 不存在的子頁（打錯或過期的連結）：不開頁籤，回到首頁上次的位置
  if (activeKey === null && normalizePath(location.pathname) !== FILES_PATH) return <Navigate to={home} replace />
  const currentKey = activeKey ?? HOME_KEY
  const entries = [{ key: HOME_KEY, path: home }, ...tabs]
  // 剛關閉的目前頁籤在換頁完成前不在清單裡，仍顯示它，避免畫面閃成空白
  if (!entries.some((tab) => tab.key === currentKey)) entries.push({ key: currentKey, path: location.pathname + location.search })

  return entries.map((tab) => {
    const active = tab.key === currentKey
    return (
      <div key={tab.key} data-tab={tab.key} hidden={!active}>
        <ActiveTabContext.Provider value={active}>
          <TabPage location={active ? location : locationOf(tab.path, tab.key)} />
        </ActiveTabContext.Provider>
      </div>
    )
  })
}
