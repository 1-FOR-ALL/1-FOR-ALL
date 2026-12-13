## 1. 測試環境與模組骨架

- [x] 1.1 依「測試環境」決策，在 `package.json` 加入 `"test": "vitest run"` 與 devDependencies `vitest ^5.1.2`、`happy-dom ^21.0.4`（與 PR #19 相同），`npm install` 更新 lock 檔。完成時 `npm test` 能執行一個放在 `src/features/account/` 的冒煙測試並通過，`npm run build` 仍通過。
- [x] 1.2 [after: 1.1] 依「模組註冊與路由」決策建立 `src/features/account/module.tsx`、`AccountLayout`、`AccountTabsOutlet`（先不含頁籤保留，只依網址渲染），子路徑 `''`、`profile`、`profile/edit`、`security`、`security/password` 各對應一個暫時頁面，其他路徑渲染共用 `NotFoundPage`。滿足「Account area entry and routes」：測試以 `MemoryRouter` 掛載模組路由，斷言五個路徑各自顯示對應頁面標題、`/account/unknown` 顯示找不到頁面；本機以不提交的臨時改動讓 `/account` 走模組路由，手動確認齒輪按鈕進入首頁。

## 2. 帳號資料與格式檢查

- [x] 2.1 依「帳號資料儲存」決策建立 `data/accountMock.ts`（16 位使用者的員工編號、職稱、Email、電話、到職日、上次變更時間、登入紀錄，初始密碼 `Passw0rd!`）與 `data/accountStore.ts`、`useAccount(userId)`：mock 為底、localStorage `eip.account.v1` 覆蓋、依使用者 id 分開、格式錯誤時回到 mock、寫入失敗丟出可辨識的錯誤、`storage` 事件同步。單元測試涵蓋：無儲存時回 mock、覆蓋 Email 後只影響該使用者、壞掉的 JSON 不拋錯、`avatar: null` 表示已移除、密碼歷史最多 3 筆。
- [x] 2.2 建立日期工具：下次到期日為上次變更加 3 個日曆月（不存在的日期取當月最後一天），以及 `YYYY / MM / DD`、`YYYY / MM / DD HH:mm`、`YYYY/MM/DD HH:mm` 三種格式。單元測試涵蓋規格「Password status」範例表的四列。
- [x] 2.3 依「輸入格式檢查」決策建立 `validation.ts` 的 `validateEmail`、`normalizePhone`、`passwordRules`、`validatePasswordForm`、`isCurrentPassword`。單元測試逐列涵蓋規格「Email and phone validation」與「Password rules checklist」的範例表，以及「Change password validation」的空欄位、規則不符（提示列文字以 、 串接）、確認不一致三種結果。

## 3. 頂部列頁籤

- [x] 3.1 [after: 1.2] 依「頂部列頁籤與未存輸入保留」決策建立 `tabs/openTabs.ts`、`tabs/topBarTabs.ts`：區段 key `profile`／`security`、依開啟順序排列、記住區段最後路徑、存 sessionStorage `eip.account.openTabs.v1`、關閉目前頁籤導向左邊頁籤或 `/account`、關閉其他頁籤不換頁；「帳號資訊」頁籤沒有關閉按鈕。單元測試涵蓋「Account top bar tabs」與「Closing a section tab」的每個 scenario。
- [x] 3.2 [after: 3.1] 把 `AccountTabsOutlet` 改成首頁與每個已開區段各掛一份頁面、非目前頁籤 `hidden`，並以 `useTopBarTabs()` 提供頁籤；入口卡片在區段已開時導向記住的路徑。滿足「Unsaved input survives tab switching」：happy-dom 測試在編輯頁輸入 Email、切到另一頁籤再切回，輸入仍在；關閉頁籤後重新開啟，輸入消失；重新整理（重新掛載並保留 sessionStorage）後頁籤仍在。

## 4. 帳號資訊首頁

- [x] 4.1 [after: 2.1, 3.2] 實作首頁，滿足「Account home content」：頭像（有儲存的頭像顯示圖片，否則顯示姓名第一個字）、姓名、「部門｜職稱」（無部門顯示 —）、登出按鈕、個人資訊與密碼與隱私兩張卡片，樣式依 design.md 的 Design Source 表。測試斷言王小明與管理員的副標題、點卡片導向正確路徑。
- [x] 4.2 [after: 4.1] 依「登出暫時行為」決策實作登出提示，滿足「Logout placeholder before login exists」：按登出出現「登入功能建置中」對話框，按確定後關閉且仍在 `/account`、目前使用者不變。測試涵蓋此流程。

## 5. 個人資訊與編輯

- [x] 5.1 [after: 2.1, 2.2, 3.2] 實作個人資訊頁，滿足「Profile page shows personal information」：頁首卡片與「基本資料」七個欄位，到職日格式 `2021 / 03 / 01`，有儲存值時顯示儲存值。測試斷言王小明的七個欄位與編輯資料按鈕導向 `/account/profile/edit`。
- [x] 5.2 [after: 5.1, 2.3] 實作編輯資料頁，滿足「Edit page fields」與「Email and phone validation」的畫面部分：唯讀四欄、Email／電話預填並顯示格式提示、按儲存時逐欄錯誤（紅框、訊息取代提示）、提示列「有 N 個欄位格式不符」、編輯該欄後錯誤消失、取消丟棄變更回到個人資訊頁。測試涵蓋兩欄錯誤、單欄修正後錯誤消失、取消不儲存。
- [x] 5.3 [after: 5.2] 實作儲存，滿足「Saving profile changes」：Email trim、電話存成 `09XX-XXX-XXX`、寫入 `eip.account.v1`、依是否換了頭像顯示「頭像已更新」或「資料已更新」對話框、返回個人資訊頁顯示新值；寫入失敗時顯示「無法儲存，瀏覽器儲存空間不足」並保留輸入。測試涵蓋存電話 `0987654321` 後顯示 `0987-654-321`、切換使用者後各自的資料、寫入失敗提示。
- [x] 5.4 [after: 5.2] 依「頭像上傳與裁切」決策實作檔案選擇與 `AvatarCropDialog`，滿足「Avatar file selection」與「Avatar crop dialog」：只收 JPEG／PNG 且不超過 2,097,152 bytes，不符時顯示含檔名與 MB 的錯誤提示列；裁切對話框縮放 1x～3x、拖曳時圖片永遠蓋住圓形、確定輸出 256 × 256 JPEG 並顯示「已選擇 <檔名>（<大小> MB），按「儲存」後生效」與更換頭像／移除按鈕，取消不改變頭像。單元測試涵蓋檔案接受表四列與拖曳位置限制的計算；畫面測試涵蓋格式不符提示與取消；canvas 輸出在瀏覽器手動確認。
- [x] 5.5 [after: 5.4, 5.3] 實作頭像移除與儲存頭像，滿足「Avatar removal」：移除後顯示姓名字與上傳頭像按鈕，儲存後 `avatar` 存為 `null`，首頁與個人資訊頁都回到姓名字；儲存新頭像後兩頁都顯示圖片。測試涵蓋移除已儲存頭像與儲存新頭像兩種流程。

## 6. 密碼與隱私

- [x] 6.1 [after: 2.1, 2.2, 3.2] 實作密碼與隱私頁，滿足「Password status」與「Login records」：上次變更時間、下次到期日、變更密碼按鈕；登入紀錄表最多 7 筆、新到舊、時間與 IP 用 `font-mono`、狀態用共用 `StatusTag`（成功為「已完成」、失敗為「退回錯誤」）。測試斷言預設時間 2026 / 09 / 15 14:32 與到期日 2026 / 12 / 15、9 筆 mock 只顯示 7 筆且順序正確。
- [x] 6.2 [after: 6.1, 2.3] 實作變更密碼頁的欄位與規則面板，滿足「Password rules checklist」：新密碼空白時為中性圓點，輸入後每次按鍵更新 ✓／✕，未符合規則紅字。測試輸入 `abc1234` 斷言三條 ✕、三條 ✓。
- [x] 6.3 [after: 6.2] 實作送出檢查，滿足「Change password validation」：先檢查空欄位、規則、確認一致，通過後才比對舊密碼；各欄訊息與提示列文字依規格；編輯欄位後訊息消失；任何錯誤時不儲存。測試涵蓋規則不符、舊密碼錯誤、確認不一致三個 scenario。
- [x] 6.4 [after: 6.3] 實作成功流程，滿足「Successful password change」：新密碼放到歷史最前面（最多 3 筆）、記錄變更時間、顯示「密碼已變更」對話框與下次須變更日期、按確定清空表單並回到密碼與隱私頁顯示新時間；取消不儲存並回到密碼與隱私頁。測試以固定時間 2026-12-08 14:00 斷言到期日 2027 / 03 / 08，並涵蓋舊密碼重複使用與新密碼成為舊密碼兩個 scenario。

## 7. 收尾與驗收

- [x] 7.1 [after: 4.1, 5.3, 6.4] 滿足「Account data follows the current user」：切換目前使用者時各頁顯示新使用者資料並丟棄上一位的未存輸入。測試在編輯頁輸入後切換使用者，斷言顯示新使用者的 Email 且未存輸入消失。
- [x] 7.2 草擬給共用外框組員的 GitHub issue（依使用者的 issue 格式：問題描述、重現步驟、目前結果、預期結果、環境），說明 `/account` 需要能由模組註冊、`router.tsx` 需移除 PlaceholderPage。完成時草稿交給使用者審閱，使用者同意後才發布。
- [x] 7.3 [after: 7.1] 驗收：`npm test`、`npm run lint`、`npm run build` 與 `npx prettier --no-semi --single-quote --print-width 140 --end-of-line auto --check "src/features/account/**/*.{ts,tsx}"` 全部通過；`git diff origin/dev --stat` 確認沒有修改任何共用檔案；以不提交的臨時路由改動在瀏覽器走過 16 個畫面，和 `.spectra/design-cache/account/` 截圖比對並由使用者確認。
