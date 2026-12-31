# 通訊管理｜前端規格調整與 API 串接準備

## 1. 修改目的與範圍

依後端規格先完成 M01–M03，保持現有聊天室 Mock／IndexedDB 架構，避免正式串接時重複調整表單。此次不包含 M04–M25 的 API 串接，不修改行事曆、登入、側邊欄、頂部列、共用元件或 Design Tokens。

| 編號 | 規格                   | 實作                                                           |
| ---- | ---------------------- | -------------------------------------------------------------- |
| M01  | 訊息上限 5000 字       | 聊天訊息與私人記事皆顯示字數；超限不送出                       |
| M02  | 群組名稱上限 20 字     | 建立自訂群組時顯示字數；超限不建立                             |
| M03  | 表單錯誤提示與阻止送出 | 欄位提示、停用按鈕、表單及實際寫入前再次檢查，附件視窗同步驗證 |

## 2. 修改檔案與設計

| 檔案（位於 `src/features/messages/`） | 說明                                                               |
| ------------------------------------- | ------------------------------------------------------------------ |
| `messageLimits.ts`                    | 集中定義字數上限、Unicode 字元計算與驗證訊息                       |
| `ConversationPanel.tsx`               | 訊息／記事字數計數、錯誤狀態及送出驗證                             |
| `DirectoryDialog.tsx`                 | 自訂群組名稱的字數、錯誤與建立驗證                                 |
| `MessagesPage.tsx`                    | 建立群組及儲存訊息前再次驗證                                       |
| `AttachmentDialog.tsx`                | 若文字草稿超限則禁止附件連同文字送出，仍可取消或移除附件           |
| `messagesPersistence.dom.test.tsx`    | 4 個 DOM 回歸測試，涵蓋去除頭尾空白後的邊界、Enter、附件及群組建立 |
| `messageLimits.test.ts`               | 3 個單元測試，涵蓋空白、Unicode 字元及長度上限                     |

- 允許輸入超過上限以提供明確錯誤提示，不靜默截斷草稿；修正後可重新送出。
- 先以 `trim()` 去除頭尾空白及換行，再以 Unicode code point 計算實際送出的內容（單一補充平面字元如 🙂 計為 1）；內部空白保留且計入字數。不改動輸入中的原始草稿。
- 訊息欄位固定顯示字數（包括 `0 / 5000`），讓使用者事先知道上限並避免輸入時版面突然增加一行。超限計數紅色提示涉及共用 `TextArea`，另開共用元件 PR 後再接入，不包含於本 PR。
- 使用現有 TextArea、TextField、FieldError、Button 等共用元件，未新增套件。
- 空白訊息仍不可單獨送出，純附件仍可送出；現有附件大小及影片限制未變更。

## 3. 手動驗收步驟

1. 進入通訊管理並開啟一般聊天室及我的記事，分別輸入 5000 字及 5001 字。確認前者可送出、後者顯示提示並停用送出。
2. 在超限狀態按 Enter，確認沒有新增訊息；刪除至上限後確認可以正常送出。
3. 使用超限草稿加入附件，確認附件視窗顯示字數錯誤且禁止傳送；取消後草稿應仍保留，修正字數再傳送。
4. 建立群組並選擇成員，輸入 20 字及 21 字名稱。確認前者可建立，後者有錯誤提示且不得建立。
5. 確認使用繁體中文及 emoji 時，字數計數符合上述規則；修正至合法長度時錯誤消失。
6. 在 5000 字訊息或 20 字群組名稱前後加上空白／換行，確認顯示仍為上限且可送出；在內容中間增加空白使字數超限時仍須阻止送出。

## 4. 測試結果（功能 Commit 306689a）

| 測試                                                                             | 結果                                                           |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| TypeScript（`tsc -b`）                                                           | 通過                                                           |
| ESLint（`npm run lint`）                                                         | 通過                                                           |
| Vite 正式打包（`vite build --configLoader native`）                              | 通過；有既有大型 chunk 警告                                    |
| 通訊管理 Vitest（`npm run test -- src/features/messages --configLoader native`） | 2 個測試檔、36 項全數通過                                      |
| Git 差異檢查（`git diff --check`）                                               | 通過                                                           |
| 全專案 Vitest                                                                    | 多個非通訊模組測試載入失敗並停滯，已停止，不能宣稱整體測試通過 |
| 瀏覽器手動視覺驗收                                                               | 尚未執行                                                       |

標準 Vite 預設設定載入出現 Windows EPERM／依賴載入錯誤，因此驗證使用原生設定載入模式，沒有修改 Vite 設定或安裝套件。

### 組員補驗（原版本，非本次修正後測試）

- [zxc56123tw 審查留言](https://github.com/1-FOR-ALL/1-FOR-ALL/pull/127#pullrequestreview-6528146684)：以 `dev`（`5ce1f28`）補驗全專案 Vitest 1,498 項、Lint、Build，皆通過；Chrome 1440／768／390 寬度實測字數邊界、送出限制及草稿保留，未發現整頁水平溢出與 Console 錯誤。
- [andy81810031-glitch 審查留言](https://github.com/1-FOR-ALL/1-FOR-ALL/pull/127#pullrequestreview-6530632236)：TypeScript 及通訊管理 36 項測試通過。

### 審查修正後重新驗證（R01）

| 測試                                                                             | 結果                                                             |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 通訊管理 Vitest（`npm run test -- src/features/messages --configLoader native`） | 3 個測試檔、39 項通過                                            |
| TypeScript 與 Vite（`npm run build -- --configLoader native`）                   | 通過；仍有大型 chunk 警告                                        |
| ESLint（`npm run lint`）                                                         | 通過                                                             |
| 全專案 Vitest（`npm run test -- --configLoader native --maxWorkers 4`）          | 本機多個模組測試未能載入（0 test），已停止；此次全專案未驗證通過 |
| 瀏覽器手動視覺驗收                                                               | 此次修正後尚未重新驗收                                           |

### 執行環境補驗（同一功能版本 `2e754a0`）

- 追查全專案載入異常，確認 Vite 模組快取位於 Codex 暫存目錄時發生 `ENOENT`。單次調整暫存路徑後，重新執行原先載入失敗的共用模組、登入權限、帳號及通訊管理 4 個測試檔，61 項均通過。
- 全專案測試仍未完整執行完畢；未修改程式碼、專案設定或套件。

## 5. 後續事項

- 正式 API 串接分三個 PR 進行。設定了 `VITE_API_BASE_URL` 時通訊管理讀寫後端，沒有設定時維持瀏覽器裡的示範資料（IndexedDB `eip-messages`）。
  - **第一個 PR（核心，已完成）**：聊天室清單（`GET /api/conversations`）、訊息分頁讀取（`GET /api/conversations/:id/messages`，一頁 50 則，可往前載入）、傳文字訊息（`POST /api/conversations/:id/messages`）、加入好友（`POST /api/conversations/direct`）、已讀（`PUT /api/conversations/:id/read`）、靜音（`PUT /api/conversations/:id/mute`）、通訊錄（`GET /api/directory`，所有登入者都能讀；`GET /api/employees` 只有 admin 與人資主管能讀，不能用）。畫面以定時重新讀取更新：停在通訊管理時每 5 秒、其他頁面每 30 秒，分頁在背景時暫停。
  - **第二個 PR（已完成）**：對應清單的 M06、M08–M13、M15（附件）、M16、M17、M21。
    - 傳訊息立刻顯示：按下傳送後訊息馬上出現並標示「傳送中」，可以連續傳送，同一個聊天室依序一次送一則；失敗的標示「未送出」與原因，可以重新傳送或刪除。
    - 附件：傳送（`multipart/form-data`，欄位 `content`、`file`；影片 20 MB、1 分鐘以內，其他 10 MB 以內）、預覽與下載（`GET …/messages/:messageId/attachment?inline=`，每次開啟都重新取得 5 分鐘效期的網址，不保存）。
    - 釘選（`PUT`／`DELETE …/messages/:messageId/pin`、`GET …/messages/pinned`）、搜尋（`GET …/messages?q=`，搜尋整個聊天室，關鍵字上限 100 字）、跳到還沒讀進畫面的訊息（每次往前讀 100 則，最多 20 次）。
    - 群組：建立（`POST /api/conversations`）、邀請與移除成員（`POST`／`DELETE …/members`）、交接管理權限（`PUT …/manager`）、離開（`POST …/leave`）、頭貼（`PUT …/avatar`，只收 JPEG、PNG，10 MB 以內）。
    - 成員名單改用聊天室資料的 `members`，帳號已停用的成員列出並標示「已停用」；開啟聊天室資訊、邀請成員、交接管理權限的視窗時用 `GET /api/conversations/:id`（M06）重新讀取這個聊天室。
    - 先前用來隱藏未串接功能的 `features` 旗標已移除，後端模式與示範模式顯示相同的入口。
    - 已知限制：
      - 還沒送出的訊息（傳送中、未送出、無法確認是否送出）只留在這次開啟的頁面，重新整理後不保留。
      - 連不上或逾時時無法知道後端有沒有收到，訊息標示「無法確認是否送出」並提醒「可能已送出，重新傳送可能重複」，之後用內容對照後端的訊息（自己傳的、文字與附件檔名相同、比送出時新）；不自動重送。同一個人從**另一個裝置或分頁**傳了相同文字時，可能對到那一則，使一則其實沒送出的訊息從畫面消失。後端的傳訊息 API 已支援 `Idempotency-Key`（[F2E05_projectData#20](https://github.com/1-FOR-ALL/F2E05_projectData/issues/20)，已部署）；前端要先讓共用的 API 用戶端（`src/lib/api/client.ts`）能帶自訂標頭，所以留到下一個 PR 改成帶識別碼重送，屆時這個限制與重送重複的風險一併解決。
      - 別人的操作（被移出群組、別人釘選或換頭貼）要等下一次定時重新讀取才看得到，最多晚 5 秒。
      - 沒有上傳進度與取消上傳；聊天室裡的附件以檔名顯示，點開才預覽。
  - **第三個 PR（尚未開始）**：改用後端的即時通知（SSE，`GET /api/conversations/events`，M18）取代定時重新讀取，並處理斷線重連（M25）；需要先另開共用檔案的 PR，讓帶登入憑證的請求可以讀取串流。
- **R05 已查證，後端不需修改：** `F2E05_projectData`（`main`，`5182d3c`）的 [`src/lib/fields.ts`](https://github.com/1-FOR-ALL/F2E05_projectData/blob/5182d3c15b3fa9260530beb4ef64e366668ce0a9/src/lib/fields.ts) 使用 `requiredText(20)`，先 trim 並採 Unicode code point 計數；[`src/routes/messages.ts`](https://github.com/1-FOR-ALL/F2E05_projectData/blob/5182d3c15b3fa9260530beb4ef64e366668ce0a9/src/routes/messages.ts) 的 `sendSchema` 使用 `z.string().trim().max(5000).default("")`。確認後端 lockfile 及本機測試均為 Zod 4.6.7，以同版本 Schema 實測 5000 個 emoji 可通過、5001 個 emoji 正確拒絕，頭尾空白不影響上限；缺省或空字串 `content` 可通過 Schema，路由仍要求文字與附件至少有一個。字數規則與前端一致，無須另開後端 Issue 或變更驗證方式。正式串接時再補實際 HTTP API（包含純附件及錯誤回應）整合測試。
- 審查修正後的瀏覽器手動驗收及整合測試仍需補驗；前端限制不能代替伺服器驗證。
