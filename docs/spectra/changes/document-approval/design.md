## Context

- 分支基底：`feature/document-approval` 從 `origin/feature/sidebar`（8b6e0b4「新增側邊欄、角色權限與共用版面」）分出。sidebar 尚未合併到 `dev`／`main`。
- 既有基礎（皆來自 sidebar 分支）：
  - React 19 + Vite 8 + TypeScript 6，Tailwind v4（`@tailwindcss/vite`），`react-router` v8，`lucide-react` 圖示。
  - `src/router.tsx` 由 `src/config/navItems.ts` 產生各模組路由，每個都包 `RequireRole`；`/approvals` 目前是 `PlaceholderPage`。
  - `CurrentUserProvider` + `useCurrentUser()` 提供目前使用者，`DevRoleSwitcher`（僅 DEV）可在 16 位 mock 使用者間切換，選擇存於 localStorage `eip.devUserId`。
  - `src/mocks/users.ts`：1 位管理員（張雅婷，無部門）＋ 5 部門（hr、finance、sales、marketing、it）各 1 主管 2 員工。
  - `TopBar` 只顯示單一頁籤（`getPageTitle` 只認得與 navItems 完全相同的路徑），頂端色條固定 `teal-400`。
  - `SidebarNav` 的 `NavLink` 使用 `end`，子路徑不會高亮；選中底色固定 `bg-teal-200`；紅點讀靜態的 `mockPendingCounts`。
  - `src/index.css` 的 `@theme` 只放了側欄用到的部分 token。
- 專案目前沒有任何測試框架，也沒有後端。

## Design Source

- 來源：設計 repo `1-FOR-ALL-design`
  - `design/document-approval` 分支 commit e551930：`exports/document-approval/文件簽核完整流程原型（最終版）/` 共 18 張畫面 PNG、`exports/document-approval/新增元件/` 10 個元件（PNG＋SVG）、`penpot/document-approval/文件簽核Wireframe_V2.penpot`。
  - `design/desktop` 分支 commit d57a9c8：`tokens/design-system.tokens.json`、`exports/design-system/元件庫/`（含「側欄項目」）、`規範看板 v3/`。
  - 2026-12-04 讀取。
- 本機快取：`.spectra/design-cache/document-approval/`（gitignored），含 18 張畫面、新增元件與 `design-system.tokens.json`。快取遺失時可用 `git -C ../1-FOR-ALL-design archive <commit> exports tokens` 重新取得。
- 畫面對照：

| 畫面 | 路由 |
| --- | --- |
| 1. 簽核系統首頁 | `/approvals` |
| 2 / 2-1 / 2-2 / 2-3 / 2-4 建立申請、送出、草稿、新增關卡 | `/approvals/new` |
| 3 / 3a 待簽核列表 | `/approvals/pending` |
| 3-1 / 3-1a / 3-1b / 3-1c / 3-1d 簽核詳情與核准、退回、駁回、歷程 | `/approvals/review/:id` |
| 4 我的申請列表 | `/approvals/mine` |
| 4-1 / 4-1b / 4-1d 申請詳情、撤銷、歷程 | `/approvals/requests/:id` |
| 4-1a 修改後重送 | `/approvals/requests/:id/edit` |

- 關鍵數值（取自 tokens 與畫面，畫面為 2x 匯出）：

| 項目 | 值 |
| --- | --- |
| 字型 | Noto Sans TC；編號與日期用 JetBrains Mono（token `number`：13px／500） |
| 頁面標題 | token `h1`：28px／900 |
| 區塊標題（申請內容、簽核關卡設定、最近動態） | token `h2`：20px／700，下方 2px `ink` 實線 |
| 內文 | token `body`：15px／400／行高 1.6；欄位標籤 token `label`：12px／700 |
| 主要按鈕 | 背景 `ink` #111111、白字、圓角 `radius-sm` 4px、高度 `control-height-lg` 44px |
| 次要按鈕 | 白底、1px `ink` 框 |
| 危險按鈕（駁回、撤銷） | 背景 `warning` #C23A28、白字 |
| 輸入框 | 1px `line` #E4E4E0 框、圓角 4px、高度 44px |
| 表頭列 | 背景 `paper-soft` #F6F6F4、文字 `ink-2` label 字級 |
| 表格列分隔 | 1px `line` |
| 狀態標籤 待簽核／草稿 | 背景 `yellow-200` #F3E3A3、文字 `yellow-800` #5A4813 |
| 狀態標籤 簽核中 | 背景 `teal-200` #B1D9DC、文字 `teal-800` #1D4345 |
| 狀態標籤 已退回／已駁回 | 背景 `warning-soft` #F8E1DD、文字 `warning-strong` #9A2C1E |
| 狀態標籤 已核准 | 白底、1px `ink` 框、lucide `Check` |
| 狀態標籤 已撤銷 | 背景 `paper-soft`、1px `line` 框、文字 `ink-2` |
| 關卡圓形序號 | 直徑 32px、背景 `yellow-200`、序號 `h3` 字級 |
| 歷程節點 | 完成：實心 `ink` 圓＋白色 `Check`；目前：`ink` 框＋`yellow-400` 內點；未開始：`line` 框空心 |
| 上傳區 | 2px 虛線 `ink` 框、背景 `paper-soft`、中間 56px `yellow-100` 圓形＋lucide `Upload` |
| 退回意見橫幅 | 背景 `warning-soft`、文字 `warning-strong`、lucide `TriangleAlert` |
| 對話框 | 白底、圓角 `radius-md` 8px、寬 560px、標題下 2px `ink` 線、遮罩 `ink` 40%（`overlay-opacity`） |
| 頁籤（申請內容／簽核歷程、待簽核／已簽核） | 選中：`ink` 粗體＋2px `yellow-400` 底線；未選：`ink-2` |
| 頂部列頁籤 | 子頁籤選中：白底、2px `yellow-400` 頂線；母頁籤：`paper-soft` 底、`ink-2` 文字 |
| 側欄選中底色 | 與項目圓點同色：`teal-200`、`teal-300`、`yellow-200`、`yellow-300`（元件庫「側欄項目」） |
| 圖示 | lucide：`Plus`、`ChevronDown`、`ChevronRight`、`ChevronLeft`、`X`、`FileText`、`Upload`、`Check`、`Info`、`TriangleAlert` |

## Goals / Non-Goals

**Goals:**

- 照設計稿完成 18 張畫面對應的頁面與對話框，可用 mock 身分跑完「建立 → 逐關核准／退回／駁回 → 修改重送／撤銷」。
- 簽核規則集中在純函式，有單元測試覆蓋規格中的轉換表與預設關卡範例。
- 資料讀寫集中在一個 store 模組，日後替換成 API 時頁面不用改。
- 共用版面的修改（頂部列、側欄高亮與選中底色、紅點）對其他模組只產生規格中寫明的變化。

**Non-Goals:**

- 後端 API、資料庫、登入驗證、真正的權限檢查。
- 真實寄送 Email 或推播；退回對話框的「以 Email 及系統通知」勾選框只記錄在歷程裡，不寄送。也不寫入既有 `NotificationBell` 的通知清單。
- 附件實際上傳與跨工作階段保存檔案內容。
- 表單類型專屬欄位（例如採購金額、請假天數），設計稿只有共同欄位。
- 修改 sidebar 分支的 `mockUsers` 或角色定義。

## Decisions

### 功能目錄放在 src/features/approvals

所有文件簽核程式放在 `src/features/approvals/`，分為 `domain/`（型別與純規則函式）、`store/`（localStorage 儲存與 React hook）、`components/`、`pages/`、`mocks/`（示範資料）。替代方案是沿用 sidebar 的 `src/pages`、`src/components` 平鋪，但其他模組也會陸續加入，按功能分目錄能減少分支間的檔案衝突。

### 簽核規則寫成純函式並用 Vitest 測試

`domain/workflow.ts` 匯出 `applyAction(request, action, actor, now)`，回傳 `{ ok: true, request }` 或 `{ ok: false, error }`，不直接讀寫 storage。`domain/defaultChain.ts` 匯出 `buildDefaultStages(applicant, formType, users)`。`domain/numbering.ts` 匯出 `nextRequestNumber(existing, date)`。新增 devDependency `vitest` 與 `npm run test` 指令。替代方案是只靠手動測試，但轉換表與跳關規則組合多，手動容易漏。

### localStorage store 以 useSyncExternalStore 對外提供資料

`store/approvalStore.ts` 持有記憶體中的請求陣列，啟動時從 `eip.approvals.v1` 讀取（失敗則載入示範資料並寫回），每次 `dispatch` 後寫回並通知訂閱者。頁面透過 `useApprovals()`、`useApprovalRequest(id)`、`useApprovalActions()` 取得資料；側欄紅點透過 `usePendingApprovalCount(userId)`。替代方案是 React Context，但側欄與頁面都要訂閱，同一個外部 store 搭配 `useSyncExternalStore` 不需要再包一層 Provider，也不需動 `main.tsx`。

### 示範資料以 mock 使用者重建設計稿情境

`mocks/demoRequests.ts` 依設計稿的主旨與狀態建立 16 筆示範請求（設計稿中的「我的申請 全部 16」），申請人與簽核人改用 `mockUsers` 的真實 id。設計稿裡的陳大文、林經理、chen.lawyer 等不存在於 mock 使用者，不照搬。示範資料讓王小明（id 9，業務部員工）擁有每一種狀態的申請，讓陳志豪（id 8，業務部主管）與劉建宏（id 5，財務部主管）各有待簽核項目。

### 路由在 router.tsx 對 /approvals 特別處理

保留 `navItems` 產生路由的做法，在產生 `featureRoutes` 時，把 `/approvals` 換成一個包 `RequireRole` 的巢狀路由物件，children 為各子頁面。替代方案是在 `NavItem` 加 `children` 欄位，但會改動 sidebar 的型別契約，目前只有一個模組需要。

### 頂部列子頁籤由路由宣告標題

子頁面標題改由 `src/lib/pageTitle.ts` 新增的 `getTabs(pathname)` 回傳 `{ parent?: NavItem, title: string, accent: 'yellow' | 'teal' }`。子頁面標題對照放在 `src/features/approvals/routes.ts` 匯出的 `approvalSubpageTitles`，由 `pageTitle.ts` 以「最長前綴」比對。`getPageTitle` 保留原有行為，`TopBar` 改用 `getTabs`。替代方案是用 react-router `handle` 搭配 `useMatches`，但這需要改成 data router 的 handle 慣例，對 sidebar 現有程式改動較大。

### 頁籤色條依 NavItem.group 決定

`getTabs` 依 `NavItem.group` 決定 accent：`個人作業` 為 yellow-400，其他為 teal-400。不在 `NavItem` 新增欄位。

### 側欄高亮改用最長前綴比對

`src/lib/navigation.ts` 新增 `getActiveNavPath(items, pathname)`，`SidebarNav` 改用它決定選中項目，取代 `NavLink` 的 `end`。這同時修正 `/announcements/manage` 這類巢狀路徑。

### 側欄選中底色依項目圓點顏色

設計系統元件「側欄項目」的選中底色與該項目圓點同色（teal-200、teal-300、yellow-200、yellow-300），文件簽核原型中「文件簽核」選中為 yellow-200。`SidebarNav` 目前固定 `bg-teal-200`，改為依 `NavItem.dot` 取對應底色，在 `src/components/sidebar/dotClasses.ts` 旁新增 `activeBgClasses`（同樣寫完整 class 字串）。替代方案是全部改成黃色，但與元件庫不符，公司共用項目會失去海鹽色。

### 待簽核紅點改為 hook

新增 `src/lib/usePendingCounts.ts`，回傳 `mockPendingCounts` 加上 `/approvals` 的即時數量（來自 `usePendingApprovalCount(currentUser.id)`）。`SidebarNav` 改用此 hook，`mockPendingCounts` 保留給其他模組。

### 附件只存中繼資料

附件型別為 `{ id, name, mimeType, size }`。本次工作階段選取的檔案以 `URL.createObjectURL` 存在記憶體 Map（key 為附件 id），可下載；重新整理後或示範資料則無檔案，下載停用。替代方案是轉成 base64 存 localStorage，但 localStorage 通常約 5MB（估計值，未實測，依瀏覽器而定），單檔 10MB 上限即可能超過。

### 設計 token 補進既有 @theme

在 `src/index.css` 的 `@theme` 補上 `paper`、`ink-3`、`line-strong`、`warning-soft`、`warning-strong`、`yellow-50/100/400/600/800`、`teal-50/100/600/800`、`--font-mono`（JetBrains Mono），沿用 sidebar 的命名與註解格式。字型以 Google Fonts `<link>` 載入 Noto Sans TC 與 JetBrains Mono（寫在 `index.html`）。

## Implementation Contract

**資料形狀**（`src/features/approvals/domain/types.ts`）：

```ts
type FormType = 'purchase' | 'expense' | 'seal' | 'travel' | 'leave'
// 標籤：採購申請、請款申請、用印申請、出差申請、請假申請
type RequestStatus = 'draft' | 'in_review' | 'returned' | 'approved' | 'rejected' | 'withdrawn'
interface Stage { id: string; name: string; approverId: number }
interface Attachment { id: string; name: string; mimeType: string; size: number }
type HistoryAction = 'submit' | 'approve' | 'return' | 'reject' | 'resubmit' | 'withdraw'
interface HistoryEntry { id: string; action: HistoryAction; actorId: number; at: string; stageIndex?: number; comment?: string; notifyApplicant?: boolean }
interface ApprovalRequest {
  id: string; number: string | null; applicantId: number; formType: FormType
  subject: string; description: string; attachments: Attachment[]
  stages: Stage[]; status: RequestStatus; currentStageIndex: number | null
  submittedAt: string | null; updatedAt: string; history: HistoryEntry[]
}
type WorkflowAction =
  | { type: 'saveDraft'; fields: DraftFields } | { type: 'submit'; fields: DraftFields }
  | { type: 'approve'; comment: string } | { type: 'return'; comment: string; notifyApplicant: boolean }
  | { type: 'reject'; comment: string; notifyApplicant: boolean }
  | { type: 'resubmit'; fields: DraftFields } | { type: 'withdraw' }
```

`currentStageIndex` 從 0 起算，畫面顯示時加 1。時間一律存 ISO 8601 字串。

**行為**：完全依 `approval-workflow`、`approval-screens`、`app-shell-subpage-tabs` 三份規格。

**失敗模式**：`applyAction` 對不允許的轉換、非授權操作者、缺必填欄位、空關卡回傳 `{ ok: false, error }`，`error` 為規格中寫明的中文訊息；頁面在表單欄位下或對話框內顯示，不丟例外。localStorage 寫入失敗（例如容量滿）時，顯示「儲存失敗，請稍後再試」並保留記憶體中的變更。

**驗收**：

- `npm run test` 通過，涵蓋規格中的轉換表、預設關卡範例表、編號、歷程與 localStorage 損毀回退。
- `npm run build` 與 `npm run lint` 無錯誤。
- 手動以 `npm run dev` 依序：王小明建立採購申請 → 切換陳志豪核准 → 切換劉建宏退回 → 切換王小明修改重送 → 陳志豪、劉建宏依序核准 → 我的申請顯示已核准；並確認其他模組（例如 `/calendar`、`/announcements/manage`）的頂部列與側欄高亮、選中底色符合規格。

**範圍內**：上列 `/approvals` 路由與頁面、簽核規則、store、示範資料、TopBar／pageTitle／SidebarNav（含選中底色）／navigation 的擴充、`@theme` token、字型載入、Vitest。

**範圍外**：見 Non-Goals。

## Risks / Trade-offs

- [sidebar 分支仍在變動，共用檔案（TopBar、SidebarNav、dotClasses、router、index.css）可能衝突] → 共用檔案的修改集中在少數任務並保持小幅；開工前與每次合併 PR 前先 `git merge origin/feature/sidebar`。
- [側欄選中底色改動會影響所有模組的外觀] → 規則直接取自設計系統元件庫，並在 4.2 手動檢查各分組項目。
- [`useSyncExternalStore` 外部 store 為模組層級單例，測試間會互相影響] → store 提供 `resetForTests()`，規則測試只測純函式。
- [示範資料的日期是固定的 2026/10～11，與實際日期無關] → 編號只依送出當天產生，不受示範資料日期影響。
- [只存附件中繼資料，重新整理後無法下載] → 下載按鈕停用並顯示提示，避免誤以為檔案遺失。
- [多個分頁同時開啟時 localStorage 不會即時同步] → 監聽 `storage` 事件重新載入；不處理同時編輯的衝突。
