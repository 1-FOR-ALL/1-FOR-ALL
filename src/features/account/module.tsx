import type { FeatureModule } from '../../app/featureModules'
import { AccountLayout } from './AccountLayout'
import { AccountTabsOutlet } from './AccountTabsOutlet'

/**
 * 帳號資訊：/account 不在側欄選單，從側欄個人區的齒輪進入。
 * 目前 featureModules 只接受 navItems 裡的路徑，/account 要等共用外框支援模組註冊後才會生效（見 PR 說明）。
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
