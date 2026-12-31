## 1. 實測檔案儲存服務

- [x] 1.1 使用者提供測試帳號，在本機 5173 登入後，取得一個 PDF 的 `GET /api/files/:id/download?inline=true` 網址，從 `http://localhost:5173` 以 `fetch` 讀取，確認 Backblaze B2 是否允許跨網域讀取（design 的 Open Questions、「下載、預覽、列印向後端取得短時效網址」中的 PDF 列印）。驗證：記下 `fetch` 成功或 CORS 錯誤的結果，寫進 design.md 的 Open Questions 並決定 4.4 的 PDF 列印走 Blob 或只顯示「無法直接列印，請下載後列印」。

## 2. 後端資料與 API 呼叫

- [x] 2.1 依「後端項目轉成 FileItem 並標記來源」實作 Mapping backend items：新增 `src/features/files/store/apiFiles.ts` 的 DTO 型別與轉換函式（文件 `ext` 為 `.docx`、資料夾日期用台北時間的 `created_at`、`null` 欄位的預設值、`remote: true`），`FileItem` 加選填 `remote`；缺必要欄位或型別錯誤時丟 `ApiError(0, '伺服器回應的格式不正確')`。驗證：新的轉換測試逐列涵蓋 spec「field conversion」範例表，另測缺 `id`、`uploader_id` 為物件兩個錯誤案例。
- [x] 2.2 [after: 2.1] 新增檔案 API 呼叫函式，全部經由 `authorizedRequest`：檔案區清單、上傳（FormData 欄位 `file`、`name`、`category`、`version`、`date`，位置在網址參數）、新增資料夾、新增與編輯文件、單一項目、下載網址、重新命名、刪除、派發、`GET /api/departments`、`GET /api/directory`；並依「後端錯誤對照成現有訊息」實作 Backend error messages 的轉換函式（含 401 不產生訊息）。驗證：以假的 `fetch` 測試每個函式送出的方法、路徑、網址參數與本文，並逐列測試 spec「error messages」範例表。

## 3. API store

- [x] 3.1 [after: 2.2] 依「後端模式用另一個 API store，對頁面提供同一份合併清單」與「進入檔案管理時讀取使用者看得到的每個檔案區」新增 `store/apiFileStore.ts`，實作 Loading file areas from the backend、Switching users clears loaded files、Project areas before the project backend is connected：`setViewer(user)` 讀部門對照與各檔案區、平行載入後合併、`areaStatus`／`reloadArea`、分頁重新顯示時重讀、重讀失敗保留舊資料、換人清空並丟棄晚到回應、專案 id 非數字為 `unavailable` 且不送請求。驗證：store 測試涵蓋「Areas loaded for an employee」「Failed area keeps old items」「Late response of the previous user」「Demo project id」與管理員讀取全部部門。
- [x] 3.2 [after: 3.1] 實作 Backend mode selection：`getFileStore()` 依 `isApiEnabled()` 回傳 API store 或本機 store，`useFileItems()` 在 effect 裡以目前登入者呼叫 `setViewer`；後端模式不讀寫 `eip.files.v1`、`eip-files-meta`、`eip-files`，示範模式維持修改後的 Data persistence in the browser。驗證：「Demo mode sends no request」「Backend mode ignores demo data」「Backend mode does not touch browser storage」三個測試（`vi.stubEnv` 切換），現有 `store/fileStore.test.ts`、`store/actions.test.ts` 全部照舊通過。

## 4. 操作

- [x] 4.1 [after: 3.2] 依「寫入函式在後端模式改呼叫 API」實作 Write actions call the backend：`store/actions.ts` 的 `createFolder`、`renameItem`、`deleteItem`、`createDocument`、`saveDocumentEdit`、`dispatchFiles` 在後端模式呼叫 2.2 的函式，成功後重讀受影響的檔案區，刪除數量由清單計算，派發超過 20 個檔案或 200 位對象時不送出並顯示「一次最多派發 20 個檔案、200 位對象」。驗證：測試涵蓋「Rename conflict」「Delete a folder」、派發超過上限不送請求，以及 `notify` 照實送出。
- [x] 4.2 [after: 3.2] 依「上傳一個檔案一個請求，依序送出」實作 Uploading files to the backend：`uploadEntries` 在後端模式依序上傳，`NAME_TAKEN` 列入 `conflicts`、其他失敗列入 `failed`，全部完成後重讀目標檔案區，`UploadOutcome` 形狀不變。驗證：測試涵蓋「One file fails」（第二個逾時、重試只送第二個）與請求依序送出（第二個請求在第一個回應後才發出）。
- [x] 4.3 [after: 4.1] 依「文件內文在需要時才讀」實作 Document content on demand：以 `id + version` 快取 `GET /api/files/:id` 的內文，編輯頁讀取中顯示「載入中…」、失敗顯示「無法載入文件」與「重新載入」，存檔帶開始編輯時的版本，409 `STALE_DATA` 時保留表單內容。驗證：DOM 測試涵蓋「Someone else saved first」與讀取失敗後重新載入成功。
- [x] 4.4 [after: 1.1, 4.3] 依「下載、預覽、列印向後端取得短時效網址」實作 Download, preview and print in backend mode：每次操作重新取得網址、不保存；下載用 `inline=false`，預覽圖片與 PDF 用 `inline=true`，列印圖片用網址、列印 PDF 依 1.1 的結果讀成 Blob 或顯示「無法直接列印，請下載後列印」；文件的 Word 與列印用 4.3 讀到的內文。驗證：測試涵蓋「Download after the URL expired」、取得網址失敗的三種訊息與 PDF 讀取失敗訊息。
- [x] 4.5 [after: 3.2] 依「複製在後端模式停用」實作修改後的 Copy：`domain/availability.ts` 對 `remote` 項目的 `copy` 回傳「後端尚未支援」，`copyItem` 在後端模式回傳同一個錯誤且不送請求。驗證：`domain/menu.test.ts` 新增「Copy in backend mode」，示範模式的「Copy names」測試照舊通過。
- [x] 4.6 [after: 2.2] 依「派發對象與姓名改用通訊錄」與「鈴鐺在後端模式不顯示檔案派發通知」實作 Dispatch recipients from the directory：新增 `store/directory.ts` 讀 `GET /api/directory`（以 `userOfEmployee` 轉換、排除自己），`DispatchPeopleDialog` 後端模式改用它並處理讀取失敗，`domain/users.ts` 的姓名依序查 `uploader_name`、通訊錄、「未知使用者」，後端模式的 `useFilesNotifications()` 回傳空陣列。驗證：測試涵蓋「Directory unavailable」、上傳者姓名來源順序與後端模式通知為空。

## 5. 頁面狀態

- [x] 5.1 [after: 3.2] 首頁、專案卡片、部門卡片與專案頁「檔案」分頁顯示檔案區載入狀態：`loading` 顯示「載入中…」、`failed` 顯示「無法載入檔案資料」與「重新載入」、`unavailable` 顯示「專案尚未連接後端」且上傳、新增資料夾、新增文件停用並帶同一個原因；文字為固定內容，由 agent 檢查內容，使用者在 6.1 看畫面。驗證：DOM 測試涵蓋三種狀態與按「重新載入」後成功顯示項目。
- [x] 5.2 依修改後的 Choose files with size and count limits，上傳拖放區（`components/Dropzone.tsx`）拖進資料夾時不加入，在拖放區下方顯示「「<資料夾名稱>」是資料夾，無法上傳。請選擇資料夾裡的檔案，或先壓縮成 .zip 再上傳。」，同時拖進的檔案照常加入；檔案管理的上傳頁與專案頁的上傳對話框都適用。來源：6.1 實測拖進資料夾時瀏覽器回報 net::ERR_ACCESS_DENIED，畫面卻顯示「無法連線到伺服器」。驗證：DOM 測試涵蓋「Dropped folder」。
- [x] 5.3 依修改後的 Write actions call the backend：新增資料夾、重新命名、刪除、新增文件、編輯文件、上傳成功後，先用後端回應更新清單（新增或改動的項目、刪除的項目連同內容移除）並顯示成功訊息，檔案區改在背景重讀，不等重讀完成。來源：6.1 實測每個動作生效很慢（後端每個請求 0.9–4.2 秒，加上重讀約 1–1.6 秒）；後端速度另開 F2E05_projectData#14。驗證：測試涵蓋「Result shown before the reload」與刪除資料夾後內容一併消失。
- [x] 5.4 依修改後的 Copy 與「複製在後端模式改呼叫後端」：後端模式的 `copyItem` 呼叫 `POST /api/files/:id/copy`，成功後先把回應的副本加進清單並背景重讀，顯示「已建立副本「<名稱>」。」；`availability` 不再對後端項目停用「複製」；錯誤訊息加上 400 `FOLDER_NOT_COPYABLE`「資料夾不能複製」。來源：後端 12/30 完成 F2E05_projectData#9，使用者決定加進 PR #152。驗證：測試涵蓋「Copy in backend mode」與複製失敗時的訊息，示範模式的「Copy names」照舊通過。
  - 12/30 實測紀錄：本機 5173 連後端，對同一個檔案複製兩次，依序出現「(副本)」與「(副本 2)」。
- [x] 5.5 [after: 5.3] PR #152 審查修正（andy 留言、zxc 審查 a23b2e8）：寫入與上傳記下開始時的登入（檔案清單的登入者＋登入憑證），每個請求前後核對，登出、換人、重新登入就停止並丟棄回應；版本衝突後「重新載入」直接讀最新內文與版本，讀到才換表單，失敗時保留草稿可重試；文件標題一律用清單項目目前的名稱；派發只在來源不存在時重讀來源所在的檔案區；名稱、內文、日期、版本號的後端上限先在前端檢查，後端欄位錯誤改顯示中文欄位名稱；`DEPARTMENTS` 改由 apiCalls 匯出共用。驗證：store 測試涵蓋上傳途中換人（成功、失敗）與登出、換人後晚到的新增文件、同帳號重新登入、派發失敗的重讀、名稱上限；DOM 測試涵蓋新版內文延遲與讀取失敗後重試、改名後的標題、內文超過上限；上傳驗證測試涵蓋名稱、日期、版本號上限。
- [x] 5.6 [after: 5.5] PR #152 第二輪審查修正（andy 複查 a513a8b）：依修改後的 Switching users clears loaded files，登入憑證清除或屬於另一位使用者時，API store 立即清空清單（訂閱 subscribeApiSession，不必等檔案頁掛載）；憑證屬於另一位使用者時不送出讀取、寫入在第一個請求前停止；讀取送出後憑證改變就丟棄回應；沒有畫面在用清單時，分頁重新顯示不重讀；檔案頁還開著時依目前的登入者重新設定。依修改後的 Document content on demand，版本衝突視窗在讀最新內文時按 Esc 不關閉。驗證：DOM 測試涵蓋「Background reload after switching users off the files page」、開著檔案頁時換人、「Read response after the access token changed」（換人與同帳號重新登入）、憑證屬於另一位使用者時不送出、讀最新內文中按 Esc、還沒重讀與讀取失敗後按 Esc。
- [x] 5.7 [after: 5.6] PR #152 第三輪審查修正（andy 複查 656179b）：依修改後的 Switching users clears loaded files，同一位使用者換了登入憑證時保留清單，還在等舊憑證回應的檔案區用新憑證重讀（沒有畫面在用清單時記下來，重新掛載時讀；同一份憑證重複通知不重送）；分頁重新顯示時沒有畫面在用清單就記下來，檔案頁重新掛載時對既有檔案區補讀一次，多個畫面同時掛載只讀一輪，換人時清掉。驗證：DOM 測試涵蓋「Signing in again as the same user during the first load」（新回應先到、舊回應晚到、新讀取失敗、重複通知、沒開檔案頁時換憑證）與「Returning to the files page after the tab was hidden」（含兩個畫面同時掛載、補讀前換人）。
- [x] 5.8 [after: 5.7] PR #152 第四輪審查修正（ke、andy 複查 ec8f00a）：其他分頁換了憑證、這個分頁還沒收到通知時舊回應先到，回應被丟掉後仍記為「還沒有可用的結果」，收到通知（或檔案頁重新掛載）時用新憑證重讀；已有資料的背景重讀也一樣。驗證：DOM 測試以直接寫入共用儲存、之後才送 storage 事件的順序，涵蓋只補讀個人區一次、部門區不重送、重複通知不重送、新讀取失敗後按重新載入，以及已載入檔案區的背景重讀。
- [x] 5.9 [after: 5.8] 依「專案檔案區的權限再加上後端回傳的旗標」實作 Project area permissions from the backend 與修改後的 Mapping backend items：轉換時把項目的 `can_open`、`can_edit`、`can_dispatch` 記在 `FileItem`（缺少時視為允許），API store 記下各檔案區的 `can_upload`、`can_create_folder`；後端模式的專案區，`domain/permissions.ts` 的 `can()` 在現有規則之外也要旗標允許，停用原因依 spec 的順序（非成員管理員「只有專案成員可以使用這個專案的檔案」優先）。檔案管理首頁的上傳、新增文件、新增資料夾按鈕，與兩處的列選單（專案頁「檔案」分頁的選單也來自 `domain/menu.ts` 的 `menuEntries`）跟著停用並顯示原因；進入資料夾照常。專案頁「檔案」分頁的「上傳檔案」「＋ 新增文件」按鈕目前只看 `useAreaStatus` 是否為 `unavailable`，不改 `FilesTab.tsx` 就不會停用；12/31 使用者決定請 zxc 在 #153 一併處理（issuecomment-8243190487，請他改用 `can(currentUser, 'upload', area)`，所以這個函式的 upload 結果要包含後端的 `can_upload`），送出時後端的 403 仍顯示「您沒有權限執行此操作」。來源：12/31 6.4 實測，非成員管理員按預覽、下載、複製時後端回 403。驗證：轉換測試涵蓋旗標的記錄與缺少時的預設；DOM 測試涵蓋「Administrator who is not a project member」（選單停用與原因、三個建立按鈕停用、按下後不送 download／copy／upload 請求）與「Administrator enters a folder of a project」；專案成員在同一個檔案區的操作照舊可用，個人區、部門區與示範模式的現有權限測試照舊通過。
- [x] 5.10 [after: 5.8] 依「封存專案的檔案區在專案頁打開時才讀」實作修改後的 Loading file areas from the backend：後端模式下 `useAreaStatus(area)` 遇到還沒追蹤的專案區時，請 API store 加進追蹤並讀取；`setViewer` 更新專案清單時保留這些檔案區，換人時一起清掉。來源：12/31 6.4 實測，管理員打開封存專案的「檔案」分頁一直停在「載入中…」。驗證：DOM 測試涵蓋「Files tab of an archived project」（送出 `project_id` 的請求並顯示項目）、專案清單更新後檔案區仍在、換人後清掉不再讀取。

## 6. 驗收與送出

- [x] 6.1 [after: 4.1, 4.2, 4.4, 4.5, 4.6, 5.1] 使用者在本機 5173 連後端，以兩個帳號（同部門的員工與主管）實測個人區與部門區：上傳 3 個檔案（含一個 40–50 MB）、新增資料夾、新增文件並在兩個分頁各存一次、重新命名、預覽、下載、列印、派發給另一人、刪除資料夾、確認「複製」停用。驗證：每一步的結果與後端一致，另一位使用者重新整理後看得到部門區與派發的檔案；大檔案上傳是否超過 90 秒記錄下來。
  - 12/30 實測紀錄：新增文件後在兩個瀏覽器分頁各存一次，第二個分頁顯示「文件已被更新」並保留輸入內容，「繼續編輯」與「重新載入」正常。其餘步驟尚未實測。
  - 12/30 實測紀錄：上傳 40 多 MB 的圖檔成功，花 27 秒（未超過 90 秒）。先前失敗是因為拖進的是資料夾：瀏覽器讀不到資料夾內容（net::ERR_ACCESS_DENIED），畫面只顯示「無法連線到伺服器」。
  - 12/30 實測紀錄：新增資料夾並上傳到資料夾、重新命名同名時顯示「檔名已存在」、預覽、下載、列印圖片、派發（對方收到檔案）、刪除資料夾的項目數、「複製」停用、同部門兩個帳號互看部門區，結果都正確。預覽、下載、列印與每個動作生效都很慢：實測後端每個請求處理 0.9–4.2 秒（PATCH 4.2 秒、DELETE 2.9 秒），B2 下載約 0.43 MB/s（10 MB 要 24 秒）；鈴鐺與紅點在後端模式不顯示派發通知（依設計，#147）。
- [x] 6.2 [after: 6.1] 送出 PR 前的檢查：`npm run build`、`npm run lint`、`npx prettier --check --no-semi --single-quote --print-width 140` 對改動檔案、`npm test` 全部通過；PR 標題用【檔案管理NN】格式、base 為 `dev`，說明註明「專案檔案區的完整測試等 #134 合併後再做」與「複製等後端 F2E05_projectData#9」。驗證：四個指令沒有錯誤，PR 說明含這兩句。
- [x] 6.3 [after: 6.2] PR 開好後，到前端 repo 開【專案管理】issue，請 zxc 在檔案管理 PR 合併後拿掉 `src/features/projects/pages/FilesTab.tsx` 的「檔案資料尚未連接後端」提示，內文附上 PR 編號；開之前先給使用者看草稿。驗證：issue 已開且連到檔案管理 PR。
  - 12/30：PR #152 已開；【專案管理】issue 為 #153。
- [x] 6.4 [after: 6.3, 5.9, 5.10] #134 合併後，使用者以專案成員、非成員管理員兩個帳號實測專案檔案區：清單、上傳、只有上傳者能改名與刪除、管理員進得去但不能開啟檔案、封存後只能檢視。驗證：每一項的結果與後端一致，並在 PR 留言記錄測試結果。
  - 12/31 第一次實測紀錄（dc22286，e008 業務經理、e001 管理員，測試專案 id 4）：清單、上傳通過；管理員的「重新命名」「刪除檔案」停用。非成員管理員按「預覽」「下載」「複製」後端回 403、「上傳檔案」對話框打得開（改由 5.9 處理）；封存專案的「檔案」分頁一直停在「載入中…」（改由 5.10 處理）。e008 讀 `/api/projects/archived` 回 403，封存專案只有管理員看得到（專案管理的設計，不屬本變更）。5.9、5.10 完成後重測全部五項。
  - 12/31 第二次實測紀錄（e0b1e1a，同樣兩個帳號，測試專案 id 4，測完已刪除檔案與專案）：專案成員 e008 看得到清單、上傳、改名、刪除自己的檔案都成功；e001 暫時加入成員時，預覽、下載、複製可用，改名與刪除 e008 的檔案停用並顯示「只有上傳者本人可以變更此檔案」，與後端 can_edit:false 一致；e001 不是成員時，檔案管理首頁的新增資料夾、新增文件、上傳檔案與兩處選單都停用並顯示「只有專案成員可以使用這個專案的檔案」，與後端旗標全為 false 一致；封存後管理員打開「檔案」分頁會讀取並顯示檔案，成員可以預覽、下載，改名、複製、刪除停用。專案頁「檔案」分頁的「上傳檔案」「＋ 新增文件」按鈕對非成員管理員仍可按，依決定由 zxc 在 #153 處理。
  - 12/31：測試結果已留在 PR #152（issuecomment-8243526153）。
