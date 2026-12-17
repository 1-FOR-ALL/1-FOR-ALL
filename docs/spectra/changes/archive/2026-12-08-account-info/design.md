## Context

- 側欄個人區（共用的 ProfileArea）的齒輪按鈕連到 `/account`。`src/router.tsx` 目前把 `/account` 寫死成 PlaceholderPage，`src/lib/pageTitle.ts` 讓頂部列顯示「帳號資訊」。
- 模組註冊機制 `src/app/featureModules.ts` 只接受 `src/config/navItems.ts` 裡的路徑。`/account` 不在 navItems，所以模組註冊的 `/account` 會被略過。這三個都是共用檔案，本變更不能修改。
- 共用的 `User` 型別只有 id、name、role、department。設計稿需要的員工編號、職稱、Email、電話、到職日、頭像都不存在。
- 文件簽核（PR #18）與檔案管理（PR #19）都還沒合併進 `dev`，`dev` 沒有 vitest，也沒有可以 import 的頁籤保留程式。模組之間也不應互相 import。
- 登入機制另開分支處理，本變更期間系統仍然以「切換 mock 使用者」的方式決定目前使用者。

## Design Source

- 來源：Penpot 檔「帳號資訊Wireframe_V2」，頁面「帳號資訊完整流程原型（展開版）」，2026-12-07 以 Penpot MCP 掃描。本變更使用其中 2、3、3-1、3-1a、3-1b、3-2、3-2a～3-2e、4、4-1、4-1a、4-1b 等 16 個畫面。
- 本機快取：`.spectra/design-cache/account/`（12 張 PNG 截圖，例如 `2-account-home.png`、`3-1b-edit-invalid.png`、`4-1b-new-password-invalid.png`）。
- 關鍵視覺數值（Penpot 讀出，實作時對應到 `src/index.css` 的 token）：

| 元素 | 數值 | 對應 token／元件 |
| --- | --- | --- |
| 內容區寬度 | 1144px，左右留白 32px | 頁面容器 |
| 頁面標題 | Noto Sans TC 28px / 900，#111111 | `text-ink` |
| 卡片 | 白底、1px #E4E4E0 框線、圓角 8px、內距 24px | `bg-paper border-line rounded-lg` |
| 首頁摘要卡 | 高 112px；頭像 64px 圓形 #F3E3A3、字 20px / 700 | `bg-yellow-200` |
| 編輯頁頭像 | 80px 圓形 | `bg-yellow-200` |
| 姓名 | 20px / 700；部門職稱 13px / 400 #555555 | `text-ink-2` |
| 入口卡片 | 560 × 76px；圖示底 40px、圓角 4px、#E2EEEF；圖示 lucide `file-text`、`arrow-right` 20px | `bg-teal-100` |
| 區塊標題 | 16px / 700 | — |
| 欄位標題 | 12px / 700；唯讀值 15px / 400 | — |
| 輸入框 | 高 36px、圓角 4px；錯誤時框線 #C23A28 | 共用 `TextField`（error） |
| 欄位錯誤 | 13px #C23A28，lucide `alert-triangle` 16px | 共用 `FieldError` |
| 提示列（錯誤） | 高 48px、圓角 4px、底 #F8E1DD、文字 15px #9A2C1E，類型字 700 | `bg-warning-soft text-warning-strong` |
| 按鈕 | 高 44px、圓角 4px；主要黑底白字、次要黑框白底；上傳頭像按鈕高 36px | 共用 `Button` primary／secondary |
| 登入紀錄表頭 | 高 40px、底 #F6F6F4、文字 12px / 700 #555555 | `bg-paper-soft text-ink-2` |
| 登入紀錄列 | 高 48px，分隔線 #E4E4E0；時間與 IP 用 JetBrains Mono 13px / 500 | `font-mono` |
| 狀態標籤 | 成功：黑框白底加勾；失敗：#F8E1DD 底 #9A2C1E 字 | 共用 `StatusTag` 的「已完成」「退回錯誤」 |
| 密碼規則面板 | 底 #F6F6F4、圓角 8px；未符合規則紅字 700 加 lucide `x`，符合加 `check` | `bg-paper-soft`、`text-warning` |
| 對話框 | 寬 480px，標題下方黑色實線 | 共用 `Dialog` |

## Goals / Non-Goals

**Goals:**

- 完成登入後帳號資訊區的 16 個畫面：首頁、個人資訊、編輯資料（含頭像上傳裁切）、密碼與隱私、變更密碼。
- 所有程式放在 `src/features/account/`，以 `featureModule` 註冊，不修改任何共用檔案。
- 資料以模組 mock 為底、localStorage 為修改層，依使用者 id 分開。
- 頂部列頁籤與未存輸入的保留方式和檔案管理一致。

**Non-Goals:**

- 登入頁、登入失敗與鎖定、密碼過期強制變更、忘記密碼與重設信：屬登入機制分支，本變更不做。
- 真正的登出與「5 秒後自動登出」：登入機制完成後由該分支改成真的登出（見決策「登出暫時行為」）。
- 側欄個人區頭像同步：需修改共用的 `src/components/sidebar/ProfileArea.tsx`，留到登入機制分支一併請組員處理；本變更的成功提示因此不寫「與側欄」。
- 擴充共用 `User` 型別或 `src/mocks/users.ts`。
- 後端 API、密碼雜湊等真正的安全機制：密碼只是前端示範資料。

## Decisions

### 模組註冊與路由

`src/features/account/module.tsx` 匯出 `featureModule`，routes 的 key 為 `/account`，element 為 `AccountLayout`，children 為 index 與 `*` 兩條路由，兩者都指向同一個頁籤容器 `AccountTabsOutlet`。容器內用 `useRoutes` 依各頁籤記住的路徑渲染：`''`（首頁）、`profile`、`profile/edit`、`security`、`security/password`，其他路徑渲染共用的 `NotFoundPage`。

替代方案：在 router 子路由直接列出每一頁。這樣切換頁籤會卸載頁面，未存輸入會消失，不符合「切換頁籤保留輸入」的需求。

因為 `featureModules.ts` 目前會略過 `/account`，需另開 issue 請負責共用外框的組員讓 `/account` 可以由模組註冊（例如 `featureModules` 接受不在側欄、所有角色可進入的額外路徑，並拿掉 `router.tsx` 的 PlaceholderPage）。合併前，本機以不提交的臨時改動驗證。

### 帳號資料儲存

`src/features/account/data/` 提供：

- `accountMock.ts`：16 位 mock 使用者各一筆 `AccountProfileSeed`（employeeNo、jobTitle、email、phone、hireDate、passwordChangedAt），共用的初始密碼 `Passw0rd!`，以及每人的登入紀錄（`LoginRecord`：time、device、ip、status）。王小明（id 9）的資料：EMP-000009、業務專員、`xiaoming.wang@company.com`、`0912-345-678`、到職日 2021-03-01、上次變更 2026-09-15 14:32。
- `accountStore.ts`：讀寫 localStorage `eip.account.v1`，格式為 `{ [userId]: { email?, phone?, avatar?: string | null, passwords?: string[], passwordChangedAt?: string } }`。讀取時以 mock 為底、儲存值覆蓋；JSON 壞掉或格式不符時視為空物件。監聽 `storage` 事件，讓同一瀏覽器的其他分頁同步。
- `AccountProvider`：不設全站 Provider。資料由 `useAccount(userId)` hook 讀取（`useSyncExternalStore` 訂閱 store），頁面與首頁共用同一份快照。

替代方案：放進 IndexedDB。資料量小（頭像壓成 256px JPEG 約 10～30KB），localStorage 足夠，也和檔案管理的 `eip.files.v1` 一致。

### 頂部列頁籤與未存輸入保留

複製檔案管理的頁籤做法到 `src/features/account/tabs/`，但頁籤以「區段」為單位，而不是每個網址一個：

- 區段 key：`profile`（`/account/profile` 開頭）、`security`（`/account/security` 開頭）。
- `openTabs.ts`：純函式 `visitTab`、`closeTab`、`activeSectionOf`，狀態為 `{ tabs: { key, path }[] }`，存在 sessionStorage `eip.account.openTabs.v1`。
- `topBarTabs.ts`：把狀態轉成 `useTopBarTabs()` 需要的陣列；第一個「帳號資訊」頁籤沒有 `onClose`。
- `AccountTabsOutlet`：首頁與每個已開區段各掛一份頁面，用 `hidden` 隱藏非目前的頁籤；關閉頁籤即卸載，未存輸入一併丟棄。
- 首頁入口卡片：該區段已開時導向它記住的路徑，否則導向區段根路徑。

替代方案：直接 import `src/features/files/tabs/`。檔案管理尚未合併，模組之間也不應互相依賴，所以複製一份並簡化。

### 輸入格式檢查

`src/features/account/validation.ts` 提供純函式：

- `validateEmail(value)`：trim 後空字串回「請輸入 Email」；不符合 `^[^\s@]+@[^\s@]+\.[^\s@]+$` 回「Email 格式不正確，例：name@company.com」。
- `normalizePhone(value)`：去掉空白與連字號後必須符合 `^09\d{8}$`，回傳 `09XX-XXX-XXX` 或錯誤；空字串回「請輸入電話」。
- `passwordRules(password, history)`：回傳 6 條規則各自是否符合；特殊符號為 `/[^A-Za-z0-9\s]/`。
- `validatePasswordForm(form, history)`：依規格的檢查順序回傳各欄位訊息與提示列內容；不檢查舊密碼正確性。舊密碼比對由頁面在表單通過後呼叫 `isCurrentPassword`。

### 頭像上傳與裁切

`AvatarCropDialog` 用共用 `Dialog`，以 `FileReader` 讀成 data URL 載入圖片（避免在 effect 內直接 setState），計算讓圖片剛好蓋住 220px 圓形（依設計稿量測）的基本倍率，縮放範圍 1x～3x（滑桿與 －／＋，每次 0.1），拖曳用 pointer events，位置限制在圖片永遠蓋住圓形。確定時用 canvas 畫出圓形範圍的正方形區域，輸出 256 × 256 px 的 JPEG data URL（品質 0.9）。檔案檢查：`type` 為 `image/jpeg` 或 `image/png`，且 `size <= 2 * 1024 * 1024`。大小顯示為 MB，四捨五入到小數一位。

替代方案：使用 react-easy-crop 等套件。需求只有縮放加拖曳，自己做可以避免新增相依套件。

### 登出暫時行為

首頁的「登出」打開共用 `Dialog`，標題「登入功能建置中」，內文「登入與登出功能將在登入機制完成後開放。」，按鈕「確定」。變更密碼成功的對話框按鈕為「確定」，不倒數。這兩處集中在 `src/features/account/logout.tsx` 的常數與元件，登入機制分支只需改這裡。

### 測試環境

`package.json` 加入和 PR #19 相同的 `"test": "vitest run"`、devDependencies `vitest ^5.1.2` 與 `happy-dom ^21.0.4`，`vite.config.ts` 不改，測試檔用 `// @vitest-environment happy-dom` 標註。之後和 #18／#19 合併時 `package.json` 內容相同，衝突容易解。純函式（validation、openTabs、日期計算、store）用單元測試；頁面用 happy-dom 掛載 `MemoryRouter` 加模組路由測試。

## Implementation Contract

**範圍內：**

- `src/features/account/` 底下的所有檔案；`package.json`、`package-lock.json` 的測試相依。
- 行為以三份規格 `account-navigation`、`account-profile`、`account-security` 為準。

**範圍外：**

- 任何 AGENTS.md 列出的共用檔案（`src/router.tsx`、`src/app/`、`src/config/navItems.ts`、`src/components/`、`src/auth/`、`src/mocks/users.ts`、`src/types.ts`、`src/index.css` 等）。
- 登入機制的畫面與行為。

**資料形狀：**

- localStorage `eip.account.v1`：`Record<string, { email?: string; phone?: string; avatar?: string | null; passwords?: string[]; passwordChangedAt?: string }>`，key 為使用者 id 字串；`avatar: null` 表示使用者移除了頭像，未設定表示沿用 mock（mock 沒有頭像）；`passwords` 第一個為目前密碼，最多 3 個；時間為 ISO 字串。
- sessionStorage `eip.account.openTabs.v1`：`{ tabs: { key: 'profile' | 'security'; path: string }[] }`。

**失敗模式：**

- localStorage 寫入失敗（容量不足）：顯示提示列「無法儲存，瀏覽器儲存空間不足」，表單保留輸入。
- 圖片載入失敗（檔案損毀）：顯示和格式不符相同的錯誤提示列。
- 儲存資料格式錯誤：忽略並回到 mock 值，不讓頁面當掉。

**驗收：**

- `npm test`、`npm run lint`、`npm run build` 全部通過。
- `npx prettier --no-semi --single-quote --print-width 140 --end-of-line auto --check "src/features/account/**/*.{ts,tsx}"` 通過。
- 本機以臨時路由改動在瀏覽器逐一走過 16 個畫面，與 `.spectra/design-cache/account/` 截圖比對。

## Risks / Trade-offs

- [共用 issue 沒有及時合併，`/account` 在 dev 上仍是建置中頁面] → 模組 PR 說明清楚依賴該 issue；模組本身不受影響，合併後立即生效。
- [頭像 data URL 佔用 localStorage] → 固定輸出 256px JPEG（估計 10～30KB，實作時用一張 2MB 照片量測確認），並處理寫入失敗。
- [密碼以明碼存在 localStorage] → 只是前端示範資料，規格與 PR 說明都註明；後端完成後改呼叫 API。
- [和 #18／#19 的 `package.json` 衝突] → 使用完全相同的版本與指令，衝突時保留兩邊後重產 lock 檔。
- [頁籤程式和檔案管理重複] → 先各自維護；之後若團隊要抽成共用元件，另開共用 PR。

## Migration Plan

純新增模組，不需要資料遷移。回退方式：移除 `src/features/account/` 與測試相依即可，`/account` 會回到建置中頁面。

## Open Questions

- 共用 issue 的具體做法（`featureModules` 的新欄位名稱、是否同時移除 `getPageTitle` 的 `/account` 特例）由負責共用外框的組員決定；本模組只需要 `/account` 與子路由能由模組註冊。
