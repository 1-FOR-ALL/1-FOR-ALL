## 1. 後端員工的讀取與轉換

- [x] 1.1 在 `src/features/admin/data/employeesApi.ts` 實作「後端員工轉成 AdminUser 的對應」`employeeToAdminUser`：沿用 `userOfEmployee` 取 id、姓名、角色、部門，uid 為 `api-<id>`，職稱與 Email 的 null 轉空字串，電話空字串，`status`（沒有時 `account_status`）等於 `disabled` 才是停用；並新增 `src/features/admin/data/employeesApi.test.ts` 覆蓋 manager＋sales＋locked、admin 沒有部門、未知職等與部門、status 優先於 account_status、id 不是正整數時丟出格式錯誤；verification：`npx vitest run src/features/admin/data/employeesApi.test.ts` 通過，加上程式與測試案例的內容檢查。
- [x] 1.2 [after: 1.1] 在同一檔實作「後端模式另外提供唯讀的 employeesApiBackend，沿用 UsersBackend 介面」：`read()` 經 `authorizedRequest` 呼叫 `GET /api/employees` 並整份轉換（`data` 不是陣列或任一筆失敗即視為格式錯誤）、`transact(seedStep)` 回傳最新名單、其他 step 先以最新名單執行（欄位錯誤、規則、目標已不存在照常回傳），通過時不寫入、回傳 `blocked` 與 `READ_ONLY_TEXT`「後端尚未開放修改，這次的變更沒有儲存」、`readOnly: true`；依「讀取失敗的說明依原因區分」把 status 0、403、格式錯誤、其他狀態碼轉成對應說明；在 `UsersBackend` 加選填的 `readOnly`，`usersBackendSource.open` 在 `isApiEnabled()` 時改開這個 backend；測試加在 `employeesApi.test.ts`（替換 `fetch`、`vi.stubEnv`），驗證請求路徑與 token、各失敗說明、欄位錯誤的 step 回傳 invalid、通過的寫入 step 回傳 blocked 且只發出 `GET`；verification：`npx vitest run src/features/admin/data` 全部通過。

## 2. 後端模式的畫面

- [x] 2.1 [after: 1.2] 依「後端模式的寫入操作照常顯示，儲存時擋下」與 Writes blocked at save in API mode：`AdminContextValue` 加 `readOnly`，`UserListPage` 在 `readOnly` 時把標題下的說明改為 `API_NOTE_TEXT`，「新增人員」、操作欄、頁籤與表單網址都不依 `readOnly` 改變；`ResetPasswordDialog` 在 Email 為空字串時說明不帶地址；verification：2.3 的畫面測試通過，加上說明文字與重設密碼對話框文字的內容檢查。
- [x] 2.2 [after: 1.2] 依 Backend list load failure：`AdminLayout` 的讀取失敗狀態改為說明文字，`readOnly` 時顯示 backend 回傳的原因、重讀失敗時改用 `API_STALE_TEXT`，IndexedDB 時文字維持原樣；verification：2.3 的畫面測試通過，且既有的 `src/features/admin/pages/sync.dom.test.tsx` 等測試不改斷言仍全部通過。
- [x] 2.3 [after: 2.1, 2.2] 新增 `src/features/admin/pages/apiList.dom.test.tsx`，覆蓋 Backend employee list in API mode 的情境（列表顯示後端員工與對應、停用者只在已停用頁籤、登入者標示「（你）」）、Writes blocked at save in API mode 的情境（編輯表單儲存後顯示擋下原因且頁籤與草稿保留、空白姓名先顯示欄位錯誤、停用確認顯示擋下提示且名單不變、沒有 Email 的重設密碼說明、整個過程只發出 `GET`）、Backend list load failure 的情境（連不上後重試成功、403、格式錯誤不顯示部分名單），以及沒設定後端網址時不發出請求；verification：`npx vitest run src/features/admin` 全部通過。

## 3. 檢查與實測

- [x] 3.1 [after: 2.3] 執行專案要求的檢查；verification：`npm run build`、`npm run lint` 通過，`npx prettier --no-semi --single-quote --print-width 140 --check src/features/admin` 沒有需要修改的檔案。
- [x] 3.2 [after: 3.1] 使用者在 staging（https://1-for-all-staging.vercel.app）以後端管理員帳號登入並開啟人員帳號；verification：列表顯示後端員工、角色與部門和後端資料一致、按「新增人員」與「編輯」能開表單、儲存時顯示「後端尚未開放修改，這次的變更沒有儲存」，並記下後端回傳的是 `status` 還是 `account_status`。

  - 12/29 實測紀錄（3.2 部分結果）：本機以後端帳號登入，`GET /api/employees` 回傳的是 `account_status`（沒有 `status`），目前只出現 `active`，與對應規則一致。使用者確認列表顯示後端員工、角色與部門和後端資料一致、新增與編輯按儲存時顯示擋下原因。

## 變更紀錄（不是待辦）

12/29 使用者決定後端模式不隱藏寫入操作：原 2.1「隱藏新增與操作欄、新增或編輯網址導回列表、頂部列只顯示固定頁籤」在完成前取消，改由新的 2.1（儲存時擋下）取代；原 2.3 的唯讀與導回情境改為儲存時擋下的情境。

12/29 verify 與 review 後的修正：讀取失敗說明改成只有確定是連不上或逾時才顯示「無法連線」，其他狀態 0 的錯誤（例如讀不到登入憑證）顯示一般讀取失敗，符合 Backend list load failure；補上回應無法解析、逾時、讀不到登入憑證三個測試；調整 `usersStore.ts` 的 import 順序。
