## Context

文件簽核模組目前完全在瀏覽器裡運作：`store/approvalStore.ts` 以 IndexedDB `eip-approvals`（localStorage `eip.approvals.v1` 為副本）保存所有申請，`domain/workflow.ts` 的 `applyAction` 在前端套用每個動作，頁面透過 `store/hooks.ts` 的 `useApprovals()`、`useApprovalActions()`、`useSeenVersion()` 取得資料與操作。簽核人與姓名來自 `src/mocks/users.ts`（`format.ts`、`components/AddStageDialog.tsx`、`pages/RequestFormPage.tsx`），附件檔案只以 object URL 留在記憶體（`store/attachmentFiles.ts`）。

後端（F2E05_projectData `main`）已提供：
- `GET /api/approvals?box=mine|pending|reviewed&q=&form_type=&status=`：每份最多 200 筆、依送出或更新時間新到舊，沒有分頁。
- `GET /api/approvals/:id`、`POST /api/approvals`（建立草稿，只有 `form_type` 必填）、`PATCH /api/approvals/:id`（草稿或退回件，只送有改的欄位）、`PUT /api/approvals/:id/submit`、`/review`（`action` 為 approve／return／reject）、`/withdraw`。每個異動都要帶 `revision`，版本不同回 409 `STALE_DATA`。
- `GET /api/approvals/pending-count` 回 `{ count }`。
- 附件：`POST /api/approvals/:id/attachments`（multipart，欄位 `file`，PDF／JPEG／PNG、單檔 10 MB、每筆最多 10 個）、`DELETE …/:attachmentId`、`GET …/:attachmentId/download` 回 `{ url, expires_in }`。
- `GET /api/directory`：所有登入者都能讀的通訊錄，只含啟用中的帳號，欄位 `id`、`employee_no`、`name`、`email`、`avatar_url`、`job_grade`、`department_id`、`department`。
- 回應的 id 都是字串（PostgreSQL bigint）。

前端共用的 `src/lib/api/client.ts` 只會以 JSON 送出本文；`src/auth/authApi.ts` 的 `authorizedRequest` 會帶上登入者的 token 並處理 401。

## Goals / Non-Goals

**Goals:**

- 設定 `VITE_API_BASE_URL` 時，簽核的所有讀寫都走後端；沒設定時行為完全不變。
- 頁面元件與 `domain/` 的篩選、顯示規則盡量不動，換掉的是資料來源。
- 送出途中失敗、版本衝突、後端錯誤碼都有明確、不誤導的提示，使用者輸入的內容不會遺失。
- 欄位長度與數量上限和後端一致。

**Non-Goals:**

- 不修改後端；後端缺什麼就記為後續事項，不在前端繞過。
- 不做後端搜尋與分頁：清單仍在前端篩選，`q`、`form_type`、`status` 參數不使用。
- 不做跨分頁即時同步（WebSocket、輪詢）：只在分頁重新顯示時重新讀取。
- 不搬移示範模式的舊資料到後端，也不在後端模式顯示舊的請假申請。
- 不在簽核 PR 裡修改共用檔案；`client.ts` 的 FormData 支援另開共用 PR。

## Decisions

### 後端模式用另一個實作 ApprovalStore 介面的 API store

新增 `createApiApprovalStore()`，實作和現在相同的 `ApprovalStore` 介面（`getSnapshot`、`subscribe`、`ready`、`dispatch`、`reload`），`getApprovalStore()` 依 `isApiEnabled()` 決定回傳哪一個。頁面繼續用 `useSyncExternalStore` 訂閱同一個外部 store，沿用 document-approval 的決定「localStorage store 以 useSyncExternalStore 對外提供資料」（理由：側欄與頁面都要訂閱同一份資料，外部 store 不需要另包 Provider），只換掉背後的資料來源。API store 另外提供 `setViewer(userId)`：`hooks.ts` 在 `useEffect` 裡以目前登入者呼叫它，換人時清空清單再讀新的。

替代方案是比照公告、廣播（#133、#126）拆成 `ApiProvider`／`LocalProvider` 兩套 Context。簽核頁面已經全部透過 hooks 取資料，再包一層 Provider 只會讓兩種模式的頁面程式分岔，所以不採用。

### 三份清單合併成一份，頁面沿用現有的篩選

API store 以 `box=mine`、`pending`、`reviewed` 三個請求取得資料，依 id 合併成一份清單作為 snapshot。現有的 `ownedBy`、`pendingFor`、`reviewedBy`、`recentActivity` 本來就是從整份清單篩出各頁的資料，所以頁面不用改。網址直接開啟、不在清單裡的申請，以 `GET /api/approvals/:id` 補讀並併入清單。

替代方案是每頁各自呼叫對應的 box。這樣首頁、側欄、詳細頁會各存一份，同一筆申請在不同頁面可能不同步，所以不採用。

### 申請版本改用後端的 revision

`ApprovalRequest` 加上選填的 `revision?: number`（只有後端資料有）。`requestVersion()` 在有 `revision` 時回傳 `String(revision)`，沒有時維持現在的組合字串。`useSeenVersion()` 和頁面送出時帶的 `expectedVersion` 機制完全沿用；API store 把它轉成數字放進請求的 `revision`。

### 送出拆成多個請求，失敗時停在草稿

送出與重送依序：建立草稿（`POST`）或更新（`PATCH`，只送有改的欄位）→ 刪除被移除的附件 → 依加入順序上傳新附件 → `PUT /submit`。每一步都用上一步回應中的最新 `revision`。任何一步失敗就停止：第一步失敗代表什麼都沒存；之後才失敗則回傳「已存成草稿，尚未送出」，並附上已存好的申請與沒上傳成功的附件，表單接著編輯這份草稿，重試時不會再建立第二份草稿。

替代方案是請後端提供一次完成的 API。後端已明訂「直接送出也是先建立草稿，再呼叫 submit」，而且附件必須在申請建立後才能上傳，所以由前端串接。

### 附件檔案先留在瀏覽器，存草稿時才上傳

`store/attachmentFiles.ts` 除了 object URL，也保留 `File` 物件，以前端產生的附件 id 對應。存草稿或送出時，id 不在後端申請裡的附件就上傳，上傳成功後換成後端回傳的附件。下載時一律向後端取得短時效網址再開啟，不保存網址。

### 送出時帶 attachment_ids，由後端核對附件（#164）

附件異動不增加 revision，前端在送出前讀取再比對，仍擋不住「最後一次讀取到送出」之間其他分頁的異動。後端（F2E05_projectData#16）讓 `PUT /api/approvals/:id/submit` 接受 `attachment_ids`，和目前的附件不同時回 409 `ATTACHMENTS_CHANGED`、不送出；`revision` 先核對，兩者都不同時先回 `STALE_DATA`。前端送出時一律帶上確認要送出的附件（沒有附件也帶 `[]`），收到 409 時補讀一次，沿用送出前核對的訊息與表單處理。

送出前的那幾次讀取保留：它們在刪除、上傳附件之前就能發現變動，表單也能一次換成最新內容；後端核對只補最後那段空檔。代價是送出時多一次讀取，在會休眠的主機上可能多等一下。

### 簽核人名單與姓名改用通訊錄

新增通訊錄 store：後端模式第一次需要時讀取 `GET /api/directory`，每筆轉成前端的 `User`（換算規則和 `userOfEmployee` 一致：`job_grade` 為 admin、manager 時給該角色，部門代碼只認 hr、finance、sales、marketing、it）。`AddStageDialog` 的候選人、`buildDefaultStages()` 的 `users` 參數改讀這份名單。`format.ts` 的 `userName()` 依序查「申請回應裡的姓名」→ 通訊錄 → `未知使用者`；回應裡的姓名在 API store 轉換資料時記下，所以停用帳號的歷史姓名也顯示得出來。

### 側欄紅點改打 pending-count

後端模式的 `useApprovalsPendingCount()` 改讀 `GET /api/approvals/pending-count`，在登入、分頁重新顯示、以及核准／退回／駁回／撤回成功後重新讀取。不用合併清單自己算，因為後端每個 box 最多 200 筆，筆數可能不準。

### FormData 支援另開共用 PR

`src/lib/api/client.ts` 讓 `ApiRequestOptions.body` 可以是 `FormData`：是 `FormData` 時原樣送出、不設 `Content-Type`（由瀏覽器帶 boundary）、不做 `JSON.stringify`。`authorizedRequest` 只是轉交 options，不用改。依團隊做法（#118、#131），這個改動另開【共用版面】PR，合併進 `dev` 後簽核分支再 rebase 使用。

### 欄位上限在 domain 檢查，兩種模式共用

上限寫成 `domain/` 的具名常數，由存草稿、送出、新增關卡、加附件、簽核意見的既有檢查一併套用，示範模式和後端模式行為一致；長度以去掉前後空白後的字數計算，和後端 zod 的 `trim().max()` 相同。

## Implementation Contract

**行為**

- `isApiEnabled()` 為假：所有簽核行為、儲存與提示與這次改動前相同，不發出任何 `/api/approvals`、`/api/directory` 請求。
- `isApiEnabled()` 為真：清單、單筆、所有操作、附件、紅點都來自後端，不讀寫 `eip.approvals.v1` 與 IndexedDB `eip-approvals`，不顯示「只存在記憶體」的警告。
- 各操作對應的 API、錯誤碼對應的提示文字，以 `specs/approval-backend/spec.md` 的表格為準。

**介面與資料形狀**

- `ApprovalStore`（不變）＋ API store 專用的 `setViewer(userId: number | null)` 與載入狀態（`'loading' | 'ready' | 'error'`），由 hooks 提供給頁面顯示「載入中」與「無法載入簽核資料／重新載入」。
- `DispatchResult` 失敗型別新增選填的 `savedDraft?: ApprovalRequest` 與 `failedAttachments?: string[]`（沒上傳成功的附件 id），表單用它們切換到已存好的草稿並列出失敗的附件。
- `ApprovalRequest` 新增選填 `revision?: number`；後端 DTO 轉換函式對缺欄位或型別錯誤丟出 `ApiError(0, '伺服器回應的格式不正確')`。
- `ApiRequestOptions.body`：`unknown`，`FormData` 時以 multipart 原樣送出（共用 PR）。

**失敗處理**

- 409 `STALE_DATA`：回傳 `STALE_MESSAGE` 並以 `GET /:id` 補讀，結果放在 `latest`。
- 401：交給 `authorizedRequest` 的共用登入處理，簽核頁面不另外顯示訊息。
- 失敗時不更新清單，頁面保留使用者輸入。

**驗收**

- Vitest：DTO 轉換（含 spec 的欄位對照範例）、清單合併去重、換人清空、每種操作送出的路徑與本文、409 後帶新版本重試、送出中途每一步失敗的結果、錯誤碼對應訊息、欄位上限邊界（spec 的範例表）、通訊錄換算與預設關卡、示範模式不發請求。
- 共用 PR：`client.test.ts` 驗證 `FormData` 本文原樣送出、沒有 JSON 的 `Content-Type`。
- 手動：本機設定後端網址，用申請人與兩位簽核人帳號跑一次「建立含附件的申請 → 第一關核准 → 第二關退回 → 修改重送 → 核准結案」，以及另一筆撤回；再用兩個分頁同時簽同一筆，確認第二個分頁出現更新提示。
- `npm run build`、`npm run lint`、prettier 檢查、`npm test` 全部通過。

**範圍**

- 範圍內：`src/features/approvals/` 底下的 store、hooks、format、表單與附件元件、domain 上限；共用 PR 只改 `src/lib/api/client.ts` 與其測試。
- 範圍外：後端修改、後端搜尋與分頁、即時同步、示範資料搬移、其他模組、AGENTS.md 列出的共用檔案。

## Risks / Trade-offs

- [每個 box 最多 200 筆，超過時清單不完整] → 目前測試資料遠少於 200 筆（估計值，接上後以三個 box 的回傳筆數確認）；紅點改用 pending-count 不受影響。超過時再請後端加分頁。
- [送出要 3 個以上的請求，後端在會休眠的主機上，第一個請求可能等將近一分鐘] → 沿用 `API_TIMEOUT_MS` 90 秒；送出期間按鈕維持處理中，失敗時明確說明草稿已存。
- [只在分頁重新顯示時重新讀取，同一分頁停留時看不到別人的簽核] → 動作時有 revision 保護，送出時一定會發現資料已變。
- [`setViewer` 在 effect 裡呼叫，換人後第一次 render 仍可能拿到舊 snapshot] → snapshot 依 viewer 分開保存，viewer 不符時回傳空清單。
- [簽核 PR 依賴共用 PR 先合併] → 附件以外的工作先做；共用 PR 合併後再接附件上傳。

## Open Questions

- 後端沒有提供「我未來關卡要簽、但還沒輪到」的清單；現在前端這類申請也不會出現在任何列表，所以不影響。若之後想顯示，要請後端提供。
