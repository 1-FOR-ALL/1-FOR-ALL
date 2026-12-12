## 1. 共用清單與模組路徑篩選

- [x] 1.1 Shared standalone page list（Standalone pages list lives next to navItems）：在 `src/types.ts` 新增 `StandalonePage { path; label; roles }`，在 `src/config/navItems.ts` 匯出 `standalonePages`，內容是 `/account`（帳號資訊，ALL）。完成後 `standalonePages` 含 `/account`，並且和 navItems 的路徑沒有交集。驗證：`src/app/featureModules.test.ts` 的清單測試通過。
- [x] 1.2 Modules register standalone page routes（Module route filter accepts both lists）：在 `src/app/featureModules.ts` 抽出並匯出 `pickAllowedRoutes(moduleName, routes, allowedPaths)`，`allowedPaths` 取 navItems 與 standalonePages 的路徑聯集；`/account` 的註冊會保留、不警告，不在清單的路徑照舊警告並略過，警告文字不變；同時更新 `FeatureModule.routes` 的註解。驗證：`src/app/featureModules.test.ts` 的表格案例（`/files`、`/account` 保留，`/unknown` 略過且 `console.warn` 一次）通過。[after: 1.1]

## 2. 路由產生與頁面標題

- [x] 2.1 Standalone page routes are generated and guarded（Route generation extracted to appRoutes）：新增 `src/app/appRoutes.tsx` 的 `buildAppRoutes({ navItems, standalonePages, moduleRoutes })`，依序產生 navItems 路由、standalonePages 路由（包上 `RequireRole`；已註冊時用模組的 element 與 children，未註冊時顯示 `PlaceholderPage`）以及 `*` → `NotFoundPage`。`src/router.tsx` 改用它，並移除寫死的 `/account` 路由。驗證：`src/app/appRoutes.test.tsx` 的三個情境通過，分別是已註冊頁面的 `/account/security` 子路徑、未註冊顯示「帳號資訊／建置中」、只開放 admin 時 employee 看到「沒有權限」。[after: 1.1]
- [x] 2.2 Standalone page title and tab accent（Page title reads standalonePages）：`getPageTitle` 改從 standalonePages 取標題，移除寫死的 `'/account'`；`src/lib/navigation.ts` 只更新 `getTabAccent` 的註解。驗證：`src/lib/pageTitle.test.ts` 的規格標題表格（`/account`、`/account/`、`/files`、`/account/security`、`/unknown`）與 `getTabAccent(navItems, '/account') === 'teal'` 都通過。[after: 1.1]

## 3. 文件與驗收

- [x] 3.1 更新 AGENTS.md 模組規則第 2 條和 `docs/conventions/module-guide.md`：routes 的 key 可以是 navItems 或 standalonePages 的路徑，角色沿用該清單，並舉 `/account` 為例。驗證：檢查內容，兩份文件都說明 standalonePages，且不再寫「key 必須是 navItems 已有的 path」。[after: 1.2]
- [x] 3.2 全部檢查通過：`npm test`、`npm run lint`、`npm run build`，以及 `npx prettier --no-semi --single-quote --print-width 140 --end-of-line auto --check` 檢查改動的檔案。驗證：所有指令都沒有錯誤。[after: 1.2, 2.1, 2.2, 3.1]
- [x] 3.3 瀏覽器手動確認：暫時把 `feature/account-info` 的 `src/features/account/` 放進工作區，執行 `npm run dev`，從側欄齒輪進入帳號資訊。確認頁面與子頁正常、頂部列沒有變化、主控台沒有略過 `/account` 的警告；刪掉 `src/features/account/` 後再確認顯示「帳號資訊 建置中」。暫時放進來的檔案不 commit。驗證：使用者在瀏覽器確認。[after: 3.2]
