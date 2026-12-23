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
| `backend/config/runtime.ts` 未強制此網域必填；`backend/tests/deployment/config.test.ts` 明確允許空值 | 空值屬既有白名單模式的合法設定，因此部署與 `/health` 成功都不會攔住正式站誤用空值 |
| `backend/tests/deployment/http.test.ts` 模擬 `passport.authenticate` 回傳成功使用者 | 測到 state、JWT、Cookie 與導向，沒有執行真實 Google 策略中的網域／白名單資格判斷 |
| [交接紀錄](../migration/handoff.md)有 2026-12-03 人工登入成功回報，後續公開檢查亦有 Google 起點 302 | 沒有記錄測試帳號是否為非白名單學校帳號、新註冊或既有登入；不能用這些紀錄推導一般學生已驗收 |

Git 歷史 `298f634`（P1 文件）及 `fecd1f0`（P2 部署紀錄）可確認上述設定與驗收設計早已存在。本次沒有取得平台變數修改稽核紀錄，**無法證明哪次操作、哪一天或由誰將正式值留空，也不能斷言從搬遷第一天起就一直是空值**。

這次確認的原因是正式網域設定缺漏；流程上的原因是隔離／正式設定的放行條件與登入資格測試不足，讓白名單登入、302 與健康檢查掩蓋了缺漏。

## 正式部署／切換的登入放行清單

每次搬遷、變更正式 OAuth／登入設定或由隔離環境轉正式時執行；結果記在當次維運文件或 issue，不持續追加舊搬遷流水帳。

- [ ] 確認 Project／environment／service 身份，將平台現值與**成功部署的變數快照**分開核對。
- [ ] `ALLOWED_EMAIL_DOMAIN` 必須正規化後**等於 `gm2.nutn.edu.tw`**；名稱存在、非空或另一個有效網域都不足以通過正式站驗收。不加 `@`、協定或逗號清單。
- [ ] 正式前後端網址與前端實際建置產物一致；核對 CORS、維修開關、代理跳數與 Node.js 版本。秘密只記「已配置／未配置／驗證結果」。
- [ ] 在本機執行下節資格回歸測試，分別驗證非白名單學校新帳號、學校既有帳號及白名單帳號。
- [ ] 核對 Google 登入起點 302、正式後端 callback 與 state Cookie；記錄是否有實際交換 Google token，不能只寫「登入通過」。
- [ ] 分開記錄真實非白名單學校帳號的新註冊與既有帳號登入結果；不在文件保存完整 email、sub、Cookie 或 token。無可用帳號時標為「未實測」，不得由白名單帳號、模擬測試或 302 補成通過。

既有白名單模式仍保留；沒有把所有 `NODE_ENV=production` 一律改成必須接受學校帳號，因為本機隔離／受限環境也使用 production。以上是正式部署操作的放行要求，**目前尚未接入自動部署閘門**，新增回歸測試本身也不能偵測日後平台變數被清空。

## 沒有學校信箱時的自動驗證

使用 Node.js 24，在 `backend/` 執行：

```bash
DOTENV_CONFIG_PATH=/dev/null node --import tsx --test tests/deployment/emailEligibility.test.ts
```

此測試直接呼叫已註冊 Google 策略的身份驗證回呼，使用合成 profile，模擬白名單查詢與使用者服務，禁止執行資料庫 query；不需要擁有該 email、不連 Google、不交換 token、不建立正式帳號，也沒有新增對外測試登入入口。

覆蓋學校新帳號、學校既有帳號、錯誤／空白網域拒絕、空網域時白名單仍通過，以及相似網域拒絕。它驗證的是 Google 驗證後的本機資格判斷，無法證明 Google Console 允許清單、client secret 或真實 token 交換正確。

本次本機實測使用 Node.js 24.23.0：`DOTENV_CONFIG_PATH=/dev/null npm test` 為 **102 項通過、0 失敗、3 略過**，包含新增的五個資格情境；3 項既有 MySQL 整合測試因未指定隔離 DB 連線而略過。`node node_modules/typescript/bin/tsc --noEmit` 與 `git diff --check` 均通過。未修改原有空網域允許啟動的測試斷言，未更動正式登入程式。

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
