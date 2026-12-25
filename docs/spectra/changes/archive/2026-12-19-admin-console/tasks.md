## 1. 資料與規則（純函式，不依賴 React）

- [x] 1.1 完成 Person data seed and persistence：依「人員資料存在後臺模組自己的 IndexedDB」（原為 localStorage，7.1 改為 IndexedDB），在 `src/features/admin/data/` 定義 `AdminUser` 型別、16 人種子資料（id、姓名、角色、部門與 `mockUsers` 相同，職稱／Email／電話複製到本模組，不 import 帳號資訊模組）、`loadUsers`／`saveUsers`（key `eip.admin.users.v1`，格式 `{ version: 1, users }`）與 `nextUserId`。完成時：缺值、非 JSON、version 不是 1、users 不是陣列都回到種子；儲存被封鎖時讀寫不拋錯；16 人時下一個 id 是 17。驗證：`src/features/admin/data/users.test.ts` 逐項覆蓋上述情況，並比對種子與 `mockUsers` 的 id、姓名、角色、部門一致。
- [x] 1.2 完成 Person list filtering and search 的純函式 `filterUsers`（狀態、角色、部門、去頭尾空白且不分大小寫比對姓名／Email／職稱、依 id 由小到大）與 `paginate`（每頁 10 筆、頁碼超出時夾回最後一頁）。驗證：`src/features/admin/data/filter.test.ts` 覆蓋 spec 的搜尋範例表（`xiaoming`、`業務`、前後空白、大寫）、員工＋業務部只剩王小明與林冠宇、16 人分成 2 頁。
- [x] 1.3 依「主管唯一與自我保護規則集中在純函式」實作 `validateUserDraft`、`canDisable`、`canEnable`，涵蓋 Add and edit a person 的欄位規則、One active manager per department（停用中的主管不佔名額）與 Self protection（不能停用自己）。驗證：`src/features/admin/data/rules.test.ts` 覆蓋 spec「field rules」範例表每一列的錯誤訊息、編輯時自己的 Email 不算重複、停用陳志豪後王小明可改為業務部主管、陳志豪在王小明成為主管後無法啟用並回傳「業務部已有主管王小明」、`canDisable` 對目前使用者回傳 false。

## 2. 模組外框

- [x] 2.1 [after: 1.1] 完成 Admin console routes：`src/features/admin/module.tsx` 匯出 `featureModule`，註冊 `/admin`（index 導向 `users`）與 `users`、`users/new`、`users/:id` 子路由；`AdminLayout` 依「資料狀態放在 AdminLayout 的 context，不註冊 Provider」持有人員清單（變動時寫回 localStorage）、列表篩選狀態與 2 秒提示列。同時依「測試直接掛載模組路由，不經過共用 navItems」建立測試工具 `src/features/admin/test/mountAdmin.tsx`（`createMemoryRouter` 掛載 `featureModule.routes['/admin']`，提供目前使用者與頂部列頁籤 context，可注入記憶體 localStorage／sessionStorage，並能讀出目前頂部列頁籤）。驗證：`src/features/admin/layout.dom.test.tsx` 確認開 `/admin` 網址變成 `/admin/users` 並顯示標題「人員帳號」。
- [x] 2.2 依「頂部列用可關閉頁籤開啟新增與編輯，草稿跟著頁籤保存」在 `src/features/admin/tabs/` 實作頁籤狀態純函式 `openTab`（新增最多一個、同一人員不重複、依開啟順序）、`closeTab`、`setTabDraft`（草稿與未儲存旗標）、`tabIdFromPath`、`parseTabsState`（sessionStorage key `eip.admin.tabs.v1`，不合法時回到沒有頁籤）。驗證：`src/features/admin/tabs/openTabs.test.ts` 覆蓋 spec「tab opening rules」範例表的開啟規則、關閉後順序、草稿更新、損毀回退。
- [x] 2.3 [after: 2.1, 2.2] 在 `AdminLayout` 接上 Closable top bar tabs with drafts：用 `useTopBarTabs()` 提供「人員帳號」＋可關閉頁籤，網址改變時開啟或切換頁籤（人員不存在時不開），頁籤狀態寫回 sessionStorage，提供表單讀寫草稿與關閉頁籤（有未儲存修改時先顯示「放棄變更？」對話框；關閉目前頁籤回到列表，關閉其他頁籤留在原頁）的 context。驗證：`src/features/admin/layout.dom.test.tsx` 覆蓋 Open tabs for add and edit、Close a tab with unsaved changes（以 ✕ 觸發，表單內容先用測試替身頁面寫入草稿）、Close an inactive tab without changes，以及直接開 `/admin/users/999` 時沒有頁籤被選中。

## 3. 人員列表

- [x] 3.1 [after: 1.2, 2.1] 完成人員列表頁的 Person list filtering and search 畫面：標題「人員帳號」與「新增人員」按鈕、標題下方一行「示範資料：這裡的修改只在後臺生效」、依「啟用狀態頁籤寫在網址 query，篩選與搜尋保存在版面狀態」實作「啟用中｜已停用」`ContentTabs`（`?status=disabled`）、角色與部門 `Select`、搜尋框（Enter 或「搜尋」套用）、依「人員列表用表格而非卡片」做的表格（姓名／角色／部門／職稱／Email／操作，空值顯示「—」、目前使用者加「（你）」）、「共 N 人」與 `Pagination`、三種空狀態（查無符合「關鍵字」的人員＋清除搜尋、沒有符合篩選條件的人員、目前沒有已停用的人員）。驗證：`src/features/admin/pages/list.dom.test.tsx` 覆蓋 spec 的 First visit uses the seed、Filter by role and department、Search with no result、Empty disabled tab、Filters with no result，以及切換頁籤保留篩選、頁碼回到 1。
- [x] 3.2 [after: 1.3, 3.1] 完成 Disable, enable and reset password：啟用中列的「編輯｜重設密碼｜停用」與已停用列的「編輯｜啟用」＋「已停用」`StatusTag`（type 暫停取消）、停用確認 `Dialog`、啟用時套用 One active manager per department 並以提示列顯示擋下原因、依「重設密碼只顯示完成提示」做的重設密碼確認 `Dialog`；Self protection：自己的列沒有「停用」。驗證：`src/features/admin/pages/actions.dom.test.tsx` 覆蓋 Disable a person、Cancel disabling、Reset password（資料不變）、Enabling blocked by an active manager、Own row，以及重新掛載後停用狀態仍在（Changes survive a reload）。

## 4. 新增與編輯人員

- [x] 4.1 [after: 1.3, 2.3] 完成 Add and edit a person 的表單頁：`/admin/users/new`（新增人員）與 `/admin/users/:id`（編輯人員）共用表單，欄位姓名／Email／角色／部門／職稱／電話，角色為管理員時部門停用並顯示「—」，Self protection：編輯自己時角色停用並顯示「不能變更自己的角色」；儲存時以 `validateUserDraft` 檢查、錯誤用 `FieldError` 顯示在欄位下方；成功後關閉該表單的頂部列頁籤，新增回到啟用中列表並提示「已新增「姓名」」，編輯回到該人員狀態的列表頁籤並提示「已儲存「姓名」的資料」；找不到 id 顯示「找不到這位人員」空狀態。驗證：`src/features/admin/pages/form.dom.test.tsx` 覆蓋 Validation errors（範例表至少姓名空白、Email 重複、缺部門、主管衝突四列）、Add a person（id 17，「新增人員」頁籤已關閉）、Edit keeps the same email、Own role locked、找不到 id。
- [x] 4.2 [after: 4.1] 讓表單草稿跟著頁籤保存：表單一開始讀取頁籤裡的草稿（沒有草稿時用人員目前資料或空白），每次輸入寫回 `setTabDraft` 並標記未儲存；「返回人員列表」只切回列表、不關頁籤；「取消」走 2.3 的關閉頁籤流程（有修改時顯示「放棄變更？」）。驗證：`src/features/admin/pages/form.dom.test.tsx` 新增 Draft kept when switching tabs（含重新掛載模擬重新整理）、Back to list keeps the draft、按「取消」有修改時出現對話框且「放棄」後資料不變、沒修改時直接關閉，以及回到列表後篩選與頁碼仍在。

## 5. 驗收

- [x] 5.1 [after: 3.2, 4.2] 全套檢查：`npm run build`、`npm run lint`、`npm test` 通過，`npx prettier --no-semi --single-quote --print-width 140 --check src/features/admin` 通過，`git diff --name-only origin/dev` 只列出 `src/features/admin/` 與 `docs/spectra/` 底下的檔案（沒有共用檔案）。
- [x] 5.2 [after: 5.1] 共用 PR #45 合併後，rebase 到最新 `dev`（共用檔案衝突採用 `dev` 版本），在瀏覽器手動確認：管理員側欄在「首頁」下方有「系統管理／人員帳號」、點進去到人員列表；切成員工後開 `/admin/users` 顯示「沒有權限」頁；開發模式主控台沒有「略過 /admin」的警告。結果記錄在 PR 說明的驗證段落。

## 6. 人資部主管

- [x] 6.1 [after: 1.3] 依「人資部主管有限制地使用後臺」在 `rules.ts` 新增 `canManageUser` 與 `assignableRoles`，context 提供 `currentUserRole`，`AdminLayout` 的寫入以最新資料檢查權限、不為不能變更的人員開頁籤、自己的角色與部門不變。驗證：`src/features/admin/data/rules.test.ts` 的 HR manager permissions。
- [x] 6.2 [after: 6.1, 3.2, 4.1] 完成 HR manager access 畫面：管理員列顯示「僅限管理員操作」、管理員編輯頁顯示「沒有權限編輯這位人員」、角色選項只有主管與員工、自己的部門停用並顯示「不能變更自己的部門」、停用被擋時顯示提示列。驗證：`src/features/admin/pages/hrManager.dom.test.tsx` 覆蓋 Administrator rows are read-only、Administrator edit page blocked、No administrator role option、HR manager's own role and department locked、Person promoted in another tab，以及管理員仍可編輯另一位管理員。
- [x] 6.3 [after: 6.2] 共用 PR #50 合併後，合併最新 `dev`，用 Other managers have no access 情境與人資部主管在瀏覽器手動確認（側欄入口、進入、限制），結果記錄在 PR 說明。驗證：#50、#46 合併後，以 #53 合併最新 `dev` 的版本用 Edge 實測 11 項全部通過（李美玲：側欄入口、進入列表、Administrator rows are read-only、Administrator edit page blocked、No administrator role option、HR manager's own role and department locked、Person promoted in another tab 與之後的唯讀列；劉建宏與黃怡君：側欄沒有系統管理、開 `/admin/users` 顯示沒有權限；張雅婷仍可使用），結果記錄在 #53 的 PR 說明。

## 7. 多分頁寫入與寫入失敗（andy、ke92199 對 d8f4587 的審查）

- [x] 7.1 依「寫入集中在 `usersStore`，每次更新是一筆 IndexedDB 交易」新增 `src/features/admin/data/usersStore.ts`：`indexedDbBackend`（`transact` 在一筆 `readwrite` 交易裡讀取、檢查、寫入，成功後 BroadcastChannel 通知；資料庫被刪除時關閉連線）、打不開時的記憶體版 `recordBackend`、`decide`、`seedStep`、`addUserStep`／`updateUserStep`／`statusStep`；人員加 `uid`（種子 `seed-<id>`、新增隨機、舊存檔補 `legacy-<id>`）。驗證：`src/features/admin/data/usersStore.test.ts`（兩個分頁同時新增不同 Email 都保留、同一 Email 或同一主管名額只有一筆成功並回傳欄位錯誤；寫入失敗不改資料、沒有存檔時以種子為底、id 重複使用時回傳 `gone`、種子只寫一次）。
- [x] 7.2 [after: 7.1] `AdminLayout` 改由 `usersStore` 寫入，讀到資料前顯示載入中；收到通知或回到分頁時重讀存檔，只顯示比畫面新的結果；打不開 IndexedDB 時顯示說明。表單寫入成功才離開、失敗時保留草稿並在儲存按鈕上方顯示原因；列表的停用與啟用等寫入成功才顯示完成；編輯頁籤記住 `uid`，換了人時有草稿的頁籤顯示找不到並可關閉、停用確認視窗改為只能關閉。驗證：`src/features/admin/pages/sync.dom.test.tsx`（寫入失敗保留草稿與重試、重新整理後草稿仍在、停用失敗不顯示完成、晚到的通知、清除後回到種子、id 重複使用的草稿與確認視窗；以多個掛載共用的記憶體存檔模擬分頁）、`src/features/admin/layout.dom.test.tsx`（封鎖儲存的說明）。
- [x] 7.3 依「重設密碼標示尚未開放」與停用文案修改 `UserActionDialogs.tsx`。驗證：`src/features/admin/pages/actions.dom.test.tsx` 的停用文案、重設密碼沒有「寄送」也沒有提示列。
- [x] 7.4 [after: 7.2] 搭配 #45 在同一瀏覽器的兩個分頁驗證並行送出、清除存檔後的操作與寫入失敗，結果記錄在 PR 回覆。驗證：合併最新 `dev`、#50 後以 Edge 同一個瀏覽器內容的多個分頁實測 19 項（第三個分頁保持一筆 readwrite 交易不結束，讓兩頁的儲存排隊後依序執行；以攔截 `IDBObjectStore.put` 模擬容量已滿；以 `indexedDB.deleteDatabase` 模擬清除網站資料）全部通過，人資部主管情境 24 項也通過。

## 8. 儲存排隊時的表單與通知（ke92199 對 d0a4524 的審查）

- [x] 8.1 依「寫入集中在 `usersStore`，每次更新是一筆 IndexedDB 交易」讓 `UserFormPage` 在等待寫入時停用所有欄位、「取消」與「儲存」，輸入處理也在儲存中略過。驗證：`src/features/admin/pages/sync.dom.test.tsx` 的 Save waits in the queue（以 `holdWrites` 讓寫入排隊：欄位與按鈕停用、排隊時輸入不改草稿、放行後存下按儲存當下的職稱；排隊後寫入失敗時解除停用並保留草稿）。
- [x] 8.2 `indexedDbBackend` 記錄還沒完成的交易，`close()` 時有交易排隊就等最後一筆完成、送出通知後才關閉 BroadcastChannel；`oncomplete` 先回傳結果，通知失敗不影響結果。驗證：`src/features/admin/data/usersStore.test.ts` 以假的 IndexedDB 與關閉後會丟出 InvalidStateError 的假 channel 確認：先 close 再完成交易時結果為成功、資料已寫入、先通知再關閉；沒有交易時立刻關閉；channel 已失效時仍回傳成功。

## 9. 儲存中的狀態跟著頁籤（ke92199 對 1ed6a2a 的審查）

- [x] 9.1 依「寫入集中在 `usersStore`，每次更新是一筆 IndexedDB 交易」新增 `src/features/admin/tabs/tabSaves.ts`：模組層級記錄每個頁籤的儲存中、欄位錯誤與原因，`startTabSave` 防止重複送出，成功時交給 `registerSaveFinisher` 註冊的版面，沒有版面時由 `AdminLayout` 的 `closeStoredTab` 從 sessionStorage 關掉頁籤。`UserFormPage` 改用 `useTabSave` 與 context 的 `submitTab`；`requestCloseTab` 在儲存中只提示不關閉。驗證：`src/features/admin/pages/sync.dom.test.tsx` 的 Save waits in the queue（× 不開放棄對話框且仍會儲存、返回列表再切回時仍鎖定、完成時留在使用者切到的頁面並關閉已存的頁籤、離開後臺後完成不拉回並清掉草稿、回到後臺後由新的版面完成）。
- [x] 9.2 瀏覽器封鎖 IndexedDB 時改用頁面共用的 `pageMemoryCell`。驗證：`src/features/admin/layout.dom.test.tsx`（封鎖時停用林冠宇，離開後臺再回來仍在已停用）。
- [x] 9.3 [after: 9.1, 9.2] 以 Edge 實測 ke92199 回報的四個情境，並以 `1ed6a2a` 對照，結果記錄在 PR 回覆。

## 10. 儲存恢復（ke92199 對 77e1305 的審查，另開 PR）

- [x] 10.1 `indexedDbBackend` 收到連線的 `close`（例如清除網站資料）時與 `versionchange` 一樣丟掉連線，並以 `REOPEN_TRIES`／`REOPEN_DELAY_MS` 重試開啟，成功才通知重讀；開交易遇到 `InvalidStateError` 時重連再試一次。驗證：`src/features/admin/data/usersStore.test.ts`（close 後從新連線讀到種子、沒收到 close 時第一次儲存仍成功、清除中開啟失敗會重試到成功才通知）。
- [x] 10.2 `openBrowserBackend` 由同一個頁面第一次開啟的結果決定，改用記憶體後維持到重新整理。驗證：`src/features/admin/data/usersStore.test.ts`（第一次失敗後再開仍是記憶體且資料還在、同時開啟時都等第一次的結果）。
- [x] 10.3 [after: 10.1, 10.2] Edge 實測：以 CDP `Storage.clearDataForOrigin` 清除 IndexedDB 後列表自動回到種子、在頁面內切到編輯頁第一次儲存就成功；讓 `eip-admin` 第一次開啟失敗，記憶體模式停用王小明，切到首頁再回來仍是已停用並顯示提示。以 `77e1305` 對照，結果記錄在 PR 說明。
- [x] 10.4 [after: 10.1] 背景重連、讀取與儲存共用涵蓋整段重試的連線 Promise（`openWithRetry`），丟掉失效連線只在它仍是目前連線時清除，後臺離開且沒有等著完成的交易時才關閉連線（andy 對 6472409 的審查 1、3）。驗證：`src/features/admin/data/usersStore.test.ts`（重連還在重試時儲存一次就成功且只寫一次、沒收到 close 時儲存也等重試、讀取與儲存同時遇到已關閉的連線只重開一次且離開後臺時關閉新連線）。
- [x] 10.5 [after: 10.2] `openBrowserBackend` 第一次開啟成功的頁面，再次進入時暫時開不了也不改用記憶體，改由第一次讀寫重試（andy 對 6472409 的審查 2）。驗證：`src/features/admin/data/usersStore.test.ts`（第一次成功、再次進入時暫時失敗、之後可開啟，仍由 IndexedDB 讀寫；原有「第一次失敗後持續使用記憶體」測試保留）。
- [x] 10.6 [after: 10.4, 10.5] Edge 實測：清除 IndexedDB 時立刻送出的第一次儲存，以及清除期間離開後臺再返回，結果記錄在 PR 回覆。驗證：CDP `Storage.clearDataForOrigin` 清除 IndexedDB，並讓清除後前 3 次開啟 `eip-admin` 回 `AbortError`；修正後 7/7 通過（連跑 5 次），改回 `6472409` 的 `usersStore.ts` 對照 1/7（儲存顯示「無法開啟瀏覽器的資料庫」、返回後顯示封鎖提示且修改沒有寫進 IndexedDB）。
- [x] 10.7 [after: 10.5] `AdminLayout` 初始化讀取沒有 `latest`（重試用完仍開不了）時顯示讀取失敗與「重試」，不把種子資料當成存檔顯示；按「重試」重走開啟與讀取（andy 對 1793107 的審查）。驗證：`src/features/admin/loadFailure.dom.test.tsx`（以 `openBrowserBackend` 與可控制的假 IndexedDB 掛載：第一次讀到已停用的王小明、返回時開啟一直失敗顯示讀取失敗與可用的「重試」且不顯示「目前沒有已停用的人員」、恢復後按「重試」讀回王小明且存檔沒有被覆寫；空資料庫仍寫入並顯示種子）；假 IndexedDB 抽到 `src/features/admin/test/fakeIndexedDb.ts` 與 `usersStore.test.ts` 共用。
- [x] 10.8 [after: 10.4, 10.7] 背景重連用完仍開不了時通知 `unreadable`，`AdminLayout` 保留名單並顯示「名單可能不是最新的」與「重試」（重讀存檔）；開啟資料庫最多等 `OPEN_TIMEOUT_MS`，逾時不再重試、之後開好的連線直接關閉（ke92199 對 fd33296 的審查 1、2）。驗證：`src/features/admin/data/usersStore.test.ts`（重連用完通知 `unreadable`；一直排隊的開啟逾時回傳沒有 `latest` 的結果、只開一次、晚到的連線被關閉）、`src/features/admin/loadFailure.dom.test.tsx`（名單顯示後連線關閉且重試用完：王小明仍在、顯示提示與「重試」，恢復後按「重試」提示消失；返回時開啟一直排隊：逾時後顯示讀取失敗而不是一直載入，恢復後按「重試」讀回王小明）。
- [x] 10.9 [after: 10.5] `openBrowserBackend` 先看 `pageMemory.firstOpen` 再取得 `indexedDB`：第一次成功過的頁面再次進入時每次開啟才取得 `indexedDB`，暫時拋出 `SecurityError` 照常重試、不改用記憶體（ke92199 對 fd33296 的審查 3）。驗證：`src/features/admin/data/usersStore.test.ts`（第一次成功、再次進入時存取 `indexedDB` 拋 `SecurityError`、恢復後讀到存檔裡已停用的王小明，記憶體沒有被使用）。
- [x] 10.10 [after: 10.8] 儲存結果沒有 `latest` 時也顯示「名單可能不是最新的」與「重試」；記下最近一次讀不到的號碼，較舊的讀取晚到不清掉提示（ke92199 對 d0aaf55 的審查）。驗證：`src/features/admin/loadFailure.dom.test.tsx`（連線已關閉但沒收到 close、按「啟用」且重試用完：顯示提示，恢復後按「重試」提示消失、沒有寫入；回到分頁的重讀卡在舊連線、重連失敗顯示提示後才回傳：提示仍在）；假 IndexedDB 加 `holdReads()`。
- [x] 10.11 [after: 10.8, 10.9] 第一次開啟只是暫時開不了（逾時、`AbortError`）時不決定存放方式，顯示讀取失敗與「重試」；確定開不了才改用記憶體。整段重連最多 `RECONNECT_LIMIT_MS`，每次開啟的等待不超過剩下的時間（ke92199 對 8852bbf 的審查）。驗證：`src/features/admin/data/usersStore.test.ts`（第一次逾時不改用記憶體、之後開得了就用 IndexedDB；第一次 `AbortError` 時同時的呼叫都不改用記憶體；`SecurityError` 仍改用記憶體；每次開啟 2.9 秒才失敗時整段重連在上限內結束）、`src/features/admin/loadFailure.dom.test.tsx`（全新頁面第一次開啟逾時：顯示讀取失敗、沒有封鎖提示，恢復後按「重試」讀到存檔）；假 IndexedDB 加延遲回傳。
- [x] 10.12 [after: 10.11] 第一次開啟只有 `SecurityError`、`InvalidStateError`（舊版 Firefox 無痕）才改用記憶體，其他錯誤（例如 `UnknownError`）顯示讀取失敗與「重試」；每筆讀寫有自己的期限，開交易遇到 `InvalidStateError` 後再試沿用剩下的時間、等別人的重連也不超過期限；期限改用 `performance.now()`（ke92199 對 4651d58 的審查）。驗證：`src/features/admin/data/usersStore.test.ts`（第一次 `UnknownError` 不改用記憶體、下次進入讀到存檔；`InvalidStateError` 仍改用記憶體；新連線在交易前又關閉時整筆在 `RECONNECT_LIMIT_MS` 內回報失敗；重連中系統時間往回調一分鐘仍在上限內結束；改回 4651d58 的 `usersStore.ts` 時其中 3 項失敗）。
- [x] 10.13 [after: 10.12] 每一輪共用重連有自己的期限，較晚加入的讀寫在這一輪結束時還有時間就再等新的一輪；開交易前再用 `performance.now()` 核對這筆的期限，超過就不開交易（ke92199 對 e2afadd 的審查）。驗證：`src/features/admin/data/usersStore.test.ts`（第二筆在第一筆開始後 5.4 秒加入、這一輪逾時結束後仍等到新連線並儲存成功；連線在期限後、逾時回呼前開好時不寫入；改回 e2afadd 的 `usersStore.ts` 時 2 項都失敗）。
- [x] 10.14 [after: 10.13] 較晚加入的讀寫在這一輪結束後只要期限還沒到就馬上開始新的一輪，後臺離開但仍有讀寫在等時照樣繼續；背景重連通知 `unreadable` 後，之後開好連線的那一輪通知 `changed`（ke92199 對 ac12ed7 的審查）。驗證：`src/features/admin/data/usersStore.test.ts`（儲存送出後離開後臺仍寫入、通知其他分頁後才關閉；只剩 200 ms 時仍開始下一輪並儲存成功；背景重連通知 `unreadable` 後由儲存觸發的下一輪開好時通知 `changed`；改回 ac12ed7 的 `usersStore.ts` 時 3 項都失敗）。
- [x] 10.15 [after: 10.14] 重讀通知延到等待中的讀寫都完成、已連上時才送出；開交易時才發現連線已關閉也標記需要重讀（ke92199 對 2293648 的審查）。驗證：`src/features/admin/data/usersStore.test.ts`（通知 `changed` 時等待中的儲存已寫入；開交易才發現連線關閉、儲存到期後共用重連開好時通知 `changed` 且沒有寫入）、`src/features/admin/loadFailure.dom.test.tsx`（背景重連放棄後按「啟用」：畫面顯示存好的名單、提示消失）；改回 2293648 的 `usersStore.ts` 時 3 項都失敗。
