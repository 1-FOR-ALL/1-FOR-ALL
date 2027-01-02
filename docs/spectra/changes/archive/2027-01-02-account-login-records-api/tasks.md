## 1. 登入紀錄 API 與資料轉換

- [x] 1.1 依「user agent 整理成作業系統 / 瀏覽器」新增 `deviceLabel(userAgent)`（src/features/account/data/userAgent.ts）：回傳「作業系統 / 瀏覽器」，iPhone／iPad 先於 macOS、Edge／Opera 先於 Chrome 判斷，兩者都無法辨識時回傳 `Unknown`，`null`／空字串回傳 `—`。驗證：新增 `userAgent.test.ts` 涵蓋 Windows Chrome、Windows Edge、macOS Safari、macOS Firefox、iPhone Safari、iPad Safari、Android Chrome、Android Samsung Internet、Linux Firefox、ChromeOS Chrome、Opera、無法辨識、`null`，全部通過。
- [x] 1.2 [after: 1.1] 依「登入紀錄 API 與資料轉換」新增 `fetchLoginRecords(signal)`（src/features/account/data/loginRecordsApi.ts）：以 `authorizedRequest` 送出 `GET /api/auth/me/login-records?limit=7`，把 `logged_in_at` 轉成本地時間 ISO（無法解析為空字串）、`user_agent` 經 `deviceLabel`、`ip` 的 `null`／空字串為 `—`、`success === true` 為成功，保留 `id`；`data` 不是陣列時丟 `ApiError(0)`，非物件項目略過，最多 7 筆。驗證：由 2.3 的後端模式 DOM 測試覆蓋（時間、`null` 欄位、順序、格式錯誤）。

## 2. 後端模式的登入紀錄畫面

- [x] 2.1 [after: 1.2] 依「後端登入紀錄的讀取狀態」新增 `useApiLoginRecords(active)`（src/features/account/data/useApiLoginRecords.ts）：狀態 `loading`／`ok`（records、stale）／`error`／`passwordChangeRequired`；403 `PASSWORD_CHANGE_REQUIRED` 為 `passwordChangeRequired`，401 不改狀態，重新取得失敗保留上次結果並標記 stale；`active` 由 false 變 true 或 `reload()` 時重送，已取消的請求不覆蓋較新的結果。驗證：由 2.3 的 DOM 測試覆蓋（切回頁籤重新取得、重新讀取、stale 提示）。
- [x] 2.2 [after: 2.1] 依「後端模式的登入紀錄畫面」改寫 `SecurityPage` 的登入紀錄區塊：表格抽成 `LoginRecordsTable` 兩種模式共用；示範模式沿用 mock 與「示範資料」說明；後端模式不顯示該說明，依狀態顯示 `正在讀取登入紀錄…`、`目前無法取得登入紀錄，請稍後再試`＋重新讀取、`請先變更密碼後再查看登入紀錄`、`目前沒有登入紀錄`、stale 時 `目前無法取得最新的登入紀錄，以下可能不是最新的`＋重新讀取。驗證：既有 `security.dom.test.tsx` 的 Login records 案例不改仍通過（示範模式不變），文字由內容檢查確認與規格一致。
- [x] 2.3 [after: 2.2] 為「Backend mode login records」需求新增後端模式 DOM 測試 `apiLoginRecords.dom.test.tsx`，每個案例以 `spectra-scenario: account-security / <情境>` 標註，涵蓋 Backend records、Device label、No records yet、Loading and failure、Password change required、Refresh when returning to the tab、Demo mode unchanged；並在 `apiPassword.dom.test.tsx` 的預設路由加上 `GET /api/auth/me/login-records?limit=7` 的回應，避免密碼測試碰到未設定的請求。驗證：`npx vitest run src/features/account` 全部通過；新測試在改動前的 `SecurityPage` 上會失敗。

## 3. 檢查

- [x] 3.1 [after: 2.3] 全部程式通過格式、lint、build 與規格檢查。驗證：`npx prettier --no-semi --single-quote --print-width 140 --check src/features/account`、`npm run lint`、`npm run build`、`spectra validate account-login-records-api` 全部成功，`spectra coverage` 顯示新情境都有測試。
- [x] 3.2 [after: 3.1] 使用者在後端模式實際開啟「密碼與隱私」頁，確認登入紀錄顯示自己的真實登入（時間為台北時間、裝置文字正確、沒有示範資料說明）。驗證：使用者回報畫面結果。

## 4. PR 複查

- [x] 4.1 [after: 3.2] 依 andy 在 #202 的意見調整 `LoginRecordsTable`：IP 欄加 `break-all`，完整的 IPv6 在欄內換行，不蓋住右邊的狀態；資料列由固定 `h-12` 改為 `min-h-12 py-3`，換行時整列跟著變高。驗證：`apiLoginRecords.dom.test.tsx` 新增完整 IPv6 的案例，在改動前的 `SecurityPage` 上會失敗，改動後 `npx vitest run src/features/account` 全部通過。

## 5. 審查後修正（archive 前）

- [x] 5.1 [after: 4.1] 依「後端登入紀錄的讀取狀態」，`useApiLoginRecords` 訂閱 `onPasswordChanged`：在這個分頁變更密碼成功後重新取得登入紀錄，原本顯示「請先變更密碼後再查看登入紀錄」的區塊不用離開頁面就會顯示紀錄（比照 `useApiPasswordStatus`）。驗證：`apiLoginRecords.dom.test.tsx` 新增 Refresh after changing the password 案例（先回 403，呼叫 `notifyPasswordChanged()` 後多送一次請求並顯示紀錄），改動前會失敗。
- [x] 5.2 [after: 5.1] 補「Backend mode login records」的 401 測試，並把 IPv6 測試改成只檢查畫面上的位址與狀態：新增 Sign-in expired 案例（先成功，重新取得回 401，表格保留、沒有失敗提示）；刪掉比對 `break-all`、`min-h-12` class 名稱的斷言，版面由 andy 在 #202 的 Edge 900／1024／1440px 實測確認。驗證：`npx vitest run src/features/account` 全部通過；401 案例在拿掉 401 判斷時會失敗（mutation check）。
- [x] 5.3 [after: 5.2] design.md 補充表格列高：4.1 起資料列為最小 48px，兩種模式共用 `LoginRecordsTable`，示範模式一併適用（資料與說明不變）。驗證：內容檢查 design.md；全站測試、`npm run lint`、`npm run build`、`spectra validate` 通過。
