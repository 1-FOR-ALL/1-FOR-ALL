## 1. 基礎設定

- [x] 1.1 依「功能目錄放在 src/features/approvals」建立 `domain/`、`store/`、`components/`、`pages/`、`mocks/` 目錄，並依「簽核規則寫成純函式並用 Vitest 測試」新增 devDependency `vitest` 與 `npm run test` 指令；驗證：放一個 smoke 測試，`npm run test` 執行並通過，`npm run build` 仍成功。
- [x] 1.2 依「設計 token 補進既有 @theme」把 design.md 列出的缺少 token（paper、ink-3、warning-soft、warning-strong、yellow-50～800、teal-50～800、font-mono）加進 `src/index.css` 的 `@theme`，並在 `index.html` 載入 Noto Sans TC 與 JetBrains Mono；驗證：`npm run build` 成功，開發模式下 class `bg-warning-soft`、`text-teal-800`、`font-mono` 產生正確色值與字型（DevTools 檢查），側欄外觀不變。

## 2. 簽核規則（純函式＋測試）

- [x] 2.1 在 `src/features/approvals/domain/types.ts` 定義 design.md Implementation Contract 的型別與表單類型標籤，並在 `domain/workflow.ts` 實作 `applyAction`，滿足 Request status model、Only the current stage approver can act、Comment is required for return and reject、Resubmit restarts approval 與 Approval history（每個動作新增一筆歷程，不修改舊紀錄）；驗證：`workflow.test.ts` 逐列覆蓋規格轉換表（含被拒絕的列）、非授權操作者、空白退回原因、重送後 stage 回到第 1 關且保留歷程，`npm run test` 通過。 [after: 1.1]
- [x] 2.2 在 `domain/defaultChain.ts` 實作 `buildDefaultStages`，滿足 Default approval chain（部門主管、金錢類表單加財務主管、跳過自己、重複只留一關、管理員無部門關卡），並在 `applyAction` 加上 Submit requires at least one stage 與 Request fields and validation（必填欄位、附件類型與 10MB 上限）；驗證：`defaultChain.test.ts` 覆蓋規格範例表 6 列，`workflow.test.ts` 覆蓋空關卡送出、缺主旨、12MB 與 .docx 附件，`npm run test` 通過。 [after: 2.1]
- [x] 2.3 在 `domain/numbering.ts` 實作 `nextRequestNumber`，滿足 Request numbering（`SF-YYYYMMDD-NNN`、依日期遞增、草稿無編號、重送保留編號）；驗證：`numbering.test.ts` 覆蓋已有 001、002 時得 003、跨日從 001 開始、重送不變，`npm run test` 通過。 [after: 2.1]

## 3. 資料層與示範資料

- [x] 3.1 依「localStorage store 以 useSyncExternalStore 對外提供資料」實作 `store/approvalStore.ts` 與 hooks（`useApprovals`、`useApprovalRequest`、`useApprovalActions`、`usePendingApprovalCount`），滿足 Local persistence（key `eip.approvals.v1`、解析失敗回退示範資料、寫入失敗顯示「儲存失敗，請稍後再試」、監聽 `storage` 事件）；驗證：`approvalStore.test.ts` 覆蓋無資料載入示範資料、無效 JSON 回退並覆寫、dispatch 後寫回，`npm run test` 通過。 [after: 2.2, 2.3]
- [x] 3.2 依「示範資料以 mock 使用者重建設計稿情境」建立 `mocks/demoRequests.ts`：16 筆請求，申請人與簽核人皆為 `mockUsers` 的 id，王小明（id 9）擁有六種狀態各至少一筆，陳志豪（id 8）與劉建宏（id 5）各有待簽核項目；驗證：`demoRequests.test.ts` 確認每筆的 applicantId、approverId 都存在於 `mockUsers`，狀態與 currentStageIndex 一致，王小明的申請涵蓋六種狀態。 [after: 2.1]
- [x] 3.3 依「附件只存中繼資料」實作附件選取：只保存 `{ id, name, mimeType, size }`，本工作階段選取的檔案以 object URL 存於記憶體 Map；驗證：手動測試選取 PDF 後可下載，重新整理後該附件的下載為停用狀態。 [after: 3.1]

## 4. 共用版面擴充

- [x] 4.1 依「頂部列子頁籤由路由宣告標題」與「頁籤色條依 NavItem.group 決定」在 `src/lib/pageTitle.ts` 新增 `getTabs`，`TopBar` 改為顯示母頁籤＋可關閉的子頁籤，滿足 Parent and child tabs in the top bar 與 Tab accent color by nav group；驗證：`pageTitle.test.ts` 覆蓋規格 tab titles 範例表 9 列與 accent 顏色；手動確認 `/approvals/new` 顯示「文件簽核｜建立申請 ×」、點 × 回到 `/approvals`、`/calendar` 仍為單一 teal 頁籤。 [after: 1.1]
- [x] 4.2 依「側欄高亮改用最長前綴比對」在 `src/lib/navigation.ts` 新增 `getActiveNavPath`，`SidebarNav` 改用它，滿足 Sidebar highlight on sub-paths，並依「側欄選中底色依項目圓點顏色」滿足 Sidebar active background follows item dot color；驗證：`navigation.test.ts` 覆蓋 `/`、`/announcements/manage`、`/approvals/review/r1`、`/nope`；手動確認首頁只在 `/` 選中，文件簽核選中為 yellow-200、公告管理選中為 teal-300。 [after: 1.1]
- [x] 4.3 依「待簽核紅點改為 hook」新增 `src/lib/usePendingCounts.ts`，`SidebarNav` 改用它，滿足 Live pending dot for approvals；驗證：手動切換為陳志豪看到「文件簽核」紅點，核准完他所有待簽核項目後紅點立即消失；切換為無待簽核的使用者時無紅點。 [after: 3.1, 4.2]

## 5. 頁面

- [x] 5.1 依「路由在 router.tsx 對 /approvals 特別處理」把 `/approvals` 換成包 `RequireRole` 的巢狀路由，滿足 Approval routes（7 條路由、找不到申請顯示「找不到此申請」、不可編輯時導向申請詳情）；並實作共用元件，滿足 Status tag rendering 與 Attachment display；驗證：手動開啟每條路由都在共用版面內顯示，`/approvals/requests/does-not-exist` 顯示「找不到此申請」，已核准申請的 edit 路由導回詳情；狀態標籤六種樣式與 design.md 表格一致。 [after: 3.1, 3.3]
- [x] 5.2 實作 Approval home page（兩張數量卡片、最近動態最多 10 列、依身分顯示「申請人／進度」文字）；驗證：手動以王小明與陳志豪分別確認卡片數字與規格「row progress text」範例相符，切換身分後不用重新整理即更新。 [after: 5.1]
- [x] 5.3 實作 Create and edit request form 與 Add stage dialog（選表單類型時套用預設關卡、插入位置與順延說明、移除關卡、存草稿、送出後顯示「申請已送出」對話框、退回件顯示退回意見並可重新送出）；驗證：手動以王小明建立採購申請，預設關卡為陳志豪、劉建宏；在第 1 關後插入一關後順序正確；劉建宏建立採購申請未加關卡時顯示「請至少新增一個簽核關卡」。 [after: 5.1]
- [x] 5.4 實作 Pending list page（待簽核／已簽核頁籤、搜尋、表單類型篩選、每頁 10 筆分頁）與 My requests page（狀態篩選、目前簽核人、草稿點選進入編輯）；驗證：手動確認搜尋與篩選同時作用時分頁重設為第 1 頁、「共 N 筆」正確，王小明選「已退回」只列出退回件。 [after: 5.1]
- [x] 5.5 實作 Review detail page 與 Request detail page（申請內容／簽核歷程頁籤；核准、退回、駁回、撤銷對話框；退回／駁回意見橫幅；非目前簽核人看不到操作按鈕）；驗證：依 design.md 驗收的端對端手動流程完整跑過一次，且 `npm run test`、`npm run build`、`npm run lint` 全部通過。 [after: 5.2, 5.3, 5.4]

## 6. 頂部列多頁籤

- [x] 6.1 依「頂部列改為每個模組各自保留已開頁籤」在 `src/lib/openTabs.ts` 實作頁籤狀態的純函式（`tabKeyOf`、`visitTab`、`closeTab`、`parseOpenTabs`），滿足 Open sub-page tabs per module 的開啟、不重複、每筆申請一個頁籤、詳情與修改共用頁籤、關閉目前／非目前頁籤、replace 取代頁籤，以及 Open tabs survive reload 的解析失敗處理；驗證：`openTabs.test.ts` 逐一覆蓋規格中這些情境（例如依序造訪 `/approvals/pending`、`/approvals`、`/approvals/mine` 得到 待簽核、我的申請 兩個頁籤；關閉目前的 我的申請 回傳前往 `/approvals/pending`；`{not json` 解析為空狀態），`npm run test` 通過。 [after: 4.1]
- [x] 6.2 補做已完成任務 4.1 的頂部列：`src/lib/useOpenTabs.ts` 以 sessionStorage key `eip.openTabs.v1` 保存狀態，`TopBar` 改為顯示目前模組的模組頁籤加所有已開頁籤（申請詳情與簽核詳情的標題為申請編號、草稿、或「找不到此申請」），點擊切換、× 關閉、存草稿時取代「建立申請」頁籤，滿足 Open sub-page tabs per module 與 Open tabs survive reload，色條維持 Tab accent color by nav group；驗證：`pageTitle.test.ts` 與 `pages.render.test.tsx` 依新規格的 tab titles 範例表更新並通過；手動在 `npm run dev` 依序開 待簽核 → 回 文件簽核 → 開 我的申請 → 開一筆申請，頂部列為 文件簽核、待簽核 ×、我的申請 ×、該筆編號 ×；切到行事曆只見行事曆，切回後頁籤仍在；重新整理後仍在；`npm run test`、`npm run lint`、`npm run build` 通過。 [after: 6.1]
- [x] 6.3 依「已開頁籤的頁面留在背景不卸載」把 `/approvals` 改為 `approvals/*` 並新增 `ApprovalTabsOutlet`（每個已開頁籤各一份 `Routes location`、非目前頁籤隱藏、`useIsActiveTab` 阻止背景頁籤導向與回應 Esc），滿足 Tab content is kept while switching tabs；驗證：新增測試以 `renderToString` 確認同時開啟 待簽核 與 我的申請 時兩份頁面都在 HTML 中且只有目前頁籤可見、背景的已核准申請修改頁不會導向；手動在 `npm run dev` 於 待簽核 輸入搜尋文字、於 建立申請 填主旨、在 我的申請 按換頁鍵到第 2 頁後互相切換，三者皆原樣保留，關閉 建立申請 再開為空白表單；`npm run test`、`npm run lint`、`npm run build` 通過。 [after: 6.2]

