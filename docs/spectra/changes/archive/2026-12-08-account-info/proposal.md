## Why

側欄個人區的齒輪按鈕已經連到 `/account`，但目前只顯示「建置中」頁面。使用者需要在系統內查看自己的個人資料、更新 Email／電話與頭像、變更密碼並查看登入紀錄。設計稿「帳號資訊Wireframe_V2」已完成，登入後的帳號資訊頁先做；登入機制（登入頁、忘記密碼、密碼過期）牽涉大量共用檔案，另開分支處理。

## What Changes

- 新增 `src/features/account/` 模組，以 `module.tsx` 的 `featureModule` 註冊 `/account` 路由與子路由。
- 帳號資訊首頁：顯示頭像、姓名、部門與職稱、「登出」按鈕，以及「個人資訊」「密碼與隱私」兩張入口卡片。
- 頂部列頁籤：「帳號資訊」頁籤固定且不可關閉；「個人資訊」「密碼與隱私」各開一個可關閉的頁籤，切換頁籤時保留未儲存的輸入。
- 個人資訊頁：顯示姓名、員工編號、部門、職稱、Email、電話、到職日。
- 編輯資料頁：姓名、員工編號、部門、職稱唯讀；Email 與電話必填並檢查格式；頭像上傳（JPG／PNG、2MB 以內）、裁切（縮放與拖曳）、移除，按「儲存」後生效。
- 密碼與隱私頁：顯示上次變更時間與下次到期日（每 3 個月），以及最近 7 筆登入紀錄。
- 變更密碼頁：舊密碼、新密碼、確認新密碼；6 條密碼規則即時顯示是否符合；舊密碼錯誤、規則不符、兩次輸入不一致各有錯誤訊息。
- 資料來源為模組自己的 mock（員工編號、職稱、Email、電話、到職日、初始密碼、登入紀錄），修改後存在 localStorage `eip.account.v1`，依使用者分開。
- 登入機制尚未完成：「登出」按下後提示「登入功能建置中」；變更密碼成功的對話框不倒數自動登出，按鈕為「確定」，按下回到密碼與隱私頁。

## Non-Goals (optional)

（見 design.md 的 Goals / Non-Goals。）

## Capabilities

### New Capabilities

- `account-navigation`: 帳號資訊的進入方式、首頁內容、頂部列頁籤行為與登出按鈕的暫時行為
- `account-profile`: 個人資訊的顯示、Email／電話編輯與格式檢查、頭像上傳裁切與移除
- `account-security`: 密碼狀態與到期日、登入紀錄、變更密碼的規則檢查與結果

### Modified Capabilities

（無）

## Impact

- 新增程式：`src/features/account/` 底下的模組註冊、版面、頁面、元件、mock 資料、localStorage 存取與測試。
- 共用檔案：本變更不修改共用檔案。`/account` 目前不在 `src/config/navItems.ts`，`src/app/featureModules.ts` 會略過不在 navItems 的路徑，`src/router.tsx` 把 `/account` 固定指向 PlaceholderPage；需另開 issue 請負責共用外框的組員調整，合併前本機以不提交的臨時改動測試。
- 相依套件：測試沿用 PR #19 的 vitest 與 happy-dom 版本，`package.json` 需加入相同的 `test` 指令與 devDependencies。
- 瀏覽器儲存：新增 localStorage `eip.account.v1`（帳號資料）與 sessionStorage `eip.account.openTabs.v1`（已開頁籤）。
