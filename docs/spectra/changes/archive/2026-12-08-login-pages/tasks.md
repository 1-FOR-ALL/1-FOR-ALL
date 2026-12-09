## 1. 準備

- [x] 1.1 讓本分支可以跑測試：若 dev 尚未包含 vitest 與 happy-dom，照 PR #19／#22 的相同版本加入 `package.json` 的 devDependencies 與 `test` 指令並 `npm install`；建立 `src/features/login/test/` 的 memoryStorage 與掛載 helper（以 MemoryRouter 掛 `loginRoutes`、注入 LoginService）。驗證：`npx vitest run` 能執行一個冒煙測試。

## 2. 規則與資料（純函式）

- [x] 2.1 [after: 1.1] 「Sign-in page」的帳號比對與「Password expiry」的到期計算；落實 design「Email 與到期資料放在模組 mock」：`user` + 三位數 id 的帳號名稱、不分大小寫去空白比對、id 對應 Email 與姓名、`user016` 已過期的變更時間；以及 3 個月到期日與是否過期的計算。驗證：login-signin「username matching」與 login-password-expiry「expiry check」兩張 Example 表全部寫成單元測試並通過。
- [x] 2.2 [after: 1.1] 「Password rules」的密碼規則 6 條（與帳號資訊相同）與 Email 遮罩、Email 格式檢查。驗證：login-password-expiry「rule evaluation」與 login-password-reset「email masking」Example 表寫成單元測試並通過。
- [x] 2.3 [after: 2.1, 2.2] 落實 design「頁面只依賴模組內的 LoginService 介面」「失敗次數以輸入的帳號計算」「密碼過期時先發臨時通行，不算登入」「重設連結用一次性 token，30 分鐘有效」，支撐「Failed attempts and lockout」「Sign-in state」：`LoginService` 的 localStorage mock（`eip.login.v1`、sessionStorage `eip.login.ticket.v1`）：signIn（ok／expired／invalid／locked）、失敗次數與 1 分鐘鎖定、changeExpiredPassword、completeSignIn、requestReset 與 30 分鐘 token、resetPassword（清除鎖定）、密碼紀錄最多 3 筆、signOut、格式錯誤時回到預設、寫入失敗丟出「無法儲存，瀏覽器儲存空間不足」錯誤。驗證：「attempt counting」「token validity」Example 表與「Reload keeps the session」情境寫成單元測試並通過。

## 3. 畫面

- [x] 3.1 [after: 2.3] 共用版型與元件：置中卡片（440／520 寬）、錯誤／資訊／成功提示列、密碼規則面板（• → ✓／✕）、`LoginServiceProvider` 與 `loginRoutes` 骨架。版面數值照 design.md 的 Design Source 表、顏色只用 index.css token。驗證：prettier、lint 通過，規則面板畫面測試確認未輸入顯示 •、輸入後顯示 ✓／✕。
- [x] 3.2 [after: 3.1] 「Sign-in page」「Failed attempts and lockout」「Sign-in state」的登入頁 `/login`，依 design「鎖定倒數由頁面計時重算」：登入成功前往 `/`、空白欄位、錯誤提示與剩餘次數、第 5 次鎖定與 1 分鐘後自動恢復、改用 Email 重設密碼、過期帳號前往強制變更頁、儲存失敗提示列。驗證：happy-dom 測試涵蓋 login-signin 的 Successful sign-in、Empty fields、Remaining attempts、Lockout and recovery（以假時鐘前進 1 分鐘）情境。
- [x] 3.3 [after: 3.2] 「Forced password change」與「Password rules」的強制變更頁 `/login/change-password`：提示列、規則、送出錯誤（空白、不符規則含提示列、確認不一致）、成功對話框「密碼已更新」與「進入系統」、登出、無 ticket 時回登入頁。驗證：happy-dom 測試涵蓋 login-password-expiry 的 Expired account signs in、Change and enter、No ticket、Live rule states、Submitting a password that breaks rules 情境。
- [x] 3.4 [after: 3.1] 「Request a reset link」「Link sent page」的忘記密碼與已寄出頁，依 design「Email 未綁定任何帳號時顯示欄位錯誤」：Email 檢查三種錯誤、遮罩 Email、開啟重設信件（demo）、重新寄送讓舊 token 失效、返回登入、沒有申請時回忘記密碼頁。驗證：happy-dom 測試涵蓋 Known email、Unknown email、Resend invalidates the old link、Sent page without a request 情境。
- [x] 3.5 [after: 3.4] 「Reset mail preview」「Set a new password」的信件預覽與設定新密碼頁：信件內容、重設密碼按鈕、設定新密碼的驗證與「密碼已重設」對話框、返回登入、無效／過期／已用 token 顯示「連結已失效」與重新申請。驗證：happy-dom 測試涵蓋 Preview for user 9、Reset then sign in 情境，以及 token 過期（假時鐘 +30 分鐘）顯示連結已失效。

## 4. 驗收

- [x] 4.1 [after: 3.3, 3.5] 自動檢查：`npx vitest run`、`npm run build`、`npm run lint`、prettier（`--no-semi --single-quote --print-width 140`）檢查 `src/features/login/` 全部通過；`git diff origin/dev --stat` 只出現 `src/features/login/`、`docs/spectra/` 與（如有加入測試工具）`package.json`、`package-lock.json`。
- [x] 4.2 [after: 4.1] 瀏覽器對照：本機以不提交的臨時路由掛上 `loginRoutes`，逐一對照設計稿 11 個畫面與 user009、user016 的完整流程，由使用者確認；確認後還原臨時改動，`git status` 不含共用檔案。
