## Context

- 現況：`main.tsx` 由外到內是 `CurrentUserProvider` → 各模組 `Provider`（資料夾字母序）→ `PendingCountsProvider` → `RouterProvider`；`router.tsx` 只有一個 `/` 路由，element 是 `AppLayout`，children 由 `buildAppRoutes`（`src/app/appRoutes.tsx`）依 navItems、standalonePages、moduleRoutes 產生，每頁包 `RequireRole`。
- `CurrentUserProvider` 從 localStorage `eip.devUserId` 讀使用者，讀不到就用管理員（`DEFAULT_USER_ID`），所以永遠「已登入」。
- 公告、廣播、留言板、通訊四個模組的 Provider／`usePendingCount` 會呼叫 `useCurrentUser()`；它們包在整個路由外，若允許未登入就會拋錯。
- 模組測試（account、files、approvals 的 mountApp／renderApp）自己塞 `CurrentUserContext.Provider` 值（含 `setCurrentUserId`），並直接用 `buildAppRoutes` + `AppLayout` 組路由，不經過 `router.tsx`。
- #24（`feature/login`）的頁面路徑：`/login`、`/login/change-password`、`/forgot-password`（含 `/sent`、`/mail`）、`/reset-password`；它有自己的 LoginService 與 signedInUserId，本變更不搬進來。
- 團隊已同意：升級後每位開發者要先登入一次；#24 合併前用共用外框的備用登入頁（方案 A）。

## Goals / Non-Goals

**Goals:**

- 提供「未登入」狀態與 `useAuth()`，讓 #24 之後能呼叫 `signIn`／`signOut`。
- 路由分成需登入層與不需登入層；未登入進需登入頁會導向 `/login` 並記住原頁。
- 模組 Provider 與側欄紅點只在需登入層內，未登入時不會因 `useCurrentUser()` 出錯。
- 模組可用 `publicRoutes` 註冊不需登入頁面；#24 合併前有備用登入頁可用。
- 現有模組程式與測試不用改。

**Non-Goals:**

- 不搬 #24 的 LoginService、密碼資料、強制改密碼流程。
- 不處理「已登入的人進 `/login`」（交給 #24 的登入頁決定）。
- 不做 #22 帳號資訊的真登出按鈕（#23、#24 都合併後另開小 PR）。
- 不做跨分頁同步登入狀態（另一個分頁登出不會即時反映）。
- 不做 `?redirect=` 參數；原頁只放在 router location state。

## Decisions

### 登入狀態存 eip.auth.v1、不沿用 eip.devUserId

localStorage 鍵 `eip.auth.v1` 存登入者 id 的十進位字串；對不到 mock 使用者就是未登入。不搬移舊鍵：舊鍵代表「開發用切換」，不是登入；搬移會讓所有人直接跳過登入頁，看不到登入流程。替代方案「讀不到就預設管理員」被否決，因為那等於沒有未登入狀態。讀寫沿用 `src/lib/localPreferences.ts` 的 `readLocalPreference`／`writeLocalPreference`（封鎖時不拋錯），登出需要新增一個同樣吞錯的移除函式。

### AuthProvider 放在路由外、CurrentUserContext 只在需登入層提供

`main.tsx` 只剩 `AuthProvider`（取代原 `CurrentUserProvider` 的角色）包 `RouterProvider`，所以 `useAuth()` 在任何頁面可用。`CurrentUserContext` 改由需登入層的守衛元件 `RequireAuth` 提供：已登入時以 `{ currentUser, setCurrentUserId: signIn }` 包住子樹；未登入時回傳 `<Navigate to="/login" replace state={{ from }} />`，`from` = `pathname + search + hash`。`useCurrentUser()` 的型別不變，模組測試直接塞 context 值的寫法照常可用；錯誤訊息改為「useCurrentUser 只能在需登入的頁面使用」（原訊息提到的 `CurrentUserProvider` 已移除）。替代方案「`useCurrentUser()` 未登入回傳 null」被否決：要改所有模組。

### 模組 Provider 移入需登入層並保持掛載

新增 `ModuleProviders` 元件（`src/app/`），把原本 `main.tsx` 的 `reduceRight` 包法（字母序、第一個最外層、`PendingCountsProvider` 最內層）搬進來。需登入層的 element 依序是 `RequireAuth` → `ModuleProviders` → `AppLayout`。換使用者時不加 key、不重建 Provider：目前大家用角色切換「員工送出、主管簽核」來展示流程，重建會清掉模組記憶體中的資料。這推翻了討論階段「換人登入 Provider 重建」的建議；模組本來就以 `useCurrentUser()` 依身分篩選資料，不需重建。離開需登入層時（登出，或已登入的人打開 `/login` 等 publicPages 的頁面），需登入層整個卸載，Provider 與其記憶體中的資料隨之清空；已登入的人進 `/login` 是否要保留資料由 #24 決定。

### 路由樹由 buildRootRoutes 產生

`src/app/appRoutes.tsx` 新增 `buildRootRoutes`，回傳兩個兄弟路由：需登入層 `{ path: '/', element: <SignedInShell/>, children: buildAppRoutes(...) }`，以及不需登入層（無 path 的 layout 路由，element 只是 `<Outlet />`，children 是每個 publicPages 項目）。`buildAppRoutes` 的簽名與行為不變（模組測試在用）。`router.tsx` 改成 `createBrowserRouter(buildRootRoutes(...))`。React Router 依路徑比對排序，`/login` 會比 `/` 底下的 `*` 優先。

### publicPages 清單與 publicRoutes 註冊比照 standalonePages

`publicPages: PublicPage[]`（`{ path, label }`）放在 `src/config/navItems.ts`，型別放 `src/types.ts`。`FeatureModule` 新增選用的 `publicRoutes`，格式同 `routes`；`featureModules.ts` 用既有的 `pickAllowedRoutes` 過濾，但警告文字要能指出清單名稱（`navItems` 或 `publicPages`），因此 `pickAllowedRoutes` 增加一個清單名稱參數，`routes` 的警告文字維持原樣。匯出 `modulePublicRoutes`（路徑 → 路由）。只列頂層路徑（`/login` 等），子頁面（例如 `/login/change-password`）由模組在 children 宣告。

### 備用登入頁放在 src/pages、沒有模組註冊才使用

`/login` 沒有模組註冊時用 `FallbackSignInPage`（`src/pages/`）：標題「登入功能建置中」、使用者下拉（同角色切換器的顯示格式：姓名｜角色｜部門）、「登入」按鈕，使用共用 UI 元件（`Select`、`Button`）與 design tokens。其他沒註冊的 publicPages 用 `PublicPlaceholderPage`：標題、「建置中，敬請期待。」、前往 `/login` 的連結。`from` 只接受以 `/` 開頭且不是 `//` 開頭的字串，避免導到外站。所有建置模式都顯示（#24 合併前正式環境也需要能登入）。

## Implementation Contract

**行為：**

- 未登入開任何需登入頁 → 網址變 `/login`（取代歷史），location state `from` 為原本完整路徑；看不到側欄、頂部列。
- 備用登入頁按「登入」→ 以選中的使用者登入，回到 `from`（合法時）或 `/`。
- 已登入的使用者和現在一樣使用網站；角色切換器換人後模組資料不消失。
- 開 `/forgot-password`、`/reset-password`（未註冊）看到建置中頁與登入連結。

**介面：**

- `src/auth/`：`AuthProvider`、`useAuth(): { userId: number | null; signIn(userId: number): void; signOut(): void }`、`RequireAuth`（需登入守衛，提供 `CurrentUserContext`）。`useCurrentUser()` 與 `CurrentUserContextValue` 不變。
- `src/config/navItems.ts`：`publicPages`；`src/types.ts`：`PublicPage { path: string; label: string }`。
- `src/app/featureModules.ts`：`FeatureModule.publicRoutes?`、`modulePublicRoutes`、`pickAllowedRoutes(moduleName, routes, allowedPaths, listName = 'navItems')`（`listName` 只影響警告文字，預設 `navItems` 讓既有呼叫不用改）。
- `src/app/appRoutes.tsx`：`buildRootRoutes({ navItems, standalonePages, publicPages, moduleRoutes, modulePublicRoutes, Providers?, Layout? })`：`Providers` 預設 `ModuleProviders`、`Layout` 預設 `AppLayout`，只供測試替換；`buildAppRoutes` 不變。
- `src/app/ModuleProviders.tsx`：`ModuleProviders({ children })`。

**失敗模式：** localStorage 封鎖時登入只在本次頁面有效、不拋錯；存的 id 不合法視為未登入；`signIn` 收到不存在的 id 不做事；`from` 不合法時回首頁。

**驗收：** `npm run build`、`npm run lint`、`npm run test` 全過；新增測試涵蓋 specs 的情境（登入狀態讀寫、`useAuth`、導向與 `from`、備用登入頁、publicRoutes 過濾、不需登入頁不掛模組 Provider、換人不重建 Provider）；手動以 `npm run dev` 走一次：清掉 localStorage → 開 `/approvals` → 被導到 `/login` → 選主管登入 → 回到 `/approvals`。

**範圍：** 只改共用檔案（`src/auth/`、`src/app/`、`src/router.tsx`、`src/main.tsx`、`src/config/navItems.ts`、`src/types.ts`、`src/pages/`）與 `docs/conventions/module-guide.md`、`AGENTS.md`（只改 Provider 註解一行）；不改 `src/features/` 任何檔案、不改 `src/components/`（角色切換器透過 `setCurrentUserId` 自然變成登入）。

## Risks / Trade-offs

- [模組 Provider 現在在 RouterProvider 裡，若某模組 Provider 依賴「在路由外」的假設] → 目前沒有 Provider 讀取路由外的東西；在路由內只是多了可用的 router hooks。以完整測試與手動檢查每個側欄頁面確認。
- [每位開發者升級後要重新登入一次] → 團隊已同意；PR 說明寫清楚。
- [#24 目前用 `routes` 或自訂方式掛登入頁，合併後要改用 `publicRoutes`] → 在 PR 說明與 module-guide 寫出 `publicRoutes` 範例，通知 #24 作者。
- [備用登入頁在正式環境可任選身分登入] → 後端尚未完成、全部是 mock，可接受；#24 合併後備用頁自動不再使用。

## Migration Plan

1. 合併本 PR 後，開發者第一次打開網站會到 `/login`，選人登入一次即可。
2. #24 rebase 到新 dev，改在 module.tsx 用 `publicRoutes` 註冊 `/login`、`/forgot-password`、`/reset-password`，登入成功時呼叫 `useAuth().signIn`、並讀 location state `from`。
3. 回復方式：revert 本 PR 即可，localStorage 的 `eip.auth.v1` 不影響舊版本。
