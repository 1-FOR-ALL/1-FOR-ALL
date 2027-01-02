# 測試

專案有兩種測試：

- **Vitest**：`src/` 底下的 `.test.ts`、`.test.tsx`，用 `npm test` 執行（搭配 happy-dom）
- **`node:test`**：`tests/` 底下的 `.test.mts`，以及 `src/` 底下的 `.test.mjs`（行事曆、專案管理），用 `npm run test:node` 執行

`npm test` 不包含用 `node:test` 寫的測試，要另外執行 `npm run test:node`。

## 只跑單一檔案

以 Node 直接執行：

- `tests/` 底下的 `.test.mts`，例如 `node --test tests/attendance.test.mts`
- `src/` 底下的 `.test.mjs`，例如 `node --test src/features/projects/store.test.mjs`

## 瀏覽器測試

檔名有 `-browser` 的是瀏覽器測試：先執行 `npm run dev`，再用環境變數指定 Chrome 或 Edge 的執行檔，沒有指定時會略過。出缺勤測試的共用通知鈴鐺案例，要再設定 `ATTENDANCE_SHARED_NOTIFICATIONS=1`。

macOS、Linux 或 Git Bash：

```sh
ATTENDANCE_BROWSER="/path/to/chrome" node --test tests/attendance-browser.test.mts
TASK_DISPATCH_BROWSER="/path/to/chrome" node --test tests/task-dispatch-browser.test.mts
LAYOUT_BROWSER="/path/to/chrome" node --test tests/layout-browser.test.mts
```

Windows PowerShell：

```powershell
$env:ATTENDANCE_BROWSER = '<瀏覽器路徑>'
node --test tests/attendance-browser.test.mts

$env:TASK_DISPATCH_BROWSER = '<瀏覽器路徑>'
node --test tests/task-dispatch-browser.test.mts

$env:LAYOUT_BROWSER = '<瀏覽器路徑>'
node --test tests/layout-browser.test.mts
```
