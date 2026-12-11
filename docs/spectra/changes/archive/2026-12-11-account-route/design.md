## Context

模組在 `src/features/<模組>/module.tsx` 匯出 `featureModule`，由 `src/app/featureModules.ts` 用 `import.meta.glob` 載入。`featureModules` 只保留 key 在 `navItems` 裡的路由，其他路徑在開發模式下警告後略過。`src/router.tsx` 依 `navItems` 產生功能路由，每一條都包上 `RequireRole`；`/account` 則另外寫死成 `PlaceholderPage`。`src/lib/pageTitle.ts` 的 `getPageTitle` 先比對 navItems，再用寫死的 `'/account'` 回傳「帳號資訊」。`src/lib/navigation.ts` 的 `getTabAccent` 找不到 navItems 項目時回傳 teal。

帳號資訊模組（PR #22，`feature/account-info`）註冊的是 `'/account'`：element 為 `AccountLayout`，children 是 index 與 `'*'` 兩條，都交給 `AccountTabsOutlet`。這次只改共用外框，依 AGENTS.md 另開小 PR（issue #21）。登入機制共用外框（issue #23）之後也要讓 featureModules 支援「不需登入的頁面」。

## Goals / Non-Goals

**Goals:**

- 模組可以註冊不在側欄選單的頁面，角色權限由共用清單決定，子路由一併生效。
- 沒有模組註冊時，仍顯示建置中頁面。
- `/account` 的頂部列標題與頁籤色系維持現狀。
- 路由產生與路徑篩選可以用 vitest 測試，不需要瀏覽器。

**Non-Goals:**

- 不需登入的頁面（issue #23）：只保留 `StandalonePage` 可以加欄位的空間，這次不加。
- 不在側欄顯示 standalonePages，不改 `ProfileArea`、`TopBar`、`getTabAccent`。
- 不讓模組自己宣告角色。
- 不改帳號資訊模組；`getPageTitle` 的子路徑行為（`/account/security` 顯示「找不到頁面」）維持現狀，因為帳號資訊用 `useTopBarTabs()` 提供自己的頁籤。

## Decisions

### Standalone pages list lives next to navItems

在 `src/config/navItems.ts` 新增 `export const standalonePages: StandalonePage[]`，型別 `StandalonePage { path; label; roles }` 放在 `src/types.ts`，和 `NavItem` 並列。navItems.ts 本來就是「側欄與路由守衛的唯一設定來源」，把不在側欄的頁面放在同一個檔案，審核者一眼就能看到所有可進入的路徑和角色。

替代方案：
- 讓 `FeatureModule` 自己宣告 `roles`。缺點是模組可以自行開放權限，和「角色權限沿用選單項目」的規則不一致，所以不採用。
- 在 `NavItem` 加 `hidden: true`。缺點是側欄、紅點、所在頁判斷都要記得排除，影響範圍較大；standalone page 也不需要 `group`、`dot`。

### Route generation extracted to appRoutes

新增 `src/app/appRoutes.tsx`，匯出 `buildAppRoutes(options)`：傳入 `navItems`、`standalonePages`、`moduleRoutes`，回傳 AppLayout 底下的 children（`RouteObject[]`）。順序是 navItems 路由、standalonePages 路由，最後加上 `*` → `NotFoundPage`。`src/router.tsx` 只負責用它建立 `createBrowserRouter`，並包上 `AppLayout`。

因為 `router.tsx` 一匯入就呼叫 `createBrowserRouter`，測試環境沒有 window，所以抽出純函式才能測試。替代方案是測試時自己組路由（簽核測試的做法），但那樣測不到共用的產生邏輯。

### Module route filter accepts both lists

把 `featureModules.ts` 的篩選抽成匯出的純函式 `pickAllowedRoutes(moduleName, routes, allowedPaths)`，回傳保留的路由，不允許的路徑照舊在開發模式警告。`allowedPaths` 是 navItems 與 standalonePages 的路徑聯集。警告文字維持原樣（`[featureModules] <模組> 註冊了不存在於 navItems 的路徑 <path>，已略過`），避免組員搜尋舊訊息找不到。`FeatureModule.routes` 的註解改成「key = navItems 或 standalonePages 的 path」。

### Page title reads standalonePages

`getPageTitle` 先比對 navItems，再比對 standalonePages，都用去掉結尾斜線後的完全相符；找不到就回傳「找不到頁面」。移除寫死的 `'/account'`。`getTabAccent` 不改，只把註解裡的 `/account` 舉例改成「standalonePages」。

## Implementation Contract

**Behavior**

- 模組註冊 `/account`：從齒輪進入時顯示模組 element；`/account/<子路徑>` 由模組 children 比對。開發模式主控台不再出現略過 `/account` 的警告。
- 沒有模組註冊 `/account`：顯示 `PlaceholderPage title="帳號資訊"`（「建置中，敬請期待。」）。
- standalone page 的角色不包含目前使用者時，顯示 `ForbiddenPage`。
- 模組註冊兩份清單都沒有的路徑：該路由被略過並警告，同模組的其他路由照常生效。

**Interface / data shape**

- `src/types.ts`：`export interface StandalonePage { path: string; label: string; roles: Role[] }`
- `src/config/navItems.ts`：`export const standalonePages: StandalonePage[] = [{ path: '/account', label: '帳號資訊', roles: ALL }]`
- `src/app/featureModules.ts`：`export function pickAllowedRoutes(moduleName: string, routes: FeatureModule['routes'], allowedPaths: ReadonlySet<string>): FeatureModule['routes']`；`featureModules`、`moduleRoutes` 的對外形狀不變。
- `src/app/appRoutes.tsx`：`export function buildAppRoutes(options: { navItems: NavItem[]; standalonePages: StandalonePage[]; moduleRoutes: Record<string, Pick<RouteObject, 'element' | 'children'>> }): RouteObject[]`
- `src/lib/pageTitle.ts`：`getPageTitle(pathname: string): string` 簽名不變。

**Failure modes**

- 不允許的路徑只在開發模式警告，正式版靜默略過（與現狀相同）。
- navItems 與 standalonePages 重複的路徑不做執行期檢查，由測試確保兩份清單沒有交集。

**Acceptance criteria**

- `src/app/featureModules.test.ts`：`pickAllowedRoutes` 保留 `/files`、`/account`，略過 `/unknown` 並呼叫 `console.warn` 一次；standalonePages 與 navItems 的路徑沒有交集；standalonePages 含 `/account`。
- `src/app/appRoutes.test.tsx`：以 `createMemoryRouter` 與 `renderToString` 渲染 `buildAppRoutes` 的結果（以簡單的 layout 取代 AppLayout），驗證規格中「已註冊與子路徑」「未註冊顯示建置中」「角色不符顯示沒有權限」三個情境。
- `src/lib/pageTitle.test.ts`：規格中的標題表格；`getTabAccent(navItems, '/account')` 為 `'teal'`。
- `npm test`、`npm run lint`、`npm run build`、prettier 檢查通過。
- 手動：在本機暫時把 `feature/account-info` 的 `src/features/account/` 放進工作區，`npm run dev`，從齒輪進入帳號資訊，確認頁面與子頁正常、主控台沒有略過警告；確認完移除，不 commit。

**Scope boundaries**

- In scope：`src/types.ts`、`src/config/navItems.ts`、`src/app/featureModules.ts`、`src/app/appRoutes.tsx`、`src/router.tsx`、`src/lib/pageTitle.ts`、`src/lib/navigation.ts`（只改註解）、上述測試檔、AGENTS.md、`docs/conventions/module-guide.md`。
- Out of scope：`src/features/`、側欄、頂部列、`src/auth/`、`src/main.tsx`、登入相關欄位。

## Risks / Trade-offs

- [PR #22 的模組註解寫著「要等共用外框支援」] → 這個 PR 合併後，在 #22 另外更新註解並補「從齒輪進入」的整合測試，不在本 PR 處理。
- [#23 之後要加「不需登入」，可能再改 `StandalonePage` 與 `buildAppRoutes`] → 兩者都是集中的一處，加欄位不影響現有模組。
- [`src/types.ts`、`navItems.ts` 是共用檔，可能和其他組員的 PR 衝突] → 只新增匯出、不改既有項目，衝突時保留兩邊。
