## Why

後端的檔案管理 API（`/api/files`，後端 main 的 `src/routes/files.ts`）已經完成，但前端檔案管理仍只讀寫瀏覽器本機的示範資料，設定後端網址後，上傳的檔案別人看不到、換電腦也不見。帳號、公告、廣播、簽核都已在接後端，檔案管理是剩下的主要模組之一。

## What Changes

- 設定 `VITE_API_BASE_URL`（`isApiEnabled()` 為真）時，檔案管理改從後端讀寫：個人、部門、專案三種檔案區的清單、上傳、新增資料夾、新增與編輯文件、重新命名、刪除、派發、預覽、下載、列印。沒有設定時維持現在的本機示範資料，行為不變。
- 後端一次回傳一個檔案區；前端在進入檔案管理時讀取使用者看得到的每個檔案區，合併成一份清單，頁面與專案頁「檔案」分頁沿用現有的篩選與顯示。
- 上傳改為一個檔案一個請求依序上傳，名稱重複、資料夾已不存在、專案已封存等後端錯誤沿用現有訊息；上傳中途失敗只重試失敗的檔案。
- 編輯文件帶開始編輯時的版本，後端回「已有較新版本」時沿用現有的衝突訊息。
- 預覽、下載、列印一般檔案時，向後端取得短時效網址，不保存網址；文件的 Word 下載與列印仍由前端產生。
- 複製改呼叫後端 `POST /api/files/:id/copy`（後端 12/30 完成 1-FOR-ALL/F2E05_projectData#9）。
- 派發對象改用 `GET /api/directory` 的啟用中員工，上傳者姓名改用後端回傳的姓名；「同時發送通知」照實送給後端，鈴鐺在後端模式不顯示檔案派發通知（另見 #147）。
- 專案檔案區的操作要前端規則與後端回傳的權限旗標都允許：不是專案成員的管理員只能看清單、進入資料夾（12/31 實測發現，使用者確認管理員只能看與復原專案）。
- 管理員打開封存專案的「檔案」分頁時讀取該專案的檔案區。
- 專案管理尚未接後端（#134 未合併）時，專案的 id 不是數字，專案檔案區顯示「專案尚未連接後端」且不送出請求；#134 合併後不需要再改程式。

## Capabilities

### New Capabilities

- `file-backend`: 後端模式下檔案管理的資料來源、各操作對應的 API、錯誤訊息對照、上傳與下載、派發對象、專案尚未接後端時的處理

### Modified Capabilities

- `file-browsing`: 「Data persistence in the browser」改為只適用於沒有設定後端網址的示範模式
- `file-operations`: 「Copy」在後端模式改呼叫後端的複製 API

## Impact

- 受影響的程式：`src/features/files/` 底下的 store（`store/fileStore.ts`、`store/hooks.ts`、`store/actions.ts`、`store/upload.ts`、`store/download.ts`、`store/print.ts`、`store/notifications.ts`）、`domain/availability.ts`、`domain/users.ts`、`domain/types.ts`、`domain/permissions.ts`（後端權限旗標）、`domain/projects.ts`（判斷專案成員）、派發對象（`components/DispatchPeopleDialog.tsx`）、預覽（`components/PreviewDialog.tsx`）、首頁與編輯文件頁的載入狀態（`pages/FilesHomePage.tsx`、`pages/EditDocumentPage.tsx`）；新增後端用的 API 呼叫、資料轉換與 API store 檔案。
- 間接影響：專案管理的 `src/features/projects/pages/FilesTab.tsx` 使用檔案管理的元件與資料，會跟著改讀後端；它在 #134 加的「檔案資料尚未連接後端」提示要由專案管理移除（#153）。本變更只在該檔案加上檔案區載入狀態，「上傳檔案」「＋ 新增文件」依權限停用也由 #153 處理。
- 共用檔案：不修改。`src/lib/api/client.ts` 已支援 `FormData`（#136）。
- 後端 API（不需修改）：`GET /api/files`、`POST /api/files/upload`、`POST /api/files/folders`、`POST /api/files/documents`、`PUT /api/files/documents/:id`、`POST /api/files/dispatch`、`GET /api/files/:id`、`GET /api/files/:id/download`、`PATCH /api/files/:id`、`DELETE /api/files/:id`、`GET /api/departments`、`GET /api/directory`。
- PR 說明要註明：專案檔案區的完整測試等 #134 合併後再做。
