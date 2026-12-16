## Problem

PR #24 審查（ke92199-sudo）重現兩個問題：

1. 申請重設後超過 30 分鐘，按上一頁回到「已寄出」頁，畫面仍顯示「連結 30 分鐘內有效」，「開啟重設信件（demo）」也仍可按。
2. 「密碼已重設」對話框開啟後，鍵盤焦點仍停在被遮住的「確認重設」按鈕，用鍵盤無法直接操作對話框。強制改密碼的「密碼已更新」對話框也一樣。

## Root Cause

1. `ResetSentPage` 只檢查 location state 是否帶有申請資料，沒有用 `LoginService.resetInfo()` 檢查連結本身是否仍有效。
2. 共用的 `src/components/ui/Dialog.tsx` 沒有處理焦點：開啟時不移動焦點，也不停用背景。登入模組的兩個完成對話框直接沿用，背景表單仍可取得焦點。

## Proposed Solution

1. `ResetSentPage` 每次顯示都以 `resetInfo(token, now)` 檢查連結；不是 `valid`（過期、被重新寄送取代或已使用）時，改顯示錯誤提示「連結已失效 請重新寄送重設連結。」，停用「開啟重設信件（demo）」，保留「重新寄送」與「返回登入」。這直接移除第 1 點的原因。
2. 登入模組的完成對話框：主要按鈕加 `autoFocus`，背景的登入卡片（`AuthCard`）在對話框開啟時設為 `inert`。這是**緩解措施**：原因在共用的 `Dialog`，依 AGENTS.md 共用檔案不在模組 PR 修改，根本修正將另開只改 `src/components/ui/Dialog.tsx` 的小 PR 追蹤（已在 PR #24 留言承諾）。

## Non-Goals (optional)

- 不修改共用的 `src/components/ui/Dialog.tsx`（另開小 PR）。
- 不改字級寫法（審查第 3 點）：`src/index.css` 沒有字級 token，其他模組同樣用 `text-[Npx]`。
- 程式與測試已在 PR #24 的提交 `19e1d33` 完成，這個 change 只補寫規格與測試標註。

## Success Criteria

- 申請重設後 31 分鐘開啟「已寄出」頁，顯示「連結已失效 請重新寄送重設連結。」、不顯示「30 分鐘內有效」，「開啟重設信件（demo）」停用；按「重新寄送」後恢復「已寄出」提示且可開啟新連結。
- 「密碼已重設」對話框開啟時焦點在「返回登入」，「密碼已更新」對話框開啟時焦點在「進入系統」；兩頁背景的「確認重設」「變更密碼並登入」位於 `inert` 區塊內。
- `npx vitest run src/features/login` 通過，`spectra coverage` 對新情境沒有缺口。

## Impact

- Affected specs: login-password-reset
- Affected code:
  - Modified: src/features/login/pages/ResetSentPage.tsx, src/features/login/pages/ResetPasswordPage.tsx, src/features/login/pages/ForceChangePasswordPage.tsx, src/features/login/components/ui.tsx, src/features/login/pages/reset.dom.test.tsx, src/features/login/pages/expiry.dom.test.tsx
  - New: none
  - Removed: none
