# 專案協作規範

本文件保存長期適用的協作規則；需求細節、操作歷程與平台狀態分別記錄於相關 issue 或文件。

## 共用規範入口

- `AGENTS.md` 是專案共用指引的唯一維護來源；`CLAUDE.md` 僅保留 `@AGENTS.md` 匯入，不另外複製規則。
- Claude Code 的匯入方式依 [官方文件](https://code.claude.com/docs/en/memory#share-one-file-with-other-coding-tools)；匯入必須寫在程式碼區塊與行內程式碼之外。

## 專案與架構

台南選是台南大學學生的選課探索與課表管理平台，採單一儲存庫，前後端各自安裝依賴並執行指令。Node.js 版本依兩側 `package.json` 的 `engines`，目前為 24.x。

- **後端**：Express、TypeScript、MySQL／Sequelize、Passport Google OAuth 與 JWT。沿用 `routes/ → controllers/ → services/ → repositories/ → models/` 分層：路由套用中介層、控制器處理輸入與回應、服務處理業務邏輯與快取、儲存庫處理資料查詢、模型定義資料結構。
- **前端**：React 19、React Router v7、Vite、Mantine UI；Zustand 管理客戶端狀態，TanStack React Query 管理伺服器資料，Axios 處理 API 請求。資料 hooks 沿用 `useGet*`、`useUpsert*`、`useDelete*` 等既有命名，查詢鍵集中於 `frontend/src/hooks/queryKeys.ts`。
- **登入與權限**：Google OAuth 後以 HttpOnly cookie 保存 JWT；`backend/middlewares/authMiddleware.ts` 的 `authenticateJWT` 處理必要驗證，`getCookie` 處理選擇性驗證。前端驗證狀態由 `authStore.ts` 管理，部分狀態持久化於 localStorage；實際授權仍由後端判定。
- **管理員功能**：前端使用 `ProtectedRoute.tsx` 與 `AdminRoute.tsx` 路由守衛；後端由 `adminMiddleware.ts` 驗證權限，`adminRelatedPostService.ts` 處理 Dcard 匯入、Google Sheets 同步及快取失效。
- **課程爬取**：`backend/scraper/scraper.ts` 從學校課程系統抓取指定學期的 HTML 快照（不寫 DB），`scraperEwant.ts` 從教務系統抓取校外遠距（EWANT）課程快照，`importCourseSnapshot.ts` 驗證快照後以單一交易預覽或匯入課程與時段（EWANT 加 `--source ewant`）；併發及重試處理依爬蟲與 `httpClient.ts` 的實作。

### 常用指令

以下指令在對應目錄執行，實際可用指令以該目錄的 `package.json` 為準。

| 目錄 | 指令 | 用途 |
| --- | --- | --- |
| `backend/` | `npm run dev` | 以 nodemon 與 tsx 啟動開發伺服器，自動重載。 |
| `backend/` | `npm start` | 以 Node.js 載入 tsx 啟動應用，不自動重載。 |
| `backend/` | `npm test` | 執行後端自動化測試。 |
| `backend/` | `npm run migrate` | 執行 Sequelize 資料庫遷移。 |
| `backend/` | `npm run scrape` | 抓取指定學期課程快照，不寫入資料庫。 |
| `backend/` | `npm run scrape:ewant` | 抓取指定學期 EWANT 課程快照，不寫入資料庫。 |
| `backend/` | `npm run scrape:import` | 驗證課程快照並預覽或匯入指定資料庫（`--apply` 才寫入）。 |
| `backend/` | `npm run backfill:schedules` | 從課程資料補建課程時段。 |
| `frontend/` | `npm run dev` | 啟動 Vite 開發伺服器。 |
| `frontend/` | `npm run build` | 執行 TypeScript 編譯與正式建置，輸出至 `dist/`。 |
| `frontend/` | `npm run lint` | 執行 ESLint 檢查。 |
| `frontend/` | `npm test` | 執行測試型別檢查與自動化測試。 |
| `frontend/` | `npm run preview` | 預覽已建置的前端。 |

資料庫遷移、爬取與回填會修改資料；執行時確認連線目標及使用者授權範圍，依相關任務文件操作。

### 重要檔案與設定入口

| 檔案 | 用途 |
| --- | --- |
| `backend/server.ts` | 驗證啟動設定、連接資料庫與啟動 HTTP 伺服器。 |
| `backend/app.ts` | 建立 Express 應用、設定中介層與掛載路由。 |
| `backend/config/runtime.ts` | 驗證執行環境、網址、維修與代理設定。 |
| `backend/models/index.ts` | Sequelize 實例與資料庫模型。 |
| `backend/repositories/courseRepository.ts` | 課程查詢、時段與系所等篩選。 |
| `backend/utils/jwt.ts` | JWT 簽發與驗證工具。 |
| `frontend/src/main.tsx` | 前端進入點、路由與 Provider 設定。 |
| `frontend/src/apis/axiosInstance.ts` | API 連線、請求工作階段與 401 回應處理。 |
| `frontend/src/stores/authStore.ts` | 前端驗證狀態與登入、登出處理。 |

環境變數名稱與設定方式參考 `backend/.env.example`、`frontend/.env.example` 及相關設定程式，避免在此維護另一份易過時的完整清單。實際 `.env` 與憑證內容不寫入文件或回覆。

## 語言與表達

- 使用者介面文案、註解、文件與回覆使用繁體中文，避免亂碼；程式識別字、指令、套件名稱與必要的技術關鍵字沿用原文。
- 說明保持精簡，具體交代變更目的、結果、驗證及尚未完成的事項。

## 修改範圍與程式風格

- 修改限於本次需求及必要的相關修正；保留使用者既有的未提交變更。
- 修改既有功能前，先從現行程式與 git 歷史確認原有商業邏輯（例如資料比對與識別方式、跨學期延續、統計欄位保留、儲存與顯示格式），變更後維持一致；只有需求本身就是改變該邏輯時才調整，並在 commit 或 PR 說明行為差異。無法判斷是否屬於需求範圍時，先詢問使用者。
- 不為配合新實作而把既有行為的測試斷言改成相反結果；需求明確要求改變該行為時才修改，並說明依據。
- 沿用周邊程式風格；除非需求或相關錯誤修正需要，不重排匯入、不重新命名既有識別字、不重寫整份檔案。
- 新增變數採用清楚且有語意的名稱，尤其是從 JSX 抽出的顯示邏輯。
- 處理介面或視覺樣式時，優先參考專案既有視覺模式及過往樣式分支，再決定是否引入新方向。

## Issue 與 PR

- 預設在功能分支上提交並開 PR。只有使用者在本次任務明確表示可以直接上 `main` 時，才直接在 `main` commit 並 push；該授權只適用於那次任務，不延伸到之後的工作。push 到 `main` 會觸發 Railway prod 部署，推送前確認測試與檢查已通過。
- 審查 PR 時使用 [review-pr skill](.agents/skills/review-pr/SKILL.md)，依授權範圍逐項發布附證據與驗收條件的行內 thread；處理既有 review 問題時使用 [fix-pr skill](.agents/skills/fix-pr/SKILL.md)，在原 thread 對照修正 commit 與驗證結果。
- 匯入新學期課程或重新同步課程時，使用 [import-courses skill](.agents/skills/import-courses/SKILL.md)，先在本機驗證，production 匯入需使用者授權。
- 撰寫 issue 時依循 [Issue 撰寫指南與模板](docs/templates/issue-writing.md)，依需求選用 Story、Task、Bug 或 Epic；技術任務可直接描述目的與交付物。
- 功能 AC 使用穩定編號與 Given → When → Then 情境，區分驗收結果與實作待辦；純文件或交付物任務可列可檢查的完成條件。
- 撰寫或改寫 PR 標題與描述時使用 [write-pr skill](.agents/skills/write-pr/SKILL.md)，依循 [PR 撰寫指南與模板](docs/templates/pr-writing.md)，以目前分支的實際差異為準，列出具體檔案、關聯 issue 與 AC 驗證證據。
- 改動使用者看得到的畫面時，PR 的「測試方式」必須有「畫面前後對照」小節，尚未補圖先寫「待補」；截圖使用 [capture-ui-screenshots skill](.agents/skills/capture-ui-screenshots/SKILL.md)，截圖不放進 repo。
- PR 保留六個章節，依序為「標題」、「摘要」、「背景／問題」、「變更內容」、「測試方式」、「備註」，使用二級標題並以 `---` 分隔；細部填寫方式以模板為準。
- 使用者說「幫我生 pr」時，產出可直接使用的 PR 標題與描述；實際建立或發布依使用者本次及先前已授權的範圍執行。
- 僅在本次合併即可完成 issue 時使用 `Closes #編號`；部分完成或母議題使用「關聯：#編號」，並說明剩餘工作。

## Commit 訊息

- Commit 訊息使用英文，作為前述繁體中文規則的例外，沿用既有的 Conventional Commits 風格。
- 格式為 `type(scope): description`；scope 視需要省略，例如 `docs: unify agent instructions`、`fix(auth): preserve session state`。
- 類型依變更目的選用 `feat`、`fix`、`docs`、`refactor`、`perf`、`test`、`build`、`ci` 或 `chore`；scope 優先沿用既有的英文模組名稱。
- 描述使用簡短的英文祈使句，以小寫動詞開頭，例如 `add`、`fix`、`update`、`remove`；說明該次提交的具體變更，結尾不加句點。
- 依目的分批提交：一個 commit 只包含一個可說明的變更，訊息描述的範圍即其全部內容；依賴升級、程式修正、測試與文件分別提交。
- 程式與測試分開提交：程式變更使用對應的 `feat`、`fix` 等類型，新增或修改的測試另以 `test` commit 提交，並排在對應程式 commit 之後。
- 只 stage 本次相關檔案，不使用 `git add -A` 或 `git add .` 一次加入全部變更；使用者既有的未提交變更不帶入。

## 驗證與結果紀錄

- 依變更範圍執行相關檢查，記錄實際指令或手動步驟、環境及結果；未執行項目說明原因與限制。
- 區分歷史驗證、本次實測與使用者回報；建置通過、PR 合併、部署成功及功能驗收分別記錄。
- 不將 `.env`、憑證、金鑰、資料庫備份或本機測試產物加入提交。

## 搬遷與維運接手

- 處理平台搬遷、維修模式、恢復開站或搬遷後維運收尾時，先閱讀 [搬遷交接紀錄](docs/migration/handoff.md)，依其中的已完成事項與剩餘工作接續處理。
- 交接紀錄只追加與搬遷、恢復開站及其收尾直接相關的操作、查證結果或進度，註明日期、環境與證據；平台即時狀態依任務需要重新確認。一般功能開發、例行部署與長期維運改記於各自 issue 或相關文件，不因使用相同平台或資料庫就持續追加到交接紀錄。
- 搬遷驗收完成，且剩餘維運事項已移交至可追蹤的 issue 或正式維運文件後，在交接紀錄補上結案摘要：結案日期、驗收證據、保留資源與備份位置、未完成或暫緩事項的承接連結。暫緩事項沿用使用者決定，不為結案擅自執行。
- 結案後保留交接紀錄作歷史參考，停止日常追加；僅在更正既有紀錄或補登原搬遷遺漏的證據時更新，標明補記日期與原因。新的搬遷或事故另建對應紀錄，不重啟舊交接流水帳。
- 不因舊文件或 issue 的未勾選清單而重跑已完成的資料匯入；先核對交接紀錄與實際證據。
