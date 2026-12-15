## Context

- #24（`feature/login`）在共用外框之前完成：登入模組只匯出 `loginRoutes`（`src/features/login/routes.tsx`），自己在 localStorage `eip.login.v1` 保存 `session`，強制改密碼的臨時通行放在 sessionStorage `eip.login.ticket.v1`。
- #35（auth-shell）已合併到 `dev`：`useAuth()`（`src/auth/authContext.ts`）提供 `userId`、`signIn`、`signOut`，登入狀態存在 `eip.auth.v1`；`featureModule.publicRoutes` 可註冊 `publicPages` 的 `/login`、`/forgot-password`、`/reset-password`，由 `buildRootRoutes`（`src/app/appRoutes.tsx`）掛在共用版面外、不包模組 Provider；`RequireAuth` 把未登入者導向 `/login` 並在 location state 帶 `from`，`safeRedirectTarget`（`src/auth/signInRedirect.ts`）只接受 `/` 開頭、非 `//` 的路徑。
- auth-shell 的 design.md「Migration Plan」第 2 步指定由 #24 自己以 `publicRoutes` 註冊並呼叫 `useAuth().signIn`；Non-Goals 也把「已登入的人開 `/login`」留給 #24 決定。
- 審查意見見 proposal.md 的 Problem。帳號資訊模組（`src/features/account/data/accountStore.ts`）已有「空間不足／已封鎖」兩種寫入失敗訊息可比照。

## Goals / Non-Goals

**Goals:**

- 示範帳號不會隨真實時間集體過期，測試不依賴當天日期。
- 登入頁以 `publicRoutes` 掛上網站，登入狀態只由 `useAuth()` 保存，登入後回到原本要去的頁面。
- 變更密碼的畫面提示與實際儲存狀態一致：顯示失敗就沒有變更，顯示成功就已存下。
- 封鎖本機儲存與空間不足分別提示。
- 修正審查列出的小問題：`saveError` 不清除、重設成功後重新整理、`getItem` 例外。

**Non-Goals:**

- 帳號資訊的「登出」與「變更密碼後自動登出」改成真的登出（`src/features/account/logout.tsx`），以及兩個模組共用密碼資料：屬於帳號資訊模組，另開小 PR。
- 鎖定中重新整理登入頁時預先顯示鎖定：重新整理後帳號欄是空的，無從得知要查哪個帳號，送出時才顯示是合理行為。
- 清理不存在帳號留下的失敗紀錄：只是示範資料。
- 已登入者開啟 `/forgot-password`、`/reset-password` 時導走：忘記密碼流程與目前登入者無關，維持可進入。
- 跨分頁即時同步登入狀態、修改任何共用檔案（`src/auth/`、`src/app/` 等）。

## Decisions

### 示範帳號變更時間相對於現在

在這個瀏覽器從未變更過密碼的帳號，上次變更時間以「現在往前 1 個月」計算，`user016` 為「現在往前 4 個月」；計算一律使用 `LoginService` 方法收到的 `now`。已變更過的帳號仍使用儲存的絕對時間。測試另外以 `vi.useFakeTimers({ toFake: ['Date'] })`＋`vi.setSystemTime` 固定時間，避免依賴當天。
替代方案：只在測試固定時間——示範網站一樣會在 12/15 起全部過期，不採用。

### 登入狀態交給 useAuth

`LoginService` 移除 `session`、`signedInUserId()`、`signOut()`；`signIn` 的 `ok` 結果與 `completeSignIn` 只回傳使用者 id，由頁面呼叫 `useAuth().signIn(userId)`，再 `navigate(safeRedirectTarget(state), { replace: true })`。強制改密碼頁的「登出」改名為丟棄臨時通行（`discardTicket(ticket)`），不碰 `useAuth()`，因此不會登出同一瀏覽器裡的其他使用者。舊資料裡的 `session` 欄位讀取時忽略。
替代方案：保留模組 session 並同步到 `useAuth()`——兩份狀態會不一致，且仍有登出別人的問題，不採用。

### 以 publicRoutes 註冊登入頁

新增 `src/features/login/module.tsx`，`featureModule = { routes: {}, publicRoutes: loginPublicRoutes }`。`routes.tsx` 改匯出 `loginPublicRoutes`：

- `/login`：element `<Outlet />`，children：index → `SignInPage`、`change-password` → `ForceChangePasswordPage`
- `/forgot-password`：element `<Outlet />`，children：index → `ForgotPasswordPage`、`sent` → `ResetSentPage`、`mail` → `ResetMailPage`
- `/reset-password`：element `ResetPasswordPage`

網址與 `paths.ts` 不變。`mountLogin` 改用 `loginPublicRoutes` 組出測試路由並包 `AuthProvider`；另新增經由 `buildRootRoutes`＋`modulePublicRoutes` 的網站路由測試。

### 已登入者開啟登入頁時導向原頁

`SignInPage` 在 `useAuth().userId` 不為 null 時直接渲染 `<Navigate to={safeRedirectTarget(location.state)} replace />`（`from` 無效時為 `/`）。只限 `/login` 本身；`/login/change-password` 依臨時通行運作，不受影響。

### 臨時通行與密碼同一次寫入

臨時通行搬進 `eip.login.v1` 的 `tickets: Record<ticket, { userId, changed, expiresAt }>`，不再使用 sessionStorage 與 `eip.login.ticket.v1`。`changeExpiredPassword` 在記憶體中同時更新密碼與 `changed: true`，以一次 `setItem` 寫入；寫入失敗時兩者都不變，使用者可用同一組密碼重試。`completeSignIn` 刪除臨時通行後寫入，失敗時回報錯誤且不登入（頁面在寫入成功後才呼叫 `useAuth().signIn`）。臨時通行 30 分鐘到期（`TICKET_VALID_MINUTES = 30`），同一使用者只保留最新一張，讀取時順便清掉過期項目。
替代方案：失敗後允許用同一組密碼接續——畫面仍會先說失敗而密碼已換，只解決一半，不採用。

### 區分封鎖與空間不足

`LoginStorageError` 增加 `reason: 'full' | 'blocked'`，訊息分別為「無法儲存，瀏覽器儲存空間不足」「無法儲存，瀏覽器已封鎖本機儲存」；`setItem` 拋出 `QuotaExceededError`／`NS_ERROR_DOM_QUOTA_REACHED` 為 `full`，其他例外為 `blocked`。沒有可用 localStorage（`storage: null`，或 `getItem` 拋錯）時，服務在記憶體運作：登入驗證、失敗次數、鎖定、臨時通行、重設連結只在目前頁面有效；**變更密碼（`changeExpiredPassword`、`resetPassword`）一律拋出 `blocked` 且不改密碼**。`read()` 的 `getItem` 例外視為沒有可用 storage，不再丟出一般 `Error`。

### 完成畫面從儲存資料恢復

- 重設密碼：`resetInfo` 對「已使用」的 token 回傳 `{ status: 'used', ... }`，`ResetPasswordPage` 對已使用的 token 顯示「密碼已重設」對話框而不是「連結已失效」；不存在或過期的 token 仍顯示「連結已失效」。重新寄送後舊 token 被刪除，因此也是「連結已失效」。
- `NewPasswordForm` 在每次送出前清掉 `saveError`；`ForceChangePasswordPage` 在後續操作成功時清掉自己的 `saveError`，「密碼已更新」對話框只在「進入系統」本身失敗時顯示錯誤。

## Implementation Contract

**行為：**

- 未登入開 `/approvals` → 導向 `/login` → `user009`／`Passw0rd!` 登入 → 位置為 `/approvals`，`useAuth().userId === 9`。直接開 `/login` 登入則到 `/`。
- `user016` 登入 → `/login/change-password`（state 帶 `ticket` 與 `from`）→ 設新密碼 →「密碼已更新」→「進入系統」→ 回到 `from` 或 `/`，`useAuth().userId === 16`。
- 已登入者開 `/login` 立刻被導向 `from` 或 `/`，看不到登入表單。
- 強制改密碼頁按「登出」：臨時通行作廢、回 `/login`，`useAuth().userId` 不變。
- 示範帳號在任何日期都只有 `user016` 需要強制改密碼。

**介面：**

- `LoginService`：`signIn(username, password, now): { status: 'ok'; userId } | { status: 'expired'; userId; ticket } | { status: 'invalid'; remaining } | { status: 'locked'; lockedUntil }`（不再記錄 session）；`ticketUserId(ticket, now)`、`changedTicketDueDate(ticket, now)`、`changeExpiredPassword(ticket, next, now)`、`completeSignIn(ticket, now): number | null`、`discardTicket(ticket)`、`requestReset`、`resetInfo(token, now): { status: 'valid' | 'used'; userId; username; email } | null`、`resetPassword`、`passwordHistory(userId)`、`lockState`。移除 `signedInUserId`、`signOut`。
- `eip.login.v1`：`{ accounts, failures, resets, tickets }`；舊的 `session` 欄位與 `eip.login.ticket.v1` 忽略。
- `LoginStorageError.reason: 'full' | 'blocked'`。
- `src/features/login/module.tsx` 匯出 `featureModule`，只有 `routes: {}` 與 `publicRoutes`。

**失敗模式：** 任何寫入失敗都整筆不生效並在原頁顯示對應訊息；變更密碼在沒有可用 localStorage 時回報「已封鎖」；`from` 無效時回 `/`。

**驗收：** 見 proposal.md Success Criteria；`npm run build`、`npm run lint`、`npm test` 通過，prettier 檢查 `src/features/login/`。

**範圍：** 只修改 `src/features/login/` 與本 change 的規格文件；不修改共用檔案與 `src/features/account/`。

## Risks / Trade-offs

- [臨時通行改存 localStorage，不再限於單一分頁] → 臨時通行是隨機 UUID、只放在 router state，30 分鐘到期且同一使用者只保留一張；只有在同一瀏覽器拿到 UUID 的人才能使用。
- [封鎖儲存時 `user016` 無法完成強制改密碼] → 畫面明確提示「已封鎖」，與「假裝成功」相比是正確行為；示範用其他帳號不受影響。
- [相對日期讓示範帳號永遠不會自然過期] → 這是示範資料的目的；過期行為由 `user016` 與固定時間的測試涵蓋。
- [舊瀏覽器資料留有 `session` 與 `eip.login.ticket.v1`] → 讀取時忽略，不影響行為；不主動刪除以免多一次寫入失敗點。
