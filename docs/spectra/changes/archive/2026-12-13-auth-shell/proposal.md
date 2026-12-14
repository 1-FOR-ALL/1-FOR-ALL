## Why

目前網站一打開就以「開發用角色切換」存的使用者（預設管理員）進入，沒有「未登入」狀態，#24 的登入畫面無處可掛；而且四個模組（公告、廣播、留言板、通訊）的 Provider 與側欄紅點包在整個路由外層並呼叫 `useCurrentUser()`，一旦允許未登入就會出錯（issue #23）。共用外框要先提供登入狀態與「需登入／不需登入」兩層路由，#24 才能以模組方式註冊登入頁。

## What Changes

- 新增登入狀態：`src/auth/` 以 localStorage 鍵 `eip.auth.v1` 保存登入者 id，取代 `eip.devUserId`；新增 `useAuth()`，提供登入者 id（未登入為 null）、`signIn(userId)`、`signOut()`。存的 id 對不到 mock 使用者時視為未登入。**BREAKING**（開發體驗）：舊的 `eip.devUserId` 不再讀取，每位開發者升級後要先登入一次（團隊已同意）。
- `useCurrentUser()` 回傳的形狀不變（`currentUser`、`setCurrentUserId`），模組程式與測試不用改；它只在需登入的頁面內可用。開發用角色切換選誰就直接以誰登入。
- 路由分成兩層：需登入層（未登入導向 `/login` 並記住原本要去的頁面 → 模組 Provider 與側欄紅點 → 共用版面 AppLayout → navItems／standalonePages）；不需登入層（不在 AppLayout 裡、不包模組 Provider）。
- 新增共用清單 `publicPages`（放在 `src/config/navItems.ts`），列出不需登入的頁面：`/login`、`/forgot-password`、`/reset-password`。模組以新的 `featureModule.publicRoutes`（格式同 `routes`）註冊這些頁面；清單外的路徑在開發模式警告後略過。
- #24 合併前沒有模組註冊 `/login` 時，共用外框顯示備用登入頁：標題「登入功能建置中」、使用者下拉選單與「登入」按鈕，登入後回到原本要去的頁面，沒有就回首頁。其他沒有模組註冊的不需登入頁面顯示「建置中」與前往登入頁的連結。
- 模組 Provider 從 `main.tsx` 移到需登入層內，`main.tsx` 只剩登入狀態 Provider 與 RouterProvider；更新 `docs/conventions/module-guide.md` 的 Provider 說明與 `publicRoutes` 用法。

## Non-Goals (optional)

（寫在 design.md 的 Goals / Non-Goals）

## Capabilities

### New Capabilities

- `auth-session`: 登入狀態的保存與讀取、`useAuth()`、未登入導向登入頁並記住原頁、模組 Provider 只在需登入頁面生效、備用登入頁、開發用角色切換直接登入。
- `public-pages`: 不需登入頁面的共用清單 `publicPages`，以及模組以 `publicRoutes` 註冊這些頁面的規則。

### Modified Capabilities

（無）

## Impact

- 共用檔案（本 PR 只改共用檔，不改任何模組）：src/auth/CurrentUserProvider.tsx、src/auth/currentUserContext.ts、src/auth/ 新增的登入狀態與守衛檔案、src/app/featureModules.ts、src/app/appRoutes.tsx、src/app/ 新增的模組 Provider 包覆元件、src/router.tsx、src/main.tsx、src/config/navItems.ts、src/types.ts、src/pages/ 新增備用登入頁。
- 文件：docs/conventions/module-guide.md；AGENTS.md（模組註冊範例中 Provider 的註解改為「所有需登入頁面都要讀得到的狀態」）。
- 依賴本變更：PR #24（登入畫面模組）合併前要改用 `publicRoutes` 註冊 `/login` 等頁面。
- 開發者：升級後第一次開啟網站會進到登入頁，要選一位使用者登入一次。
