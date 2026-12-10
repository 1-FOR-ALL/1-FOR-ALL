# EIP 行事曆開發規範

## 共用版面

- 側邊欄、收合狀態、角色切換與路由守衛由團隊的 `AppLayout`、`Sidebar`、`navItems` 和 `RequireRole` 管理。行事曆模組位於 `src/features/calendar/`，透過 `module.tsx` 註冊 `/calendar`，並以 `useTopBarTabs()` 提供工作分頁。
- 行事曆以 Penpot「03 | 出現畫面整理」的畫板為依據。共用色票從 `src/index.css` 的 Tailwind tokens 取用。例：側邊欄寬 232 px、頂部列高 64 px、作用中頁籤高 42 px 並使用 `teal-400` 上緣色線。
- 角色與使用者取自團隊的前端假資料。測試既有「需求討論」的編輯和刪除時，在開發模式切換為王小明。其他使用者可查看，但只能管理自己建立的行程。

## 設計檔與提交

- 設計來源為 [1-FOR-ALL-design 的 design/desktop](https://github.com/1-FOR-ALL/1-FOR-ALL-design/tree/design/desktop)，此次核對到 `d57a9c8`。其中 `penpot/<功能>/` 存原始檔、`tokens/` 存 JSON 色票與尺寸、`exports/<功能>/` 存切圖。
- 設計工作使用 `design/<負責範圍或機器>` 分支，從設計庫的 `main` 建立並透過 PR 合回。二進位檔依功能分工並保留固定檔名，tokens 同時間由一個分支修改。設計提交採 `design(<功能>): <說明>`。
- 前端功能先在 `feature/calendar-frontend` 整合與驗證，功能提交依 [專題的 GitHub 命名原則](https://app.notion.com/p/36db2a43e790822b850281eb3f236933) 使用 `feat:`、`fix:` 等類型。
