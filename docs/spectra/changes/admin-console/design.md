## Context

- 角色 `admin`／`manager`／`employee` 定義在 `src/types.ts`，人員名單寫死在 `src/mocks/users.ts`（1 位管理員＋5 個部門各 1 位主管、2 位員工，共 16 人）。登入、側欄、各模組都讀這份固定名單。
- 後端尚未完成，最終人員資料會改由使用者 API 提供。
- 側欄入口由共用 PR #45 處理：`navItems` 在「首頁」之後新增 `{ group: '系統管理', label: '人員帳號', path: '/admin', roles: ['admin'] }`，分組位於工作台與公司共用之間，選單名稱與頁面標題「人員帳號」一致。路由守衛 `RequireRole` 會依這個 roles 擋下非管理員，顯示「沒有權限」頁。共用 PR #50 再加上 `departmentRoles: [{ role: 'manager', department: 'hr' }]`，讓人資部主管也能看到入口、進入 `/admin`（其他部門主管、人資部員工仍被擋）。
- 沒有 Penpot 設計稿；畫面沿用既有模組風格：留言板管理列表（`src/features/message-board/ManageListPage.tsx`）、任務派發表格（`src/features/task-dispatch/TaskList.tsx`）、公告新增頁（`src/features/announcements/CreateAnnouncementPage.tsx`）、共用 `Dialog` 與留言板的 2 秒提示列（`useToast`）。
- 帳號資訊模組有每位人員的職稱、Email、電話 mock（`src/features/account/data/accountMock.ts`），但模組之間不互相依賴。

## Goals / Non-Goals

**Goals:**

- 管理員在 `/admin/users` 看到全部人員，可依啟用狀態、角色、部門篩選並搜尋。
- 管理員可以新增、編輯人員，停用／啟用帳號，觸發重設密碼。
- 人資部主管也能做上述操作，但不能變更管理員帳號、不能把人設成管理員。
- 擋下會讓資料不合理的操作：Email 重複、同部門兩位啟用中的主管、管理員有部門、停用自己、改自己的角色（人資部主管也不能改自己的部門，避免把自己移出後臺權限）。
- 只新增 `src/features/admin/`，不修改任何共用檔案。

**Non-Goals:**

- 後臺的修改不同步到登入、側欄、目前使用者或其他模組（等後端使用者 API）。
- 部門管理（新增／改名部門、指定主管頁面）與操作紀錄：之後的 change 再做。
- 真的寄出重設密碼信、真的產生或改密碼。
- 刪除人員：只提供停用。
- 側欄連結、瀏覽器上一頁等站內導覽的「未儲存修改」攔截：草稿留在頁籤裡不會遺失，只有關閉頁籤（✕ 或表單的「取消」）時才確認。
- 匯入／匯出人員、批次操作、欄位排序。

## Decisions

### 人員資料存在後臺模組自己的 localStorage

模組持有一份 `AdminUser` 清單，存在 localStorage key `eip.admin.users.v1`。第一次載入（或資料損毀）時用種子資料：以 `mockUsers` 的 16 人為基礎（id、姓名、角色、部門相同），補上職稱、Email、電話（數值與帳號資訊 mock 相同，但複製到本模組的種子檔，不 import 帳號資訊模組），狀態全部為啟用中。讀寫比照留言板 `safeStorage`：瀏覽器封鎖儲存時改成只存在記憶體，不讓頁面壞掉。

替代方案：改共用的 `mockUsers` 讓全系統同步。否決原因：要改共用檔案與 `src/auth/`，而且後端使用者 API 上線後要重做。

### 資料狀態放在 AdminLayout 的 context，不註冊 Provider

`AdminLayout`（`/admin` 的版面元素，內含 `<Outlet />`）持有人員清單、列表篩選狀態與提示列，透過模組內的 context 提供給子頁面。只有 `/admin` 底下會用到這些資料，所以不使用 `featureModule.Provider`（Provider 會包住所有需登入頁面）。

### 頂部列用可關閉頁籤開啟新增與編輯，草稿跟著頁籤保存

比照廣播管理（`src/features/broadcasts/BroadcastsLayout.tsx` 與 `tabs.ts`）與其他大部分模組：`AdminLayout` 用 `useTopBarTabs()` 提供固定的「人員帳號」頁籤（不可關閉，指向 `/admin/users`），加上可關閉的「新增人員」頁籤（最多一個）與每位人員一個「編輯：<姓名>」頁籤。開啟的頁籤與各自的表單草稿存在 sessionStorage，離開後臺再回來或重新整理都還在；在頁籤之間切換不會遺失填到一半的內容。頁籤狀態的增減與草稿更新寫成不依賴 React 的純函式（`openTab`、`closeTab`、`setTabDraft`、`parseTabsState`），另有單元測試。

替代方案：只放一個固定頁籤，新增與編輯頁不開頁籤。否決原因：帳號資訊、公告、文件簽核、廣播、檔案、留言板管理、專案都用可關閉頁籤，後臺不同會讓操作習慣不一致。

### 啟用狀態頁籤寫在網址 query，篩選與搜尋保存在版面狀態

「啟用中｜已停用」用 `ContentTabs`，選中值寫在網址 `?status=disabled`（沒有 query 時為啟用中），重新整理與分享網址都能回到同一頁籤。角色、部門、搜尋文字與頁碼放在 `AdminLayout` 狀態：切換頁籤時保留角色、部門、搜尋，頁碼回到 1；從表單回到列表時全部保留。

### 人員列表用表格而非卡片

人員有 6 個要並排比較的欄位，用表格，樣式比照任務派發 `TaskList` 的 `<table>`（表頭 `bg-paper-soft`、`text-ink-2`）。每頁 10 筆，依 id 由小到大排序。

### 主管唯一與自我保護規則集中在純函式

`validateUserDraft`、`canDisable`、`canEnable` 是不依賴 React 的純函式，列表與表單共用，並有單元測試：
- 每個部門最多一位**啟用中**的主管；停用中的主管不佔名額。
- 啟用一位停用中的主管時，若同部門已有啟用中的主管，擋下並提示。
- 目前登入的使用者（`useCurrentUser()`）不能停用自己；編輯自己時角色下拉選單停用，非管理員時部門也停用。

### 人資部主管有限制地使用後臺

進入權限由共用的 `departmentRoles` 決定（#50）；模組內的限制用 `canManageUser(actorRole, user)`（管理員都可以；其他人不能變更管理員）與 `assignableRoles(actorRole)`（非管理員沒有「管理員」選項）兩個純函式，操作者角色取自 `useCurrentUser()`，透過 context 的 `currentUserRole` 提供給頁面。
- 列表：不能變更的列不顯示操作，改顯示「僅限管理員操作」。
- 編輯頁：不能變更的人員顯示「沒有權限編輯這位人員」空狀態，`AdminLayout` 也不為他開頁籤（已開的頁籤在他變成管理員後消失）。
- 寫入：`addUser`／`updateUser`／`setUserStatus` 以儲存裡的最新資料再檢查一次，避免其他分頁剛把人改成管理員時繞過限制。
- 替代方案：讓人資部主管和管理員完全相同。不採用，因為人資部主管可以把自己或別人升成管理員、或停用管理員，等於沒有權限分級。

### 重設密碼只顯示完成提示

確認後顯示「已寄送重設密碼信至 <Email>」提示列，不改任何資料。後端提供 API 後，在同一個確認動作裡呼叫 API。

### 測試直接掛載模組路由，不經過共用 navItems

UI 測試用 `createMemoryRouter` 直接掛載 `featureModule.routes['/admin']`，並提供 `CurrentUserContext` 與 `TopBarTabs` 所需的 context。這樣在 #45 合併前測試就能跑，也不受其他模組影響。#45 合併後再加一次整站手動檢查。

## Implementation Contract

**資料形狀**

```ts
type AdminUserStatus = 'active' | 'disabled'
interface AdminUser {
  id: number
  name: string
  role: Role                    // 'admin' | 'manager' | 'employee'
  department: Department | null // role 為 admin 時一定是 null，其他角色一定不是 null
  jobTitle: string              // 可為空字串
  email: string
  phone: string                 // 可為空字串
  status: AdminUserStatus
}
```

**頂部列頁籤**

```ts
type AdminTabId = 'new' | `edit:${number}`
interface UserDraft { name: string; email: string; role: Role | ''; department: Department | ''; jobTitle: string; phone: string }
interface AdminTabEntry { id: AdminTabId; draft?: UserDraft; dirty: boolean }
interface AdminTabsState { version: 1; tabs: AdminTabEntry[] } // 依開啟順序排列
```

sessionStorage key `eip.admin.tabs.v1`；讀到的值不合法時回到沒有開啟任何頁籤。草稿只含表單欄位，人員的啟用狀態一律以目前資料為準。

localStorage `eip.admin.users.v1` 存 `{ version: 1, users: AdminUser[] }`。讀到的值不是合法 JSON、`version` 不是 1、或 `users` 不是陣列時，改用種子資料。新增人員的 id 為現有最大 id + 1。

**檢查規則（`validateUserDraft` 回傳每個欄位的錯誤訊息，空物件代表通過）**

| 欄位 | 規則 | 錯誤訊息 |
|---|---|---|
| 姓名 | 去掉前後空白後必填，最多 20 字 | 請輸入姓名／姓名最多 20 字 |
| Email | 必填；符合 `名稱@網域.頂級網域`；不分大小寫不可與其他人員重複（含停用中） | 請輸入 Email／Email 格式不正確／這個 Email 已有人使用 |
| 角色 | 必填 | 請選擇角色 |
| 部門 | 角色不是管理員時必填；角色是管理員時固定為空 | 請選擇部門 |
| 部門＋角色 | 角色為主管且狀態啟用中時，同部門不可有其他啟用中的主管 | <部門>已有主管<姓名> |
| 職稱 | 選填，最多 30 字 | 職稱最多 30 字 |
| 電話 | 選填；只能有數字、`-`、`+`、空白 | 電話只能包含數字與 - + |

**畫面行為**

- `/admin` 導向 `/admin/users`。
- 列表標題「人員帳號」，右上「新增人員」。篩選：角色（全部角色／管理員／主管／員工）、部門（全部部門＋5 個部門）、搜尋框（姓名、Email、職稱，不分大小寫，按 Enter 或「搜尋」套用）。
- 表格欄位：姓名、角色、部門（管理員顯示「—」）、職稱（空白顯示「—」）、Email、操作。目前使用者的姓名後加「（你）」。
- 操作：人資部主管看到管理員的列只顯示「僅限管理員操作」。啟用中頁籤為「編輯｜重設密碼｜停用」（自己的列沒有「停用」）；已停用頁籤為「編輯｜啟用」，姓名旁顯示 `StatusTag type="暫停取消"` 的「已停用」。
- 停用：對話框「停用帳號」，內文「停用後，<姓名> 將無法登入系統。」，按鈕「取消／停用」；完成提示「已停用「<姓名>」」。
- 啟用：不需確認；完成提示「已啟用「<姓名>」」；被主管規則擋下時提示「<部門>已有主管<姓名>，請先調整後再啟用」，狀態不變。
- 重設密碼：對話框「重設密碼」，內文「將寄送重設密碼信至 <Email>。」，按鈕「取消／寄送」。
- 頂部列頁籤：
  - 「人員帳號」固定在最前面，在 `/admin/users`（含 `?status=disabled`）時為選中。
  - 進入 `/admin/users/new` 時開啟或切到「新增人員」頁籤；進入 `/admin/users/:id`（人員存在）時開啟或切到「編輯：<姓名>」頁籤，姓名取目前資料。直接輸入網址也一樣。
  - 人員不存在時不開頁籤，頁面顯示空狀態「找不到這位人員」與「返回人員列表」按鈕。
  - 按下已開啟的頁籤回到它的網址，表單顯示保存的草稿。
  - 按 ✕ 或表單的「取消」關閉頁籤：有未儲存修改時先顯示「放棄變更？」對話框（「繼續編輯／放棄」），按「放棄」才關閉並丟掉草稿；關閉的是目前頁籤時回到人員列表（保留篩選、搜尋、頁碼），關閉其他頁籤時留在原頁面。
  - 表單上的「返回人員列表」只切回列表，不關閉頁籤、不丟草稿。
- 新增頁標題「新增人員」，儲存成功後關閉「新增人員」頁籤，回到啟用中列表並提示「已新增「<姓名>」」。編輯頁標題「編輯人員」，儲存成功後關閉該編輯頁籤，回到該人員狀態的列表頁籤並提示「已儲存「<姓名>」的資料」。
- 提示列顯示 2 秒，新的提示取代舊的。

**驗收**

- 純函式單元測試：種子、儲存讀寫與損毀回退、篩選搜尋分頁、每條檢查規則、`canDisable`、`canEnable`、頁籤開啟／關閉／草稿更新與損毀回退。
- UI 測試（happy-dom）：列表篩選與空狀態、停用／啟用／重設密碼流程、新增與編輯成功（成功後頁籤關閉）、檢查錯誤顯示、頁籤開啟與切換保留草稿、關閉頁籤的放棄變更對話框、自己的列與自己的角色被鎖住、人資部主管的限制（管理員列唯讀、管理員編輯頁、角色選項、自己的部門、其他分頁剛升為管理員時寫入被擋）。
- `npm run build`、`npm run lint`、`npm test`、prettier 通過。
- #45 合併並 rebase 後，手動確認：管理員側欄在「首頁」下方看得到「系統管理／人員帳號」、`/admin` 導到人員列表、員工與財務部主管開 `/admin/users` 看到「沒有權限」頁、#50 合併後人資部主管看得到入口並能進入、開發模式主控台沒有略過 `/admin` 的警告。

**範圍**

- 在範圍內：`src/features/admin/` 的所有檔案。
- 不在範圍內：任何共用檔案（`src/config/`、`src/types.ts`、`src/components/ui/`、`src/auth/`、`src/mocks/` 等）、其他模組。

## Risks / Trade-offs

- [後臺改了資料，其他頁面看不到] → 在列表標題下方顯示一行說明「示範資料：這裡的修改只在後臺生效」，並寫在 PR 說明；等使用者 API 上線時一併改為讀寫 API。
- [草稿保存在頁籤期間，資料已被改動（例如另一位人員改用了同一個 Email、或部門已有新主管）] → 儲存時一律用目前資料重新執行 `validateUserDraft`，錯誤顯示在欄位下方，不會寫入不合規則的資料。
- [同一位管理員在兩個瀏覽器分頁操作，各自寫回整份人員清單而互相覆蓋，或繞過主管唯一規則] → 比照留言板：`AdminLayout` 監聽 `storage` 事件即時同步；每次新增、編輯、停用、啟用都先讀儲存裡的最新資料、重新檢查規則再寫回（儲存寫入失敗後改以記憶體資料為底）；編輯表單沒有修改時顯示最新資料，儲存時只套用這個分頁改過的欄位。
- [#45 未合併前，整站看不到模組] → UI 測試直接掛載模組路由；模組 PR 等 #45 合併、rebase 後再送。
- [種子資料與帳號資訊 mock 重複] → 兩者都是過渡用 mock，後端上線後都會移除；複製可避免模組互相依賴。
- [停用自己的保護只在前端] → 與 `RequireRole` 一樣只是體驗保護，真正的檢查由後端負責。

## Migration Plan

1. 等 #45 合併到 `dev`。
2. `feature/admin-console` rebase 到最新 `dev`，共用檔案衝突一律採用 `dev` 的版本。
3. 跑完驗收項目後送模組 PR：`【後臺管理01】新增人員帳號管理`。
4. 回復方式：移除 `src/features/admin/` 即可，`/admin` 回到「建置中」頁；localStorage 的 `eip.admin.users.v1` 不影響其他模組。
