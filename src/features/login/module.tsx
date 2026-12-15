import type { FeatureModule } from '../../app/featureModules'
import { loginPublicRoutes } from './routes'

/**
 * 登入模組：登入、強制變更密碼、忘記密碼、重設密碼都是不需登入的頁面，只註冊 publicRoutes。
 * 登入成功後呼叫共用外框的 useAuth().signIn，登入狀態不由本模組保存。
 */
export const featureModule: FeatureModule = {
  routes: {},
  publicRoutes: loginPublicRoutes,
}
