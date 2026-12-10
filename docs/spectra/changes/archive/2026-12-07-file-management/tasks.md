## 1. 基礎：測試工具、資料與權限

- [x] 1.1 加入 vitest 測試工具：`package.json` 加 `vitest@^5.1.2` 與 `"test": "vitest run"`（與 PR #18 相同）。驗證：`npm test` 可執行並回報 0 個失敗。
- [x] 1.2 依「資料模型與三個檔案區」定義 `FileItem`、area、doc 型別與格式化工具（大小 KB／MB、日期、完整檔名）。驗證：單元測試涵蓋 file-browsing「File table with pagination」的大小格式表（88 KB、312 KB、2.4 MB、12.5 MB）。[after: 1.1]
- [x] 1.3 依「示範專案與示範資料」建立 6 個示範專案與各區示範檔案（人名改用 `src/mocks/users.ts`，每位使用者個人區與每個部門區至少 12 筆，部門區含機密檔）。驗證：單元測試確認每位使用者個人區 ≥ 12 筆、每個部門區 ≥ 12 筆且含 1 筆以上 confidential。[after: 1.2]
- [x] 1.4 依「模組資料用 external store 與 localStorage」實作 store（`eip.files.v1`、`{ version: 1, items }`、新增／更新／刪除、訂閱），滿足「Data persistence in the browser」：資料損毀時載入示範資料並覆寫。驗證：單元測試以記憶體版 storage 測試重新載入保留資料、`not json` 回到示範資料。[after: 1.3]
- [x] 1.5 依「上傳的檔案內容存 IndexedDB」實作 blob 儲存（`eip-files`／`blobs`，寫入、讀取、引用計數後刪除），並依「失敗狀態對應瀏覽器儲存錯誤」回傳成功／失敗結果而不拋錯。驗證：單元測試以假的 IndexedDB 介面測試寫入失敗回傳失敗、仍有引用時不刪除。[after: 1.2]
- [x] 1.6 依「權限規則集中在一個純函式模組」實作「Permission rules」：回傳每個操作是否允許與原因。驗證：單元測試逐列對照 file-browsing 的部門區權限表，以及個人區、專案區規則。[after: 1.2]

## 2. 首頁與瀏覽

- [x] 2.1 實作「Module registration and top-bar tabs」：`src/features/files/module.tsx` 註冊 `/files`，`FilesLayout` 依「頂部列頁籤依路由產生」提供頁籤，子頁頁籤可關閉回 `/files`。驗證：頁籤清單抽成純函式並以 spec 的路由對照表測試；伺服器端渲染 `/files` 不含「建置中」。[after: 1.4]
- [x] 2.2 實作「Three file areas as content tabs」：共用 ContentTabs、`area` 查詢參數、部門區名稱依使用者部門、管理員不顯示部門區、個人區只列目前使用者的項目。驗證：渲染測試以王小明（業務部檔案區）、張雅婷（無部門區）、切換林冠宇三個情境。[after: 2.1]
- [x] 2.3 實作「File table with pagination」：依設計稿欄位（部門區含上傳者）、資料夾在前、日期新到舊、每頁 10 筆、共用 Pagination、空資料夾 EmptyState。驗證：純函式測試排序與分頁（15 筆第 2 頁為第 11–15 筆）；渲染測試檢查欄位與「共 15 筆」。[after: 2.2]
- [x] 2.4 實作「Project cards」：6 張卡片、檔案數與最後更新日期、點卡片進入專案檔案表格並可返回專案清單。驗證：純函式測試卡片統計（24 個檔案・更新 11/24）；渲染測試卡片數量與「共 6 個專案」。[after: 2.3]
- [x] 2.5 實作「Folders」：新增資料夾對話框（建立位置、必填、同層不可重名不分大小寫）、成功提示列、進入資料夾與麵包屑、部門區非主管停用並顯示「僅負責人／主管可新增」。驗證：純函式測試重名判斷與巢狀路徑；渲染測試麵包屑「個人檔案區 / 2026 專案資料」。[after: 2.3, 1.6]
- [x] 2.6 依「搜尋與分類篩選在按下搜尋時套用」實作「Keyword search and category filter」：按搜尋或 Enter 才套用、涵蓋子資料夾、排除資料夾、結果摘要、清除搜尋、查無資料畫面。驗證：純函式測試 spec 的比對表；渲染測試「找到 12 筆符合「企劃」的檔案（個人檔案區）」與查無資料文字。[after: 2.3]

## 3. 操作選單與檔案操作

- [x] 3.1 實作「Row action menu」：選單項目順序、DOCS 才有編輯、資料夾只有重新命名與刪除資料夾、無權限項目停用、Esc／點外面／選擇後關閉、方向鍵與 Enter 操作。驗證：純函式測試選單項目清單（含王小明對林冠宇的業務部檔案）；手動在瀏覽器以鍵盤操作選單。[after: 2.3, 1.6]
- [x] 3.2 實作「Rename」：原檔名、副檔名固定、必填、同資料夾重名錯誤、成功提示列。驗證：純函式測試重名判斷；渲染測試錯誤文字「檔名已存在，請改用其他名稱」。[after: 3.1]
- [x] 3.3 實作「Copy」：副本命名規則（副本、副本 2、副本 3）、共用內容、成功提示列與筆數 +1。驗證：純函式測試 spec 的副本命名表。[after: 3.1, 1.5]
- [x] 3.4 實作「Delete」：確認對話框文字、資料夾連同內容刪除並說明數量、成功提示列、沒有引用時才刪 blob。驗證：單元測試刪除原檔後副本內容仍可讀取、資料夾刪除後子項目一併移除。[after: 3.1, 1.5]
- [x] 3.5 實作開啟檔案時的權限不足對話框（「Permission rules」的開啟規則）：點機密檔名顯示上傳者部門與姓名。驗證：渲染測試王小明點「2027_人事預算.xlsx」顯示「業務部 陳志豪」。[after: 3.1]

## 4. 上傳檔案

- [x] 4.1 實作「Choose files with size and count limits」：拖放與選擇檔案、已選清單每頁 5 筆、移除、50MB 與 10 個上限錯誤文字、下一步停用條件。驗證：純函式測試 spec 的選檔結果表。[after: 2.1]
- [x] 4.2 實作「Fill in information per file」：每頁 3 張卡、預填檔名與存放位置、存放位置選項、版本號格式、同位置重名、上傳時跳到第一個錯誤所在頁、上一步保留選擇。驗證：純函式測試版本號表與「第 5 張錯誤跳到第 2 頁」。[after: 4.1, 1.6]
- [x] 4.3 實作「Upload result」：寫入 IndexedDB 與 store、上傳完成對話框與返回位置、部分失敗對話框列出失敗檔案且「重新上傳」只重試失敗的檔案。驗證：單元測試以假的 blob 儲存模擬 1 個失敗 9 個成功；手動在瀏覽器上傳後下載比對內容相同。[after: 4.2, 1.5]

## 5. 文件、預覽、下載與列印

- [x] 5.1 實作「Create a document from a template」：四張模板卡、存放位置、填寫文件步驟、模板內文大綱、儲存成功對話框、儲存失敗保留內容並可重回填寫。驗證：純函式測試會議記錄大綱內容；單元測試儲存失敗時表單值不變。[after: 2.1]
- [x] 5.2 實作「Edit a document」：編輯路由預填、存檔後版本次號 +1 與日期更新、非文件或無權限顯示「找不到此文件」。驗證：純函式測試 v1.4 → v1.5；渲染測試非文件 id 顯示「找不到此文件」。[after: 5.1, 3.1]
- [x] 5.3 依「DOCS 下載與預覽」實作「Preview dialog」：960 寬、檔案資訊、DOCS 每頁 20 行分頁、圖片與 PDF 以內容顯示、其他格式提示、示範資料示意頁與下載停用。驗證：純函式測試 45 行分成 3 頁；渲染測試示範檔下載停用與 title「示範資料，無實際檔案」。[after: 3.1, 1.5]
- [x] 5.4 依「DOCS 下載與預覽」實作「Download」：一般檔案下載原內容、DOCS 的 Word (.docx) 以最小 ZIP 寫入器產生、PDF 使用 5.5 的瀏覽器列印、下載完成與下載失敗（重新下載）對話框。驗證：單元測試解析產生的 ZIP 目錄含三個必要檔案且 `word/document.xml` 含標題、CRC32 與已知值相符；手動以 Word 開啟下載的 .docx。[after: 5.3, 5.5]
- [x] 5.5 依「列印改用瀏覽器內建列印」實作「Browser print」：選單與預覽對話框的「列印」把內容放進只在列印時顯示的容器並呼叫 `window.print()`，模組自己的 `@media print` 樣式隱藏其他內容、`afterprint` 後移除容器；DOCS 印完整內文、圖片印圖片、PDF 以隱藏 iframe 列印；其他格式與示範資料停用並顯示原因；DOCS 的「PDF」下載共用此流程。驗證：單元測試以假的 `window.print` 確認呼叫一次且容器含文件標題與完整內文、不顯示模組列印對話框；純函式測試 spec 的列印可用性表；手動在瀏覽器確認預覽列印只印出檔案內容。[after: 5.3]

## 6. 派發

- [x] 6.1 實作「Dispatch files to colleagues」的派發列表：勾選欄與全選、資料夾不可勾、「已選取 N 個檔案」、無選取時派發停用、含不可派發檔案時顯示權限不足。驗證：渲染測試王小明勾選機密檔後顯示「部門機密檔案僅限部門主管派發。」。[after: 2.3, 1.6]
- [x] 6.2 實作派發人員對話框與結果：部門預設、姓名搜尋、排除自己、已選人員標籤可移除、通知勾選、複製到對方個人區根目錄（重名套用副本規則）、派發成功文字依通知勾選而不同。驗證：單元測試王小明派發 2 個檔案給林冠宇後，林冠宇個人區含這 2 筆且上傳者為王小明；重名時為「(副本)」。[after: 6.1, 3.3]

## 7. 收尾

- [x] 7.1 全面檢查：`npm test`、`npm run lint`、`npm run build`、prettier（`--end-of-line auto`）皆通過；`git diff --stat origin/dev` 只含 `src/features/files/`、`docs/spectra/`、`package.json`、`package-lock.json`。驗證：上述指令輸出。[after: 6.2, 5.5, 5.4, 5.2, 4.3, 3.5, 3.4, 3.2, 2.6, 2.5, 2.4]

## 8. 畫面檢查後的調整（2026-12-06 使用者回饋）

- [x] 8.1 依「操作選單不被表格裁切」修正「Row action menu」：選單以 portal 掛到 body、依按鈕位置 fixed 定位，下方空間不足時往上，捲動或視窗大小改變時關閉；鍵盤操作與關閉規則不變。驗證：DOM 測試「Menu is not clipped by the table」確認選單元素在 body 下、不在任何表格儲存格內；原有選單測試仍通過；手動在瀏覽器點最後一列的「⋯」看到完整選單。[after: 7.1]
- [x] 8.2 依「關鍵字按搜尋套用、分類選定即套用」調整「Keyword search and category filter」（補償已完成的 2.6）：首頁與派發頁的分類選定即套用並回第 1 頁，選回「全部分類」且無關鍵字時清除搜尋，摘要在無關鍵字時用分類名稱。驗證：DOM 測試「Category applies on selection」選「報表」不按搜尋即只剩報表；原有搜尋測試仍通過。[after: 7.1]
- [x] 8.3 依「上傳的版本號改為選填」調整「Fill in information per file」（補償已完成的 4.2）：版本號標題去掉 *、留白可上傳、有填才檢查格式、留白項目版本欄顯示「—」。驗證：純函式測試 version 表加上 (empty) → yes；DOM 測試清空版本號後上傳成功。[after: 7.1]
- [x] 8.4 依「管理員在每個部門區視同部門主管」與「資料模型與三個檔案區」實作管理員的部門檔案區（補償已完成的 1.6、2.2）：權限函式把管理員視為各部門主管；管理員的「部門檔案區」頁籤先顯示 5 張部門卡片、`dept` 查詢參數、麵包屑回部門清單；上傳與新增文件的存放位置列出 5 個部門區；派發頁同樣適用。驗證：權限測試管理員可開啟與派發機密檔、可新增資料夾；渲染測試「Admin sees every department」。[after: 8.2]
- [x] 8.5 依「專案卡片前往專案管理等待頁」調整「Project cards」（補償已完成的 2.4）：首頁卡片連到 `/files/projects/<id>` 等待頁（專案名稱、等待文字、回到專案清單），找不到專案時顯示「找不到此專案」；派發頁卡片維持進入專案檔案表格。驗證：DOM 測試「Card goes to the project management waiting page」。[after: 7.1]
- [x] 8.6 依「點檔名另開瀏覽器分頁預覽」實作 `/files/preview/:id` 整頁預覽與點檔名另開分頁：與預覽對話框共用預覽區元件，含列印與下載；無權限仍在原分頁顯示權限不足；預覽頁找不到或無權限顯示「找不到此檔案」。驗證：DOM 測試「File name opens a browser tab」以假的 `window.open` 確認參數；DOM 測試直接開 `/files/preview/demo-u9-2` 顯示「第 1 / 3 頁」。[after: 7.1]
- [x] 8.7 依「子頁頁籤沿用簽核的保留機制」改寫「Module registration and top-bar tabs」（補償已完成的 2.1）：`FilesTabsOutlet`、sessionStorage `eip.files.openTabs.v1`、多個子頁頁籤、切換保留輸入、關閉才卸載並回左邊頁籤、背景頁籤不顯示對話框；頁籤標題含預覽檔名與專案名稱。驗證：純函式測試開啟／關閉頁籤與 spec 的路由對照表；DOM 測試「Unsaved input survives switching tabs」與「Closing the selected tab」；全部既有 DOM 測試仍通過。[after: 8.4, 8.5, 8.6]
- [x] 8.8 重跑全面檢查：`npm test`、`npm run lint`、`npm run build`、prettier（`--end-of-line auto`）皆通過，`git diff --stat origin/dev` 只含允許的路徑。驗證：上述指令輸出。[after: 8.1, 8.3, 8.7]
- [x] 8.9 依「檔名不可點，檔案操作都在「⋯」選單」取消點檔名預覽（補償已完成的 8.6）：檔案與 DOCS 的檔名改為一般文字、資料夾名稱仍可點進入；移除 `/files/preview/:id` 路由、整頁預覽頁、預覽頁籤標題與開啟檔案的「權限不足」對話框；派發頁改用勾選框勾選。選單的預覽對話框、下載、列印不變。驗證：DOM 測試「File names are not clickable」與「A confidential file without permission」；`npm test`、`npm run lint`、`npm run build`、prettier 通過。[after: 8.8]

## 9. 使用者確認

- [x] 9.1 以 `npm run dev` 在瀏覽器對照 `.spectra/design-cache/file-management/` 的設計稿逐一檢查各流程（含切換角色檢查權限），記錄差異並修正。驗證：使用者確認畫面。[after: 8.9]

## 10. 程式碼審查後的修正（2026-12-07）

- [x] 10.1 依「程式碼審查後的修正」實作刪除資料夾的權限：資料夾內有使用者無法刪除的項目時，選單「刪除資料夾」停用並說明，`deleteItem` 也拒絕。驗證：store 測試「deleting a folder is refused when it holds someone else's file」與 DOM 測試「a folder holding someone else’s file cannot be deleted from the menu」。[after: 9.1]
- [x] 10.2 文件標題隨重新命名、複製、派發更新；存檔前檢查存放資料夾仍存在；上傳與新增文件的存放位置選項即時依目前使用者與現有資料夾計算。驗證：store 測試「renaming a document keeps its title in step…」「copies and dispatched documents take their new name as title」「saving into a deleted folder is refused」，DOM 測試「an open upload tab follows a user switch」「an open upload tab does not offer a folder deleted meanwhile」。[after: 9.1]
- [x] 10.3 跨分頁同步（storage 事件重新讀取）、瀏覽器上一頁重設搜尋輸入、上傳失敗對話框 Esc 關閉移除已成功檔案、預覽無版本號顯示「—」。驗證：DOM 測試「another browser tab’s save is picked up…」「browser Back after choosing a category resets the dropdown」「closing the partial-failure dialog with Esc keeps only the failed file」「the preview shows 「—」 for a file without a version」；`npm test`、`npm run lint`、`npm run build`、prettier 通過。[after: 10.1, 10.2]
- [x] 10.4 第二輪程式碼審查修正：開著的編輯頁籤跟著別處的重新命名、Word XML 控制字元處理、重用上傳／新增文件頁籤保留已選資料夾。驗證：DOM 測試「a rename made elsewhere is kept when the title was not touched」「a title the user typed wins over a rename made elsewhere」「keeps the folder a card already chose」（拿掉修正時會失敗），單元測試「turns Shift+Enter into a line break and drops characters XML does not allow」；`npm test`、`npm run lint`、`npm run build`、prettier 通過。[after: 10.3]

變更說明：原 7.2（使用者在瀏覽器確認畫面）尚未完成；因 2026-12-06 的回饋新增第 8 組調整，改列為 9.1、排在 8.8 之後，內容不變。
