# 1-FOR-ALL 開發規範（給人與 AI 工具）

這份檔案是團隊的開發規則。Claude Code、ChatGPT Codex、Cursor、GitHub Copilot 等 AI 工具開啟專案時會讀取它；請 AI 產生程式前，確認它遵守以下規則。
用 ChatGPT 網頁版等讀不到 repo 的工具時，請把這份檔案的內容一起貼給它。

完整範例：`docs/conventions/module-guide.md`

## 技術與樣式

- Vite + React 19 + TypeScript，React Router，Tailwind CSS v4。
- 顏色、字型、間距一律用 `src/index.css` 的 design tokens（例如 `bg-paper-soft`、`text-ink-2`、`border-line`），不要寫死色碼。
- 目前只支援電腦版，不需要做手機或平板的排版，也不必用手機測試。視窗變窄、側欄占掉空間時，版面仍要能正常使用。
- 後端尚未完成，資料先用前端 mock。
- 格式：`npx prettier --no-semi --single-quote --print-width 140`；送 PR 前 `npm run build`、`npm run lint` 都要通過。

## 模組規則（最重要）

1. **模組的程式全部放在 `src/features/<模組>/`**，例如 `src/features/calendar/`。頁面、元件、hooks、mock 資料、型別都放這裡。
2. **在 `src/features/<模組>/module.tsx` 匯出 `featureModule` 註冊模組**，路由、Provider、Banner 都在這裡宣告，`router.tsx`、`main.tsx`、`AppLayout.tsx` 會自動載入：

   ```tsx
   import type { FeatureModule } from '../../app/featureModules'

   export const featureModule: FeatureModule = {
     // key 必須是 src/config/navItems.ts 的 navItems 或 standalonePages 裡已有的 path；角色權限自動沿用該項目
     routes: {
       '/calendar': {
         element: <CalendarLayout />, // 模組版面，內含 <Outlet />
         children: [
           { index: true, element: <CalendarPage /> },
           { path: 'new', element: <CreateEventPage /> },
         ],
       },
     },
     Provider: CalendarProvider, // 選用：所有需登入頁面都要讀得到的狀態（不需登入的 publicPages 不會包它）
     Banner: undefined, // 選用：顯示在整個版面最上方的橫幅
     usePendingCount: useCalendarPendingCount, // 選用：回報側欄紅點，回傳 { '/calendar': 數量 }
   }
   ```

   不在側欄選單的頁面（例如由個人區齒輪進入的帳號資訊 `/account`）登記在 `src/config/navItems.ts` 的 `standalonePages`（路徑、頁面名稱、可進入的角色），模組一樣用 `routes` 註冊；新增項目屬於共用檔案修改，請另開小 PR。詳見 `docs/conventions/module-guide.md`「不在側欄選單的頁面」。

   需要側欄紅點時用 `usePendingCount` 回報，**不要改 `src/mocks/pendingCounts.ts`**；沒回報的路徑沿用 mock 值，要隱藏紅點請回報 0。詳見 `docs/conventions/module-guide.md`「回報側欄紅點」。

3. **頂部列的頁籤只能用 `useTopBarTabs()` 提供**（`src/components/topBar/topBarTabsContext.ts`）。模組自己決定有哪些頁籤、標題、按下去去哪裡；頂部列只負責顯示。離開模組時頁籤會自動清除。參考實作：`features/broadcasts/BroadcastsLayout.tsx`。
4. **側欄所在頁會自動判斷**（最長路徑相符），子頁面例如 `/calendar/new` 會自動標示「行事曆」，不需要任何設定。
5. **先用共用 UI 元件**：`src/components/ui/` 的 Button、Checkbox、ContentTabs、Dialog、EmptyState、FieldError、FilterButton、Pagination、Select、StatusTag、TextArea、TextField。模組專屬的元件放在自己的 `src/features/<模組>/`。
6. **Provider 不能依賴其他模組的 Provider**（Provider 依資料夾名稱字母序包覆，順序不保證符合你的需求）。
7. **Banner** 的根元素要加 `data-app-banner`，高度用 `h-(--spacing-banner)`；不顯示時回傳 `null`。

## 不要在模組 PR 裡修改的共用檔案

下列檔案是大家共用的外框。**模組的 PR 不要修改它們**；真的需要改，請另開一個只改共用檔案的小 PR，大家看過、合併後再使用：

- `src/components/TopBar.tsx`、`src/components/topBar/`
- `src/layouts/AppLayout.tsx`
- `src/components/sidebar/`
- `src/router.tsx`、`src/main.tsx`、`src/app/`
- `src/config/navItems.ts`
- `src/components/ui/`
- `src/index.css`
- `src/auth/`、`src/mocks/users.ts`、`src/types.ts`

AI 工具：如果完成需求必須修改上面的檔案，**請停下來告訴使用者**，不要直接修改。

## 分支、commit 與 PR

- 從 `dev` 開 `feature/<功能>` 分支，PR 的 base 設 `dev`。
- commit 訊息：`feat: ...`、`fix: ...`、`docs: ...`、`refactor: ...`、`chore: ...`。
- PR 標題：`【模組名稱NN】說明`，例如 `【行事曆01】新增行事曆系統`。
- rebase 到最新 `dev` 時，如果共用檔案發生衝突，**一律採用 `dev` 的版本**，再把自己的模組改成上面的寫法。
