# 新增功能模組：完整範例

規則摘要見根目錄的 `AGENTS.md`。這份文件示範一個最小但完整的模組：在「檔案管理」（`/files`）放一個列表頁與「上傳檔案」子頁，並在頂部列顯示頁籤。

把下面四個檔案原樣建立在 `src/features/files/`，不需要修改任何共用檔案，打開 `/files` 就會看到它取代「建置中」。

## 運作方式

```
src/features/files/module.tsx   ← 匯出 featureModule，宣告 '/files' 的路由
        │  （src/app/featureModules.ts 自動載入）
        ▼
router.tsx 把 '/files' 換成 FilesLayout，並沿用 navItems 裡「檔案管理」的角色權限
        ▼
FilesLayout 呼叫 useTopBarTabs() → 頂部列顯示「檔案管理｜上傳檔案」頁籤
        ▼
<Outlet /> 顯示子路由：index → FileListPage、new → UploadFilePage
```

## 1. `src/features/files/module.tsx`

只放註冊資料，元件寫在其他檔案（讓 React 的熱更新正常運作）。

```tsx
import type { FeatureModule } from '../../app/featureModules'
import { FileListPage } from './FileListPage'
import { FilesLayout } from './FilesLayout'
import { UploadFilePage } from './UploadFilePage'

export const featureModule: FeatureModule = {
  routes: {
    // key 必須是 src/config/navItems.ts 的 navItems 或 standalonePages 已有的 path
    '/files': {
      element: <FilesLayout />,
      children: [
        { index: true, element: <FileListPage /> },
        { path: 'new', element: <UploadFilePage /> },
      ],
    },
  },
}
```

## 2. `src/features/files/FilesLayout.tsx`

模組版面：決定頂部列有哪些頁籤，並用 `<Outlet />` 顯示目前的子頁面。

```tsx
import { useMemo } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'

export function FilesLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const onNew = pathname === '/files/new'

  // tabs 要用 useMemo 包起來，避免每次渲染都重設頂部列
  const tabs = useMemo<TopBarTab[]>(() => {
    const list: TopBarTab[] = [{ id: 'list', label: '檔案管理', selected: !onNew, onSelect: () => navigate('/files') }]
    if (onNew) {
      list.push({ id: 'new', label: '上傳檔案', selected: true, onSelect: () => navigate('/files/new'), onClose: () => navigate('/files') })
    }
    return list
  }, [onNew, navigate])

  useTopBarTabs(tabs)

  return <Outlet />
}
```

想讓頁籤在切換、重新整理後保留（例如同時開多個編輯頁），請參考 `src/features/broadcasts/` 的做法：模組自己把開啟中的頁籤存在 sessionStorage，再交給 `useTopBarTabs`。

選中頁籤的頂端色條由頂部列依網址所屬的側欄群組自動決定（個人作業：`yellow-400`；工作台、公司共用及其他：`teal-400`），模組不必、也不能在 `useTopBarTabs` 自己設定顏色。

側欄選中項目底色（個人作業：`yellow-200`；其他：`teal-200`）與共用 `ContentTabs` 選中頁籤底線（個人作業：`yellow-400`；其他：`teal-400`）也依同一套群組規則自動換色，模組不必設定。特殊情況需要固定顏色時，`ContentTabs` 可傳 `accent="teal"` 或 `accent="yellow"`。

## 3. `src/features/files/FileListPage.tsx`

```tsx
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

export function FileListPage() {
  const navigate = useNavigate()
  return (
    <section className="flex flex-col gap-4 p-8">
      <div>
        <Button onClick={() => navigate('/files/new')}>上傳檔案</Button>
      </div>
      <EmptyState title="目前沒有檔案" />
    </section>
  )
}
```

## 4. `src/features/files/UploadFilePage.tsx`

```tsx
import { TextField } from '../../components/ui/TextField'

export function UploadFilePage() {
  return (
    <section className="p-8">
      <TextField label="檔案名稱" className="w-80" />
    </section>
  )
}
```

## 不在側欄選單的頁面

有些頁面不放在側欄選單，例如從側欄個人區齒輪進入的帳號資訊（`/account`）。這類頁面登記在 `src/config/navItems.ts` 的 `standalonePages`：

```ts
export const standalonePages: StandalonePage[] = [
  // 帳號資訊：由側欄個人區的齒輪按鈕進入
  { path: '/account', label: '帳號資訊', roles: ALL },
]
```

- 模組註冊方式和選單頁面相同：在 `featureModule.routes` 用 `'/account'` 當 key，子路由一併生效。
- 路由守衛依該項目的 `roles`（以及選用的 `departmentRoles`，見下方「只開放特定部門的角色」）判斷；沒有模組註冊時顯示「建置中」。
- 頂部列標題用 `label`（只比對完整路徑；子頁面標題請用 `useTopBarTabs()` 提供），頁籤色系固定為 teal。
- 這類頁面不會出現在側欄，也不會有紅點。
- 新增項目要修改共用檔案 `navItems.ts`，請另開小 PR。路徑不可和 `navItems` 重複。

## 只開放特定部門的角色

`roles` 不分部門。要開放給某個部門的某個角色（例如人資部主管，而不是所有主管），在 `navItems` 或 `standalonePages` 的項目加上 `departmentRoles`：

```ts
const HR_MANAGER: DepartmentRole[] = [{ role: 'manager', department: 'hr' }]

{ group: '系統管理', label: '人員帳號', path: '/admin', roles: ADMIN, departmentRoles: HR_MANAGER, dot: 'teal-300' },
```

- 符合 `roles`，或角色與部門都符合 `departmentRoles` 的任一項，就看得到側欄項目、也能進入路由（子路由沿用）。
- 依使用者「目前」的角色與部門判斷；人員改任其他部門或改成員工，就會失去權限。
- 模組裡要依同樣規則判斷時，用 `src/auth/access.ts` 的 `canAccessPage(page, currentUser)`。
- 修改 `navItems.ts` 屬於共用檔案修改，請另開小 PR。

## 不需登入的頁面（登入、忘記密碼）

網站分成兩層：側欄選單與 `standalonePages` 的頁面都**需要登入**，未登入的人開這些頁面會被導到 `/login`；不需登入的頁面登記在 `src/config/navItems.ts` 的 `publicPages`：

```ts
export const publicPages: PublicPage[] = [
  { path: '/login', label: '登入' },
  { path: '/forgot-password', label: '忘記密碼' },
  { path: '/reset-password', label: '重設密碼' },
]
```

模組用 `featureModule.publicRoutes`（格式和 `routes` 相同）註冊這些頁面，子頁面放在 `children`：

```tsx
// src/features/login/module.tsx
export const featureModule: FeatureModule = {
  routes: {},
  publicRoutes: {
    '/login': {
      element: <LoginLayout />, // 內含 <Outlet />
      children: [
        { index: true, element: <LoginPage /> },
        { path: 'change-password', element: <ChangePasswordPage /> }, // /login/change-password
      ],
    },
  },
}
```

- 這些頁面不在共用版面裡（沒有側欄、頂部列、橫幅），也**不包任何模組的 Provider**，所以不能呼叫 `useCurrentUser()`。
- 讀寫登入狀態用 `useAuth()`（`src/auth/authContext.ts`）：`userId`（未登入為 `null`）、`signIn(userId)`、`signOut()`。
- 被導到 `/login` 時，原本要去的頁面放在 router location state 的 `from`。登入成功後用 `safeRedirectTarget(location.state)`（`src/auth/signInRedirect.ts`）取得要回去的路徑，它只接受站內路徑，沒有就回首頁：

  ```tsx
  const { signIn } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  // 驗證成功後
  signIn(user.id)
  navigate(safeRedirectTarget(location.state), { replace: true })
  ```

- `publicPages` 以外的路徑寫在 `publicRoutes` 會被略過；`publicPages` 的路徑寫在 `routes` 也會被略過，開發模式下 console 會警告。
- 沒有模組註冊 `/login` 時，共用外框顯示備用登入頁（「登入功能建置中」，選一位使用者登入）；其他沒註冊的頁面顯示「建置中」與登入連結。
- 新增項目要修改共用檔案 `navItems.ts`，請另開小 PR。

## 需要全站狀態或橫幅時

- **Provider**：在 `featureModule` 加 `Provider: FilesProvider`，它會包住所有需要登入的頁面（側欄選單與 `standalonePages`），這些頁面都讀得到；不需登入的頁面（`publicPages`）不會包它。切換使用者時 Provider 不會重新建立，記憶體中的資料會保留，請用 `useCurrentUser()` 依身分篩選。離開需登入的頁面時（登出，或打開 `/login` 等 `publicPages` 的頁面），Provider 會卸載，記憶體中的資料會被清掉。不要依賴其他模組的 Provider。
- **Banner**：加 `Banner: FilesBanner`，會顯示在整個版面最上方。根元素加 `data-app-banner`、高度用 `h-(--spacing-banner)`，不顯示時回傳 `null`，側欄會自動排在它下方。

## 提供使用者通知

模組可以在 `featureModule` 提供 `useNotifications`，由側欄鈴鐺將結果和既有通知合併，依時間排序。每筆通知需要固定且在模組內唯一的 `id`、`title` 與 ISO 8601 `time`，也可以提供 `detail` 與 `message`。

通知 hook 在模組的 Provider 內執行。它應只回傳目前使用者有權查看的項目，沒有通知時回傳空陣列。鈴鐺會在切換身分時關閉清單，並為新身分重新取得通知。已讀狀態保存在當次頁面。

### 後端模式的通知（`notificationTypes`）

後端模式（設定了 `VITE_API_BASE_URL`）下，所有模組的通知都存在後端同一張表，由鈴鐺統一讀取 `GET /api/notifications`（最近 30 筆），打開鈴鐺時送 `PUT /api/notifications/read-all` 標成已讀。**模組不要自己讀 `/api/notifications`**，也不要在 `useNotifications` 回傳後端的通知，否則同一則會出現兩次。

模組只需要在 `featureModule` 用 `notificationTypes` 宣告「自己負責的通知種類怎麼顯示」。key 是後端通知的 `type`，函式收到一則 `BackendNotification`（`id`、`type`、`title`、`targetId`、`data`、`actor`、`isRead`、`createdAt`），回傳 `{ title, detail?, message? }`：

```tsx
// src/features/files/module.tsx
import type { BackendNotification, FeatureModule } from '../../app/featureModules'

function fileDispatched(notice: BackendNotification) {
  const count = typeof notice.data.count === 'number' ? notice.data.count : 1
  return {
    title: `${notice.actor?.name ?? '有人'} 派發了 ${count} 個檔案給你`,
    detail: '檔案管理｜個人檔案區',
    message: notice.title, // 後端的 title 是第一個檔案的檔名
  }
}

export const featureModule: FeatureModule = {
  routes: { /* … */ },
  useNotifications: useFilesNotifications, // 兩種模式都會合併；後端已有的通知種類不要在這裡回傳
  notificationTypes: { file_dispatched: fileDispatched },
}
```

- 沒有模組註冊的 `type`，或函式回傳 `null`、拋錯時，鈴鐺直接用後端的 `title` 當標題。
- 函式必須是純計算，不能呼叫 hook。`data` 的內容依 `type` 而不同，讀取前先檢查型別。
- 兩個模組註冊同一個 `type` 時，採用資料夾名稱排序較後的模組，開發模式會在主控台警告。
- 示範模式不會用到 `notificationTypes`，示範資料的通知仍由 `useNotifications` 提供。後端沒有通知種類、由模組自己資料算出的通知（例如出缺勤的審核結果），兩種模式都可以繼續用 `useNotifications` 回報。

## 回報側欄紅點

側欄項目的紅點（有待處理事項）可以由模組依即時狀態決定，不必改 `src/mocks/pendingCounts.ts` 或側欄程式碼。在 `featureModule` 加上 `usePendingCount`：

```tsx
// src/features/files/module.tsx
import { useCurrentUser } from '../../auth/currentUserContext'
import type { FeatureModule } from '../../app/featureModules'

function usePendingCount() {
  const { currentUser } = useCurrentUser()
  // 例：計算等待目前使用者處理的筆數（實際資料可來自本模組的 context）
  const waiting = currentUser.role === 'admin' ? 3 : 0
  return { '/files': waiting }
}

export const featureModule: FeatureModule = {
  routes: { '/files': { element: <FilesLayout />, children: [/* … */] } },
  usePendingCount,
}
```

- 它是 React hook，由系統為你的模組建立的回報元件在元件頂層呼叫（不會在迴圈或條件裡呼叫）。這個元件在所有模組 Provider 之內，可以使用 `useCurrentUser()` 和本模組 Provider 的 context；狀態一變，紅點就跟著更新。
- 回傳「路徑 → 數量」，key 只能是本模組 `routes` 裡的路徑；其他路徑會被略過，開發模式下 console 會警告一次。
- 數量大於 0 顯示紅點，0 不顯示。
- **沒回報的路徑沿用 `mockPendingCounts` 的值**；同一路徑兩邊都有值時以模組回報的為準。所以要讓 mock 的紅點消失，必須回報 0，不能只是不回報：

  | 路徑       | mock 值 | 模組回報 | 紅點              |
  | ---------- | ------- | -------- | ----------------- |
  | /messages  | 3       | 沒回報   | 顯示（沿用 mock） |
  | /approvals | 5       | 0        | 不顯示            |
  | /tasks     | 沒有    | 2        | 顯示              |

- hook 必須純讀取、不可拋錯，也不要在裡面發 API 請求或改狀態，否則整個側欄都會受影響。

## 檢查清單

- [ ] 所有檔案都在 `src/features/<模組>/` 底下
- [ ] `git diff --stat` 沒有出現 `AGENTS.md` 列出的共用檔案
- [ ] 頁籤只透過 `useTopBarTabs()` 提供
- [ ] 需要側欄紅點時用 `usePendingCount` 回報，沒有改 `src/mocks/pendingCounts.ts`
- [ ] 顏色、間距用 tokens，沒有寫死色碼
- [ ] `npm run build`、`npm run lint` 通過
