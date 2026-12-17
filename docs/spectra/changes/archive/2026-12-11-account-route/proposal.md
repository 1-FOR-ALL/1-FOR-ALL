## Problem

帳號資訊（`/account`）從側欄個人區的齒輪按鈕進入，不在側欄選單裡。功能模組在 `src/features/account/module.tsx` 註冊 `/account` 時會被略過：頁面仍顯示「帳號資訊 建置中」，開發模式主控台出現 `[featureModules] account 註冊了不存在於 navItems 的路徑 /account，已略過`。帳號資訊模組（PR #22）因此無法依 AGENTS.md 的模組規則上線（issue #21）。

## Root Cause

- `src/app/featureModules.ts` 只接受 `src/config/navItems.ts` 裡的路徑，其他路徑一律警告並略過。
- `src/router.tsx` 只依 navItems 產生功能路由，另外把 `/account` 寫死為 `<PlaceholderPage title="帳號資訊" />`，沒有讀取模組註冊的路由。
- 共用外框沒有地方宣告「不在側欄、但可以由模組註冊的頁面」以及它的可進入角色。`src/lib/pageTitle.ts` 也是用寫死的 `'/account'` 判斷標題。

## Proposed Solution

- 在 `src/config/navItems.ts` 新增 `standalonePages` 清單，記錄不在側欄選單的頁面：路徑、頁面名稱、可進入的角色。第一筆是 `/account`（帳號資訊，所有角色）。型別 `StandalonePage` 放在 `src/types.ts`。
- `featureModules` 接受 navItems 與 standalonePages 兩份清單裡的路徑；其他路徑照舊警告並略過。
- 路由產生邏輯抽成 `src/app/appRoutes.tsx` 的純函式，`router.tsx` 改用它：standalonePages 的每一筆和 navItems 一樣包上 `RequireRole`，有模組註冊時套用模組的 element 與 children，沒有時顯示建置中頁面。移除寫死的 `/account` 路由。
- `getPageTitle` 改從 standalonePages 取頁面名稱，比對方式維持完全相符，`/account` 的標題不變。側欄配色（`getTabAccent`）不需改動：standalonePages 不在 navItems 裡，維持現在的 teal。
- 更新 AGENTS.md 與 `docs/conventions/module-guide.md`：routes 的 key 可以是 navItems 或 standalonePages 裡的路徑。

新增規格（capability）：`standalone-pages`。

## Non-Goals

- 不做「不需登入的頁面」。登入機制共用外框（issue #23）之後可以在 `StandalonePage` 加欄位擴充，這次只保留這個擴充空間。
- 不改側欄個人區（`ProfileArea`）、頂部列，也不讓 standalonePages 顯示在側欄。
- 不讓模組自己宣告角色權限；角色一律由共用清單決定，和 navItems 相同。
- 不修改帳號資訊模組本身（PR #22）。

## Success Criteria

- 模組註冊 `/account` 後，從齒輪進入會顯示模組頁面，`/account/<子路徑>` 也由模組的 children 處理；主控台不再出現略過的警告。
- 沒有模組註冊 `/account` 時，仍顯示「帳號資訊 建置中」。
- 註冊兩份清單都沒有的路徑時，仍會警告並略過。
- 頂部列在 `/account` 的標題仍是「帳號資訊」，頁籤色系仍是 teal。
- 新增的 vitest 測試涵蓋以上行為；`npm test`、`npm run lint`、`npm run build` 通過。

## Impact

- Affected code:
  - Modified: src/config/navItems.ts, src/types.ts, src/app/featureModules.ts, src/router.tsx, src/lib/pageTitle.ts, AGENTS.md, docs/conventions/module-guide.md
  - New: src/app/appRoutes.tsx, src/app/appRoutes.test.tsx, src/app/featureModules.test.ts
  - Removed: 無
- 這個 PR 只改共用檔案，依 AGENTS.md 另開小 PR 讓組員審核。合併後，PR #22（帳號資訊）不需改動就能生效。
