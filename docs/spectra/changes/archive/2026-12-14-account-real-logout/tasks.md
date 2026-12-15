## 1. 登出

- [x] 1.1 實作 Logout signs the user out：`src/features/account/pages/AccountHomePage.tsx` 的「登出」改呼叫 `useAuth().signOut()` 並 `navigate('/login', { replace: true })`；刪除 `src/features/account/logout.tsx`，`src/features/account/pages/PasswordChangePage.tsx` 的成功對話框按鈕直接寫「確定」；`src/features/account/test/mountApp.tsx` 以 `AuthContext.Provider` 提供可記錄 `signOut` 呼叫次數的登入狀態。驗證：新增 `src/features/account/pages/logout.dom.test.tsx`，以網站實際外框（`AuthProvider`＋`buildRootRoutes`，含需登入守衛）確認登出後位置為 `/login`、state 沒有 `from`、再登入回到 `/`；`src/features/account/pages/navigation.dom.test.tsx` 的「Click logout」改為斷言 `signOut` 呼叫 1 次、位置為 `/login`、state 沒有 `from`，先失敗後通過；`npm test`、`npm run lint`、`npm run build` 通過。

## 2. 負責人驗收

- [x] 2.1 [after: 1.1] 負責人執行 `npm run dev`，登入後到帳號資訊按「登出」：畫面到 `/login`，重新整理仍是未登入；再登入後回到首頁 `/`。驗證：結果與描述相同。
