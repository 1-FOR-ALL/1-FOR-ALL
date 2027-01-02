## 1. 實作

- [x] 1.1 在 src/features/files/store/notifications.ts 新增 `formatDispatchNotification`，依 design「file_dispatched 的顯示格式」產生標題、detail、message，並在 src/features/files/module.tsx 以 `notificationTypes.file_dispatched` 註冊（實作「後端模式的鈴鐺顯示檔案派發通知」、Dispatch notifications in backend mode）；verification: 單元測試涵蓋 spec Example 的 5 列，以及 `featureModule.notificationTypes.file_dispatched` 是這個函式。
- [x] 1.2 [after: 1.1] 確認後端模式 `useFilesNotifications` 仍回傳空陣列（Dispatch recipients from the directory），並補上測試；verification: 測試在 `isApiEnabled()` 為真時得到空陣列（Backend mode reports no module dispatch notifications）。
- [x] 1.3 [after: 1.2] 跑完整檢查：`npm test`、`npm run lint`、`npm run build`、prettier 檢查改動檔案；verification: 四項都通過。

## 2. 使用者驗收

- [x] 2.1 [after: 1.3] 接真實後端，e014 派發檔案給 e016 後用 e016 登入；verification: 鈴鐺顯示「洪建國 派發了 N 個檔案給你」、detail「檔案管理｜個人檔案區」與檔名。
  - 驗收紀錄（2027-01-02，Edge 接真實後端，e016）：e014 上傳 bell-test-147-a.txt、bell-test-147-b.txt 並派發給 e016（notify）後，鈴鐺顯示「洪建國 派發了 2 個檔案給你」、「檔案管理｜個人檔案區」、「bell-test-147-a.txt 等 2 個檔案」，且只出現一次、沒有 mock 通知。
