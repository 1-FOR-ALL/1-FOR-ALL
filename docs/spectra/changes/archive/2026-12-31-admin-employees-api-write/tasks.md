## 1. 資料層：草稿欄位與後端模式的檢查規則

- [x] 1.1 `UserDraft` 新增 `employeeNo`：`emptyDraft`、`draftFromUser`（既有人員為空字串）、`sameDraft`、`mergeDraft` 都包含它；`tabs/openTabs.ts` 的草稿解析接受沒有 `employeeNo` 的舊草稿並補空字串，舊頁籤不會被清掉。驗證：`src/features/admin/tabs` 與 `data/rules.test.ts` 新增舊草稿與新欄位的測試，既有示範模式測試不改斷言照樣通過。
- [x] 1.2 [after: 1.1] 依「後端模式的電話與員工編號規則」擴充 `validateUserDraft(draft, users, editing?, options?)`：`apiMode` 時檢查電話 09XX-XXX-XXX（接受 10 位數字）、新增時員工編號必填與最多 20 字、初始密碼 8～128 字；另提供把電話轉成 09XX-XXX-XXX 的函式。示範模式（沒有 options）的錯誤完全不變。驗證：`data/rules.test.ts` 涵蓋 spec「field rules added in API mode」表格的每一列與示範模式不變。

## 2. 後端寫入：employeesApiBackend

- [x] 2.1 [after: 1.2] 實作「Writes saved to the backend in API mode」與「Backend employee list in API mode」（電話改讀 phone）的資料層：依「後端寫入由 transact 比對新舊名單決定要送哪一個請求」與「部門與職等的 id 以名稱對應，每個 backend 讀一次」改寫 `employeesApiBackend().transact(step, extras?)`：檢查通過後依名單差異送 `POST /api/employees`、`PATCH /api/employees/:id`（只帶改過的欄位，沒有差異不送請求）或 `PUT /api/employees/:id/account-status`，部門與職等 id 來自 `GET /api/departments`、`GET /api/job-grades`，空白職稱與電話送 null，成功後重讀名單當作 latest；`employeeToAdminUser` 改讀 `phone`；移除 `readOnly`、`READ_ONLY_TEXT`，後端模式的列表標題下不顯示說明（12/31 使用者決定移除 `API_NOTE_TEXT`）。`UsersBackend.transact` 的型別多一個選用的 `extras`，示範模式 backend 忽略它。驗證：`data/employeesApi.test.ts` 以假的 fetch 斷言每種寫入的路徑、方法與 body，以及 spec「Add a backend employee」「Edit sends only changed fields」「Enable a backend employee」。
- [x] 2.2 [after: 2.1] 實作「Backend write errors in API mode」：依「後端錯誤對應」把寫入的錯誤轉成 `UpdateOutcome`：`EMAIL_TAKEN`／`EMPLOYEE_NO_TAKEN`／`MANAGER_EXISTS` 轉成欄位錯誤（啟用時轉成原因），`LAST_ADMIN`、`SELF_CHANGE`、403、404、400、401 轉成原因，狀態 0／5xx 不重送、重讀名單並回傳「無法確認這次的變更是否已儲存…」，部門或職等讀不到時不送寫入；寫入的 403 不發出 `forbidden`。驗證：`data/employeesApi.test.ts` 涵蓋 spec「error mapping」表格的每一列與「No answer from the server」。
- [x] 2.3 [after: 2.1] 實作「Reset password in API mode」的資料層：依「後端模式重設密碼由管理者輸入新密碼」在 `employeesApiBackend` 提供 `resetPassword(target, password)`，送 `PUT /api/employees/:id/password` `{ new_password }`，錯誤沿用 2.2 的對應；示範模式 backend 不提供。驗證：`data/employeesApi.test.ts` 斷言請求與 204 成功、403／404／狀態 0 的原因。

## 3. 畫面

- [x] 3.1 [after: 2.1] `AdminContextValue`：`readOnly` 改名 `apiMode`，`addUser(draft, secret?)` 把初始密碼傳到 `transact` 的 extras，新增 `resetPassword`（只有 backend 提供時才有）；`AdminLayout` 依 backend 接上。驗證：`npm run build` 型別檢查通過，既有 `src/features/admin` 測試通過。
- [x] 3.2 [after: 3.1] 實作「Writes saved to the backend in API mode」的表單畫面：依「初始密碼與重設密碼只放在表單元件的狀態裡，不進草稿」與「Email 在後端模式編輯時唯讀」改 `UserFormPage`：後端模式的新增表單多「員工編號」（存進草稿）與「初始密碼」（只在元件狀態，附說明），編輯時 Email 唯讀附說明，欄位錯誤照既有方式顯示在欄位下方。驗證：新的 dom 測試（後端模式寫入）斷言 spec「Add a backend employee」「Email read-only on edit」「Initial password not stored」（sessionStorage 不含輸入的密碼），示範模式 `form.dom.test.tsx` 不改斷言通過。
- [x] 3.3 [after: 3.1] 實作「Disable, enable and reset password」與「Reset password in API mode」的畫面：改 `UserActionDialogs` 與 `UserListPage`：後端模式的停用確認說明改成「停用後，<name> 將無法登入，在後臺會列為「已停用」。」；後端模式的重設密碼對話框有「新密碼」「確認新密碼」，檢查必填、8～128 字、兩次相同，送出中按鈕停用，成功提示「已重設「<name>」的密碼」，失敗時原因留在對話框；示範模式仍是「重設密碼（尚未開放）」。驗證：dom 測試斷言 spec「Reset a password」「Passwords differ」「Disable dialog text in API mode」，示範模式 `actions.dom.test.tsx` 不改斷言通過。
- [x] 3.4 [after: 3.2, 3.3] 實作「Backend write errors in API mode」的畫面驗證：更新第一步的後端模式 dom 測試（`pages/apiList.dom.test.tsx`）：拿掉「儲存時擋下」的斷言，改為 spec「Email already used」與「No answer from the server」的畫面流程（草稿與頁籤保留、原因顯示位置）。驗證：`npx vitest run src/features/admin` 全部通過。

## 4. 檢查與交付

- [x] 4.1 [after: 3.4] 執行 `npx prettier --no-semi --single-quote --print-width 140 --check src/features/admin`、`npm run lint`、`npm run build`、`npx vitest run`，全部通過；並確認 `git diff --stat dev` 只動到 `src/features/admin/` 與 `docs/spectra/`。驗證：指令輸出。
- [x] 4.2 [after: 4.1] 擁有者在本機 http://localhost:5173 連正式後端（staging 要等合併進 dev 才看得到，接的是同一台後端），用後端提供的測試帳號，依序新增一位測試人員、編輯職稱與電話、重設密碼、停用、啟用，最後把測試人員停用；驗證：每一步出現對應提示，重新整理後名單與後端一致，測試人員最後在「已停用」。
  - 12/31 agent 實測（API 層，非畫面）：以管理員帳號對正式後端 f2e05-projectdata-1.onrender.com 送出和前端相同的請求，並用 `employeesApiBackend` 實際跑一輪。POST 201（電話 0912-345-678、職稱 null）、PATCH 只帶改過的欄位、空白送 null、EMAIL_TAKEN／EMPLOYEE_NO_TAKEN 對應到欄位錯誤、MANAGER_EXISTS 409、404、重設密碼 204 且對方登入時 must_change_password 為 true、停用後對方登入 403、啟用與停用都正確。測試人員 id 71（fe-test-myba5q9e@example.com）最後為停用。happy-dom 的 fetch 會拿快取裡的舊 GET，真的瀏覽器不會（回應只有 ETag、沒有 Cache-Control），畫面仍待擁有者實測。
  - 12/31 16:28–16:50 畫面實測（擁有者請 agent 代測）：用真的 Chrome（Playwright 控制）在 http://localhost:5173 接正式後端，以管理員帳號依序操作。新增（POST，名單 67→68 人）、重複 Email 在欄位下方顯示錯誤且草稿保留（沒有送出請求）、編輯時 Email 唯讀並顯示說明、改職稱與電話（PATCH，提示「已儲存」）、重設密碼兩次不同時顯示錯誤、重設成功（提示並關閉視窗）、停用（說明「將無法登入」，移到已停用）、啟用、重新整理後職稱「測試專員」、電話 0987-654-321、狀態都和後端一致，最後停用。測試人員 id 76（ui-test-mybaxea3@example.com）目前停用，待後端刪除。測的是本機而非 staging（staging 要等合併進 dev）。
