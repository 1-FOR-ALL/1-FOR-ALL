## 1. 規格與測試對應

- [x] 1.1 確認 PR #24 提交 `19e1d33` 的實作符合 Link sent page 與 Completion dialogs take focus：`src/features/login/pages/ResetSentPage.tsx` 以 `resetInfo` 檢查連結並在失效時停用「開啟重設信件（demo）」；`src/features/login/pages/ResetPasswordPage.tsx`、`src/features/login/pages/ForceChangePasswordPage.tsx` 的對話框按鈕 `autoFocus`，背景 `AuthCard` 設 `inert`。在 `src/features/login/pages/reset.dom.test.tsx` 與 `src/features/login/pages/expiry.dom.test.tsx` 既有的三個測試上加 `spectra-scenario` 標註。驗證：`npx vitest run src/features/login` 通過，`spectra coverage login-sent-link-and-dialog-focus --json` 沒有 missing。
