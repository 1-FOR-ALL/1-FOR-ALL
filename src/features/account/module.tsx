import type { FeatureModule } from '../../app/featureModules'
import { AccountLayout } from './AccountLayout'
import { AccountTabsOutlet } from './AccountTabsOutlet'

/**
 * 帳號資訊：/account 不在側欄選單，從側欄個人區的齒輪進入。
 * /account 登記在 src/config/navItems.ts 的 standalonePages，可進入的角色沿用那裡的設定。
 */
export const featureModule: FeatureModule = {
  routes: {
    '/account': {
      element: <AccountLayout />,
      // /account 本身（index）與底下所有網址（'*'）都交給同一種元件 AccountTabsOutlet，
      // 它再依已開頁籤各自比對 childRoutes.tsx 的子頁面；切換頁籤時背景頁籤不會被重新掛載。
      children: [
        { index: true, element: <AccountTabsOutlet /> },
        { path: '*', element: <AccountTabsOutlet /> },
      ],
    },
  },
}
