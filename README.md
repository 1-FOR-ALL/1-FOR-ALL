# 1-FOR-ALL

公司內部的入口網站（EIP），把公告、行事曆、出缺勤、簽核、任務、專案、檔案與通訊放在同一個地方。

## 1-FOR-ALL 是什麼？

1-FOR-ALL 是一套企業內部入口網站，由多個功能模組和一個共用外框（側欄、頂部列、登入與權限）組成：每個模組負責一項日常工作，例如請假、文件簽核、任務派發，外框依登入者的角色（管理員、主管、員工）和部門，決定看得到哪些選單、能進入哪些頁面。

網站有兩種模式：沒有設定後端網址時是**示範模式**，資料用前端的 mock，打開就能完整操作各模組的流程；設定了後端網址（`VITE_API_BASE_URL`）時是**後端模式**，各模組改讀寫後端 API，少數後端還沒有 API 的功能仍用示範資料（見下方「改用後端 API 登入」）。以下說明示範模式的資料：資料大多存在瀏覽器裡，重新整理後仍會保留；行事曆的行程變更例外，重新整理後會回到示範資料。通訊的訊息與附件存在本機瀏覽器，同一個瀏覽器開多個分頁時會同步。

## 功能特色

**工作台**

- 首頁顯示公告輪播、今日出勤狀態與常用捷徑

**公司共用**

- 公告區：瀏覽公司公告；管理員與主管可以建立、排程發布、提前下架、重新發布公告，並查看歷史公告
- 廣播管理：管理員與主管發布顯示在整個版面最上方的廣播橫幅，可以提前結束、從歷史廣播重新發布
- 留言板：發表留言、回覆、`@` 提及同事；管理員可以刪除與還原留言和回覆
- 行事曆：提供月、週、日檢視，月／週可依個人、部門或全公司行程篩選；支援全天、跨日與重複行程，邀請參與者並發送站內異動通知；顯示 2026–2027 年臺灣國定假日與補假，並可預覽 A4 版面後用瀏覽器另存 PDF
- 通訊管理：企業通訊錄、一對一聊天、群組與私人記事；可以搜尋並跳到訊息、釘選訊息、傳送與下載附件、聊天室靜音，並顯示個人未讀數；群組可以邀請成員、交接管理權限

**個人作業**

- 出缺勤管理：員工請假、補登打卡、上傳證明文件；主管審核部門同仁的申請
- 文件簽核：送出申請、設定多個簽核關卡、審核並查看簽核歷程
- 任務派發：指派任務、繳交成果、審核完成狀態
- 專案管理：建立專案、邀請成員，管理專案的任務、檔案與設定
- 檔案管理：資料夾瀏覽、上傳與預覽檔案、建立文件、連結到專案

**帳號與權限**

- 登入、忘記密碼、重設密碼；連續輸錯 5 次會暫時鎖定，密碼過期時強制變更
- 帳號資訊：編輯個人資料、裁切大頭貼、變更密碼
- 人員帳號：管理員與人資部主管可以新增、編輯、停用人員帳號，但人資部主管不能編輯或停用管理員帳號
  - 目前只是示範：異動只存在後臺的人員資料，登入仍使用固定的示範帳號，所以新增的人員無法登入，停用的帳號也仍可登入
- 側欄依角色與部門顯示選單，有待處理的項目時顯示紅點

| 分類     | 模組       | 路徑                    | 可使用的角色       |
| -------- | ---------- | ----------------------- | ------------------ |
| 工作台   | 首頁       | `/`                     | 全員               |
| 系統管理 | 人員帳號   | `/admin`                | 管理員、人資部主管 |
| 公司共用 | 公告區     | `/announcements`        | 全員               |
|          | 公告管理   | `/announcements/manage` | 管理員、主管       |
|          | 廣播管理   | `/broadcasts`           | 管理員、主管       |
|          | 留言板     | `/message-board`        | 全員               |
|          | 留言板管理 | `/message-board/manage` | 管理員             |
|          | 行事曆     | `/calendar`             | 全員               |
|          | 通訊管理   | `/messages`             | 全員               |
| 個人作業 | 出缺勤管理 | `/attendance`           | 全員               |
|          | 文件簽核   | `/approvals`            | 全員               |
|          | 任務派發   | `/tasks`                | 全員               |
|          | 專案管理   | `/projects`             | 全員               |
|          | 檔案管理   | `/files`                | 全員               |
| 其他     | 帳號資訊   | `/account`              | 全員               |
|          | 登入       | `/login`                | 不需登入           |

選單、路徑與角色權限的設定都在 `src/config/navItems.ts`。

**技術**

- Vite + React 19 + TypeScript、React Router、Tailwind CSS v4
- 顏色、字型、間距一律使用 `src/index.css` 的 design tokens
- 圖示用 lucide-react；出缺勤證明與任務派發的成果附件用 pdf-lib 驗證 PDF
- 測試使用 Vitest（搭配 happy-dom）與 Node 內建的 `node:test`

## 安裝

需要 Node.js（建議使用最新的 LTS 版本）。

```sh
git clone https://github.com/1-FOR-ALL/1-FOR-ALL.git
cd 1-FOR-ALL
npm install
npm run dev
```

打開終端機顯示的網址（預設是 http://localhost:5173）。

### 示範帳號

共有 16 位 mock 使用者：1 位管理員，加上人資、財務、業務、行銷、資訊 5 個部門，每個部門各 1 位主管、2 位員工。

- 帳號：`user001`～`user016`（`user001` 是管理員）
- 初始密碼：`Passw0rd!`（所有帳號相同，只是示範資料）
- `user016` 的初始密碼是過期狀態，登入後會要求變更密碼；變更成功後即可用新密碼登入（新密碼一樣是 3 個月到期）
- 忘記密碼不會真的寄信：送出後按「開啟重設信件（demo）」就能繼續重設密碼

開發模式下，畫面右下角有「開發用角色切換」，不用重新登入就能換成其他使用者。

### 改用後端 API 登入

預設是上面的示範登入，資料都在瀏覽器本機。要改用後端 API（employee-management-api）登入時，把 `.env.example` 複製成 `.env.local`，填上後端網址再重新啟動 `npm run dev`：

```sh
VITE_API_BASE_URL=https://後端網址
```

設定後：

- 登入頁改用 Email＋密碼，送到 `POST /api/auth/login`；登入者的 id、姓名、角色、部門來自 `GET /api/auth/me`
- 由人資或管理員建立的新帳號第一次登入要先改密碼（`PUT /api/auth/password`），改完才進得了系統
- 登入憑證到期或被後端拒絕時會自動登出，重新登入後回到原本的頁面
- 忘記密碼頁會提示「請聯絡管理員協助重設密碼」，不進示範的重設流程（示範模式才有重設連結）
- 「開發用角色切換」不顯示
- 後端只接受允許清單裡的來源，本機請用 http://localhost:5173；正式網址 https://1-for-all-zeta.vercel.app 也已加入
- 正式網址是在 Vercel 的 Production 環境設定 `VITE_API_BASE_URL`。這是建置時讀取的變數，改了要重新部署才會生效；拿掉再重新部署就回到示範模式

各模組在後端模式下的資料來源（依 `dev` 6c10110 整理）：

| 模組                                             | 後端模式                                                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 登入、首次登入改密碼                             | 後端                                                                                                  |
| 帳號資訊：變更密碼、上次變更時間                 | 後端                                                                                                  |
| 帳號資訊：員工編號、職稱、Email、電話、頭像      | 後端；電話與頭像可以修改                                                                              |
| 帳號資訊：登入紀錄                               | 仍是示範資料，後端還沒有登入紀錄的 API                                                                |
| 後臺管理：人員帳號                               | 名單讀後端；新增、編輯、停用、重設密碼還不會存到後端                                                  |
| 廣播管理                                         | 後端                                                                                                  |
| 公告區（含首頁的公告輪播）                       | 後端                                                                                                  |
| 留言板（含提及通知）                             | 後端                                                                                                  |
| 行事曆（含首頁的今日行程）                       | 查詢讀後端；個人行程可新增、編輯、刪除；部門與公司行程唯讀，邀請未讀和自訂區間匯出先關閉              |
| 出缺勤管理：出勤紀錄、請假、補登、證明文件與審核 | 後端                                                                                                  |
| 文件簽核：申請、草稿、附件、簽核關卡與歷程       | 後端                                                                                                  |
| 任務派發：派發、送審、附件、審核                 | 後端                                                                                                  |
| 專案管理：專案、成員、封存，「任務」「檔案」分頁 | 後端；「檔案」分頁的新增文件與上傳依檔案管理的權限                                                    |
| 首頁的任務統計、專案工作台的任務統計             | 後端                                                                                                  |
| 通訊管理                                         | 後端                                                                                                  |
| 檔案管理                                         | 後端                                                                                                  |
| 通知鈴鐺                                         | 出缺勤的審核結果、留言板的提及來自後端，其餘是示範通知；已讀狀態只存在記憶體，重新整理後重設，見 #147 |

後端模式下仍是示範資料的只有登入紀錄和鈴鐺裡的示範通知。

需要登入的 API 請用 `src/auth/authApi.ts` 的 `authorizedRequest`，它會帶上登入者的 token，後端回 401 時自動登出。

## 指令

| 指令                | 說明                                                                    |
| ------------------- | ----------------------------------------------------------------------- |
| `npm run dev`       | 啟動開發伺服器                                                          |
| `npm run build`     | 型別檢查並建置到 `dist/`                                                |
| `npm run preview`   | 在本機預覽建置結果                                                      |
| `npm run lint`      | 執行 ESLint                                                             |
| `npm test`          | 執行 `src/` 底下的 Vitest 測試（`.test.ts`、`.test.tsx`）               |
| `npm run test:node` | 執行 `node:test` 測試（`tests/` 的 `.test.mts`、`src/` 的 `.test.mjs`） |

`npm test` 不包含用 `node:test` 寫的測試，要另外執行 `npm run test:node`。只跑單一檔案時，以 Node 直接執行：

- `tests/` 底下的 `.test.mts`，例如 `node --test tests/attendance.test.mts`
- `src/` 底下的 `.test.mjs`（行事曆、專案管理），例如 `node --test src/features/projects/store.test.mjs`

檔名有 `-browser` 的是瀏覽器測試：先執行 `npm run dev`，再用環境變數指定 Chrome 或 Edge 的執行檔，沒有指定時會略過。出缺勤測試的共用通知鈴鐺案例，要再設定 `ATTENDANCE_SHARED_NOTIFICATIONS=1`。

macOS、Linux 或 Git Bash：

```sh
ATTENDANCE_BROWSER="/path/to/chrome" node --test tests/attendance-browser.test.mts
TASK_DISPATCH_BROWSER="/path/to/chrome" node --test tests/task-dispatch-browser.test.mts
LAYOUT_BROWSER="/path/to/chrome" node --test tests/layout-browser.test.mts
```

Windows PowerShell：

```powershell
$env:ATTENDANCE_BROWSER = '<瀏覽器路徑>'
node --test tests/attendance-browser.test.mts

$env:TASK_DISPATCH_BROWSER = '<瀏覽器路徑>'
node --test tests/task-dispatch-browser.test.mts

$env:LAYOUT_BROWSER = '<瀏覽器路徑>'
node --test tests/layout-browser.test.mts
```

## 專案結構

```
src/
├── app/          # 自動載入功能模組（路由、Provider、紅點）
├── auth/         # 登入狀態、路由守衛、角色權限
├── components/   # 共用外框：側欄、頂部列、共用 UI 元件（ui/）
├── config/       # navItems.ts：選單、路徑與角色權限
├── features/     # 功能模組，一個模組一個資料夾
├── layouts/      # AppLayout：整體版面
├── lib/          # 共用工具函式
├── mocks/        # 共用 mock 資料
├── pages/        # 共用頁面（建置中、無權限、找不到頁面、備用登入頁）
└── index.css     # design tokens
docs/
├── conventions/  # 開發規範與範例
├── design-spec/  # 設計規格
└── spectra/      # 規格與變更提案
tests/            # node:test 測試
```

每個功能模組放在 `src/features/<模組>/`，在 `module.tsx` 匯出 `featureModule` 宣告自己的路由、Provider 與 Banner，共用外框會自動載入，不需要修改 `router.tsx` 或 `main.tsx`。

## 參與開發

開發前請先閱讀 [`AGENTS.md`](AGENTS.md)（開發規範）與 [`docs/conventions/module-guide.md`](docs/conventions/module-guide.md)（新增模組的完整範例）。

- `main` 是穩定版，由 `dev` 定期合併過去
- 從 `dev` 開 `feature/<功能>` 分支，PR 的 base 設 `dev`
- commit 訊息以 `feat:`、`fix:`、`docs:`、`refactor:`、`chore:` 開頭
- PR 標題用 `【模組名稱NN】說明`，例如 `【行事曆01】新增行事曆系統`
- 送 PR 前 `npm run build`、`npm run lint` 都要通過
- 程式格式：`npx prettier --no-semi --single-quote --print-width 140`
- 模組的 PR 不修改共用檔案（側欄、頂部列、路由、`src/components/ui/` 等）；需要修改時另開小 PR

專案使用 [Spectra](https://github.com/kaochenlong/spectra-app) 做規格驅動開發，規格與變更提案放在 `docs/spectra/`，使用方式見 [`CLAUDE.md`](CLAUDE.md)。沒有安裝 Spectra 也能正常開發。

## 回饋

發現問題或有建議？歡迎到 [GitHub Issues](https://github.com/1-FOR-ALL/1-FOR-ALL/issues) 開 issue。
