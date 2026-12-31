## Context

getDay 以週日為零，週檢視依設計從週一開始。

## Goals / Non-Goals

統一格線與標題，保留原始星期索引、系列起日及 API 契約。

## Decisions

共用週一起日位移，另產生顯示順序，避免時間軸與表單錯標。沿用 companyNow 判定公司日期。

## Risks / Trade-offs

首尾週可能變動，以日期區間與跨年測試核對。
