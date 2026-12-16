## 1. 示範帳號日期（最急：2026-12-15 14:32 起測試會失敗）

- [x] 1.1 實作「示範帳號變更時間相對於現在」，滿足 Password expiry：`src/features/login/data/accounts.ts` 的預設上次變更時間改由 `now` 計算（一般帳號往前 1 個月、`user016` 往前 4 個月，月底夾到當月最後一天），`LoginService` 各方法一律傳入 `now`；`src/features/login/pages/*.dom.test.tsx` 改用 `vi.useFakeTimers({ toFake: ['Date'] })`＋`vi.setSystemTime` 固定時間。驗證：先寫 `accounts.test.ts` 的「default last change time」範例表與 `loginService.test.ts`「Demo accounts do not expire with the calendar」（2026-12-16、2027-06-01 兩個時間點），確認新測試在修改前失敗，修改後 `npx vitest run src/features/login` 全數通過。

## 2. LoginService 資料層

- [x] 2.1 [after: 1.1] 實作「登入狀態交給 useAuth」，滿足 Sign-in state：`src/features/login/data/loginService.ts` 移除 `session`、`signedInUserId()`、`signOut()`，`signIn` 的 `ok` 結果只回傳 `userId`，新增 `discardTicket(ticket)`；讀取舊資料時忽略 `session` 欄位。驗證：`loginService.test.ts` 新增「舊 session 欄位被忽略」與「discardTicket 後 ticketUserId 回傳 null」測試，`npx vitest run src/features/login` 通過、`npx tsc -b` 無型別錯誤。
- [x] 2.2 [after: 2.1] 實作「臨時通行與密碼同一次寫入」，滿足 Forced password change 的寫入部分：臨時通行搬進 `eip.login.v1` 的 `tickets`（`{ userId, changed, expiresAt }`，30 分鐘到期、同一使用者只留最新一張），不再使用 sessionStorage 與 `eip.login.ticket.v1`；`changeExpiredPassword` 以一次 `setItem` 同時存密碼與 `changed: true`；`completeSignIn(ticket, now)` 刪除臨時通行寫入成功後才回傳 `userId`。驗證：`loginService.test.ts` 新增「只讓變更密碼那次 `setItem` 失敗 → 舊密碼仍登入到強制改密碼、恢復後用同一組新密碼可完成」與「ticket validity」範例表測試，先失敗後通過。
- [x] 2.3 [after: 2.2] 實作「區分封鎖與空間不足」，滿足 Storage failures：`LoginStorageError` 加 `reason: 'full' | 'blocked'` 與兩種訊息；`QuotaExceededError`／`NS_ERROR_DOM_QUOTA_REACHED` 為 `full`、其他例外為 `blocked`；沒有可用 localStorage 或 `getItem` 拋錯時在記憶體運作，但 `changeExpiredPassword`、`resetPassword` 一律拋出 `blocked` 且不改密碼；`src/features/login/data/loginServiceContext.ts` 不再傳入 sessionStorage。驗證：`loginService.test.ts` 依「failure classification」範例表逐列測試，`npx vitest run src/features/login` 通過。
- [x] 2.4 [after: 2.3] 實作「完成畫面從儲存資料恢復」的資料部分，滿足 Set a new password：`resetInfo(token, now)` 對已使用的 token 回傳 `{ status: 'used', ... }`、有效的回傳 `status: 'valid'`，不存在、被重新寄送取代或過期仍回傳 null；`resetPassword` 以一次寫入儲存密碼、token 已使用、清除失敗次數與鎖定。驗證：`loginService.test.ts` 依「token validity」範例表測試四種狀態，通過。
- [x] 2.5 [after: 2.2] 整理臨時通行的過期清理：`src/features/login/data/loginService.ts` 拆出 `purgeExpiredTickets(data, now)`，`validTicket` 與 `signIn` 都呼叫它，`signIn` 不再借用 `validTicket` 並丟棄回傳值；行為不變。驗證：`loginService.test.ts` 新增「另一位使用者的過期臨時通行在 `signIn` 後從 `eip.login.v1` 移除」測試，`npx vitest run src/features/login` 通過。

## 3. 頁面與路由

- [x] 3.1 [after: 2.1] 實作「以 publicRoutes 註冊登入頁」，滿足 Login pages are registered as public pages：`src/features/login/routes.tsx` 改匯出 `loginPublicRoutes`（`/login`、`/forgot-password` 以 `<Outlet />` 帶子路由，`/reset-password`），新增 `src/features/login/module.tsx`（`routes: {}`、`publicRoutes: loginPublicRoutes`）；`src/features/login/test/mountLogin.tsx` 改用 `loginPublicRoutes` 並包 `AuthProvider`。驗證：新增 `src/features/login/pages/site.dom.test.tsx`，以 `buildRootRoutes`＋`modulePublicRoutes` 掛網站實際路由，依「registered paths」範例表逐一開啟，確認顯示模組頁面、沒有側欄與頂部列、不出現備用登入頁標題。
- [x] 3.2 [after: 3.1] 讓 Sign-in page 登入成功後呼叫 `useAuth().signIn(userId)` 並以 `safeRedirectTarget` 回到 `from`（否則 `/`），並實作「已登入者開啟登入頁時導向原頁」，滿足 Signed-in visitor opening the sign-in page（只限 `/login` 本身）。驗證：`site.dom.test.tsx` 新增「未登入開 `/approvals` → 登入 `user009` → 位置為 `/approvals`」「Successful sign-in 到 `/`」與「redirect targets」範例表（含 `//evil.example` → `/`）測試；`signIn.dom.test.tsx` 改為斷言 `useAuth().userId`。
- [x] 3.3 [after: 3.2, 2.2] 更新 Forced password change 頁面：登入頁導向強制改密碼時 state 帶 `ticket` 與 `from`；「進入系統」先 `completeSignIn` 成功才 `useAuth().signIn` 並回到 `from`；「登出」改呼叫 `discardTicket` 且不碰 `useAuth()`；超過 30 分鐘的臨時通行導回 `/login`。驗證：`expiry.dom.test.tsx` 新增「Change and enter 回到 `from`」「Failed save can be retried with the same password」「Sign out leaves other users signed in（user 9 仍登入）」測試，通過。
- [x] 3.4 [after: 3.3, 2.3, 2.4] 實作「完成畫面從儲存資料恢復」的畫面部分，並在各頁顯示 Storage failures 的兩種訊息：`NewPasswordForm` 每次送出前清除 `saveError`；`ForceChangePasswordPage` 成功後清除錯誤，「密碼已更新」對話框只顯示「進入系統」本身的失敗；`ResetPasswordPage` 對已使用的 token 顯示「密碼已重設」對話框，`ResetMailPage` 對已使用的 token 顯示「連結已失效」。驗證：`reset.dom.test.tsx` 新增「Reload after a successful reset」「Blocked storage does not pretend to reset」，`expiry.dom.test.tsx` 新增「Error clears after a successful retry」，通過。
- [x] 3.5 [after: 3.4] 實作「臨時通行在頁面開著時過期」，滿足 Forced password change 的「Ticket expires while the page is open」：`ForceChangePasswordPage` 在「進入系統」時臨時通行已失效，導向 `/login` 並在 location state 帶 `notice: 'passwordChanged'` 與 `from`；送出表單時臨時通行已失效，帶 `notice: 'timeout'` 與 `from`；`SignInPage` 依 `notice` 顯示「密碼已更新 請以新密碼重新登入。」或「操作逾時 請重新登入後再變更密碼。」提示列，出現其他提示列時取代它。驗證：`expiry.dom.test.tsx` 依「expiry during the page」範例表逐列測試，先失敗後通過。

## 4. 整體檢查

- [x] 4.1 [after: 1.1, 2.4, 3.4] 執行 `npm run build`、`npm run lint`、`npm test`，以及 `npx prettier --check --no-semi --single-quote --print-width 140 src/features/login`；驗證：四個指令都成功，`git diff origin/dev --stat` 只有 `src/features/login/` 與 `docs/spectra/` 的變更（不含共用檔案）。

## 5. 負責人驗收

- [x] 5.1 [after: 4.1] 負責人執行 `npm run dev` 並清空 localStorage 後操作：開 `/approvals` 被導向 `/login`，以 `user009`／`Passw0rd!` 登入後回到 `/approvals`；登出後以 `user016` 登入、完成強制改密碼並按「進入系統」進入網站；用 `xiaoming.wang@company.com` 走完忘記密碼並以新密碼登入；已登入時開 `/login` 會直接離開登入頁。驗證：四個流程的結果與描述相同。
- [x] 5.2 [after: 3.5] 負責人執行 `npm run dev`，把 localStorage `eip.login.v1` 中臨時通行的 `expiresAt` 改成過去時間來模擬過期：改好密碼後才按「進入系統」，登入頁顯示「密碼已更新 請以新密碼重新登入。」且以新密碼登入後回到 `/approvals`；填寫途中過期後送出，登入頁顯示「操作逾時 請重新登入後再變更密碼。」、出現其他提示時被取代，且 `Passw0rd!` 仍會進入強制改密碼。驗證：兩個流程的結果與描述相同。
