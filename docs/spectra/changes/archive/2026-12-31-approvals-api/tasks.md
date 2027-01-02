## 1. 共用 PR：FormData 支援

- [x] 1.1 依「FormData 支援另開共用 PR」：從 `dev` 開 `feature/api-form-data`，讓 `src/lib/api/client.ts` 的 `ApiRequestOptions.body` 是 `FormData` 時原樣送出、不設 `Content-Type`、不做 `JSON.stringify`，JSON 本文行為不變；在 `src/lib/api/client.test.ts` 新增兩個案例（FormData 原樣送出且沒有 JSON `Content-Type`、JSON 本文照舊）。驗證：新案例在改動前失敗、改動後通過，`npm run build`、`npm run lint`、`npm test` 通過，開【共用版面】PR 到 `dev`。

## 2. 欄位上限

- [x] 2.1 依「欄位上限在 domain 檢查，兩種模式共用」實作 Request fields and validation 的新上限：主旨 100、內容說明 2000、關卡名稱 50、最多 10 關、簽核意見 1000、最多 10 個附件，以去掉前後空白後的字數計算，超過時存草稿與送出都被擋下並在欄位下方顯示訊息，第 11 個關卡或附件加不進去。驗證：`domain/workflow.test.ts`、`domain/stageEditing.test.ts` 以 spec「limit boundaries」範例表逐列測試，`pages/pages.render.test.tsx` 加一個主旨 101 字被擋下的頁面案例。

## 3. 後端資料與 API 呼叫

- [x] 3.1 實作 Mapping backend requests：新增後端 DTO 型別與轉換函式，把後端申請轉成 `ApprovalRequest`（id 轉字串、各人員 id 轉數字、附件欄位改名、`revision` 保留在新的選填欄位 `revision`），並記下回應中的 `applicant_name`、`approver_name`、`actor_name`；缺欄位或型別錯誤時丟出 `ApiError(0, '伺服器回應的格式不正確')`。驗證：新的轉換測試涵蓋 spec「field conversion」範例表每一列，以及缺 `stages`、`revision` 為字串兩個錯誤案例。
- [x] 3.2 [after: 1.1, 3.1] 新增簽核 API 呼叫函式，全部經由 `authorizedRequest`：三個 box 的清單、單筆、建立、修改、送出、簽核、撤回、pending-count、附件上傳（FormData 欄位 `file`）、刪除、下載網址、`GET /api/directory`，以及把 `ApiError` 依 Backend error messages 對照表轉成 `WorkflowError`（含欄位與 `data.fields`、`data.employee_ids`）的函式。驗證：以假的 `fetch` 測試每個函式送出的方法、路徑與本文，並逐列測試錯誤對照表（含 401 不產生簽核訊息）。

## 4. API store

- [x] 4.1 [after: 3.2] 依「後端模式用另一個實作 ApprovalStore 介面的 API store」與「三份清單合併成一份，頁面沿用現有的篩選」，實作 Loading approval lists from the backend：`createApiApprovalStore()` 提供 `setViewer`、載入狀態，讀取三個 box 後依 id 合併，分頁重新顯示時重新讀取，換人時先清空，單筆不在清單時以 `GET /:id` 補讀、404 回報找不到。驗證：store 測試涵蓋「A request in two boxes appears once」「Switching users clears the previous lists」「Opening an unknown request id」與重新讀取失敗時保留舊資料。
- [x] 4.2 [after: 4.1] 實作 Approval actions call the backend 中的核准、退回、駁回、撤回，與 Version conflicts in backend mode：依「申請版本改用後端的 revision」讓 `requestVersion()` 有 `revision` 時回傳它，dispatch 把 `expectedVersion` 轉成 `revision` 送出；成功時以回應取代清單中的申請，409 `STALE_DATA` 時回傳 `STALE_MESSAGE` 並補讀最新申請放在 `latest`。驗證：store 測試涵蓋「Approving the last stage」「Another approver acted first」（第二次送出帶新 revision）與連不上伺服器時清單不變。
- [x] 4.3 [after: 4.2] 依「送出拆成多個請求，失敗時停在草稿」實作存草稿、送出、重送與 Partial failure while submitting：新申請先 `POST`、既有申請 `PATCH` 只送有改的欄位，再刪除與上傳附件、最後 `PUT /submit`；中途失敗時回傳 `savedDraft` 與 `failedAttachments`，訊息為「已存成草稿，尚未送出：<原因>」。驗證：store 測試涵蓋「Editing a returned request sends only changed fields」「Upload fails after the draft is created」（重試不建立第二份草稿、只上傳失敗的附件）「Submit call fails after the draft is saved」與第一步就失敗時什麼都沒存。
- [x] 4.4 [after: 4.1] 實作 Backend mode selection：`getApprovalStore()` 依 `isApiEnabled()` 回傳 API store 或現有的本機 store，`hooks.ts` 在 effect 裡以目前登入者呼叫 `setViewer` 並提供載入狀態；後端模式不讀寫 `eip.approvals.v1` 與 IndexedDB、不顯示記憶體警告；示範模式維持 Local persistence 的既有行為。驗證：「Demo mode sends no request」「Backend mode ignores demo data」兩個測試（`vi.stubEnv` 切換），現有 `store/approvalStore.test.ts` 全部照舊通過。

## 5. 頁面與元件

- [x] 5.1 [after: 4.4] 清單與詳細頁顯示後端載入狀態：第一次載入時顯示「載入中」，失敗時顯示「無法載入簽核資料」與「重新載入」按鈕，網址開啟的單筆找不到時顯示現有的找不到頁面。驗證：頁面測試涵蓋載入中、失敗後按重新載入成功、404 三種情況；文字的內容檢查由 6.1 的實機驗收確認。
- [x] 5.2 [after: 4.3, 5.1] 申請表單處理部分失敗與後端欄位錯誤：收到 `savedDraft` 時改為編輯這份草稿（新申請的頁籤改成該草稿的修改頁），列出沒上傳成功的附件；`INCOMPLETE`、`INVALID_APPROVER` 的錯誤顯示在對應欄位與被標記的關卡。驗證：`pages/submitDialog.dom.test.tsx` 或新的 DOM 測試涵蓋「Upload fails after the draft is created」的畫面與「A disabled approver blocks submit」。
- [x] 5.3 [after: 4.3] 依「附件檔案先留在瀏覽器，存草稿時才上傳」實作 Attachments in backend mode：`store/attachmentFiles.ts` 保留 `File` 物件供上傳，`AttachmentChip` 在後端模式下載時向後端取得網址再開啟、不保存網址，失敗顯示「無法下載附件，請稍後再試」。驗證：元件測試涵蓋「Download after reload」「Removing an attachment from a draft」與下載失敗訊息。
- [x] 5.4 [after: 3.2] 依「簽核人名單與姓名改用通訊錄」實作 Approver directory and default stages in backend mode：通訊錄 store 讀取 `GET /api/directory` 並依 `userOfEmployee` 的規則換算角色與部門；`AddStageDialog` 候選人與 `buildDefaultStages()` 改用它（排除申請人），讀不到時對話框顯示「無法載入人員名單」與「重新載入」、不加預設關卡；`format.ts` 的 `userName()` 依序查回應姓名、通訊錄、`未知使用者`。驗證：測試涵蓋「Default stages from the directory」「Name of a disabled actor」與通訊錄讀取失敗。
- [x] 5.5 [after: 4.2] 依「側欄紅點改打 pending-count」實作 Pending count in backend mode：後端模式的 `useApprovalsPendingCount()` 讀 `GET /api/approvals/pending-count`，登入、分頁重新顯示、核准／退回／駁回／撤回成功後重新讀取，讀不到時保留上次的數字或不顯示。驗證：hook 測試涵蓋「Count after approving」與讀取失敗保留舊值。

## 6. 驗收

- [x] 6.1 [after: 2.1, 5.2, 5.3, 5.4, 5.5] 使用者在本機設定後端網址，用申請人與兩位簽核人帳號，跑一次「建立含附件的申請 → 第一關核准 → 第二關退回 → 修改重送 → 核准結案」與另一筆撤回，並用兩個分頁同時簽同一筆。驗證：每一步的狀態、歷程、紅點數字與後端一致，第二個分頁出現「這筆申請已在其他分頁更新」，重新整理後附件仍可下載。
  - 2026-12-31 使用者以真的後端跑完上述流程，結果正常。
- [x] 6.2 [after: 6.1] 送出簽核 PR 前的檢查：`npm run build`、`npm run lint`、`npx prettier --check --no-semi --single-quote --print-width 140` 對改動檔案、`npm test` 全部通過，PR 標題用【文件簽核NN】格式、base 為 `dev`。驗證：四個指令的輸出都沒有錯誤。
  - 2026-12-31 在 dev 930e29b（含 #139）重跑：`npm test` 140 個檔案／2,235 項通過，`npm run lint`、`npm run build` 通過，prettier 對 `src/features/approvals` 通過；PR #139 標題【文件簽核06】、base `dev`，已合併。

## 7. 審查修正（PR #139）

- [x] 7.1 [after: 4.3] 存草稿、送出、重送的每個請求完成後確認登入者沒換人，換人就停止、不把上一位的草稿放回清單；側欄偵測到換人時清空簽核清單、作廢進行中的請求，不讀取三份清單。驗證：store 測試涵蓋上傳失敗、上傳成功、刪除失敗時換人，`forgetUnless` 三個案例；hook 測試涵蓋沒進簽核頁面就換人。
- [x] 7.2 [after: 4.3] 送出遇到 409 時補讀最新申請、表單換成最新內容，讀不到時顯示「目前讀不到最新內容」；只刪除表單看過且被移除的附件，沒改欄位時異動附件前先確認 revision；存檔後表單附件換成存好的內容。驗證：store 測試涵蓋 409 補讀與補讀失敗、其他分頁新增的附件不刪、舊表單不刪附件；DOM 測試涵蓋連存兩次只上傳一次。
- [x] 7.3 [after: 4.1] 清單讀取以最後開始的為準，保留讀取期間寫入與建立的申請；網址開啟的單筆一起重新讀取，404 時移除；格式不正確的單筆略過並提示。驗證：store 測試涵蓋兩次讀取先後、讀取期間建立的草稿、單筆重新讀取三種結果、略過提示；API 測試涵蓋 `fetchBox` 略過一筆；DOM 測試涵蓋提示文字。
- [x] 7.4 [after: 5.2, 5.3, 5.4] 存檔中鎖住表單；`INVALID_APPROVER` 與名單超過 5 分鐘時重新讀取通訊錄；帶到修改頁、找不到檔案的附件提示重新選擇，提示只顯示一次；移除、上傳、關閉表單時釋放附件檔案與 object URL；下載時點擊當下先開分頁並顯示「準備下載中…」。驗證：DOM 測試涵蓋鎖住表單、重新讀取名單、重新整理後找不到檔案、三種釋放情況、下載等待與被擋時改用連結；通訊錄測試涵蓋過期重新讀取與 refresh。
- [x] 7.5 [after: 7.2, 7.3, 7.4] 第二輪審查（00c9215）：開始儲存時先取得要上傳的檔案，儲存途中離開表單仍完成上傳與送出、表單不再換頁；表單看過、已在其他分頁刪除的後端附件不排進上傳或重試，停止異動附件與送出並提示確認；重新讀取清單時版本不同以較高版本為準，版本相同才保留讀取期間寫入的內容。驗證：store 測試涵蓋儲存途中釋放檔案、其他分頁刪附件（只改附件、同時改主旨）、清單回第 5 版、同版本不蓋掉附件；DOM 測試涵蓋送出途中離開（一份、兩份附件）、存草稿途中離開不換頁、其他分頁刪附件兩條路徑。
- [x] 7.6 [after: 7.5] 第四輪審查（andy 複查 cc284a8）：依修改後的 Attachments in backend mode，沒改欄位直接送出或重送時也先讀最新的申請，用最新的附件清單檢查被其他分頁刪掉的附件，讀不到時不送出並提示可以再操作一次；被其他分頁刪掉的附件以 `removedElsewhereIds` 回傳；表單不把使用者這次移除、還沒刪掉的附件放回去，並仍記為已知附件，重試時才刪除。驗證：store 測試涵蓋沒改內容送出、讀取失敗、退回件重送、兩個分頁各刪一份（含新檔）；DOM 測試涵蓋「Submitting unchanged after another tab deleted an attachment」「Each tab removed a different attachment」與讀取失敗後再送一次。
- [x] 7.7 [after: 7.6] 第五輪審查（ke 複查 76e0787）：依修改後的 Attachments in backend mode，送出或重送時最新內容有表單沒看過的附件（其他分頁新增的）就不送出，表單加上它並提示檔名，保留使用者的刪除選擇與還沒上傳的檔案，只存草稿時不擋；送出前有刪除或上傳附件時再讀一次，附件和預期不同就不送出，已上傳的檔案留在草稿裡、重試不再上傳，讀取失敗依部分失敗處理。最後一次讀取到送出之間的空檔需要後端在送簽時核對附件。驗證：store 測試涵蓋沒改內容送出、改欄位送出、退回件重送、刪除與新檔並存、存草稿不擋、上傳期間被刪、送出前讀取失敗、沒變動時正常送出；DOM 測試涵蓋「Submitting after another tab added an attachment」「Another tab deleted an attachment while this form uploaded」與確認後移除新增的附件再送出。

## 8. 後端核對送出的附件（#164）

- [x] 8.1 [after: 7.7] 依「送出時帶 attachment_ids，由後端核對附件」修改 Attachments in backend mode：`submitRequest` 帶上 `attachment_ids`（最新內容裡保留的附件加上這次上傳的，沒有附件時帶 `[]`）；`failureOf` 把 409 `ATTACHMENTS_CHANGED` 分類為 `attachmentsChanged`；送出收到它時補讀申請，版本不同依版本衝突處理，附件不同時列出檔名、表單換成最新附件、已上傳的檔案留在草稿裡，讀不到或附件相同時依部分失敗處理。送出前的讀取保留。驗證：API 測試涵蓋送出的 body 與 `ATTACHMENTS_CHANGED` 的分類；store 測試涵蓋 409 後附件被刪、被新增、讀取失敗、附件相同、版本不同；DOM 測試涵蓋送出帶的 `attachment_ids`、「Another tab deleted an attachment right before the submit」「Another tab added an attachment right before the submit」。
- [x] 8.2 [after: 8.1] 使用者用部署的後端實測：送出一筆有附件的申請，確認 `PUT /api/approvals/:id/submit` 帶 `attachment_ids` 並成功送出；送出前在另一個分頁刪掉附件，確認出現「已在其他地方刪除」的提示且沒有送出。驗證：瀏覽器開發者工具的請求內容與畫面提示。
- [x] 8.3 [after: 8.2] 審查修正（zxc 審 a5a7dbf 的 2 個建議）：送出前的核對與 409 後的補讀失敗時，改用同一個處理：404 從清單移除並顯示找不到、401 交給共用登入流程、其他依部分失敗處理並用補讀失敗的原因；409 後補讀到的附件和送出的一樣時，原因改為「送出時附件有異動，表單已換成最新內容，請確認後再送出一次」。驗證：store 測試涵蓋 409 後補讀連不上、404、401、附件相同，以及上傳後核對讀到 404。
