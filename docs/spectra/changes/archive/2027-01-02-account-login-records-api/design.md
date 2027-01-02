## Context

「密碼與隱私」頁（`SecurityPage`）的登入紀錄一律取自帳號資訊模組的 mock（`loginRecordsOf`、`recentLoginRecords`），後端模式也一樣，並顯示「示範資料」說明。後端已部署 `GET /api/auth/me/login-records`（1-FOR-ALL/F2E05_projectData#23）：

- 回應包在 `data` 裡，是陣列，新的在前；沒有紀錄時是空陣列。
- 每筆：`id`（字串）、`logged_in_at`（UTC ISO）、`user_agent`（原始字串，最多 500 字，可能 `null`）、`ip`（可能 `null`）、`success`（boolean）。
- `limit` 1～50，不帶時 7；只回傳本人的紀錄。
- 還沒完成強制改密碼的帳號回 403 `PASSWORD_CHANGE_REQUIRED`。

同一頁的密碼狀態已有後端模式的寫法（`useApiPasswordStatus`：進入頁面與切回頁籤時重新取得，重新取得失敗時保留上一次的結果並標記 stale，401 交給共用登入流程登出），登入紀錄比照。

## Goals / Non-Goals

**Goals:**

- 後端模式顯示後端回傳的本人最近 7 筆登入紀錄，欄位、時間格式、成功／失敗標示與示範模式相同。
- 後端模式處理讀取中、讀取失敗、沒有紀錄、需要先變更密碼的畫面。
- 示範模式的畫面與資料完全不變。

**Non-Goals:**

- 不顯示失敗原因（使用者已決定只顯示成功或失敗）。
- 不做分頁或「查看更多」；只顯示最近 7 筆。
- 不修改共用檔案（`src/auth/`、`src/lib/api/` 等）；只用現有的 `authorizedRequest`。
- 不處理 1/1 中午前的內部 IP（`10.` 開頭）紀錄，照後端回傳顯示。

## Decisions

### 登入紀錄 API 與資料轉換

新增 `src/features/account/data/loginRecordsApi.ts`，`fetchLoginRecords(signal)` 以 `authorizedRequest` 呼叫 `GET /api/auth/me/login-records?limit=7`，把每筆轉成畫面用的 `LoginRecord`（沿用 `accountMock.ts` 的型別，加上選用的 `id` 當列表 key）：

- `time`：`logged_in_at` 用 `toLocalIso` 轉成本地時間 ISO；無法解析時為空字串，畫面經 `formatCompactDateTime` 顯示 `—`。
- `device`：`user_agent` 經「user agent 整理」轉成文字；`null` 或空字串為 `—`。
- `ip`：`null` 或空字串為 `—`。
- `status`：`success === true` 為 `success`，其他為 `failed`。
- `data` 不是陣列時視為格式錯誤（丟 `ApiError(0)`）；陣列裡不是物件的項目略過。順序照後端（新的在前），前端不再排序，最多取 7 筆。

替代方案：在頁面裡直接轉換。不採用，因為轉換規則需要單獨測試。

### user agent 整理成作業系統 / 瀏覽器

新增純函式 `deviceLabel(userAgent)`（放在 `src/features/account/data/userAgent.ts`），輸出「作業系統 / 瀏覽器」，中間用 ` / `，與示範資料（`Windows / Chrome`）及欄名「裝置 / 瀏覽器」一致；issue 與後端文件寫的「Windows · Chrome」只是舉例，以畫面現有寫法為準。

- 作業系統依序判斷：`iPhone`、`iPad`、`Android`、`Windows`、`CrOS` → `ChromeOS`、`Mac OS X`／`Macintosh` → `macOS`、`Linux`；都不符合為 `Unknown`。iPhone、iPad 要在 macOS 之前判斷（iPad 的 user agent 含 `Mac OS X`）。
- 瀏覽器依序判斷：`Edg/`（含 `EdgA/`、`EdgiOS/`）→ `Edge`、`OPR/` → `Opera`、`SamsungBrowser/` → `Samsung Internet`、`Firefox/`／`FxiOS/` → `Firefox`、`Chrome/`／`CriOS/` → `Chrome`、`Safari/` → `Safari`；都不符合為 `Unknown`。Edge、Opera 要在 Chrome 之前判斷（它們的 user agent 也含 `Chrome/`）。
- 兩者都是 `Unknown` 時只顯示 `Unknown`（示範資料已有 `Unknown / Firefox` 的寫法）。

替代方案：引入 user agent 解析套件。不採用，因為只需要少數常見組合，新增相依套件不划算。

### 後端登入紀錄的讀取狀態

新增 `useApiLoginRecords(active)`（`src/features/account/data/useApiLoginRecords.ts`），狀態比照 `useApiPasswordStatus`：

- `loading`：第一次取得中。
- `ok`：`records`，以及 `stale`（重新取得失敗，顯示的是上一次的結果）。
- `error`：第一次就取不到（連不上、逾時、5xx、格式錯誤）。
- `passwordChangeRequired`：後端回 403 `PASSWORD_CHANGE_REQUIRED`。
- 401 不改狀態（共用登入流程會登出）。
- 進入頁面、這個分頁變更密碼成功後（訂閱 `onPasswordChanged`，否則「需要先變更密碼」的畫面沒有按鈕可恢復）與 `active` 由 false 變 true 時重新取得；已取消的請求晚到不覆蓋較新的結果（`AbortController`）；提供 `reload()`。

### 後端模式的登入紀錄畫面

`SecurityPage` 的登入紀錄區塊依模式分成兩個元件：示範模式沿用現有內容（含「示範資料」說明）；後端模式不顯示該說明，依狀態顯示：

- 讀取中：`正在讀取登入紀錄…`（`role="status"`）。
- 讀取失敗：`目前無法取得登入紀錄，請稍後再試` 與「重新讀取」按鈕。
- 需要先變更密碼：`請先變更密碼後再查看登入紀錄`（與個人資料頁「請先變更密碼後再修改資料」的寫法一致），沒有重新讀取按鈕。
- 沒有紀錄：表格標題列保留，下方顯示 `目前沒有登入紀錄`。
- 有紀錄：同示範模式的表格；`stale` 時表格上方顯示 `目前無法取得最新的登入紀錄，以下可能不是最新的` 與「重新讀取」按鈕。

表格本身抽成共用的 `LoginRecordsTable`，兩種模式共用，確保欄位與樣式一致。依 #202 審查（tasks 4.1），IP 欄可在欄內換行（`break-all`），資料列由固定 48px 改為最小 48px（`min-h-12 py-3`）隨內容增高；因為表格共用，示範模式的列高也一併適用，示範模式的資料與說明不變。

## Implementation Contract

- **行為**：設定 `VITE_API_BASE_URL` 時，開啟 `/account/security` 會送出一次 `GET /api/auth/me/login-records?limit=7`（帶目前登入者的 Bearer token），表格依後端回傳順序顯示最多 7 筆；時間是本地時間 `YYYY/MM/DD HH:mm`；裝置欄是 `deviceLabel(user_agent)`；`null` 的裝置或 IP 顯示 `—`；`success: false` 顯示「失敗」並以錯誤樣式標示。不顯示「示範資料」說明。
- **狀態畫面**：讀取中、讀取失敗（含重新讀取）、403 `PASSWORD_CHANGE_REQUIRED`、空陣列、重新取得失敗（保留上一次並提示）的文字如「後端模式的登入紀錄畫面」所列。
- **重新取得**：這個分頁變更密碼成功後（`onPasswordChanged`）、切回這個頁籤（`useIsActiveTab` 由 false 變 true）或按「重新讀取」時重送；較舊的回應不覆蓋較新的結果。
- **示範模式**：沒有設定 `VITE_API_BASE_URL` 時不發出請求，資料與「示範資料」說明與現有測試 `security.dom.test.tsx` 的 Login records 案例相同；列高隨共用表格改為最小 48px。
- **驗收**：`deviceLabel` 單元測試涵蓋上列作業系統與瀏覽器組合、`null`、無法辨識；後端模式 DOM 測試涵蓋每一種狀態畫面、時間轉換、`null` 欄位、順序、切回頁籤重新取得；`npm run lint`、`npm run build`、`spectra validate` 通過。
- **範圍內**：`src/features/account/` 下的資料、hook、頁面、測試，以及 `account-security` 規格。
- **範圍外**：共用檔案、後端、登入模組、人員帳號後臺。

## Risks / Trade-offs

- [user agent 規則只涵蓋常見瀏覽器] → 無法辨識時顯示 `Unknown`，不會顯示錯誤的名稱；日後需要再加規則。
- [後端的時間是 UTC，測試環境的時區會影響顯示] → 測試用與 `apiPassword.dom.test.tsx` 相同的方式，以 `new Date(iso)` 算出本地時間再比對。
- [已有的後端模式密碼測試會因為頁面多送一個請求而碰到「測試沒有設定回應」] → 在 `apiPassword.dom.test.tsx` 的預設路由加上登入紀錄的回應。
