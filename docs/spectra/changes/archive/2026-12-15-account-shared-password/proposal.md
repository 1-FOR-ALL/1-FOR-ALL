## Why

帳號資訊的變更密碼存在 `eip.account.v1`，登入模組的密碼存在 `eip.login.v1`，兩邊各管各的：在帳號資訊改了密碼，登出後用新密碼登入會失敗（只有舊密碼能登入）；帳號資訊顯示的上次變更時間（固定 2026-09-15 14:32）也和登入時判斷密碼過期用的時間不同。#24（登入模組）與 #40（帳號資訊真的登出）都已合併，現在可以整合。

## What Changes

- 密碼資料只由登入模組管理（`eip.login.v1`）。`LoginService` 新增：
  - `passwordStatus(userId, now)`：最近的密碼（最多 3 筆）與上次變更時間（從未變更過時依登入模組的預設值計算）。
  - `changePassword(userId, current, next, now)`：已登入的使用者變更密碼；舊密碼不對回 `current`，新密碼與最近 3 次相同回 `history`，儲存失敗丟 `LoginStorageError`。
  - `subscribe(listener)`：本頁寫入成功或其他分頁改了 `eip.login.v1` 時通知，讓畫面跟著更新。
- 帳號資訊的「密碼與隱私」頁與「變更密碼」頁改用 `useLoginService()` 讀寫密碼；表單檢查、錯誤訊息與成功對話框不變，成功後仍維持登入。
- `eip.account.v1` 只保留 Email、電話、頭像；舊版存下的密碼欄位不再讀取，下次儲存個人資訊時一併移除。移除帳號資訊模組的 `INITIAL_PASSWORD`、`pushPassword` 與 mock 的上次變更時間。

## Non-Goals (optional)

- 變更密碼成功後不登出、不要求重新登入（使用者決定維持登入）。
- 不搬到共用的 `src/auth/`，不修改任何共用檔案；帳號資訊模組直接 import 登入模組的 `useLoginService`。
- 不把兩個模組重複的密碼規則（`validation.ts` 的 `PASSWORD_RULES`、`passwordRules`）合併成一份；規則內容相同，之後另案處理。
- 不轉移舊版 `eip.account.v1` 的密碼：前端 mock 資料，舊資料改回初始密碼 `Passw0rd!`。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `account-security`: Password status 與 Successful password change 改用登入模組的密碼資料

## Impact

- Affected specs: account-security
- Affected code:
  - Modified: src/features/login/data/loginService.ts, src/features/login/data/loginService.test.ts, src/features/account/data/accountStore.ts, src/features/account/data/accountStore.test.ts, src/features/account/data/accountMock.ts, src/features/account/pages/SecurityPage.tsx, src/features/account/pages/PasswordChangePage.tsx, src/features/account/pages/security.dom.test.tsx, src/features/account/test/mountApp.tsx
  - New: src/features/account/data/usePasswordStatus.ts
