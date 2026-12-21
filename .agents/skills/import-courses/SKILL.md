---
name: import-courses
description: 從學校 eCourse 與教務系統 EWANT 查詢抓取指定學期課程快照，先在本機 DB 預覽、匯入與檢查，確認無誤後再經使用者授權匯入 production。適用於新學期課表進來、匯入校外遠距（EWANT）課程、重新同步某學期課程，或爬蟲因學校網站改版而失敗時的診斷。
---

# 學期課程匯入

遵守專案 [AGENTS.md](../../../AGENTS.md)。流程分為「抓快照（不碰 DB）→ 本機預覽與匯入 → production 預覽 → 授權後 production 匯入」，任一步失敗即停止，不跳步。

課程有兩個來源，各自抓快照、各自匯入，每學期兩者都要處理：

- **eCourse 課程**（一般課程，約一千多門）：下文步驟 1～5。
- **EWANT 校外遠距課程**（約十幾門）：同樣走步驟 2～5，差異見「[EWANT 課程](#ewant-課程)」。

## 原則

- 學期格式為 `115-2`（學年-學期）。使用者給的學期不符此格式時，先確認，不自行猜測。
- 作業檔案放在工作資料夾 `backend/.import-tmp/<學期>_<匯入日期>/`（例如 `115-2_2026-12-21/`），此資料夾已被 git 忽略，任何作業系統都適用；開始前先建立。完成後依步驟 5 把匯入紀錄與 production 寫入報告提交到 `docs/course-imports/<學期>_<匯入日期>/`；其他報告、快照、`.before.json` 等資料庫備份與連線檔一律不提交。
- eCourse 匯入沿用舊爬蟲的商業邏輯：一門課以「系所＋課名＋教師」跨學期延續，新學期開課時更新原本那一列（含學期），評論、收藏、瀏覽與 Dcard 文章數等統計留在同一門課上，不另建新課。比對依序為：
  1. 目標學期已有「學期＋`course_dep_code`＋`cour_no`」相同的課 → `update`／`unchanged`（同學期重新同步）。
  2. 較早學期有「系所＋課名＋教師」相同的舊課 → `carry`（沿用並改為目標學期）。教師比對忽略頓號，因舊資料的合授教師是名字直接相連（例如「邱麗娟張靜宜蔡米虹」），新資料以頓號分隔；沿用後改存頓號格式。
  3. 同名多班（任一邊不只一門）時只配對「開課班級」相同者，舊課優先取最近學期；一對一時不看開課班級，與舊爬蟲相同直接沿用。
  4. 其餘 → `create`。
- 沿用後舊課會從原學期移到目標學期，這是預期行為（目前沒有保存課程歷年開課學期）。未被沿用的其他學期課程與時段在交易中前後比對雜湊；沿用或更新的課除課程資料欄位外（統計、建立時間等）不得變動。任一檢查不符即整批回滾。
- 匯入不刪除資料庫中有、但快照已沒有的課程（例如學校撤課）；預覽數字與快照總數不符時另行查證，不自動刪除。
- 不修改 `backend/.env` 來切換 production。正式 MySQL 位於 Railway 私網、沒有公開入口，production 匯入一律在正式 API 容器內執行，連線檔由容器既有環境變數產生；不讀出、不印出帳密，也不為匯入開啟 DB 公開 TCP Proxy。
- production 的 `--apply` 每次都需要使用者在本次對話中明確授權；先前授權不延伸到新的學期或新的快照。

## 1. 抓取快照

在 `backend/` 執行，輸出檔名需不存在（不覆蓋舊檔）：

```bash
npm run scrape -- --semester 115-2 --output .import-tmp/115-2_<匯入日期>/tainan-courses-115-2-<匯入日期>.json
```

- 程式會自行讀取查詢頁的隱藏欄位與 cookie 並送出查詢，不需從瀏覽器 F12 複製 cURL。
- 成功時輸出總數、無上課時間、無教室與時段筆數；同時產生 `<output>.report.json`。
- 失敗時快照仍會保存供診斷，但**禁止匯入**。依 `.report.json` 的錯誤分類找原因：
  - 「列表與詳情不一致」：通常是課名、教師（例如合授）格式差異，比對 `#Label1`～`#Label4` 與列表欄位。
  - 「欄數改變」「欄名或順序改變」「欄位標籤改變或遺失」：學校網站改版，修正 `scraper/parseCourseList.ts` 或 `scraper/courseSnapshot.ts`。
  - 「無法解析上課時間」：修正 `utils/parseCourseTime.ts`。
- 修正解析程式時，先用已保存的快照重新解析確認（`parseSnapshot(snapshot, semester)` 全數通過），在 `tests/scraper/` 或 `tests/utils/` 補對應測試，再重新抓取新的快照檔。

## 2. 本機預覽與匯入

本機 DB 連線即 `backend/.env`（`--target local` 只允許 loopback 主機，空密碼可用）。`--expect-database` 填 `.env` 的 `DB_NAME`；每次 `--report` 使用新的檔名。

```bash
# 預覽：只產生報告，不寫入
npm run scrape:import -- --snapshot <快照> --semester 115-2 \
  --env-file .env --target local --expect-database '<DB_NAME>' \
  --report .import-tmp/115-2_<匯入日期>/import-115-2-local-preview.json

# 確認預覽數字合理後寫入
npm run scrape:import -- ...同上... --report .import-tmp/115-2_<匯入日期>/import-115-2-local-apply.json --apply
```

- 報告的 `create`／`carry`／`update`／`unchanged` 與 `changes[].fields` 說明每門課會新增、沿用或改了哪些欄位；`carry` 另附 `fromSemester`。
- `--apply` 會先寫 `<report>.before.json`（寫入前的完整課程與時段），寫入後重新比對快照，不一致即回滾。
- 寫入後用同一快照再 `--apply` 一次，應為全部 `unchanged`、`scheduleRepairs: 0`。

## 3. 檢查本機資料

在 Sequel Ace 或 mysql CLI 抽查，並視需要以本機前端實際搜尋：

- 各學期課程數：`SELECT semester, COUNT(*) FROM Courses GROUP BY semester;`，新學期數量與快照總數一致。
- 無上課時間或教室的課程數量合理（學校本身未排課的課會是空值）。
- 抽查合授課、跨天上課、碩博班課程的教師、時間、教室與班級。
- 本機 DB 若只有新學期資料，無法驗證「不影響舊學期」；此項由步驟 4 的 production 預覽與匯入內建的雜湊比對把關。

## 4. production 預覽

前提：本 skill 使用的匯入程式已合併到 `main` 並部署到 Railway `prod` 的 API 服務；先確認最新成功部署的 commit 包含 `scraper/importCourseSnapshot.ts`（EWANT 另需包含 `scraper/ewantSnapshot.ts`）。

1. 經使用者同意後，以本次專用的臨時 SSH 身分透過官方 Railway CLI（未安裝時用 `npx @railway/cli`）連進 `prod` 環境的 API 容器；完成後撤銷 Railway 上的公鑰、刪除本機臨時金鑰並停止 agent。操作方式與既有紀錄見 [搬遷交接紀錄](../../../docs/migration/handoff.md)。
2. 上傳**已在本機驗證過的同一份快照**（建議 gzip 後傳送）到容器 `/tmp`，以 SHA-256 比對與本機一致；不要在容器內重新抓取，以免與本機驗證的內容不同。
3. 在容器內以既有環境變數產生權限 `600` 的連線檔（例如 `/tmp/prod.env`，只含 `DB_HOST`、`DB_PORT`、`DB_USERNAME`、`DB_PASSWORD`、`DB_NAME`），不輸出內容；`--expect-database` 使用正式 schema 名稱 `tainanselect_prod`。
4. 在容器的 backend 目錄預覽：

```bash
npm run scrape:import -- --snapshot /tmp/<快照> --semester 115-2 \
  --env-file /tmp/prod.env --target production \
  --expect-database tainanselect_prod --report /tmp/import-115-2-prod-preview.json
```

- 預覽會短暫取得匯入鎖並鎖定課程表後回滾，不寫入；避開使用尖峰執行。
- 向使用者回報 `create`／`carry`／`update`／`unchanged` 數量、`carry` 的來源學期分布，以及 `carry`／`update` 涉及的欄位分布與幾筆代表性例子（含沿用課原有的評論、收藏數）。首次匯入新學期應以 `carry` 為主（多數來自去年同學期，例如 115-2 主要沿用 114-2），其餘為 `create`；`carry` 偏少、`create` 接近總數，代表跨學期比對失效，先停下來查，不寫入。
- 若因應用帳號權限不足被拒（例如 `ER_TABLEACCESS_DENIED_ERROR`），先停止並回報，不自行改用管理帳號。

## 5. production 匯入

取得使用者明確授權後，在同一容器以同一快照、同一連線檔加上 `--apply` 執行，報告使用新檔名。完成後：

- 確認輸出 `applied: true`、`outsideUnchanged: true`。
- 把報告與 `<report>.before.json` 取回本機工作資料夾（容器 `/tmp` 在重新部署後會消失），核對 SHA-256 一致後，再刪除容器內的快照、報告與 `/tmp/prod.env`。
- 以同一快照重跑預覽，應為全部 `unchanged`。
- 抽查正式站搜尋新學期課程。
- 只把 production 的寫入報告（`--apply` 產生的報告，不含 `.before.json`）放到 `docs/course-imports/<學期>_<匯入日期>/`，並寫一份 `README.md` 作為匯入紀錄後提交。寫入報告逐筆記錄每門課沿用自哪一門舊課與來源學期，備份刪除後是移回原學期的唯一依據。預覽、重跑檢查與本機報告不保存，結果摘要寫進 README：日期、學期、程式版本、快照檔 SHA-256 與報告的 `snapshotSha256`、各類筆數、驗證結果、過程中的異常與處置，以及備份狀態；不記錄連線資訊。格式參考既有紀錄，例如 `docs/course-imports/115-2_2026-12-21/`。
- 快照與 `.before.json` 留在工作資料夾，請使用者人工檢查正式站。使用者確認無誤後刪除，並把紀錄中的備份狀態改為已刪除。刪除後若需還原，只能依報告中 `carry` 項目的 `id` 與 `fromSemester` 把課程移回原學期，無法恢復當時的欄位原值。

## EWANT 課程

EWANT 課來自教務系統的「校外遠距(EWANT)」查詢 API，存成系所「校外遠距(EWANT)」、學院「其他」、教室「遠距」、選修，沒有開課代碼與上課時段；課程網址為 EWANT 網站以課名搜尋的結果。

1. 抓快照（不寫 DB，輸出檔名需不存在）：

   ```bash
   npm run scrape:ewant -- --semester 115-2 --output .import-tmp/115-2_<匯入日期>/ewant-courses-115-2-<匯入日期>.json
   ```

   成功時輸出學校回傳筆數與可匯入筆數。學期不符、學分非整數、課名空白或同課名＋教師重複都會失敗；先查清原因再處理，不自行刪除資料。
2. 預覽與匯入：步驟 2、4、5 的指令加上 `--source ewant`，`--snapshot` 改用 EWANT 快照，報告檔名加上 `ewant`（例如 `import-ewant-115-2-prod-apply.json`）。eCourse 與 EWANT 共用匯入鎖，不可同時執行。
3. 比對沿用舊 EWANT 爬蟲：系所＋課名相同，且教師相同或舊資料為佔位的「EWANT教師」「無教師」，即視為同一門課。目標學期已有 → `update`／`unchanged`；否則沿用目標學期之前最近一學期的那門課 → `carry`；都沒有 → `create`。不沿用目標學期之後的課；一門舊課只沿用給一筆。學校沒有教師資料時不更新教師網址，保留原值。
4. 預覽數字的判讀：EWANT 課多為連續學期開設，`carry` 主要來自上一學期（例如 115-2 沿用 115-1），不像 eCourse 主要來自去年同學期。
5. 課名只要有一字不同就會被當成新課（例如正式站的「數位輔助 YouTube 英語看世界」與學校後來的「數位輔助- -英語看世界」）。預覽時逐筆看 `create` 的課名，與正式站既有 EWANT 課相近者列給使用者決定，不自行合併或改名。
6. 兩個來源各管各的：eCourse 匯入不比對、不改動同學期的 EWANT 課，EWANT 匯入也不動 eCourse 課；另一來源的課列入範圍外雜湊比對，有變動即整批回滾。
7. 匯入紀錄與 eCourse 放在同一個 `docs/course-imports/<學期>_<匯入日期>/`，README 另立 EWANT 一節；同一天已有該學期資料夾時追加，不另開資料夾。

## 回復

匯入為單一交易，失敗會自動整批回滾。已提交後若發現資料錯誤：先修正解析並重新抓快照，再以新快照重新匯入同一學期（只會更新該學期且保留瀏覽、收藏、評論等統計）；需要還原原值時，在備份刪除前以 `.before.json` 對照受影響的列（包含被沿用課的原學期與欄位），經使用者確認後再操作。
