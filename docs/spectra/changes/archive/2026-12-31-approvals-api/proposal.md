## Why

後端的文件簽核 API（`/api/approvals`、附件、`/pending-count`）和通訊錄 `GET /api/directory` 都已完成，但前端簽核模組仍只讀寫瀏覽器本機的示範資料，設定後端網址後也無法真正送出、簽核申請。現在帳號、公告、廣播都在接後端，簽核是剩下的主要模組之一。

## What Changes

- 設定 `VITE_API_BASE_URL`（`isApiEnabled()` 為真）時，文件簽核改從後端讀寫：「我的申請」「待我簽核」「我簽過的」三份清單、單筆申請、存草稿、送出、重送、核准、退回、駁回、撤回，以及側欄紅點。沒有設定時維持現在的本機示範資料，行為不變。
- 每個操作帶上後端的 `revision`；後端回「資料已被更新」時，沿用現有的提示，並顯示最新的申請。
- 送出、重送拆成「存草稿 → 上傳／刪除附件 → 送出」數個請求；中途失敗時提示「已存成草稿，尚未送出」，不讓使用者以為已送出。
- 附件改為真的上傳到後端，下載時向後端取得短時效網址。
- 簽核人選單、預設關卡（部門主管、財務部主管）在後端模式改用 `GET /api/directory` 的啟用中員工；畫面上的姓名改用後端回傳的姓名。
- 前端補上和後端一致的欄位限制：主旨 100 字、內容說明 2000 字、關卡名稱 50 字、最多 10 關、簽核意見 1000 字、每筆申請最多 10 個附件（兩種模式都適用）。
- 先另開一個共用小 PR，讓 `src/lib/api/client.ts` 支援以 `FormData` 送出（multipart），簽核附件上傳等它合併後使用。

## Capabilities

### New Capabilities

- `approval-backend`: 後端模式下文件簽核的資料來源、各操作對應的 API、版本衝突與失敗的處理、附件上傳下載、簽核人名單與側欄紅點

### Modified Capabilities

- `approval-workflow`: 「Request fields and validation」加上與後端一致的長度與數量上限；「Local persistence」改為只適用於沒有設定後端網址的示範模式

## Impact

- 受影響的程式：`src/features/approvals/` 底下的 store（`store/approvalStore.ts`、`store/hooks.ts`、`store/attachmentFiles.ts`）、`format.ts`、`module.tsx`、申請表單與新增關卡對話框（`pages/RequestFormPage.tsx`、`components/AddStageDialog.tsx`）、附件元件（`components/UploadArea.tsx`、`components/AttachmentChip.tsx`）、欄位驗證（`domain/workflow.ts`、`domain/draftFields.ts`）；新增後端用的 API 呼叫與資料轉換檔案。
- 共用檔案：`src/lib/api/client.ts` 支援 `FormData` 本文，另開【共用版面】PR，不在簽核 PR 裡修改。
- 後端 API（不需修改）：`GET/POST /api/approvals`、`GET/PATCH /api/approvals/:id`、`PUT /api/approvals/:id/submit`、`/review`、`/withdraw`、`GET /api/approvals/pending-count`、`POST/DELETE /api/approvals/:id/attachments`、`GET /api/approvals/:id/attachments/:attachmentId/download`、`GET /api/directory`。
