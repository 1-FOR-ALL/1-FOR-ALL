## 1. 登入模組提供密碼資料

- [x] 1.1 實作 Password status 與 Successful password change 需要的登入模組介面：`src/features/login/data/loginService.ts` 的 `LoginService` 新增 `passwordStatus(userId, now)`、`changePassword(userId, current, next, now)`（舊密碼不符回 `current`、與最近 3 次相同回 `history`、沒有可用儲存或寫入失敗丟 `LoginStorageError`，失敗時資料不變）、`subscribe(listener)`（本頁寫入成功或 `storage` 事件改到 `eip.login.v1` 時通知）。驗證：`src/features/login/data/loginService.test.ts` 新增測試（變更後新密碼可登入、舊密碼不行；`current`／`history` 不寫入；寫入失敗不變；從未變更時 `passwordStatus` 回預設時間；`subscribe` 在寫入與其他分頁的 `storage` 事件時通知、取消後不再通知），先失敗後通過。

## 2. 帳號資訊改用登入模組的密碼

- [x] 2.1 [after: 1.1] 實作 Password status：新增 `src/features/account/data/usePasswordStatus.ts`（`useLoginService()`＋`useSyncExternalStore`），`src/features/account/pages/SecurityPage.tsx` 改用它；`src/features/account/test/mountApp.tsx` 以同一個 storage 建立 `LoginService` 並用 `LoginServiceProvider` 提供。驗證：`src/features/account/pages/security.dom.test.tsx` 的「Default status」改為依現在時間的預設值，新增「Changed on the login pages」「Changed in another tab」，先失敗後通過。
- [x] 2.2 [after: 2.1] 實作 Successful password change：`src/features/account/pages/PasswordChangePage.tsx` 改呼叫 `changePassword`，`current`／`history` 顯示原本的錯誤、`LoginStorageError` 顯示「儲存失敗」；`src/features/account/data/accountStore.ts` 與 `accountMock.ts` 移除密碼欄位、`pushPassword`、`INITIAL_PASSWORD` 與 mock 的上次變更時間。驗證：`security.dom.test.tsx` 改為檢查登入模組的密碼紀錄，新增「Sign in with the new password」「Password changed in another tab meanwhile」「Earlier saved password ignored」；`accountStore.test.ts` 移除密碼相關測試並確認舊版密碼欄位被忽略；`npm test`、`npm run lint`、`npm run build` 通過。

## 3. 負責人驗收

- [x] 3.1 [after: 2.2] 負責人執行 `npm run dev`，以 `user009`／`Passw0rd!` 登入，到帳號資訊變更密碼為 `Abcdef1!`，畫面仍維持登入；登出後用 `Passw0rd!` 登入失敗、用 `Abcdef1!` 登入成功；密碼與隱私頁的上次變更時間是剛才的時間。驗證：結果與描述相同。
