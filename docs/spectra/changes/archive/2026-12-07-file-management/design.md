## Context

- `dev`（692aba9）已有共用模組機制：`src/app/featureModules.ts` 自動載入 `src/features/*/module.tsx`；頂部列頁籤由 `useTopBarTabs()` 提供；共用 UI 元件在 `src/components/ui/`（Button、Checkbox、ContentTabs、Dialog、EmptyState、FieldError、FilterButton、Pagination、Select、StatusTag、TextArea、TextField）。`dev` 目前沒有任何 `src/features/` 模組，`/files` 顯示「建置中」。
- 使用者資料：`src/mocks/users.ts` 16 人（1 位管理員無部門；人資、財務、業務、行銷、資訊 5 部門各 1 主管 2 員工）；目前使用者由 `useCurrentUser()` 取得，可用右下角切換器切換。
- 後端尚未完成，資料一律在前端（mock＋瀏覽器儲存）。
- 文件簽核（PR #18，尚未合併）用同樣的模組寫法；本模組不匯入簽核的程式（模組之間不互相依賴），需要的作法各自實作。
- vitest 尚未在 `dev`（PR #18 才加入），本變更以相同版本加入。

## Design Source

- 來源：Penpot 檔案「檔案管理Wireframe_V2」，頁面「檔案管理完整流程原型（最終版）」約 40 個 1440×1024 畫板（1～7-3 與便條），元件頁「新增元件」；2026-12-06 透過 Penpot MCP 讀取。全站規則看板（EIP UI Guideline v3）已由 `src/index.css` tokens 與共用元件實作。
- 本機快取：`.spectra/design-cache/file-management/`（截圖 1-personal、1a-projects、2-template、3-upload、3-1-upload-info、5-menu、5-2-preview、6-dispatch-list、6-1-dispatch-people、7-new-folder；git 忽略、不上傳）。

| 元素 | 數值（取自設計稿） |
| --- | --- |
| 內容區 | 外距 32；頁首（h1 28/36/900 ＋右側按鈕）高 36；頁首→內容頁籤 24 |
| 頁首按鈕 | 次要：新增資料夾、新增文件、派發；主要：上傳檔案；高 36、間距 12 |
| 內容頁籤 | 共用 ContentTabs（個人作業自動 yellow-400 底線） |
| 搜尋列 | 搜尋框佔滿（高 36）＋分類下拉 200＋次要按鈕「搜尋」，間距 12 |
| 表格 | 表頭 paper-soft 高 40、label 12/16/700 ink-2；列高 48、1px line；檔名欄前 FileText 16；版本／日期／大小用 JetBrains Mono 13；操作欄 ⋯（MoreHorizontal）|
| 欄位 | 個人區：檔名、分類、版本、日期、大小、操作；部門區另含上傳者；派發模式：勾選、檔名、分類、版本、上傳日期、⋯ |
| 表格底部 | 左「共 N 筆」caption；中間共用 Pagination；每頁 10 筆 |
| 操作選單 | 寬 200、白底 1px line 圓角 4；每項高 40；分隔線後「刪除檔案」warning 字＋Trash2 16；下載有 ChevronRight，子選單 200×88（Word (.docx)、PDF） |
| 專案卡 | 3 欄、間距 24；卡 1px line 圓角 8、高 76、內距 16；左 40×40 yellow-100 方塊內 Folder 20；標題 h3、caption「N 個檔案・更新 MM/DD」；右 ArrowRight 20；下方「共 N 個專案」 |
| 上傳拖放區 | 高 240、2px 虛線 ink、paper-soft 底、圓角 8；中央 56 yellow-100 圓內 Upload 20、「拖曳檔案至此，或」＋次要按鈕「選擇檔案」；下方 Info 16＋限制說明 caption |
| 已選檔案列 | 高 48、1px line 圓角 4；FileText＋檔名 body-strong、右側大小 mono＋X；每頁 5 筆＋分頁，左下「已選 N 個檔案」 |
| 填寫文件資訊 | 每檔一張卡（1px line 圓角 8、內距 20）：「檔案 i／N」＋檔名、右上大小；第一列檔案名稱（寬）＋存放位置；第二列分類、版本號（下方格式說明 caption）、日期；每頁 3 張 |
| 模板卡 | 4 欄、間距 24；卡 1px line 圓角 8、內距 16；預覽區 paper-soft 高 172；選中 2px ink 框＋右上 24 黑底白勾 |
| 頁尾按鈕 | 右下：次要「取消／上一步」＋主要「下一步／上傳／儲存」 |
| 對話框寬 | 預覽 960；派發人員 560；新增資料夾 560；重新命名 560；結果／確認／權限不足 480（設計稿的列印設定、列印完成對話框不實作，見決策「列印改用瀏覽器內建列印」） |
| 完成提示列 | 表格上方 1144×44 提示列（完成 Icon＋文字），用於重新命名、複製、刪除、建立資料夾成功 |
| 權限停用 | 選單項目 ink-3 字、不可點；部門區非主管「新增資料夾」停用並顯示提示泡泡「僅負責人／主管可新增」 |

## Goals / Non-Goals

**Goals:**

- 依設計稿實作全部流程畫面與狀態（成功、失敗、驗證錯誤、權限不足、查無資料）。
- 資料重新整理後仍保留；上傳的檔案可真的下載回來。
- 只修改 `src/features/files/`、`docs/spectra/`、`package.json`、`package-lock.json`。

**Non-Goals:**

- 與專案管理模組同步專案清單與連結（專案管理尚未合併；本變更用模組自己的 6 個示範專案，之後另開變更同步）。
- 派發時真的發送站內通知（共用通知機制不在 `dev`；只記錄「同時發送通知」的選擇並在結果文字說明，之後另開變更串接）。
- 設計稿的「列印設定」「列印完成」對話框（使用者 2026-12-06 決定改用瀏覽器內建列印，印表機、份數、頁數、色彩、方向都在瀏覽器的列印視窗設定）。
- 檔案版本歷史、回收區還原、跨區移動檔案。
- 專案卡片直接連到專案管理頁（專案管理尚未完成，先顯示等待頁，見決策「專案卡片前往專案管理等待頁」）。

## Decisions

### 模組資料用 external store 與 localStorage

檔案、資料夾、文件的資訊放在模組自己的 store（`useSyncExternalStore` 訂閱），存 localStorage 鍵 `eip.files.v1`；讀不到或格式錯誤時回到示範資料。替代方案：React Context Provider——會包在整個 App 外層，沒有其他頁面需要，且 AGENTS.md 禁止 Provider 互相依賴，故不用。

### 上傳的檔案內容存 IndexedDB

檔案二進位內容存 IndexedDB 資料庫 `eip-files`（object store `blobs`，key 為 `blobKey`）。localStorage 只存資訊。複製與派發共用同一個 `blobKey`，刪除時只有在沒有任何項目引用時才刪 blob。示範資料沒有 `blobKey`：下載、預覽內容停用並以 title「示範資料，無實際檔案」說明。替代方案：base64 存 localStorage——容量約 5MB，無法放 50MB 檔案。

### 資料模型與三個檔案區

`FileItem = { id, kind: 'file' | 'folder' | 'doc', area, parentId: string | null, name, ext, category, version, date, size, uploaderId, confidential, blobKey?, doc? }`；`area` 為 `{ type: 'personal', ownerId }`、`{ type: 'project', projectId }` 或 `{ type: 'department', department }`。`name` 不含副檔名，顯示時為 `name + ext`。`doc = { template, title, date, body }`。部門區只顯示目前使用者部門的項目。管理員（沒有部門）也有「部門檔案區」頁籤：先顯示 5 個部門卡片（版型同專案卡片），點卡片進入該部門的檔案（`?area=department&dept=<部門>`），麵包屑可回部門清單；一般使用者的部門頁籤名稱仍為「<部門>檔案區」，網址不帶 `dept`。

### 子頁頁籤沿用簽核的保留機制

Supersedes：原決策「頂部列頁籤依路由產生」（每次只有一個子頁頁籤、切回時不保留輸入，背景頁籤保留記為 Non-Goal）。使用者在畫面檢查後要求改成與文件簽核相同。

做法比照 `src/features/approvals/` 的 `ApprovalTabsOutlet` 與 `useOpenTabs`（只參考寫法，程式放在 `src/features/files/tabs/`，不引用簽核的檔案）：`module.tsx` 的 `/files` 子路由改為 index 與 `*` 都掛 `FilesTabsOutlet`；已開頁籤存 sessionStorage `eip.files.openTabs.v1`（每個瀏覽器分頁各自一份），每個頁籤記錄 key（路徑，不含查詢參數）與最後造訪的路徑（含查詢參數）。首頁與每個已開子頁各自保持掛載、只顯示目前頁籤（`hidden`），切換頁籤時搜尋、頁碼、勾選與未存的表單輸入都保留；可同時開多個子頁頁籤（例如上傳檔案與兩份編輯文件）；關閉頁籤才卸載，關閉目前頁籤時回到左邊的頁籤。背景頁籤以 `ActiveTabContext` 標示，不顯示對話框、不回應 Esc 等全域按鍵。頁籤標題：上傳檔案、新增文件、編輯文件、派發檔案、「專案名稱」（專案管理等待頁）。

子頁路由：`/files/upload`、`/files/new-document`、`/files/documents/:id/edit`、`/files/dispatch`、`/files/projects/:projectId`。首頁位置仍以查詢參數表示（`?area=project&project=p1&folder=<id>`），返回與重新整理都能回到同一位置。

### 關鍵字按搜尋套用、分類選定即套用

Supersedes：原決策「搜尋與分類篩選在按下搜尋時套用」中「分類也要按搜尋才套用」的部分。分類下拉選單選定一個類別（含「全部分類」）就立即套用篩選並回到第 1 頁；關鍵字仍在按「搜尋」或 Enter 時套用。套用的條件寫在網址（`q`、`category`），範圍為目前檔案區（含所有子資料夾）；有條件時顯示「找到 N 筆符合「關鍵字」的檔案（區名）」與「清除搜尋」，0 筆時顯示查無資料畫面。沒有關鍵字、只選分類時，摘要以分類名稱代替關鍵字；選回「全部分類」且沒有關鍵字時等同清除搜尋。

### 權限規則集中在一個純函式模組

`permissions` 模組以 `(user, item, area)` 回傳各操作是否可用與原因：

| 操作 | 個人區 | 專案區 | 部門區 |
| --- | --- | --- | --- |
| 新增資料夾 | 本人 | 所有人 | 該部門主管 |
| 重新命名、刪除 | 本人 | 上傳者本人 | 該部門主管、上傳者本人 |
| 開啟（預覽、下載、列印、複製） | 本人 | 所有人 | 部門成員；機密檔僅上傳者與該部門主管 |
| 派發 | 本人 | 所有人 | 部門成員；機密檔僅該部門主管 |
| 編輯文件 | 本人 | 上傳者本人 | 上傳者本人、該部門主管 |

選單內不可用的項目灰色停用，滑過顯示原因（例如「部門機密檔案僅限上傳者與部門主管開啟」）。檔名不可點（見決策「檔名不可點，檔案操作都在「⋯」選單」），所以開啟檔案沒有「權限不足」對話框；派發時的「權限不足」對話框保留。

### 程式碼審查後的修正（2026-12-07）

- 刪除資料夾會連同內容一起刪除，所以除了資料夾本身，裡面每個項目都要有刪除權限（`canDeleteFolder`）；否則選單的「刪除資料夾」停用並說明原因，`deleteItem` 也會再檢查一次。使用者選擇此做法（另一案「只能刪空資料夾」未採用）。
- 文件（DOCS）的標題與檔名保持一致：重新命名、複製、派發都同時更新 `doc.title`，編輯後儲存不會把檔名改回舊標題。
- 其他瀏覽器分頁寫入 localStorage 時（`storage` 事件）重新讀取資料，避免舊清單整份覆蓋。
- 上傳與新增文件的存放位置選項依目前使用者與現有資料夾即時計算；已刪除的資料夾不會出現在選項，存檔時也會再檢查資料夾是否存在（「存放位置的資料夾已不存在，請重新選擇存放位置」）。
- 第二輪審查：保持開著的編輯頁籤在使用者沒改主題名稱時跟著別處的重新命名更新，存檔不會改回舊名；產生 Word 檔時 Shift+Enter（U+000B）與換頁字元轉成段落內換行，其他 XML 不允許的字元移除；上傳與新增文件頁籤記住開啟過的位置，頁籤重用時先前選的資料夾仍可選（資料夾仍在且可上傳才列出）。
- 首頁在網址的搜尋條件改變時（含瀏覽器上一頁）重設搜尋框與分類；上傳部分失敗的對話框用 Esc 關閉時也移除已成功的檔案；預覽對話框沒有版本號時顯示「—」。

### 管理員在每個部門區視同部門主管

管理員（role `admin`）在任何部門檔案區的權限與該部門主管相同：可開啟與派發機密檔、重新命名、刪除、編輯、新增資料夾、上傳。規則仍集中在 `domain/permissions.ts` 的 `can()`。上傳與新增文件的存放位置選項，管理員會列出 5 個部門檔案區。

### 檔名不可點，檔案操作都在「⋯」選單

Supersedes：原決策「點檔名另開瀏覽器分頁預覽」（點檔名以 `window.open` 開 `/files/preview/<id>` 整頁預覽，無權限時顯示「權限不足」）。使用者 2026-12-06 檢查畫面後要求取消：檔案（含 DOCS）的檔名改為一般文字、不可點，預覽、下載、列印等全部從「⋯」選單操作；整頁預覽路由 `/files/preview/:id` 與開啟檔案的「權限不足」對話框一併移除。資料夾名稱仍可點，用來進入資料夾（沒有其他進入方式）。派發頁點檔名切換勾選的行為也取消，改用勾選框。


### 專案卡片前往專案管理等待頁

專案檔案區點專案卡片改為前往 `/files/projects/<專案 id>`，顯示專案名稱、「此專案將連接專案管理，待專案管理完成後進行連接。」與「回到專案清單」。專案管理模組完成後再把卡片連結改到專案管理的路徑；不修改共用檔案與專案管理模組。原本的專案檔案表格（`?area=project&project=<id>`）保留，上傳或新增文件到專案後「返回檔案列表」仍回到這裡。派發頁的專案卡片維持進入該專案的檔案表格（派發需要勾選檔案）。

### 上傳的版本號改為選填

上傳時版本號可留白，有填才檢查 `^v\d+\.\d+$`；欄位標題改為「版本號」（不加 *）。留白上傳的檔案版本欄顯示「—」。新增文件建立的 DOCS 仍為 v1.0。

### 操作選單不被表格裁切

「⋯」選單以 portal 掛到 `document.body`，依按鈕位置用 `position: fixed` 定位（貼齊按鈕右下，下方空間不足時改往上），不受表格儲存格 `overflow: hidden`（截斷檔名用）影響；頁面捲動或視窗大小改變時關閉選單。

### DOCS 下載與預覽

新增文件建立的 `doc` 項目副檔名為 `.docx`。下載 Word：在瀏覽器內產生真正的 `.docx`（以模組內的最小 ZIP 寫入器打包 `[Content_Types].xml`、`_rels/.rels`、`word/document.xml`，不壓縮、計算 CRC32，不新增套件）；下載 PDF：與「列印」相同的瀏覽器列印，在瀏覽器列印視窗選「另存為 PDF」，不顯示下載完成對話框。預覽：DOCS 依內文段落分頁（每頁 20 行）；上傳的圖片與 PDF 以物件網址顯示；其他格式顯示「此格式無法預覽，請下載後開啟」；示範資料顯示設計稿的示意頁。

### 列印改用瀏覽器內建列印

**Supersedes**: file-management / 列印流程為模擬

使用者 2026-12-06 決定：「列印」一律用瀏覽器內建列印，即 `window.print()`（同 `<button onclick="window.print()">列印此頁</button>` 的做法），不實作設計稿的「列印設定」「列印完成」對話框。做法：模組用 portal 把要列印的內容放進只在列印時顯示的容器，並在模組元件內輸出一段 `@media print` 樣式（隱藏容器以外的所有內容），呼叫 `window.print()`，`afterprint` 事件後移除容器。DOCS 印出標題、日期與完整內文；圖片印出圖片；PDF 載入隱藏 iframe 後呼叫該 iframe 的列印；其他格式與示範資料停用列印並以 title 說明原因。替代方案：直接 `window.print()` 不處理樣式——會印出側欄、表格等整個畫面，不是使用者要的檔案內容；照設計稿模擬印表機——使用者已否決。

### 失敗狀態對應瀏覽器儲存錯誤

前端沒有網路請求，設計稿的上傳／下載／儲存失敗對應實際可能發生的錯誤：IndexedDB 寫入失敗（容量不足、被停用）→ 上傳失敗對話框，列出失敗的檔案與已成功的數量，可「重新上傳」失敗的檔案；localStorage 寫入失敗 → 儲存失敗對話框，表單內容保留；IndexedDB 讀取失敗 → 下載失敗對話框，可「重新下載」。

### 示範專案與示範資料

模組內 6 個示範專案（Q4 行銷活動、EIP 入口網站改版、2027 年度預算規劃、新產品上市 Alpha、客服系統導入、辦公室搬遷）與各區示範檔案；設計稿人名改為 `src/mocks/users.ts` 的使用者，每位使用者的個人區、每個部門區至少 12 筆讓分頁可見，部門區含至少 1 筆機密檔。

### 加入 vitest 測試工具

以 `vitest@^5.1.2` 與 `"test": "vitest run"` 加入（與 PR #18 相同），測試純函式（權限、搜尋、驗證、命名衝突、分頁）與以伺服器端渲染檢查頁面。

## Implementation Contract

**Behavior**

- `/files` 不再顯示「建置中」，顯示設計稿 1 的檔案管理首頁；側欄「檔案管理」選中黃色底、頂部列「檔案管理」頁籤。
- 三個檔案區、專案卡片、資料夾導覽、搜尋、分頁、上傳、新增／編輯文件、操作選單各項、預覽、列印、派發、新增資料夾、權限提示皆依 specs 的情境運作。
- 重新整理頁面後資料保留；上傳的檔案下載後與原檔內容相同。

**Interface / data shape**

- `src/features/files/module.tsx` 匯出 `featureModule`，`routes['/files']` 掛 `FilesLayout` 與子路由；不設 `Provider`、`Banner`、`usePendingCount`。
- sessionStorage `eip.files.openTabs.v1`：已開的子頁頁籤 `{ key, path }[]`。
- localStorage `eip.files.v1`：`{ version: 1, items: FileItem[] }`；IndexedDB `eip-files` / `blobs`：`blobKey → Blob`。
- 版本號選填，有填時格式為 `^v\d+\.\d+$`；單檔上限 52,428,800 bytes（50MB）；一次最多 10 個檔案；表格每頁 10 筆。

**Failure modes**

- localStorage 資料損毀：回到示範資料並覆寫，不拋錯。
- IndexedDB 無法使用：上傳顯示上傳失敗對話框；下載顯示下載失敗對話框；其他功能照常。
- 驗證錯誤一律在欄位下方以 FieldError 顯示文字，不送出。

**Acceptance criteria**

- `npm test`、`npm run lint`、`npm run build` 通過；`npx prettier --no-semi --single-quote --print-width 140 --end-of-line auto --check "src/features/files/**/*.{ts,tsx}"` 通過。
- 每個 spec 情境至少有一個測試，或於 tasks 註明以瀏覽器手動驗證的步驟。
- `git diff --stat origin/dev` 只出現 `src/features/files/`、`docs/spectra/`、`package.json`、`package-lock.json`。

**Scope boundaries**

- In：上述 `/files` 全部畫面與資料、vitest 設定。
- Out：共用檔案、其他模組、真正的通知、印表機、後端 API、專案管理同步。

## Risks / Trade-offs

- [IndexedDB 在無痕模式或容量不足時失敗] → 失敗對話框說明，並保留檔案資訊以外的操作。
- [一次做完約 40 個畫面，PR 很大] → tasks 依功能切成可獨立驗證的批次，每批 commit 一次，PR 說明列出畫面對照。
- [package.json 與 PR #18 同時加入 vitest] → 內容一致，後合併的分支 rebase 時取任一版即可。
- [自製 .docx 只含標題、日期與段落文字，沒有樣式] → 以 Word 開啟驗證；需要完整排版時再由後端轉檔。
