## Context

- 目前沒有登入：`src/auth/CurrentUserProvider.tsx` 直接給預設使用者，`src/components/DevRoleSwitcher.tsx` 切換身分。
- `src/app/featureModules.ts` 只接受 `src/config/navItems.ts` 裡的路徑，且所有模組路由都掛在 `AppLayout`（含側欄）底下；登入頁需要「不需登入、不在側欄版面裡」的路由，這要等 ①（issue #23）。
- 帳號資訊（PR #22，尚未合併）把密碼存在 `src/features/account/` 自己的 localStorage；本分支看不到那份程式，也不可依賴它。
- 共用 UI：`src/components/ui/` 有 Button、TextField、Dialog、FieldError 可用。
- 測試工具（vitest、happy-dom）尚未進 dev；PR #19、#22 都加了相同版本。

## Design Source

- 來源：Penpot 檔「帳號資訊Wireframe_V2」，畫面 `1. 登入`、`1-1. 登入失敗提示`、`1-2. 帳號鎖定提示`、`1-3. 登入（密碼已過期）`、`1-3a. 強制變更密碼`、`1-3b. 密碼變更成功`、`1-4. 忘記密碼`、`1-4a. 重設信已寄出`、`1-4b. 重設密碼信件`、`1-4c. 設定新密碼`、`1-4d. 密碼重設成功`（2026-12-09 以 Penpot MCP 讀取）。
- 快取：`.spectra/design-cache/login-pages/`（1-1、1-3a、1-4 三張截圖；不提交）。其餘數值如下表，由 Penpot 圖層直接讀出。

| 項目 | 數值 |
| --- | --- |
| 頁面背景 | 全版置中，背景 paper-soft（#f6f6f4） |
| 登入卡片（登入、失敗、鎖定、已寄出） | 寬 440，內距 32，圓角 8，白底，邊框 line（#e4e4e0） |
| 寬版卡片（強制變更、設定新密碼） | 寬 520，內距 32，圓角 8 |
| 信件預覽 | 寬 640，圓角 8，白底，邊框 line；信件資訊區內距 24，下方 1px 分隔線 |
| 品牌標題 | 「1 FOR ALL」28px / 900，置中；副標「企業資訊入口」13px / 400，ink-2（#555555） |
| 頁面標題（其他卡片） | 28px / 900，靠左；副標 13px，ink-2 |
| 欄位 | 標題 12px / 700；輸入框高 36、圓角 4、邊框 line，文字 15px；欄位間距 16 |
| 主要按鈕 | 高 44、全寬、圓角 4、ink（#111111）底、白字 15px / 700 |
| 次要按鈕 | 高 44、全寬、白底、ink 邊框（重新寄送、改用 Email 重設密碼） |
| 文字按鈕 | 高 36，15px / 700（忘記密碼？靠右、返回登入、登出置中） |
| 錯誤提示列（失敗、鎖定） | 高 72、圓角 4、底色 #f8e1dd、文字 #9a2c1e、alert-triangle 圖示 16px；標題 15px / 700 |
| 資訊提示列（密碼已過期） | 底色 paper-soft、info 圖示；已寄出用白底＋line 邊框、check 圖示 |
| 密碼規則區 | 圓角 8、paper-soft 底、內距 16；標題「密碼規則」12px / 700；每條 13px，行距 28（設計稿 4 條，實作 6 條，高度隨之增加） |
| 鎖定時的欄位 | paper-soft 底、文字 #8a8a8a；登入按鈕 line 底、#8a8a8a 字 |
| 成功對話框 | 寬 480、圓角 8，標題 20px / 700 下方 2px ink 粗底線，主要按鈕靠右 |

顏色一律用 `src/index.css` 的 token；錯誤紅色沿用專案既有的錯誤色 token（apply 時查 index.css，找不到相符 token 再回報）。

## Goals / Non-Goals

**Goals:**

- 11 個畫面的版面、文字與設計稿一致。
- 登入、鎖定、過期、重設的規則可用純函式測試；每條流程有 happy-dom 畫面測試。
- 頁面只透過 `LoginService` 讀寫資料，① 合併後換掉實作即可上線。

**Non-Goals:**

- 修改任何共用檔案；註冊 `/login` 路由、未登入導向、目前使用者改由登入決定（屬 ①）。
- 與帳號資訊共用密碼資料、帳號資訊的真登出（等 ① 與 #22 合併後另開小 PR）。
- 真正寄信、記住我、登入紀錄寫入。

## Decisions

### 頁面只依賴模組內的 LoginService 介面

頁面透過 React context 取得 `LoginService`；預設實作是模組自己的 localStorage mock。① 合併後，`src/auth/` 提供同名函式，只要把預設實作換成轉呼叫 `src/auth/`，頁面與測試不用改。

替代方案：直接寫進 `src/auth/`——違反「模組 PR 不改共用檔」且要等 #16；直接讀帳號資訊的 localStorage——模組互相依賴，而且本分支沒有那份程式。

### 帳號名稱由使用者 id 產生

`user` + id 補三位數（id 9 → `user009`）。帳號比對不分大小寫、去掉前後空白。設計稿以 `user001` 示範王小明，但共用 mock 的王小明是 id 9；以共用 mock 為準。

### Email 與到期資料放在模組 mock

共用 `User` 沒有 Email；登入模組自己的 mock 以 id 對應 Email，內容與帳號資訊 mock 相同（例：id 9 → `xiaoming.wang@company.com`）。所有人 `passwordChangedAt` 為 `2026-09-15T14:32`，只有 id 16 為 `2026-08-01T09:00`（到期 2026-11-01，已過期）。

### 失敗次數以輸入的帳號計算

連續錯誤次數存在 `failures[帳號]`，不存在的帳號也照樣計算並顯示相同訊息，不透露帳號是否存在。登入成功時歸零；鎖定到期後次數歸零重新計算。

### 鎖定倒數由頁面計時重算

鎖定時存 `lockedUntil`（本地時間 ISO）。頁面每秒用目前時間判斷是否仍鎖定，時間到自動恢復可輸入。`lockedUntil` 存在 localStorage，重新整理後鎖定仍有效：再次送出時 `signIn` 回傳 locked，頁面隨即進入鎖定畫面（重新整理後帳號欄是空的，不在輸入帳號時主動停用欄位）。

### 密碼過期時先發臨時通行，不算登入

帳密正確但已過期：`signIn` 回傳 `{ status: 'expired', ticket }`，不寫入登入狀態；強制變更頁憑 `ticket` 變更密碼。按「進入系統」才寫入登入狀態；按「登出」丟棄 ticket 回登入頁。ticket 只存在記憶體（sessionStorage），重新整理強制變更頁時若 ticket 不在就回登入頁。

### 重設連結用一次性 token，30 分鐘有效

申請重設產生新 token（隨機字串）並記錄到期時間，舊 token 立即失效；設定新密碼成功後 token 失效。信件預覽頁與設定新密碼頁都以網址參數 `?token=` 取得 token；token 不存在、已用過或過期時，頁面顯示「連結已失效」並提供「重新申請」回到忘記密碼頁。

### Email 未綁定任何帳號時顯示欄位錯誤

示範系統以容易測試為優先：Email 格式錯誤顯示「Email 格式不正確，例：name@company.com」，格式正確但不存在顯示「此 Email 未綁定任何帳號」。正式上線改接後端時，再依資安政策改成一律顯示已寄出。

### 密碼規則與帳號資訊相同的 6 條

使用者決定：登入設計稿畫的是 4 條合併寫法，但改成與帳號資訊（PR #22）變更密碼頁一致的 6 條：至少 8 個字元、包含大寫英文字母、包含小寫英文字母、包含數字、包含特殊符號（如 ! @ # $）、不可與前 3 次密碼相同（紀錄含目前密碼，最多保留 3 筆）。顯示方式、錯誤訊息與提示列格式也照帳號資訊：未輸入顯示 •，輸入後 ✓ 或紅色 ✕；提示列「新密碼不符合規則」＋「尚未符合：」列出未符合項目。唯一差別是欄位錯誤寫「請參考下方說明」，因為登入頁的規則區在欄位下方。

兩個模組不能互相 import，規則先在登入模組各寫一份；① 合併、帳號資訊改用 `src/auth/` 時，再把規則收進 `src/auth/` 共用。替代方案：照設計稿 4 條——同一系統兩處規則寫法不同，使用者容易困惑。

## Implementation Contract

**行為**

- `/login`：輸入帳密按「登入」或 Enter。
  - 帳密錯誤：欄位下方「帳號或密碼錯誤，請重新輸入」，上方錯誤提示列「帳號或密碼錯誤」「剩餘嘗試次數 N 次，連續錯誤 5 次將暫時鎖定 1 分鐘。」，密碼欄清空。
  - 第 5 次錯誤：提示列改為「帳號已暫時鎖定」「連續輸入錯誤 5 次，請於 1 分鐘後再試。」，欄位與登入按鈕停用，「忘記密碼？」換成次要按鈕「改用 Email 重設密碼」。
  - 帳號或密碼空白：對應欄位顯示「請輸入帳號」/「請輸入密碼」，不計入失敗次數。
  - 帳密正確且未過期：寫入登入狀態，前往 `/`。
  - 帳密正確但已過期：前往 `/login/change-password`（強制變更頁）。
- 強制變更頁：顯示「帳號：userNNN」、「密碼已過期」提示列；新密碼、確認新密碼、規則區；「變更密碼並登入」成功後跳出「密碼已更新」對話框「新密碼已生效，下次須變更日期為 YYYY / MM / DD。」與「進入系統」。
- `/forgot-password`：公司 Email 欄、「寄送重設連結」、「返回登入」。成功前往 `/forgot-password/sent`，顯示遮罩 Email（第一個字元保留，其餘 @ 前每個字元以 * 取代，例 `x************@company.com`；設計稿的 7 個 * 只是示意）；「開啟重設信件（demo）」前往 `/forgot-password/mail?token=…`；「重新寄送」產生新 token；「返回登入」回 `/login`。
- 信件預覽：主旨「【1 FOR ALL】重設您的密碼」、寄件者、收件者、「<姓名> 您好：」、帳號、「重設密碼」按鈕前往 `/reset-password?token=…`。
- 設定新密碼：「確認重設」成功後對話框「密碼已重設」「請使用新密碼重新登入。」與「返回登入」。
- 送出新密碼的錯誤：空白「請輸入新密碼」／「請再次輸入新密碼」；不符規則時欄位「新密碼未符合密碼規則，請參考下方說明」，提示列「新密碼不符合規則」「尚未符合：…」；確認不一致「兩次輸入的新密碼不一致」。重設成功會同時清除該帳號的失敗次數與鎖定。

**介面**

```ts
type SignInResult =
  | { status: 'ok'; userId: number }
  | { status: 'expired'; userId: number; ticket: string }
  | { status: 'invalid'; remaining: number }
  | { status: 'locked'; lockedUntil: string }

interface LoginService {
  signIn(username: string, password: string, now: Date): SignInResult
  lockState(username: string, now: Date): { lockedUntil: string } | null
  ticketUserId(ticket: string): number | null
  changeExpiredPassword(ticket: string, next: string, now: Date): { ok: true; dueDate: string } | { ok: false; reason: 'ticket' | 'history' }
  completeSignIn(ticket: string): number | null
  requestReset(email: string, now: Date): { ok: true; token: string; maskedEmail: string } | { ok: false; reason: 'unknown' }
  resetInfo(token: string, now: Date): { userId: number; username: string; email: string } | null
  resetPassword(token: string, next: string, now: Date): { ok: true } | { ok: false; reason: 'token' | 'history' }
  passwordHistory(userId: number): string[]
  signedInUserId(): number | null
  signOut(): void // 同時丟棄尚未完成的強制變更 ticket
}
```

- localStorage `eip.login.v1`：`{ accounts: { [userId]: { passwords: string[]; passwordChangedAt: string } }, failures: { [username]: { count: number; lockedUntil: string | null } }, resets: { [token]: { userId: number; expiresAt: string; used: boolean } }, session: { userId: number } | null }`；讀不到或格式錯誤時以 mock 預設值啟動。
- sessionStorage `eip.login.ticket.v1`：強制變更用的 `{ [ticket]: { userId, changed } }`；`changeExpiredPassword` 成功才把 `changed` 設為 true，`completeSignIn` 只接受已變更的 ticket；同一位使用者再次以過期密碼登入時，舊 ticket 作廢。帳號、token、ticket 為鍵的紀錄一律用沒有原型的物件，`constructor` 這類字串查不到內建屬性；頁面之間以 router state 傳遞 ticket（已寄出頁也以 router state 傳遞 Email 與 token），強制變更頁用 `ticketUserId` 檢查並顯示帳號。
- 匯出 `loginRoutes: RouteObject[]`（`/login`、`/login/change-password`、`/forgot-password`、`/forgot-password/sent`、`/forgot-password/mail`、`/reset-password`）與 `LoginServiceProvider`，供 ① 註冊。

**失敗處理**

- localStorage 寫入失敗：顯示提示列「無法儲存，瀏覽器儲存空間不足」，流程停在原頁。
- 無效 ticket / token：分別回登入頁、顯示「連結已失效」。

**驗收**

- `npx vitest run` 通過：規則、鎖定、到期、token 的純函式測試，以及每個流程的 happy-dom 頁面測試（測試以 MemoryRouter 直接掛 `loginRoutes`）。
- `npm run build`、`npm run lint`、prettier 檢查通過；`git diff origin/dev` 只動到 `src/features/login/`、`docs/spectra/`、（如需要）`package.json`、`package-lock.json`。
- 本機以不提交的臨時路由在瀏覽器對照 11 個畫面。

**範圍**：只在 `src/features/login/`；不建立 `module.tsx` 的路由註冊（`featureModule` 目前無法表達不需登入的頁面），由 ① 接上。

## Risks / Trade-offs

- [合併後暫時用不到] ② 合併到 dev 時尚未掛上路由 → PR 說明寫清楚依賴 ①；① 只需註冊 `loginRoutes` 與 Provider。
- [與帳號資訊密碼不同步] 在登入改的密碼不會反映到帳號資訊，反之亦然 → 明列為後續小 PR，PR 說明告知。
- [① 的介面可能調整] ① 實作時若函式簽名不同 → 只需改 `LoginService` 預設實作的轉接，頁面不動。
- [設計稿帳號示範為 user001] 與 id 對應的 user009 不同 → 以共用 mock 為準，PR 說明註明。
