## 1. 登入狀態

- [x] 1.1 依「登入狀態存 eip.auth.v1、不沿用 eip.devUserId」與「AuthProvider 放在路由外、CurrentUserContext 只在需登入層提供」，在 `src/auth/` 新增 `AuthProvider` 與 `useAuth()`：滿足 Signed-in user is persisted in local storage（存的值合法才算登入、不讀 `eip.devUserId`、封鎖儲存不拋錯）與 Auth hook signs in and out（`signIn` 不存在的 id 不做事、`signOut` 移除存值）；在 `src/lib/localPreferences.ts` 加入吞錯的移除函式。驗證：新增 `src/auth/auth.test.tsx`，以 spec 的 stored values 表與「Sign in, ignore unknown id, sign out」「Blocked storage keeps the session in memory」情境寫測試並通過 `npm run test`。
- [x] 1.2 新增 `RequireAuth` 守衛：滿足 Pages that require sign-in redirect signed-out visitors（未登入以 replace 導向 `/login`，state `from` = path+query+hash）與 Current user is available only on pages that require sign-in（已登入時提供 `CurrentUserContext`，`setCurrentUserId` 等同 `signIn`，`useCurrentUser()` 型別不變、錯誤訊息改為「useCurrentUser 只能在需登入的頁面使用」）。驗證：`src/auth/auth.test.tsx` 加入「Signed-out visitor is sent to the sign-in page」與「Role switcher signs in as the chosen user」測試並通過。[after: 1.1]

## 2. 不需登入頁面清單與註冊

- [x] 2.1 依「publicPages 清單與 publicRoutes 註冊比照 standalonePages」，在 `src/types.ts` 新增 `PublicPage`、在 `src/config/navItems.ts` 新增 `publicPages`（`/login` 登入、`/forgot-password` 忘記密碼、`/reset-password` 重設密碼），滿足 Shared public page list。驗證：`src/app/featureModules.test.ts` 加入測試，確認清單內容且路徑不與 navItems、standalonePages 重複。
- [x] 2.2 在 `src/app/featureModules.ts` 新增 `FeatureModule.publicRoutes`、`modulePublicRoutes`，`pickAllowedRoutes` 增加清單名稱參數，滿足 Modules register public page routes（`publicRoutes` 只留 publicPages 路徑、其他路徑警告 `註冊了不存在於 publicPages 的路徑`；`routes` 的警告文字不變）。驗證：`src/app/featureModules.test.ts` 以 spec 的 public route keys 表寫測試並通過，既有測試不改斷言也通過。[after: 2.1]

## 3. 路由兩層與模組 Provider

- [x] 3.1 依「模組 Provider 移入需登入層並保持掛載」，新增 `src/app/ModuleProviders.tsx`，以原 `main.tsx` 的順序包覆模組 Provider 與 `PendingCountsProvider`，滿足 Module providers wrap only pages that require sign-in（不需登入頁不掛模組 Provider、換使用者不重建）。驗證：`src/app/appRoutes.test.tsx` 加入「Sign-in page renders without module providers」與「Module state survives a user switch」測試並通過。[after: 1.2]
- [x] 3.2 依「路由樹由 buildRootRoutes 產生」與「備用登入頁放在 src/pages、沒有模組註冊才使用」，在 `src/app/appRoutes.tsx` 新增 `buildRootRoutes`（需登入層：`RequireAuth` → `ModuleProviders` → `AppLayout` → `buildAppRoutes`；不需登入層：publicPages，有註冊用模組元素與子路由），新增 `src/pages/FallbackSignInPage.tsx`（標題「登入功能建置中」、使用者下拉、登入按鈕，`from` 只接受 `/` 開頭且非 `//`）與 `src/pages/PublicPlaceholderPage.tsx`，滿足 Fallback sign-in page before the sign-in module exists 與 Public pages render outside the shared layout。驗證：`src/app/appRoutes.test.tsx` 加入 spec 中備用登入頁三個情境、「Registered public page child route」「Unregistered public page」「Signed-in visitor opens the page」測試並通過；`buildAppRoutes` 既有測試不改斷言也通過。[after: 2.2, 3.1]
- [x] 3.3 `src/router.tsx` 改用 `buildRootRoutes`，`src/main.tsx` 只剩 `AuthProvider` 包 `RouterProvider`，移除舊的 `CurrentUserProvider`（`eip.devUserId` 不再被讀取）。驗證：`npm run build`、`npm run lint`、`npm run test` 全過；`grep -rln "eip.devUserId" src` 只列出 `src/auth/auth.test.tsx`（該測試刻意寫入舊鍵，確認它不會被讀取）。[after: 3.2]

## 4. 文件與驗收

- [x] 4.1 更新 `docs/conventions/module-guide.md`：Provider 只包需登入頁面且換人不重建、`publicRoutes` 用法與範例（以 `/login` 子路由 `change-password` 為例）、登入成功呼叫 `useAuth().signIn` 並讀 location state `from`；更新 `src/app/featureModules.ts` 與 `src/router.tsx` 的註解。驗證：人工檢查文件中不再有「包在整個路由外層」的描述，且範例欄位名稱與 `FeatureModule` 型別一致。[after: 3.3]
- [x] 4.2 手動驗收：`npm run dev`，清除 localStorage 後開 `/approvals` → 被導到 `/login` 看到「登入功能建置中」→ 選主管按登入 → 回到 `/approvals`；用角色切換器換員工，模組資料仍在；開 `/forgot-password` 看到建置中頁與登入連結；逐一點側欄每個頁面都能正常顯示。[after: 4.1]
