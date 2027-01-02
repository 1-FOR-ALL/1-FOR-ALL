## 1. 行事曆 API

- [x] 1.1 Invitation reads：翻頁載入邀請、更新與逐筆已讀，失敗可重試。
- [x] 1.2 Personal event persistence / Complete range preview：驗證日期範圍與篩選，查詢失敗禁止部分列印。
- [x] 1.3 [after: 1.1, 1.2] Personal event persistence：驗證通知、匯出、建置及 lint。


## 2. 驗收紀錄

1.1 邀請未讀：calendarInbox.test.ts 驗證分頁與其他模組隔離，CalendarRoute.dom.test.tsx 驗證部分失敗後只重試未成功的通知。隔離資料庫與 Chrome 實測建立者發出兩筆部門邀請，收件者開啟其中一筆回傳 204，重新登入仍有另一筆未讀。建立者代為標讀回傳 404。

1.2 區間與資料完整性：calendarRules.dom.test.tsx 驗證超限、邊界、空清單與重試。Chrome 實測從五月畫面匯出六月部門行程，跨日週系列展開 9 筆，排除公司行程和五月資料。

1.3 驗證範圍：前端 dev 基底 4ae5c9e，後端 main d8e5049。全站實測 195 檔 3499 項通過，行事曆與首頁實測 99 項通過。建置、lint、Prettier、Git 差異檢查通過。共用測試站僅確認通知和行事曆 GET 回傳 200，寫入驗收使用本機隔離資料庫。

## 3. 部署後複驗

- [ ] 3.1 [after: 1.3] 待 #184 部署且具備授權測試帳號後，記錄測試站版本與實測結果。以雙帳號確認收件者開啟一筆邀請後重新登入，另一筆仍未讀；跨月預覽僅含所選分類與區間的可見行程。

## 4. PR 複查

- [x] 4.1 [after: 1.3] Invitation reads / 邀請有效期間：跨頁排除取消和移出前的通知；驗證首頁與視窗焦點同步、詳情先開啟時補送已讀及失敗重試。
- [x] 4.2 [after: 4.1] Invitation reads：焦點或日期切換重查時保留同帳號已開啟的行程，過期回應不重送。
- [x] 4.3 [after: 4.2] Invitation reads / 開啟詳情時的通知快照：重查僅回寫開啟時仍有效的通知，載入失敗後重試保留快照。
- [x] 4.4 [after: 4.3] Invitation reads / 開啟詳情時的通知快照：首次查詢失敗後、重試前開啟詳情，重試成功補送一次已讀並清除錯誤及紅點。
