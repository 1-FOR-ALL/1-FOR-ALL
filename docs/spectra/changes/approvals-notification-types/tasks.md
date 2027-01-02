## 1. 實作

- [x] 1.1 新增 src/features/approvals/notifications.ts 的 `formatReturnedNotification`、`formatRejectedNotification`，並在 src/features/approvals/module.tsx 以 `notificationTypes.approval_returned`／`approval_rejected` 註冊（Review notifications in the bell）；verification: 單元測試涵蓋 spec Example 的 4 列、`data.comment` 只有空白時不顯示 message，以及兩個 type 註冊的是這兩個函式。
- [x] 1.2 [after: 1.1] 跑完整檢查：`npm test`、`npm run lint`、`npm run build`、prettier 檢查改動檔案；verification: 四項都通過。

## 2. 使用者驗收

- [ ] 2.1 [after: 1.2] 接真實後端，審核者退回或駁回 e016 的申請並勾選通知申請人後，用 e016 登入；verification: 鈴鐺顯示「<審核者> 退回了你的申請「<主旨>」」、detail「文件簽核｜<單號>」與退回意見。
