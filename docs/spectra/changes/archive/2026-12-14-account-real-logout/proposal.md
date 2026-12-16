## Why

帳號資訊首頁的「登出」在登入機制完成前只開「登入功能建置中」提示，使用者不會真的登出。共用外框 #35 已合併：`useAuth()` 提供 `signOut()`，未登入時 `RequireAuth` 會把需登入頁面導到 `/login`。現在可以讓「登出」真的登出，驗收登入流程時也需要它來換人（PR #24 驗收時只能靠清 localStorage 或開無痕視窗）。

## What Changes

- 帳號資訊首頁按「登出」：呼叫 `useAuth().signOut()`，並以取代歷史紀錄的方式前往 `/login`，不帶原本頁面（下一位登入者回首頁，不會被帶到前一位的帳號資訊）。不另開確認對話框。
- 移除「登入功能建置中」提示對話框與 `src/features/account/logout.tsx` 的暫時常數；變更密碼成功對話框的按鈕文字「確定」改在 `PasswordChangePage` 內定義，行為不變。

## Non-Goals (optional)

- 變更密碼成功後不自動登出、不改成「重新登入」：帳號資訊模組的密碼存在 `eip.account.v1`，登入模組（PR #24）的密碼存在 `eip.login.v1`，兩邊尚未共用；在共用前登出後用新密碼登入會失敗。兩模組密碼資料的整合另案處理。
- 不修改共用檔案（`src/auth/`、`src/app/` 等）。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `account-navigation`: 移除 Logout placeholder before login exists，新增 Logout signs the user out

## Impact

- Affected specs: account-navigation
- Affected code:
  - Modified: src/features/account/pages/AccountHomePage.tsx, src/features/account/pages/PasswordChangePage.tsx, src/features/account/pages/navigation.dom.test.tsx, src/features/account/test/mountApp.tsx
  - Removed: src/features/account/logout.tsx
