## Why

側欄「檔案管理」（`/files`）目前只顯示「建置中」。設計稿 Penpot「檔案管理Wireframe_V2」（約 40 個畫面）已完成，團隊模組機制（`featureModule`、`useTopBarTabs`、共用 UI 元件）也已在 `dev` 上，可以依規範在 `src/features/files/` 一次實作完整功能。

## What Changes

- 新增 `src/features/files/` 模組，透過 `module.tsx` 的 `featureModule` 註冊 `/files` 路由，取代「建置中」頁。
- 檔案管理首頁：個人檔案區、專案檔案區、部門檔案區（名稱依目前使用者部門，例如「業務部檔案區」）三個內容頁籤；檔案表格（檔名、分類、版本、上傳者、日期、大小、操作）、關鍵字搜尋、分類篩選、分頁、查無資料畫面。
- 專案檔案區：以模組自己的 6 個示範專案顯示專案卡片，點入後是該專案的檔案列表。
- 資料夾：新增資料夾（同一層不可重名、可巢狀）、進入資料夾與返回上層。
- 上傳檔案：兩步驟（拖放／選擇檔案，單檔上限 50MB、一次最多 10 個 → 逐檔填寫檔名、存放位置、分類、版本號 `v主.次`、日期），上傳完成／失敗對話框。
- 新增文件：兩步驟（選擇模板：空白文件、會議記錄、工作報告、公告通知，以及存放位置 → 填寫主題名稱、日期、內文 → 儲存），儲存成功／失敗對話框；以此建立的文件（DOCS）可再「編輯」。
- 檔案操作選單（⋯）：編輯（僅 DOCS）、預覽、下載（DOCS 有 Word／PDF 子選單）、重新命名（副檔名不可改、同層不可重名）、複製（建立副本）、列印（使用瀏覽器內建列印 `window.print()`）、刪除檔案（確認對話框）。
- 預覽對話框：檔案資訊與分頁預覽，可從對話框列印或下載。
- 派發：勾選檔案 → 選擇部門與人員（可搜尋、可勾「同時發送通知」）→ 檔案出現在對方的個人檔案區。
- 權限：部門檔案區只有主管與上傳者本人可重新命名／刪除，新增資料夾僅主管；機密檔僅部門主管可派發；無權限時選單項目灰色停用，或顯示「權限不足」對話框。
- 資料存在瀏覽器：檔案與資料夾資訊存 localStorage，上傳的檔案內容存 IndexedDB，可真的下載；示範資料沒有實際檔案，下載停用並提示。
- 加入 vitest 與 `npm test`（與 PR #18 相同版本與設定），以測試模組邏輯與畫面。

## Non-Goals (optional)

（見 design.md 的 Goals／Non-Goals。）

## Capabilities

### New Capabilities

- `file-browsing`: 三個檔案區與專案卡片、檔案表格、搜尋與分類篩選、分頁、資料夾（新增、進入、返回）、部門區權限與權限不足提示、頂部列頁籤
- `file-upload`: 選擇檔案（拖放、大小與數量限制）、逐檔填寫文件資訊與驗證、上傳結果，檔案內容存瀏覽器可下載
- `file-documents`: 以模板新增與編輯文件（DOCS）、預覽對話框、下載（含 Word／PDF）、使用瀏覽器內建列印
- `file-operations`: 檔案操作選單、重新命名、複製、刪除，以及派發檔案給同事

### Modified Capabilities

（無）

## Impact

- 新增：`src/features/files/` 底下的模組程式、示範資料與測試。
- 新增：`docs/spectra/specs/` 的 file-browsing、file-upload、file-documents、file-operations 規格。
- 修改：`package.json`、`package-lock.json`（加入 vitest 與 `test` 指令；與 PR #18 內容相同，後合併的一方 rebase 時取任一版即可）。
- 不修改 AGENTS.md 列出的任何共用檔案；人員資料讀取 `src/mocks/users.ts`、`src/auth/` 的目前使用者，只讀不改。
- 瀏覽器儲存：localStorage 鍵 `eip.files.v1`、IndexedDB 資料庫 `eip-files`。
