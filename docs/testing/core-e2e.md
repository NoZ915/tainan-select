# 核心流程 E2E 與登入後驗收

## 一次設定，之後重跑同一指令

使用 Node.js 24，在 `frontend` 執行：

```bash
npm ci
npx playwright install chromium
cp .env.e2e.example .env.e2e.local
```

測試僅使用本機，不接受正式站或舊 staging 網域；原 staging 環境已轉正式用途。這些是測試工具的設定，不使用 `VITE_*`，也不需要 Gateway 帳密、Google 密碼、JWT 或資料庫帳密。`*.local` 已在 Git 忽略清單內。

啟動本機前後端後執行：

```bash
npm run test:e2e
```

需要看到操作畫面時執行 `npm run test:e2e -- --headed`。已安裝 Google Chrome 者，可將 `E2E_BROWSER_CHANNEL=chrome` 填入本機設定，使用既有瀏覽器而略過 Chromium 安裝。

預設連線 `http://localhost:5173` 與 `http://localhost:3000/api`，僅允許 HTTP(S) 的 `localhost`、`127.0.0.1` 或 `[::1]`。瀏覽器只允許設定的前後端來源，拒絕非預期重新導向；外部字型與 Google Analytics 腳本直接停用，其他外部 HTTP(S) 請求攔截後報錯。Service Worker 已停用，避免繞過網路攔截。測試不會啟動、部署或修改平台服務。

長期僅保留本機開發／測試與 Railway 正式站，不另保留一套常駐測試服務。本機後端必須連接本機隔離資料庫，不可透過代理或連線設定指向正式服務；測試工具的網址檢查無法判斷後端實際使用哪個資料庫。

請先啟動前後端，並讓後端的 `FRONTEND_BASE_URL`／`BACKEND_BASE_URL` 與 E2E 設定一致；本機 HTTP 開發環境不要求 Secure cookie，本機 HTTPS 則會檢查。

## 自動驗證範圍

- 本機健康檢查、課程清單、實際搜尋、課程詳情及重新整理。
- 課表與功能許願的深層路由直接開啟、重新整理及頁面標題。
- 訪客無法寫入評論、收藏、課表，也無法使用管理功能。
- 前端登入按鈕產生的登入請求、後端回傳的 Google 導向、callback 與 state cookie 屬性；瀏覽器登入請求先攔下，再以 `maxRedirects: 0` 取得後端回應，不向 Google 傳送請求，最後清除本次登入嘗試。
- 不得出現未捕捉的前端例外，也不得誤連正式站。

每個案例使用全新的瀏覽器 context，不載入個人登入狀態。Google 帳號登入及登入後的業務讀寫由下方清單驗收，不將登入入口導向成功視為完整登入通過。

學校網域／白名單資格另由後端 `tests/deployment/emailEligibility.test.ts` 驗證，不需真實學校信箱；`tests/deployment/config.test.ts` 另外驗證 production 預設拒絕空網域與無效格式，隔離白名單模式必須明確允許留空。這兩者都是程式測試，會由 [CI](ci.md) 自動執行；正式部署仍須確認啟動檢查版本已上線並核對實際網域快照，區分非白名單學校新註冊與既有登入，不能用白名單帳號成功替代；參考[2026-12-23 遺漏補記與放行清單](../operations/school-login-2026-12-23.md)。

課程詳情依現有功能可能記錄瀏覽次數，因此只對隔離資料庫執行。預設不錄製 trace、影片或截圖；產生的 `test-results` 與 `playwright-report` 已忽略，不提交帳密或測試資料。

另有三個網路回歸案例，使用自行建立的 loopback 模擬伺服器，不需要啟動業務前後端或連接資料庫：

```bash
npm run test:e2e -- e2e/network.spec.ts
```

## R116-01 本機完整實測（2026-12-05）

本次測試版本為 `8a6d4db76dbe6498c80ad24a31d9d8c186805184`，使用 macOS 26.6（arm64）、Node.js 24.23.0、Chrome 158.0.8127.108 與 MySQL 8.0.46。這是修正網路攔截後的本次實測，與 2026-11-22 舊測試站結果分開記錄。

- 前端：`http://localhost:15173`，以 `npm run dev -- --host localhost --port 15173 --strictPort` 啟動；`VITE_API_BASE_URL=http://localhost:13000/api`，維修關閉。
- 後端：`http://localhost:13000/api`，以 `npm start` 啟動；`NODE_ENV=development`，維修關閉，前後端 URL 與 E2E 設定一致。
- 資料庫：本次全新初始化、僅監聽 `127.0.0.1:13316` 的 MySQL，schema 為 `tainan_r116_e2e`；實際查詢確認埠與版本，30 個 migration 全數通過。僅新增一筆合成課程「隔離測試程式設計」（資訊工程學系、1151 學期、3 學分），未匯入正式資料。
- OAuth 使用本機測試占位設定，瀏覽器 context 無個人登入狀態；登入請求不跟隨 Google，因此本輪不驗證真實 Google 憑證、帳號登入或 token 交換。

在上述本機服務啟動後，於 `frontend/` 執行：

```bash
E2E_BASE_URL=http://localhost:15173 \
E2E_API_BASE_URL=http://localhost:13000/api \
E2E_BROWSER_CHANNEL=chrome \
npm run test:e2e -- e2e/core.spec.ts
```

| 案例 | 本次結果 |
| --- | --- |
| 課程搜尋、開啟詳情及重新整理 | 通過（3.5 秒） |
| 課表深層路由及重新整理 | 通過（1.1 秒） |
| 功能許願深層路由及重新整理 | 通過（913 毫秒） |
| 訪客評論、收藏、課表寫入與管理功能權限 | 通過（599 毫秒），四個 API 均回應 401 |
| 登入入口、callback、state Cookie 與取消流程 | 通過（780 毫秒），302、callback、HttpOnly／SameSite=Lax／Path 與取消回應均符合預期 |

Playwright 結果為 **5 passed (8.5s)**，無重試；五個案例的外部連線與未捕捉前端例外檢查均通過。本機 HTTP 未檢查 Secure Cookie；未測本機 HTTPS、真實 Google 登入或登入後業務寫入。應用程式與測試程式不需修正；此輪僅補驗證紀錄，不關閉 #108，review thread 保留 unresolved，依使用者要求不觸發額外 Codex review。

## 登入後的最小手動清單

維護者已畢業、學校 Google 帳號已註銷時，可先跑後端資格測試；若個人 Google 帳號已列於既有白名單，再用它驗證真實 Google 登入、保持登入與登出，結果須標為「白名單帳號」。完整學校登入驗收由持有有效學校帳號的協作者自行操作，不收取其密碼，不借用已註銷帳號，也不把合成 email 傳給 Google 當成真實身份。沒有協作者時，該項保留「未實測」。不要為了測試在正式站加入可指定 email 的登入入口。

使用本機前端與隔離資料庫驗收。確認前後端網址、資料庫目標及 Google OAuth 的本機 callback 設定，所有操作僅使用本機；正式環境驗收另依搬遷交接紀錄處理。

- [ ] **登入與保持登入**：用可登入台南選的 Google 帳號登入，確認返回本機前端並顯示帳號；重新整理後仍保持登入。
- [ ] **收藏**：選一門尚未收藏的課程，加入後確認個人頁看得到；重新整理後仍存在，最後移除本次新增的收藏。
- [ ] **評論**：選一門自己尚未評論的課程，新增可辨識的測試評論；重新整理後仍存在，最後刪除本次新增的評論。
- [ ] **課表**：在相同學期加入一門不衝堂、原本不在課表的課程；重新整理後仍存在，最後移除本次新增的課程。
- [ ] **登出與權限**：登出後重新整理，確認回到訪客狀態且無法新增評論或收藏；非管理員帳號不能進入管理後台。

記錄執行日期、測試版本及每項通過／失敗即可；遇到錯誤保留訊息，不記錄 Google 密碼或 Cookie 值。完成上述檢查不代表已匯入最新正式資料、完成備份排程或正式切換。
