## Why

系統目前沒有讓管理員集中管理人員帳號的地方：人員名單寫死在 `src/mocks/users.ts`，新增人員、調整角色或部門、停用離職人員都只能改程式。側欄的「系統管理」分組（位於工作台與公司共用之間）與「人員帳號」入口（`/admin`，只有管理員）已由共用 PR #45 處理，這個 change 補上入口背後的後臺模組，第一版只做人員帳號管理。

## What Changes

- 新增功能模組 `src/features/admin/`，在 `module.tsx` 以 `featureModule.routes` 註冊 `/admin`：`/admin` 導向 `/admin/users`，子路由有人員列表 `/admin/users`、新增人員 `/admin/users/new`、編輯人員 `/admin/users/:id`。
- 人員列表：「啟用中｜已停用」內容頁籤、角色與部門下拉篩選、搜尋姓名／Email／職稱、表格每頁 10 筆、查無資料空狀態。
- 新增／編輯人員整頁表單：姓名、Email、角色、部門、職稱、電話，含必填與格式檢查、Email 不可重複、每個部門最多一位啟用中的主管、管理員沒有部門，有未儲存修改時離開要確認。
- 帳號操作：停用（確認對話框，說明只變更後臺的示範狀態、帳號仍可登入）、啟用，完成後顯示 2 秒提示列；重設密碼標示「尚未開放」，只說明狀態、不寄信。
- 多分頁與寫入失敗：新增、編輯、停用、啟用共用一個寫入入口，在同一筆 IndexedDB 交易裡讀取、檢查、寫入；寫入失敗時不顯示成功、保留草稿並說明原因；存檔被清除或同一個 id 換成另一位人員時，舊草稿與確認視窗失效。
- 防呆：不能停用自己，也不能改自己的角色；人資部主管也不能改自己的部門。
- 人資部主管也能使用（共用 PR #50 以 `departmentRoles` 開放 `/admin`）：看得到所有人，但不能變更管理員帳號（列上顯示「僅限管理員操作」、編輯頁顯示「沒有權限編輯這位人員」），角色選項沒有「管理員」。
- 頂部列頁籤以 `useTopBarTabs()` 提供固定的「人員帳號」頁籤。
- 人員資料存在模組自己的 IndexedDB（種子資料由 mock 的 16 位人員複製並補上 Email、職稱、電話、狀態），修改只影響後臺頁面。

## Non-Goals (optional)

（寫在 design.md 的 Goals / Non-Goals。）

## Capabilities

### New Capabilities

- `admin-user-accounts`: 後臺管理的人員帳號管理：人員列表、篩選搜尋、新增與編輯人員、停用／啟用、重設密碼、自我保護與主管唯一規則、資料保存。

### Modified Capabilities

（無）

## Impact

- 新增程式：`src/features/admin/` 底下的 `module.tsx`、版面、頁面、元件、資料與測試。
- 共用檔案：本 change 不修改。人資部主管的進入權限依賴共用 PR #50（`NavItem.departmentRoles`、`canAccessPage`）。依賴共用 PR #45（`src/config/navItems.ts` 新增 `/admin`、`src/types.ts` 的 `NavGroup` 新增 `系統管理`）；#45 合併前，`featureModules` 會略過 `/admin` 並在開發模式警告，模組不會出現在畫面上。
- 讀取但不修改：`src/mocks/users.ts`（種子來源）、`src/auth/currentUserContext`（判斷目前使用者）、`src/components/ui/` 的共用元件、`src/components/topBar/topBarTabsContext.ts`。
- 新的 IndexedDB 資料庫 `eip-admin`（物件倉庫 `users`）與 BroadcastChannel `eip-admin-users`；sessionStorage key `eip.admin.tabs.v1`。
- 不影響其他模組、登入或側欄的人員資料。
