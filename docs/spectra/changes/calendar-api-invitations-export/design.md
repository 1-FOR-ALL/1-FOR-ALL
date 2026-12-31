## Context

後端限制查詢起訖相差 366 日，通知依 ID 遞減回傳。

## Goals / Non-Goals

範圍內：登入者行事曆紅點、個別已讀及完整區間預覽。
範圍外：共用鈴鐺、即時推播、後端及匯出伺服器檔案。

## Decisions

依登入者隔離，以 before 翻頁讀取未讀，僅採用 calendar_created、calendar_added、calendar_updated。開啟時逐筆 PUT，失敗保留未讀。匯出採單次授權查詢，沿用原有展開與分類，超限要求縮短。

## Risks / Trade-offs

網路錯誤時保留重試入口，關閉取消查詢。
