## Why

EIP 側欄的「文件簽核」目前只是建置中頁面（`/approvals` 對應 PlaceholderPage），但 Penpot 已完成「文件簽核完整流程原型（最終版）」共 18 張畫面。現在 `feature/sidebar` 已提供版面、側欄、角色權限與開發用身分切換，可以在其上把簽核流程做成可實際操作的前端，先驗證流程與畫面，之後再接後端 API。

## What Changes

- 在 `feature/document-approval` 分支（從 `feature/sidebar` 分出）實作文件簽核前端，資料以 localStorage 保存，不接後端。
- 新增簽核流程規則：六種申請狀態（草稿、簽核中、已退回、已核准、已駁回、已撤銷）、依序逐關簽核、核准／退回／駁回／重送／撤銷的狀態轉換、簽核歷程紀錄、申請編號 `SF-YYYYMMDD-NNN`。
- 新增預設簽核關卡規則：第 1 關為申請人部門主管；採購、請款、出差申請加上財務部主管；申請人就是該關簽核人時跳過；重複簽核人只保留一關；管理員無部門時自行指定；關卡為空時不得送出。
- 新增文件簽核頁面：簽核首頁、建立／修改申請、待簽核列表（待簽核／已簽核頁籤、搜尋、表單類型篩選）、我的申請列表（狀態篩選、分頁）、簽核詳情、申請詳情、新增關卡對話框與各操作確認對話框。
- 簽核者、申請者皆取自 `src/mocks/users.ts` 的 16 位 mock 使用者，透過既有 `useCurrentUser()` 切換身分。
- 修改共用頂部列：`TopBar` 依模組保留已開的子頁面頁籤（待簽核、我的申請、建立申請、每筆申請各一個），可用 × 關閉，切換到其他模組時只顯示該模組的頁籤，重新整理後仍保留（存在 sessionStorage）；頁籤頂端色條依選單分組上色（個人作業為奶油黃、公司共用為海鹽）。
- 修改側欄：子路徑（例如 `/approvals/new`）仍高亮「文件簽核」；選中底色改為與項目圓點同色（文件簽核為奶油黃）；「文件簽核」紅點依目前身分的待簽核數量即時顯示。
- 補齊 `src/index.css` 的 `@theme` 設計 token（文件簽核用到的顏色、字型、間距）。

## Capabilities

### New Capabilities

- `approval-workflow`: 申請的資料模型、狀態轉換、預設簽核關卡、申請編號、簽核歷程與 localStorage 保存規則。
- `approval-screens`: 文件簽核各頁面與對話框的顯示內容、篩選與操作入口。
- `app-shell-subpage-tabs`: 共用版面對子頁面的支援：頂部列母／子頁籤、頁籤色條、側欄子路徑高亮、選中底色與動態待處理紅點。

### Modified Capabilities

(none)

## Impact

- 新增：src/features/approvals/ 底下的資料層、規則函式、頁面與元件；src/features/approvals/mocks/ 的示範資料。
- 新增：src/appRoutes.tsx（全站路由表，從 src/router.tsx 移出以便測試）、src/lib/usePendingCounts.ts、src/lib/openTabs.ts、src/lib/useOpenTabs.ts。
- 修改：src/router.tsx（改為以 appRoutes 建立瀏覽器路由；`/approvals` 為巢狀子路由）、src/layouts/AppLayout.tsx（開發模式底部留白，避免角色切換器蓋住按鈕）、src/components/TopBar.tsx、src/lib/pageTitle.ts、src/lib/navigation.ts、src/components/sidebar/SidebarNav.tsx、src/components/sidebar/dotClasses.ts、src/mocks/pendingCounts.ts、src/index.css、index.html。
- 相依套件：新增 devDependency `vitest`，用來測試簽核規則的純函式；沿用既有的 react-router、tailwindcss、lucide-react。
- 分支：`feature/document-approval` 以 `origin/feature/sidebar`（8b6e0b4）為基底；sidebar 若有新提交需併入。
