## Context

EIP 根目錄管理 Spectra，前端以 dev 快照 f9d097c 為基準。CalendarProvider、CalendarPage 和 HomePage 共用行程。database_1229.dbml 描述儲存格式，F2E05_projectData 的 src/routes/calendar.ts 定義傳輸格式。

## Goals / Non-Goals

**Goals:** 範圍內包含授權查詢、首頁同步、個人行程完整寫入及示範模式回歸。

**Non-Goals:** 範圍外包含部門和公司寫入、通知串接、任意區間匯出、公司假日同步、單次系列例外及共用外框改造。

## Decisions

### 由後端決定可見性

同部門未受邀的一般員工看不到會議。API 清單直接沿用授權結果，避免姓名重複或 ID 型別導致誤判。Mock 保留原有 canViewEvent。管理入口同時要求個人範圍和 can_manage。

### 共用查詢與寫入狀態

CalendarProvider 提供首頁與行事曆相同的讀寫方法，依 isApiEnabled 選擇示範 reducer 或 authorizedRequest。按登入者及日期範圍隔離快取，合併時用原始 ID 去重。換帳號清空，翻頁取消舊請求，寫入後使舊查詢失效。避免另一頁的資料蓋掉當前範圍。

### 個人行程可見性回歸

管理員也無法讀取他人個人行程。以兩個不同帳號核對清單、首頁及直接查詢，避免透過舊快取洩露詳情。

### 身分與操作入口

API 模式在 HomePage、CalendarPage 與詳情直接採用登入者授權結果，單筆需授權成功才顯示。保留字串 created_by，禁止轉 Number 或再次依姓名篩選。第二支 PR 起，按鈕、直接網址和提交前都要求 scope 為 personal 且 can_manage 嚴格等於 true；新增固定 personal。缺少權限值時唯讀。Mock 保留原本判斷。

### 公司日期與系列

首頁在公司午夜、分頁重新可見及恢復焦點時重算日期，合併同日進行中的請求，換日即清除昨日畫面並重查，卸載清理計時與監聽。月重複按起始日的星期與週次，缺該次就跳過。展開結果攜帶原始 ID，編輯前取最新原始行程；過去開始限制只套用新增，PUT 仍驗證起訖先後。

### 查詢失敗隔離與日期來源

延續「共用查詢與寫入狀態」的身分隔離與「公司日期與系列」的午夜更新。兩個範圍獨立重試，含今天的範圍共用一次請求。同帳號換月只沿用上批可展開到新日期的行程，錯誤時隱藏空提示。API 首頁與回到今天使用同一個公司日；示範模式保留瀏覽器日期。後端部門代碼只在轉換時套用既有中文名稱，未知值照原文。

### 保護其他草稿與限制重查

延續「公司日期與系列」的台北日期與系列原始 ID，表單和 Provider 沿用同一時間來源。刪除 B 成功、403、404 都須保留 A 與新建分頁，401 仍清理整個登入範圍。POST 結果未明時，因後端 GET 日期差上限 366 天且查詢包含重疊行程，僅查起日，篩選同名同日起始的個人行程。不要自動重送。400 使用中文摘要，成功提示在切換行程或日期時移除。重複系列儲存以共用 Dialog 確認。

## Implementation Contract

GET /api/calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD 涵蓋首頁顯示日和檢視補格，日期差最多 366 天。必要時 GET /api/calendar/events/:id。以公司日期字串顯示 start_date、end_date，全天直接保留含尾日的日期。先展開 repeat 再篩日期，保留 participants 的 employee_id 與 created_by 字串。

POST 集合、PUT 單筆均送完整表單，含 title、description、location、meeting_link、start_date、end_date、all_day、start_time、end_time、repeat、scope、department_id、participant_ids。個人行程部門為 null、名單為空陣列，全天時間為 null。採用回傳實體，DELETE 單筆成功接受 204。系列以原始 ID 操作。

400 保留草稿，無欄位對應時顯示表單摘要。401 清空帳號資料和草稿後交共用登入。403 清除該筆失權草稿和詳情、提示並刷新清單。404 清除該筆失效草稿及詳情並重查。逾時僅同帳號保留草稿，先查新增開始日或編刪原始 ID，再由使用者核對，禁止自動重送。所有延遲回應須核對登入身分。查詢失敗可重試。以跨角色查詢、換帳號及重新登入後的個人行程結果驗收。

## Risks / Trade-offs

新增逾時可能已寫入，先重查並由使用者核對。寫入成功但刷新失敗時只重試讀取。避免 API 模式的模擬通知與部分匯出造成誤解。

## Migration Plan

從 #149 的 feature/calendar-api-read 建立 feature/calendar-api-personal，寫入 PR 先以查詢分支為目標。#149 合併後核對差異並改以 dev 為目標，確認只包含寫入變更後再合併。寫入異常時回退寫入 PR，保留唯讀查詢。
