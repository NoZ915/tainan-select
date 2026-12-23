# 學校帳號登入失敗與部署驗收補強（2026-12-23）

## 影響與修復

使用者回報收到兩則學校帳號註冊／登入失敗訊息。本次唯讀查詢確認 Railway `tainan-select-prod`／`prod`／`API` 的 `ALLOWED_EMAIL_DOMAIN` 名稱存在，但值為空字串。

`backend/utils/passport.ts` 在查詢既有使用者之前，先檢查學校網域或白名單；網域留空時，未列白名單的學校新帳號與既有帳號都會被拒絕。白名單帳號仍可登入，不能用白名單登入成功代表學校帳號資格正常。已登入者既有 JWT 的驗證不使用此網域設定；實際受影響人數、起始時間及兩則回報各自的完整錯誤尚未取得。

經使用者授權，於台灣時間 2026-12-23 22:17 將正式網域設定為 `gm2.nutn.edu.tw` 並部署。部署 `049786e1-d124-4ef8-997f-16fc83c31c10` 為 SUCCESS，來源 `main@4e4aaead05a615ade71a2c7e43ea2ec16191a3a5`；部署快照 `12b4fe83-c221-47dd-9b33-d35f89a7906b` 已確認包含正確網域。未修改使用者資料、白名單或權限。

## 為何沒有在搬遷驗收時攔住

| 證據 | 缺口 |
| --- | --- |
| [P0 盤點](../migration/p0-audit.md)已列出此變數；[P1](../migration/p1-portable-deploy.md)亦列出允許網域 | 不是完全未盤點；但沒有將正式站預期值及非空比對列為獨立放行條件 |
| [P2](../migration/p2-railway-staging.md)描述隔離環境可留空並透過白名單登入；同一專案後來轉為正式環境 | 切換時沒有留下此變數已從隔離設定核對為正式學校網域的證據；不能僅更換網址／環境名稱就視為全部設定完成 |
| 修補前 `backend/config/runtime.ts` 未強制此網域必填；原 `backend/tests/deployment/config.test.ts` 明確允許空值 | 空值屬既有白名單模式的合法設定，因此當時部署與 `/health` 成功都不會攔住正式站誤用空值 |
| `backend/tests/deployment/http.test.ts` 模擬 `passport.authenticate` 回傳成功使用者 | 測到 state、JWT、Cookie 與導向，沒有執行真實 Google 策略中的網域／白名單資格判斷 |
| [交接紀錄](../migration/handoff.md)有 2026-12-03 人工登入成功回報，後續公開檢查亦有 Google 起點 302 | 沒有記錄測試帳號是否為非白名單學校帳號、新註冊或既有登入；不能用這些紀錄推導一般學生已驗收 |

Git 歷史 `298f634`（P1 文件）及 `fecd1f0`（P2 部署紀錄）可確認上述設定與驗收設計早已存在。本次沒有取得平台變數修改稽核紀錄，**無法證明哪次操作、哪一天或由誰將正式值留空，也不能斷言從搬遷第一天起就一直是空值**。

這次確認的原因是正式網域設定缺漏；流程上的原因是隔離／正式設定的放行條件與登入資格測試不足，讓白名單登入、302 與健康檢查掩蓋了缺漏。

## 正式部署／切換的登入放行清單

每次搬遷、變更正式 OAuth／登入設定或由隔離環境轉正式時執行；結果記在當次維運文件或 issue，不持續追加舊搬遷流水帳。

- [ ] 確認 Project／environment／service 身份，將平台現值與**成功部署的變數快照**分開核對。
- [ ] `ALLOWED_EMAIL_DOMAIN` 必須正規化後**等於 `gm2.nutn.edu.tw`**；名稱存在、非空或另一個有效網域都不足以通過正式站驗收。不加 `@`、協定或逗號清單；正式服務的 `ALLOW_EMPTY_EMAIL_DOMAIN` 必須未設定或為 `false`。
- [ ] 正式前後端網址與前端實際建置產物一致；核對 CORS、維修開關、代理跳數與 Node.js 版本。秘密只記「已配置／未配置／驗證結果」。
- [ ] 確認已部署版本包含下節正式啟動檢查；本機測試只能驗證檢查程式，平台現值與部署快照必須另外查證。
- [ ] 在本機執行資格回歸測試，分別驗證非白名單學校新帳號、學校既有帳號及白名單帳號。
- [ ] 核對 Google 登入起點 302、正式後端 callback 與 state Cookie；記錄是否有實際交換 Google token，不能只寫「登入通過」。
- [ ] 分開記錄真實非白名單學校帳號的新註冊與既有帳號登入結果；不在文件保存完整 email、sub、Cookie 或 token。無可用帳號時標為「未實測」，不得由白名單帳號、模擬測試或 302 補成通過。

## 在正式服務啟動時檢查實際 ENV

`backend/server.ts` 啟動時會先對容器的 `process.env` 執行 `readRuntimeConfig`。本次在 `backend/config/runtime.ts` 加入以下檢查，**部署這個修補後**，每次正式 API 啟動／重啟都會執行，不需要操作者先跑本機測試：

- `NODE_ENV=production` 預設要求 `ALLOWED_EMAIL_DOMAIN` 非空且為單一有效網域，不依部署網址或學校網域常數識別正式環境；設定仍由平台 ENV 提供。
- 缺少、空值或無效格式（例如含 `@`、協定或路徑）會拋出設定錯誤，以非零狀態退出；發生在載入 DB／Passport 與開放 HTTP 之前，因此無法通過部署的 `/health` 檢查。日誌不輸出實際設定值。
- 隔離環境若同樣使用 `NODE_ENV=production` 且只需白名單，必須明確設定 `ALLOW_EMPTY_EMAIL_DOMAIN=true`；此例外只允許留空，不放行無效格式。正式服務不可開啟此例外。development 保留既有留空行為。
- 啟動檢查只確認必填與格式，**不會知道另一個合法網域是否填錯**；正式預期值仍須依上節清單比對部署快照。CI 使用合成設定測檢查器，不讀取或複製 production 秘密；完整 CI 範圍與合併／部署門檻見 [CI 說明](../testing/ci.md)。

新增設定與真實 `server.ts` 子程序測試，確認有效值可通過、缺漏／格式錯誤明確因 `ALLOWED_EMAIL_DOMAIN` 失敗，以及明確允許的隔離白名單模式仍可用。原先用正式網址判斷的實作在本 PR 討論後改為 production 預設拒絕空值；使用者同意隔離 production 必須明確設例外，因此相關空值測試也改成驗證此新條件。登入資格判斷本身未改動。

歷史驗證（以正式網址判斷的初版實作）：使用已登入的 Railway 官方 API，唯讀取得 `serviceInstance.latestDeployment` 與 `deploymentSnapshot.variables`，直接將**真實正式部署快照**傳入當時本機的新 `readRuntimeConfig`，未載入本機 `.env`、未修改平台或輸出秘密：

| Railway 正式部署 | 快照 | 實際網域值 | 新檢查結果 |
| --- | --- | --- | --- |
| 修正前 `5a293ba2-5db7-4636-99ce-0647273c3964` | `0e91d01e-da2e-438d-b8be-3543621ce920` | 空字串 | 拒絕，指出 `ALLOWED_EMAIL_DOMAIN` |
| 目前 SUCCESS 的 `049786e1-d124-4ef8-997f-16fc83c31c10` | `12b4fe83-c221-47dd-9b33-d35f89a7906b` | `gm2.nutn.edu.tw` | 通過 |

以上為初版的真實快照重播證據，未以最終實作重新讀取平台快照；**快照重播是在本機執行檢查，不代表檢查程式已在容器內執行**。當次正式服務為上方 `main@4e4aaea`，只套用了已授權的 ENV 修復；本次程式修補待 PR 合併部署，再核對部署 commit、快照、啟動結果與公開端點。未為驗證故意清空正式網域或中斷服務。

## 沒有學校信箱時的自動驗證

使用 Node.js 24，在 `backend/` 執行：

```bash
DOTENV_CONFIG_PATH=/dev/null node --import tsx --test tests/deployment/emailEligibility.test.ts
```

此測試直接呼叫已註冊 Google 策略的身份驗證回呼，使用合成 profile，模擬白名單查詢與使用者服務，禁止執行資料庫 query；不需要擁有該 email、不連 Google、不交換 token、不建立正式帳號，也沒有新增對外測試登入入口。

覆蓋學校新帳號、學校既有帳號、錯誤／空白網域拒絕、空網域時白名單仍通過，以及相似網域拒絕。它驗證的是 Google 驗證後的本機資格判斷，無法證明 Google Console 允許清單、client secret 或真實 token 交換正確。

本次本機實測使用 Node.js 24.23.0：`DOTENV_CONFIG_PATH=/dev/null npm test` 為 **105 項通過、0 失敗、3 略過**，包含新增的五個資格情境及三個正式設定／啟動案例；3 項既有 MySQL 整合測試因未指定隔離 DB 連線而略過。`node node_modules/typescript/bin/tsc --noEmit` 與 `git diff --check` 均通過。修補調整正式用途的啟動條件，學校與白名單的登入資格判斷維持原行為。

## 本次正式檢查與限制

| 檢查 | 本次結果 |
| --- | --- |
| Railway 平台與新部署快照 | 正確學校網域；NODE_ENV、維修、代理、前後端網址符合正式設定；必要 OAuth、JWT、DB 變數齊全，秘密未輸出 |
| 部署啟動／HTTP | SUCCESS；日誌確認監聽 8080；`GET /health` 200；`GET /api/semesters` 200 且 `items` 非空；未登入 `GET /api/auth/status` 401 |
| CORS | 正式來源及 credentials 正確；OPTIONS 204；未允許無關來源 |
| Google 起點 | 使用隨機 owner 的 GET 回傳 302，callback 正確；Cookie 有 HttpOnly／Secure／SameSite=Lax 與正確 Path；已 cancel 本次嘗試，未跟隨 Google |
| Cloudflare Pages | 正式設定與 canonical `88883580-96ea-402e-b52c-383c45fe9f1f` 一致；Node 24、API 正式網址、維修 false；實際 JS 含正式 API，不含 localhost 或 staging API |
| DNS／網域 | 正式 Pages custom domains active；apex／www 與 API 指向既有正式服務；www 301 保留路徑與 query |
| 真實學校帳號註冊／登入 | 未實測；使用者目前沒有學校信箱。上述設定修復與本機測試不替代此項 |

Railway 連接器本輪部分功能回覆 Unknown tool，設定／快照／部署由已授權的本機登入及官方 API 核對；verifier 未能建立。容器 SSH 因缺少 SSH key 未執行，未為此擴張存取權限；改用成功部署快照、啟動日誌與公開端點確認。

依使用者決定，未使用的 Google 搜尋同步與停用中的 Cloudflare Preview 維持現況；不要求補上搜尋憑證，也不重啟舊 staging。未執行正式業務寫入或完整人工登入驗收。
