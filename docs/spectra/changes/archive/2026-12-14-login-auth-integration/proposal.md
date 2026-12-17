## Problem

#24 的登入模組已完成 11 個畫面，但審查（andy、zxc 共 6 則留言）找出下列問題，PR 目前無法合併：

1. **示範帳號將集體過期**：`src/features/login/data/accounts.ts` 的 `DEFAULT_PASSWORD_CHANGED_AT` 寫死 `2026-09-15T14:32`，2026-12-15 14:32 起 `user001`～`user016` 全部被導向強制改密碼，`src/features/login/pages/signIn.dom.test.tsx` 的 `Successful sign-in`、`Enter submits the form` 會開始失敗。
2. **登入頁沒有掛上網站**：#35 已合併、提供 `featureModule.publicRoutes`，但登入模組只匯出未使用的 `loginRoutes`；登入成功只寫進模組自己的 `eip.login.v1` session，共用外框的 `useAuth()` 不知道有人登入，也不會回到原本要去的頁面。
3. **強制改密碼部分寫入**：`changeExpiredPassword` 先把新密碼寫進 localStorage，再把臨時通行寫進 sessionStorage；後者失敗時畫面顯示「無法儲存」但密碼已換，用同一組密碼重試會被「不可與前 3 次密碼相同」擋下。
4. **封鎖本機儲存時假裝成功**：`createLoginService({ storage: null })` 改用記憶體，重設密碼回傳成功並顯示「密碼已重設」，重新整理後新密碼無效、舊密碼仍可登入；錯誤訊息也只有「空間不足」一種。
5. **改密碼頁登出會登出別人**：`signOut()` 清掉各分頁共用的 session，在強制改密碼頁按「登出」會讓同一瀏覽器裡另一位已登入的使用者也被登出。
6. **小問題**：`ForceChangePasswordPage`、`NewPasswordForm` 的 `saveError` 設了不會清掉，之後成功的對話框仍顯示「無法儲存」；重設密碼成功後重新整理顯示「連結已失效」；`read()` 的 `getItem` 拋錯時沒有轉成頁面提示。
7. **套件檔衝突**：與 `dev` 的 `package.json`、`package-lock.json` 衝突（已在 rebase 時取 `dev` 版本解決，`dev` 已有 vitest、happy-dom）。

## Root Cause

- 示範資料用絕對日期，而過期判斷依真實時鐘。
- 登入模組在共用外框（#35）完成前開發，自己保存了一份登入狀態，沒有使用 `useAuth()`。
- 密碼與臨時通行分存在兩個 storage，無法在一次寫入裡同時生效。
- `createLoginService` 在沒有可用 storage 時一律退回記憶體，也沒有區分寫入失敗的原因。
- 完成畫面依賴元件記憶體狀態；錯誤狀態只有設定、沒有清除。

## Proposed Solution

- 示範帳號的上次變更時間改為相對於現在（一般帳號往前 1 個月、`user016` 往前 4 個月），測試以固定系統時間執行。
- 新增 `src/features/login/module.tsx`，以 `publicRoutes` 註冊 `/login`、`/forgot-password`、`/reset-password` 及子路由；登入狀態完全交給 `useAuth()`，`LoginService` 不再保存 session；登入成功與強制改密碼完成後呼叫 `useAuth().signIn` 並回到 location state 的 `from`（無效時回 `/`）。已登入的人打開 `/login` 直接導向 `from` 或 `/`。
- 臨時通行搬進 `eip.login.v1`，與密碼在同一次 `setItem` 寫入，畫面提示與實際狀態一定一致；臨時通行 30 分鐘到期。
- 沒有可用 localStorage 時，變更密碼（強制變更、重設）回報「無法儲存，瀏覽器已封鎖本機儲存」，不改密碼；其他紀錄只在目前頁面保存。容量不足仍回報「無法儲存，瀏覽器儲存空間不足」。
- 修正 `saveError` 清除、重設成功後重新整理的畫面、`getItem` 例外處理。

## Non-Goals (optional)

寫在 design.md 的 Goals / Non-Goals。

## Success Criteria

- 把系統時間固定在 2026-12-16 與 2027-06-01 執行 `npm test`，登入相關測試全數通過；`user001`～`user015` 登入不會被導向強制改密碼，`user016` 會。
- 經由 `buildRootRoutes`（網站實際路由）的畫面測試：未登入開 `/approvals` → `/login` → 以 `user009` 登入 → 位置為 `/approvals` 且 `useAuth().userId` 為 9；`user016` 走完強制改密碼並按「進入系統」後回到原頁。
- 已登入者開 `/login` 被導向 `from` 或 `/`。
- `loginService.test.ts`：讓 localStorage 在變更密碼的那次寫入失敗時，舊密碼仍可登入、臨時通行仍未完成，恢復後用同一組新密碼可完成流程。
- `createLoginService({ storage: null })` 的重設密碼與強制改密碼回報 `blocked`，密碼不變。
- 在強制改密碼頁按「登出」後，另一位已登入使用者的 `useAuth().userId` 不變。
- `npm run build`、`npm run lint`、`npm test` 通過；`npm run dev` 手動走過 `/login`、忘記密碼、`user016` 強制改密碼。

## Impact

- Affected specs: login-signin, login-password-expiry, login-password-reset
- Affected code:
  - Modified: src/features/login/data/accounts.ts, src/features/login/data/loginService.ts, src/features/login/data/loginServiceContext.ts, src/features/login/pages/SignInPage.tsx, src/features/login/pages/ForceChangePasswordPage.tsx, src/features/login/pages/ResetPasswordPage.tsx, src/features/login/components/NewPasswordForm.tsx, src/features/login/routes.tsx, src/features/login/test/mountLogin.tsx, src/features/login/data/accounts.test.ts, src/features/login/data/loginService.test.ts, src/features/login/pages/signIn.dom.test.tsx, src/features/login/pages/expiry.dom.test.tsx, src/features/login/pages/reset.dom.test.tsx
  - New: src/features/login/module.tsx, src/features/login/pages/site.dom.test.tsx
  - Removed: 無
