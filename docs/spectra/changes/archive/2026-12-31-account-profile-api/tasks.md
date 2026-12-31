## 1. 讀取後端個人資料

- [x] 1.1 依 design「帳號資訊模組自己讀 GET /api/auth/me」新增 `src/features/account/data/profileApi.ts` 的 `fetchProfile(signal)`：用 `authorizedRequest('/api/auth/me')` 取得 `{ employeeNo, jobTitle, email, phone }`，null 轉成空字串，`employee_no` 不是字串、其他欄位既不是字串也不是 null 時丟出「伺服器回應的格式不正確」（Profile data in backend mode）；驗證：`src/features/account/data/profileApi.test.ts` 涵蓋正常回應、null 欄位、各欄位格式錯誤。
- [x] 1.2 [after: 1.1] 依 design「後端模式的個人資料由 useProfile 提供」新增 `useProfile(userId)`：示範模式回傳 `useAccount` 的資料；後端模式以登入者 id 與登入憑證為鍵，三個頁面共用同一份結果，換帳號或換憑證時丟掉前一份並取消舊請求、晚到的舊回應不採用，401 交給共用登入流程，其他失敗保留同帳號已讀到的資料並提供 `retry`（Profile data in backend mode）；驗證：hook 的 DOM 測試涵蓋共用一次請求、重新載入才重讀、換帳號、晚到的舊回應、401 與格式錯誤。

## 2. 頁面

- [x] 2.1 [after: 1.2] 個人資訊頁與帳號資訊首頁改用 `useProfile`：後端模式下員工編號、職稱、Email、電話來自後端，讀取中顯示「載入個人資料中…」、失敗顯示「無法讀取個人資料（原因）」與「重新載入」，副標在讀取中、失敗時只顯示部門；示範模式不變（Profile page shows personal information、Profile data in backend mode）；驗證：新增 `src/features/account/pages/apiProfile.dom.test.tsx` 涵蓋情境 Profile from the backend、Loading and failure、Another user signs in，既有 `profile.dom.test.tsx` 的測試內容不修改仍通過（只在測試上方加 `spectra-scenario` 情境標記註解）。
- [x] 2.2 [after: 2.1] 依 design「後端模式下電話改為唯讀」與「後端模式下頭像只存在這台瀏覽器」調整編輯頁：後端模式下電話和其他唯讀欄位一起顯示、沒有電話輸入框，頭像區多「頭像目前只存在這台瀏覽器，其他人與其他裝置看不到」，「儲存」在頭像有變動時才可按，只存頭像並顯示「頭像已更新」，讀取中、失敗時唯讀區顯示與個人資訊頁相同的提示（Edit page fields、Edit page in backend mode、Saving profile changes）；驗證：`apiProfile.dom.test.tsx` 涵蓋情境 Phone is read-only、Save an avatar in backend mode，既有示範模式的編輯頁測試不修改仍通過。

## 3. 驗收與送出

- [x] 3.1 [after: 2.2] 全部檢查通過：`npm test`、`npm run lint`、`npm run build`、`npx prettier --no-semi --single-quote --print-width 140 --check src/features/account`、`spectra validate account-profile-api`；驗證：各指令的輸出。
- [x] 3.2 [after: 3.1] 擬後端 issue 草稿（1-FOR-ALL/F2E05_projectData）：請後端提供本人修改電話、上傳與移除頭像的 API，並在 `GET /api/auth/me` 回傳頭像；驗證：草稿交給使用者確認，確認後才開 issue。
  - 已於 2026-12-31 經使用者確認後開成 https://github.com/1-FOR-ALL/F2E05_projectData/issues/17
- [x] 3.3 [after: 3.1] 使用者以後端模式開啟 `/account/profile` 與 `/account/profile/edit`；驗證：看到的員工編號、職稱、Email、電話與後端一致，電話不能編輯，頭像提示只存在這台瀏覽器。
  - 2026-12-31 使用者已以後端模式完成驗收。
