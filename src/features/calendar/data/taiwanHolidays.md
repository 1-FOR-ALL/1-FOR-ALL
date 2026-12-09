# 臺灣政府行政機關辦公日曆

資料提供者為行政院人事行政總處，使用[政府資料開放授權條款第 1 版](https://data.gov.tw/license)。年度檔取自[政府資料開放平臺資料集 14718](https://data.gov.tw/dataset/14718)。

- [2026 官方 CSV](https://www.dgpa.gov.tw/uploads/dgpa/files/202506/a52331bd-a189-466b-b0f0-cae3062bbf74.csv) · [2026 補假附表](https://www.dgpa.gov.tw/FileConversion?filename=dgpa%2Ffiles%2F202506%2F105f965b-c3e3-49e8-9e67-dadedccb2052.pdf&name=%E9%99%84%E8%A1%A83.pdf&nfix=)
- [2027 官方 CSV](https://www.dgpa.gov.tw/uploads/dgpa/files/202607/f538b1ff-ba60-4c63-9477-10db8e6612d1.csv) · [2027 補假附表](https://www.dgpa.gov.tw/uploads/dgpa/files/202605/b3f2c62b-8de9-4e29-b8ea-64069be0cc2b.pdf)

JSON 保留有名稱的假日與一般週末規則的例外。補假名稱依附表補全。2026 年 2 月 20 日是除夕前一日的補假，畫面顯示「小年夜補假」。兩年度 CSV 均無補班。

請假模組可從 `src/features/calendar/holidays.ts` 匯入唯讀函式，傳入 `YYYY-MM-DD`。 `isHoliday` 含一般週末，補班優先。 `getHolidays` 包含起訖日期，只列有標記的放假與補班。無效或未覆蓋的日期回傳 `undefined`，已覆蓋且無標記的區間回傳空陣列。

## 執行測試

使用 Node.js 22.18.0 以上版本，從專案根目錄執行：

```sh
node --test src/features/calendar/holidays.test.mjs
```
