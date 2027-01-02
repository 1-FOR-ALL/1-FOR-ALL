## Why

#191（#147）之後，後端模式的鈴鐺統一讀取 `GET /api/notifications`。審核者退回或駁回申請並勾選通知申請人時，後端會寫入 `approval_returned`／`approval_rejected` 通知，但文件簽核還沒註冊顯示方式，鈴鐺只顯示申請主旨，看不出是誰、退回還是駁回、意見是什麼。

## What Changes

- 文件簽核在 `featureModule` 註冊 `notificationTypes.approval_returned` 與 `approval_rejected`：
  - 標題「<審核者> 退回了你的申請「<主旨>」」／「<審核者> 駁回了你的申請「<主旨>」」
  - detail「文件簽核｜<單號>」（沒有單號時「文件簽核」）
  - message「退回意見：<意見>」／「駁回原因：<意見>」（沒有意見時不顯示）
- 示範模式不變（示範模式的文件簽核沒有鈴鐺通知）。

## Non-Goals (optional)

- 不做示範模式的文件簽核通知。document-approval 的 Non-Goals 寫了「不寫入既有 `NotificationBell` 的通知清單」，那是該次範圍的限制，示範模式維持不寫入。
- 不做點通知跳到簽核單、不改共用鈴鐺、不改後端。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `approval-backend`: 新增後端模式下退回、駁回通知在鈴鐺上的顯示格式。

## Impact

- 程式：src/features/approvals/module.tsx、新增 src/features/approvals/notifications.ts 與測試。
- 不改共用檔案；依賴已合併的 #191 提供的 `notificationTypes`。
