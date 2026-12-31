## Context

檔案管理（`src/features/files/`）目前所有資料都在瀏覽器：檔案資訊存在 IndexedDB `eip-files-meta`（localStorage `eip.files.v1` 是副本），內容存在 IndexedDB `eip-files`。這個做法來自 file-management 的決定「模組資料用 external store 與 localStorage」與「上傳的檔案內容存 IndexedDB」，兩者在示範模式繼續有效。

頁面讀資料的方式：`store/hooks.ts` 的 `useFileItems()` 用 `useSyncExternalStore` 訂閱 `getFileStore()`，拿到「所有檔案區的全部項目」一份清單，頁面再用 `domain/listing.ts` 依檔案區、資料夾、關鍵字篩選。寫入一律呼叫 `store/actions.ts` 的函式（`createFolder`、`renameItem`、`copyItem`、`deleteItem`、`addItems`、`dispatchFiles`、`createDocument`、`saveDocumentEdit`），上傳經過 `store/upload.ts` 的 `uploadEntries`，下載、預覽、列印經過 `store/download.ts`、`store/print.ts`、`components/PreviewDialog.tsx`。專案管理的 `projects/pages/FilesTab.tsx` 也用同一批函式與元件。

後端（1-FOR-ALL/F2E05_projectData main，`src/routes/files.ts`、`src/lib/fileAccess.ts`）提供：

| 用途 | API | 重點 |
| --- | --- | --- |
| 檔案區清單 | `GET /api/files?area=personal` 或 `area=department&department_id=N` 或 `area=project&project_id=N` | 一次回傳整區（不分層），每項附 `can_open`、`can_edit`、`can_dispatch`；`data.can_upload`、`data.can_create_folder`；進不去的區回 404 |
| 上傳 | `POST /api/files/upload?area=…&parent_id=…`，FormData `file`、`name`、`category`、`version`、`date` | 一次一個檔，上限 50 MB；回傳新項目 |
| 新增資料夾 | `POST /api/files/folders` JSON `{ area, department_id?, project_id?, parent_id?, name }` | |
| 新增文件 | `POST /api/files/documents` JSON `{ area…, parent_id?, template, title, date, body }` | 版本 v1.0，分類固定「文件」 |
| 編輯文件 | `PUT /api/files/documents/:id` JSON `{ template, title, date, body, version }` | `version` 不是目前版本時 409 `STALE_DATA` |
| 單一項目 | `GET /api/files/:id` | 只有這裡回傳文件內文 `body` |
| 下載網址 | `GET /api/files/:id/download?inline=true` | 回傳 5 分鐘內有效的網址；`inline` 只對 PDF、JPEG、PNG、GIF、WebP、純文字生效 |
| 重新命名 | `PATCH /api/files/:id` `{ name }` | |
| 刪除 | `DELETE /api/files/:id` | 204；資料夾連同內容，內有不能刪的項目回 403 `FOLDER_NOT_DELETABLE` |
| 派發 | `POST /api/files/dispatch` `{ file_ids, recipient_ids, notify }` | 檔案 1–20 個、對象 1–200 人；同名時加 ` (1)` |

複製 API `POST /api/files/:id/copy` 在 12/30 由後端加上（F2E05_projectData#9，後端 commit f4a25c6）：不帶 body，回 201 與 `GET /api/files/:id` 相同的項目，命名規則與前端相同，資料夾回 400 `FOLDER_NOT_COPYABLE`。專案管理接後端的 #134 尚未合併；它沒有改 `projects/api.ts` 對外的函式，只在後端模式把資料來源換成後端。

## Goals / Non-Goals

**Goals:**

- 後端模式下，檔案管理所有頁面與專案頁「檔案」分頁的讀寫都走後端，頁面元件不分兩套。
- 示範模式（沒有設定 `VITE_API_BASE_URL`）行為與現在完全相同，現有測試照舊通過。
- 後端回的錯誤都顯示成使用者看得懂、與示範模式一致的訊息。
- #134 合併前也能開發與測試個人、部門檔案區。

**Non-Goals:**

- 不搬移示範模式的舊資料到後端，也不在後端模式顯示瀏覽器裡的舊檔案（沿用 approvals-api 的 Non-Goal「不搬移示範模式的舊資料到後端」）。
- 不在前端模擬複製（先下載再上傳）；改用後端 #9 的複製 API。
- 不做後端模式的通知鈴鐺（#147，共用範圍）。
- 不修改共用檔案。專案管理的 `FilesTab.tsx` 只加上檔案區載入狀態（「專案尚未連接後端」時停用「新增文件」「上傳檔案」，已在 #152），其他修改請 zxc 在 #153 處理。
- 不改後端；不請後端提供匯出 Word／PDF。
- 不提供設定「部門機密檔」的介面（兩種模式本來都沒有）。

## Decisions

### 後端模式用另一個 API store，對頁面提供同一份合併清單

新增 `store/apiFileStore.ts`，提供與 `FileStore` 相同的 `getSnapshot`、`subscribe`、`ready`、`reload`，另外有 `setViewer(user)` 與各檔案區的載入狀態。`getFileStore()` 依 `isApiEnabled()` 回傳 API store 或現有的本機 store，`useFileItems()` 不用改呼叫方式。比照 approvals-api 的決定「後端模式用另一個實作 ApprovalStore 介面的 API store」（理由：頁面已經全部透過 hooks 取資料，另包一層 Provider 只會讓兩種模式的頁面程式分岔）。

API store 不實作 `transact`／`commit`：那是本機清單的交易介面，後端模式的寫入改走下一個決定的 API 函式。

替代方案：每頁改成依檔案區呼叫 `GET /api/files`、各自管理狀態。頁面數多（首頁、上傳、新增文件、編輯、派發、專案頁分頁），而且首頁的專案卡片、部門卡片需要各區的數量與最近日期，分散讀取會重複請求，所以不採用。

### 進入檔案管理時讀取使用者看得到的每個檔案區

`setViewer(user)` 依序決定要讀的檔案區：自己的個人區；部門區（一般使用者只有自己的部門，管理員是全部部門，部門 id 由 `GET /api/departments` 的 `name` 轉小寫對應前端的部門代號，與 `src/auth/authApi.ts` 的 `userOfEmployee` 相同）；`domain/projects.ts` 的 `fileProjects(user)` 列出的每個專案。各區平行讀取，回來一區就併入清單一區，載入狀態分成 `loading`、`ready`、`failed`、`unavailable`。

專案 id 不是十進位正整數時（#134 合併前的示範專案，例如 `website-refresh`），該區狀態為 `unavailable`，不送出請求。

重新讀取的時機：分頁重新顯示（`visibilitychange` 變成可見）、使用者按「重新載入」、自己的寫入成功之後（只重讀受影響的檔案區）。換人時先清空清單與狀態再讀；送出時記下目前的讀取代號，回應晚到且代號已換時丟棄，避免前一位使用者的資料寫回清單（#139 審查提過的同類問題）。重新讀取失敗時保留舊資料、該區標為 `failed`。

### 封存專案的檔案區在專案頁打開時才讀

12/31 task 6.4 實測：管理員從「歷史專案」打開封存的專案、切到「檔案」分頁，畫面一直是「載入中…」。原因是 `fileProjects(user)` 只列未封存的專案，`setViewer` 從來沒有讀這個專案的檔案區，而 `areaStatus` 對沒追蹤的專案區回傳 `loading`。

決定：`store/hooks.ts` 的 `useAreaStatus(area)` 在後端模式遇到還沒追蹤的專案區時，請 API store 把它加進追蹤並讀取；`setViewer` 更新專案清單時保留這些額外加入的檔案區，換人時一起清掉。專案頁的 `FilesTab.tsx` 本來就呼叫 `useAreaStatus`，這個決定不需要再修改它（Non-Goal：`FilesTab.tsx` 只加上檔案區載入狀態）。`watchArea` 處理頁面要顯示、但不在專案清單裡的任何專案檔案區，不限封存專案：例如直接用網址打開自己不是成員的專案，會多送一個請求，後端拒絕後顯示「無法載入檔案資料」，不會一直停在「載入中…」。頁面開著時專案被封存、檔案區被專案清單更新移除，狀態變回「載入中」時頁面會再請 store 加回來；專案清單裡已有的專案不算額外加入（卡片可能比頁面更早要求讀取），之後被封存或移出專案時照常移除。

替代方案：`setViewer` 一律也讀封存專案的檔案區。只有管理員看得到封存專案，但這樣管理員每次進檔案管理都要多送「封存專案數」個請求，而首頁本來就不顯示封存專案，所以不採用。

### 專案檔案區的權限再加上後端回傳的旗標

12/31 task 6.4 實測：不是成員的管理員在專案檔案區看得到「預覽」「下載」「複製」「上傳檔案」「新增文件」可以按，按下去後端回 403。後端 `src/lib/fileAccess.ts`（commit 3364118）的規則是「專案區：admin 不是成員時可以進入，但不能開啟檔案」，前端 `domain/permissions.ts` 卻把管理員當成專案成員。使用者 12/31 確認：管理員只能看清單與復原專案。

決定：後端模式的專案區，`can()` 在現有規則允許之外，再要求後端的旗標允許：項目的 `can_open`（預覽、下載、列印、複製）、`can_edit`（改名、刪除、編輯）、`can_dispatch`（派發），檔案區的 `can_upload`（上傳、新增文件、複製）、`can_create_folder`（新增資料夾）。轉換時把項目旗標記在 `FileItem` 上（選填，缺少時視為允許），檔案區旗標記在 API store 的檔案區狀態裡。停用原因依序為：非成員管理員「只有專案成員可以使用這個專案的檔案」、現有規則的原因、封存「專案已封存，檔案只能檢視；復原專案後才能異動。」、其他「您沒有權限執行此操作」。個人區、部門區與示範模式不變（6.1 實測個人區、部門區的前端規則與後端一致）。專案頁「檔案」分頁的「上傳檔案」「＋ 新增文件」按鈕只看載入狀態，要停用得改 `FilesTab.tsx`，12/31 使用者決定請 zxc 在 #153 處理（issuecomment-8243190487）；該分頁的列選單來自 `menuEntries`，會跟著停用。

替代方案：只把前端規則改成「非成員管理員只能看清單」。前端與後端仍各自判斷，後端規則再改時又會分岔，所以不採用；旗標是後端每次清單都會回傳的欄位，不需要新增請求。

### 後端項目轉成 FileItem 並標記來源

新增 `store/apiFiles.ts` 放 DTO 型別、轉換與 API 呼叫。轉換規則：

| 後端欄位 | FileItem |
| --- | --- |
| `id`、`parent_id` | 原樣字串（`null` 保留） |
| `kind` | 原樣 |
| 讀取時的檔案區 | `area`（個人用登入者 id，部門用部門代號，專案用專案 id 字串） |
| `name`、`ext` | 原樣；文件（`kind` 為 `doc`）的 `ext` 一律 `.docx`，與示範模式顯示一致 |
| `category` | 原樣；資料夾為 `資料夾`；`null` 時為空字串 |
| `version` | `null` 時為空字串 |
| `date` | 原樣；`null`（資料夾）時用 `created_at` 換成台北時間的日期 |
| `size` | `null` 時為 0 |
| `uploader_id` | 轉數字；`uploader_name` 記在 store 的姓名表 |
| `mime_type` | `mimeType` |
| `confidential` | 原樣 |

`FileItem` 加上選填欄位 `remote?: true`（只有後端資料有），`domain/availability.ts` 據此判斷：後端的一般檔案不是「示範資料，無實際檔案」，內容種類依 `ext`／`mimeType` 判斷；後端文件的內文在需要時才讀。缺必要欄位或型別錯誤時丟 `ApiError(0, '伺服器回應的格式不正確')`。

### 寫入函式在後端模式改呼叫 API

`store/actions.ts` 的每個寫入函式在 `isApiEnabled()` 時改呼叫 `store/apiFiles.ts` 對應的函式，回傳型別 `ActionResult` 不變，頁面不用改。成功後重讀受影響的檔案區，回傳後端的項目（轉換後）。刪除回傳的數量由呼叫前清單裡該項目與其子項目計算（後端 204 沒有數量）。派發成功時回傳空陣列：副本在對象的個人區，派發者看不到；派發頁的完成對話框只用選取的檔案數與對象，不讀回傳值（`pages/DispatchPage.tsx` 的 `confirm`）。

前端原本在交易裡做的檢查（同名、資料夾存在、專案封存、非成員）在後端模式不重做，以後端回應為準；表單送出前的欄位驗證（`domain/upload.ts`、`validateDocument`）兩種模式共用。

### 後端錯誤對照成現有訊息

| 後端回應 | 訊息 |
| --- | --- |
| 409 `NAME_TAKEN` | 資料夾：「此位置已有同名資料夾，請改用其他名稱」；其他：「檔名已存在，請改用其他名稱」 |
| 404 `FOLDER_NOT_FOUND` | `MISSING_FOLDER` |
| 409 `PROJECT_ARCHIVED` | `PROJECT_ARCHIVED` |
| 409 `STALE_DATA` | `DOC_CONFLICT` |
| 403 `NOT_ALLOWED` | 「您沒有權限執行此操作」 |
| 403 `FOLDER_NOT_DELETABLE` | 「資料夾內有您無法刪除的項目，無法刪除整個資料夾」 |
| 400 `INVALID_RECIPIENT` | 「部分對象已停用或不存在，請重新選擇派發對象」 |
| 404（其他） | 「找不到此項目，可能已被刪除」；派發時為 `MISSING_SOURCE` |
| 400 欄位驗證（`errors`） | 依第一個錯誤的欄位顯示「資料格式不正確：<欄位名稱>不符合規定，請檢查後再試」，不顯示後端的英文訊息；不認得的欄位顯示「資料格式不正確，請檢查後再試」 |
| 401 | 不產生檔案管理的訊息，交給登入機制 |
| 0（連不上、逾時、格式錯誤） | 「無法連線到伺服器，請稍後再試」 |
| 其他 | 「操作失敗，請稍後再試」 |

後端模式不使用 `SAVE_FAILED`（那是瀏覽器儲存空間的訊息）。

### 上傳一個檔案一個請求，依序送出

`uploadEntries` 在後端模式依使用者選擇的順序逐一 `POST /api/files/upload`（FormData：`file`、`name`、`category`、`version`、`date`；位置放在網址參數），不平行送出，避免同時上傳多個 50 MB 檔案佔滿頻寬與後端暫存空間。`NAME_TAKEN` 列入 `conflicts`，其他失敗列入 `failed`，成功的列入 `succeeded`；`UploadOutcome` 形狀不變，頁面沿用現有的「只重試失敗的檔案」。全部送完後重讀這些位置所在的檔案區。

### 文件內文在需要時才讀

清單不含內文。編輯文件頁、預覽、Word 下載、列印需要內文時，以 `GET /api/files/:id` 讀取，轉成 `doc: { template, title, date, body }`；同一項目的內文以 `id + version` 快取在 store，版本變了就重讀。編輯頁讀取中顯示「載入中」，失敗顯示「無法載入文件」與「重新載入」。存檔時 `version` 帶開始編輯時的版本（現有的 `baseVersion`）。

### 下載、預覽、列印向後端取得短時效網址

不保存網址，每次操作都重新呼叫 `GET /api/files/:id/download`：

- 下載：`inline=false`，以隱藏的 `<a href>` 開啟網址（後端回應的 `Content-Disposition` 是 attachment，瀏覽器直接下載，不需要讀取內容）。
- 預覽圖片與 PDF：`inline=true`，網址直接當 `<img src>`、`<iframe src>`；其他格式維持「無法預覽」。
- 列印圖片：`inline=true` 網址放進現有的列印頁 `<img>`。
- 列印 PDF：需要同網域的內容才能呼叫列印。先以 `fetch` 讀成 Blob 再沿用現有的 `printPdf`；讀取失敗（例如檔案儲存服務不允許跨網域讀取）時顯示「無法直接列印，請下載後列印」。是否允許跨網域讀取尚未確認，列為第一個 task 的實測項目。
- 文件的 Word 下載與列印：讀到內文後沿用現有的 `buildDocx`、`printDocument`。

取得網址失敗時顯示「無法下載檔案，請稍後再試」（預覽為「無法載入預覽」）。

### 複製在後端模式改呼叫後端

原本後端沒有複製 API，後端模式先停用「複製」。12/30 後端完成 #9，使用者決定在同一個 PR 接上：`copyItem` 在後端模式呼叫 `POST /api/files/:id/copy`，成功後和其他寫入一樣先把回應的副本加進清單、背景重讀。副本名稱以後端為準（規則與前端相同）。資料夾的選單本來就沒有「複製」，`FOLDER_NOT_COPYABLE` 只當作防呆的錯誤訊息。

### 派發對象與姓名改用通訊錄

後端模式的 `DispatchPeopleDialog` 候選人改讀 `GET /api/directory`，以 `userOfEmployee` 轉成 `User`，排除自己；讀不到時對話框顯示「無法載入人員名單」與「重新載入」。`domain/users.ts` 的 `userName()`、`userWithDepartment()` 在後端模式依序查：清單回傳的 `uploader_name`、通訊錄、「未知使用者」。通訊錄放在檔案模組自己的 store（`store/directory.ts`），不引用文件簽核模組的程式。

### 鈴鐺在後端模式不顯示檔案派發通知

後端模式的 `useFilesNotifications()` 回傳空陣列（後端項目沒有 `dispatchNotice`）。派發的 `notify` 照實送出，通知存在後端，等 #147 決定共用做法後再顯示。

## Implementation Contract

**行為：**

- 後端模式：打開 `/files` 時，個人、部門、可見專案的檔案區各送一次 `GET /api/files`；畫面顯示後端的項目；上傳、新增資料夾、新增與編輯文件、重新命名、刪除、派發都送到後端，成功後清單更新為後端最新資料。
- 示範模式：不送任何請求，不讀 `/api/*`，行為與現有規格相同。
- 專案 id 不是數字時，該專案檔案區顯示「專案尚未連接後端」，不送請求，寫入按鈕停用。
- 專案區的操作要現有規則與後端旗標都允許才可以按；不是成員的管理員只能看清單與進入資料夾，其他操作停用並顯示「只有專案成員可以使用這個專案的檔案」，不送請求。
- 專案頁打開封存專案的「檔案」分頁時讀取該專案的檔案區，不會一直停在「載入中…」。

**介面與資料形狀：**

- `getFileStore()` 回傳的物件在兩種模式都有 `getSnapshot(): readonly FileItem[]`、`subscribe`、`ready`、`reload`；API store 另有 `setViewer(user: User | null)`、`areaStatus(area: FileArea): 'loading' | 'ready' | 'failed' | 'unavailable'`、`reloadArea(area)`、`areaAccess(area)`（後端的 `can_upload`、`can_create_folder`，還沒讀到時為 `undefined`）、`watchArea(area)`（加入不在專案清單裡的專案檔案區並讀取）。
- `FileItem` 新增選填 `remote?: true` 與 `access?: { open: boolean; edit: boolean; dispatch: boolean }`（後端的 `can_open`、`can_edit`、`can_dispatch`，缺少時視為允許）；其他欄位不變。
- `store/actions.ts` 匯出的函式簽名與回傳型別不變；`store/upload.ts` 的 `uploadEntries` 回傳 `UploadOutcome` 不變。

**失敗方式：**

- 讀取：該區顯示「無法載入檔案資料」與「重新載入」；已有的舊資料保留。
- 寫入：依「後端錯誤對照成現有訊息」顯示在原本顯示錯誤的位置；清單不變。
- 401：交給登入機制，不另外顯示。

**驗收：**

- 以假的 `fetch` 測試每個 API 函式的方法、路徑、本文，以及錯誤對照表每一列。
- store 測試涵蓋換人清空、晚到回應丟棄、專案 id 非數字不送請求、重讀失敗保留舊資料。
- 頁面測試涵蓋載入中、讀取失敗後重新載入、上傳部分失敗、文件版本衝突、複製呼叫後端與失敗訊息、專案檔案區依後端權限停用。
- 現有 `src/features/files/` 的測試全部照舊通過。
- 使用者以本機 5173 連後端實測個人區與部門區的完整流程；專案區等 #134 合併後補測（PR 說明註明）。

**範圍：**

- 包含：`src/features/files/` 內的 store、domain、元件與頁面的必要修改與新增檔案。
- 包含：`src/features/projects/pages/FilesTab.tsx` 的檔案區載入狀態（「專案尚未連接後端」時停用「新增文件」「上傳檔案」）。
- 不包含：共用檔案、`src/features/projects/` 的其他修改（`FilesTab.tsx` 的建立按鈕依權限停用由 zxc 在 #153 處理）、後端、通知鈴鐺、部門機密檔的設定。

## Risks / Trade-offs

- [大檔案上傳超過 90 秒逾時] 估計值：50 MB 在上傳頻寬 10 Mbps 時約 42 秒，5 Mbps 時約 84 秒，再加上後端喚醒最多約 60 秒就會超過 `API_TIMEOUT_MS`。逾時後後端可能已存好檔案，重試會得到「檔名已存在」。→ 驗收時實測一個 40–50 MB 檔案；逾時的訊息沿用「無法連線到伺服器，請稍後再試」，重試遇到同名時使用者可在清單確認已上傳。結果不明的處理屬於 #141。
- [PDF 列印需要跨網域讀取] 檔案儲存服務（Backblaze B2）是否允許前端網域讀取尚未確認。→ 第一個 task 實測；不允許時 PDF 列印顯示「無法直接列印，請下載後列印」，不影響下載與預覽。
- [同名判斷兩邊不同] 前端比對名稱時不分大小寫，後端完全相同才算重複；後端的文件沒有副檔名，同名的資料夾與文件在後端也會衝突。→ 以後端回應為準，前端表單的同名檢查只是提早提示。
- [管理員讀取請求數] 管理員會讀取所有部門與所有專案的檔案區，請求數等於 1 + 部門數 + 專案數。→ 平行送出；數量多到影響速度時再請後端提供彙總 API。
- [派發副本名稱與示範模式不同] 後端同名時加 ` (1)`，示範模式加「 (副本)」。→ 以後端為準，規格註明。

## Open Questions

- Backblaze B2 的 bucket 是否允許從 `http://localhost:5173` 與正式網址以 `fetch` 讀取簽章網址的內容（決定 PDF 列印的做法，由 task 1.1 實測）。
  - **12/30 實測結果（task 1.1）：不允許。** 以測試帳號上傳一個 PDF，取得 `inline=true` 與 `inline=false` 的簽章網址（`s3.us-west-004.backblazeb2.com`），帶 `Origin: http://localhost:5173`、staging、正式網址各讀一次：都回 200 但沒有 `Access-Control-Allow-Origin`，OPTIONS 預檢回 403。瀏覽器的 `fetch` 會被 CORS 擋下。測完已刪除測試檔。
  - **決定：** 4.4 的 PDF 列印不讀成 Blob，直接顯示「無法直接列印，請下載後列印」。之後如果後端在 bucket 加上 CORS 規則，再改成讀 Blob 列印。圖片列印用 `<img>` 顯示網址，不受 CORS 限制。
