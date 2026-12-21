# API 限流政策與驗證（#122）

更新日期：2026-12-13（Asia/Taipei）。關聯：[#122](https://github.com/NoZ915/tainan-select/issues/122)、母議題 [#119](https://github.com/NoZ915/tainan-select/issues/119)、可信來源 [#123](https://github.com/NoZ915/tainan-select/issues/123)、跨層驗收 [#124](https://github.com/NoZ915/tainan-select/issues/124)。

本批先完成本機直連、單程序的限流機制與合成負載驗證。新政策預設 `off`；候選門檻尚未以正式尖峰／校園出口負載校準，沒有變更正式環境、啟用代理或進行正式壓測。本文件承接後續進度，不將一般功能開發追加到搬遷 handoff。

## 路由政策與計數順序

新政策涵蓋所有 `/api` 請求，依序消耗程序全域、來源總額度及來源成本分類額度；通過必要 JWT 驗證的路由再消耗帳號總額度與帳號成本分類額度。讀取與寫入共用總額度，但各成本分類有獨立限額。被拒絕的請求仍占用先前已消耗的額度，避免重試／被拒流量不斷打入下游。

| 範圍 | 成本分類／例外 | 候選限額（每 60 秒） |
| --- | --- | --- |
| 所有 `/api` 請求，含未知路由與未登入／無效 JWT | 程序全域總額度 | 6000 |
| 同來源的全部 API | 來源總額度 | 600 |
| `GET`／`HEAD /api/courses`，含列表、搜尋、篩選與排序參數 | `search` | 同來源 120；套用帳號中介層時同帳號亦 120 |
| 其餘 `GET`／`HEAD`，含課程詳情、選項、評論、stats、管理員查詢與登入起點／callback | `read` | 同來源 240；需 JWT 的路由另受同帳號 240 限制 |
| 非讀取的 `/api/admin/*`，以及課表 `items/swap`、`items/batch-from-interests` | `expensive` | 同來源及同帳號各 6 |
| 其餘 `POST`／`PUT`／`PATCH`／`DELETE` 等非讀取方法，含評論、收藏、課表、使用者資料、功能建議與訪客快照 | `write` | 同來源及同帳號各 60 |
| 通過 `authenticateJWT` 的全部請求 | 帳號總額度，依簽章驗證後的 user id | 240 |
| OAuth `/api/auth/google` | 保留原路由額度，另受新政策 read／全域／來源額度約束 | 原本同來源 10 |
| `/api/timetable-analytics/guest-snapshot` PUT／DELETE | 保留原路由額度，另受新政策 write／全域／來源額度約束 | 原本同來源 30 |
| `/health`、`/avatars/*`、`/reactions/*` 靜態圖片，以及非 `/api` 路徑 | 不消耗新額度；health 不查業務資料 | 豁免 |
| `OPTIONS` | 不消耗新額度；正常 CORS preflight 維持原回應 | 豁免 |
| 維修模式 | 先執行既有維修處理；health 仍 200，其餘 503 | 不改成限流 429 |

以上分類依方法與路徑判斷，不把 query、Client ID、UA 或使用者自填 header 當成新配額。HEAD 與 GET、大小寫及尾斜線共用分類。正常訪客仍可公開查課，限流不取代 JWT、工作階段檢查及管理員授權。帳號限額只在既有必要驗證 `authenticateJWT` 成功後生效；公開路由、optional-cookie 路由及 auth controller 自行驗證的 status／checkStatus 不額外辨識帳號，仍受來源及全域額度保護。

新來源限制位於 JSON parse、Passport、路由及資料庫服務之前；帳號限制位於 JWT／工作階段驗證成功之後、管理員 DB 查詢及業務 controller 之前。新限制回傳 429、`Cache-Control: no-store`、`Retry-After`，JSON 為 `RATE_LIMITED`、繁體中文訊息及 `retryAfterSeconds`；CORS expose `Retry-After` 供前端讀取。既有 OAuth／快照的 429 保留原訊息，補上保守的 60 秒重試時間。

## 來源、帳號與共享出口

- 本批的新來源限制只讀 `req.socket.remoteAddress`，不讀 `req.ip`、X-Forwarded-For、CF-Connecting-IP、Client ID 或 UA。IPv4 與 IPv4 mapped IPv6 合併，IPv6 正規化後按 /64 共用額度；無效／缺少來源共用 `unknown`，不隨機建立無限新身分。
- IPv6 /64 可阻止同一網段內輪換隱私位址重置額度；不同網段、多 IPv4 或多帳號仍可能分散流量，所以另有程序全域總額度。這不是分散式攻擊的完整防護，也不代替 #123 邊緣規則。
- 校園共用 IPv4 或 IPv6 /64 會共用來源額度。候選值只證明同一出口 20 個合成使用者、每人每分鐘 4 次搜尋＋4 次其他讀取＋2 次一般寫入能通過；不宣稱涵蓋真實選課尖峰。批次／swap／管理員寫入另受較低限額，正式前需納入代表負載。
- 帳號限額使用已驗證 JWT 的 user id，不按 token、IP 或 Client ID 分割；換 token／來源不會重置同帳號額度，也不因登入就免除來源及全域限制。帳號不可取代同出口的防護門檻。
- 來源計數 key 以程序隨機金鑰 HMAC，記憶體不使用明文 IP 索引，不新增 IP／UA／token／Client ID 日誌或資料庫欄位；帳號 key 僅留在記憶體。
- **Railway 的 socket 對端可能只是代理**。目前模式不適合直接在 Railway 啟用；不能把代理 IP 聚合誤稱為每個訪客，也不能只將來源改成 `req.ip` 就宣稱安全。#123 須先驗證代理鏈、原生入口拒絕及可防偽造的原始來源，再擴充受支援模式。
- 原有 OAuth／訪客快照的路由限額仍沿用 `req.ip` 與既有 trust proxy；本批不宣稱已修復其正式代理信任邊界。新模式只允許 `TRUST_PROXY_HOPS=0`，在支援的直連環境這些來源不受任意轉送 header 影響；正式可信來源待 #123 共同接入。

## 容量、故障與多程序限制

`fixedWindowRateLimiter.ts` 改為共用有界 store，每個 key 自首個請求起算固定窗口，以單調時鐘計算；到期才清除，拒絕不延長窗口。所有 key 使用相同窗口長度並依建立時間保留順序，清理到第一個未到期項目即可，避免每個請求掃描整張表。

- 新 API store 最多 20000 個 key，包含全域、來源、成本分類與帳號；滿載時新 key 回 429，等待最早 key 到期。已有 key 的額度繼續保留，不透過輪換來源淘汰舊 key 來繞過限制。容量不足可能讓尚未建立額度的正常請求也暫時被拒，需與 #123／#124 的邊緣防護和觀測共同調整。
- 原訪客快照 limiter 不再淘汰未到期來源；OAuth 起點原本無來源容量上限，現也改用同一 store，來源上限 10000。兩者窗口與每來源限額維持原值。OAuth state／owner 流程及 attempt 淘汰政策不變。
- 本機記憶體操作同步，不依賴額外 DB／Redis；設定無效時啟動前拒絕，不靜默放行。程序重啟、重建 app、發布新版本都會清空計數；尚未提供跨重啟或跨程序的限額保障。
- **只支援直連單程序**。不能在多 replica、Node cluster／PM2 多 worker、並行新舊版本或多台機器上宣稱全站限額；所有進入同一程序的來源才共用 global。啟用必須明確確認部署拓樸；設定檢查不能自行證明平台真的只有一個程序。正式有上述需求時，先實作共享 store 或具等效保障的邊緣全域策略，並完成多實例驗收。
- 本批不增加 Redis 或其他平台資源；沒有修改正式副本數、啟用限流、重啟或部署服務。

## 設定、啟用與回復

環境設定見 `backend/.env.example`。新政策預設 `API_RATE_LIMIT_MODE=off`，只接受 `off`／`enforce`。`off` 不消耗新來源／帳號額度，原 OAuth／訪客快照路由限額仍生效。

只在已確認無代理、單程序的本機／隔離或直連環境使用：

```dotenv
API_RATE_LIMIT_MODE=enforce
API_RATE_LIMIT_TOPOLOGY=direct-single-process
TRUST_PROXY_HOPS=0
```

未指定拓樸或 trust proxy 非 0 時拒絕啟用。不得為通過設定檢查而將 Railway 的拓樸誤填為 direct；#123／多實例支援及正式負載校準前維持 `off`。

| 可調整設定 | 預設值 | 允許範圍 |
| --- | --- | --- |
| `API_RATE_LIMIT_WINDOW_MS` | 60000 | 1～3600000 ms |
| `API_RATE_LIMIT_MAX_KEYS` | 20000 | 1～100000 |
| `API_RATE_LIMIT_GLOBAL_MAX` | 6000 | 1～1000000 |
| `API_RATE_LIMIT_SOURCE_MAX` | 600 | 1～1000000 |
| `API_RATE_LIMIT_ACCOUNT_MAX` | 240 | 1～1000000 |
| `API_RATE_LIMIT_READ_MAX` | 240 | 1～1000000 |
| `API_RATE_LIMIT_SEARCH_MAX` | 120 | 1～1000000 |
| `API_RATE_LIMIT_WRITE_MAX` | 60 | 1～1000000 |
| `API_RATE_LIMIT_EXPENSIVE_MAX` | 6 | 1～1000000 |

所有門檻須為正整數；容量與數值有設定上限，不能填 0 當成關閉。各層按較先達到的上限拒絕，不保證單獨調高某一層就提高有效額度。調整與回復需重新啟動，並記錄計數會重置。

正式前應先依觀測期、尖峰查詢成本、共用出口與管理員／批次操作調整候選值，再在隔離環境用相同設定重跑正常與超量負載。配合 #123 取得可信來源，#124 記錄 429／5xx、延遲及回復窗口；正式僅低流量功能驗收。新限制造成誤擋時，可將 `API_RATE_LIMIT_MODE=off` 後受控重新啟動，回到原有路由限額；若要連本批的既有 store 變更一起回復，回退程式版本。沒有 schema／migration 或計數資料需要還原。

## AC 證據與剩餘工作

| AC | 本批本機／隔離證據 | 正式／跨層限制 |
| --- | --- | --- |
| AC-01 | 可控時鐘驗證超量、Retry-After、窗口恢復；實際 HTTP 驗證搜尋在服務前 429、來源限制在 JSON parse 前攔截 | 未在正式環境啟用或壓測 |
| AC-02 | 偽造 XFF／CF header／Client ID、IPv4 mapped／IPv6 /64、來源與帳號交叉限額；校園共享出口代表負載；實際 JWT、409 session、403 管理員及服務呼叫次數驗證 | 真實校園峰值、Google 登入及 #123 代理鏈待驗收 |
| AC-03 | 容量滿時拒絕新 key／保留舊額度、過期恢復、重建清空計數；設定檢查拒絕未確認拓樸與 trust proxy；新模式關閉可恢復原行為 | 不支援多程序共用 store；拓樸需操作前核對 |

測試入口為 `backend/tests/rateLimits/`、`backend/tests/utils/fixedWindowRateLimiter.test.ts`；既有 deployment HTTP 測試繼續覆蓋健康檢查、靜態圖片、CORS、OAuth callback／登出、維修與啟動錯誤。測試的 DB／管理端服務以合成資料替代，不將「未連 DB 的 HTTP 測試」稱為完整正式業務驗收。

本次驗證環境：Node.js 24.23.0（本機 `/private/tmp/node-v24.23.0-darwin-arm64/bin/node`）；`DOTENV_CONFIG_PATH=/dev/null`，沒有讀取正式 `.env` 或連正式服務。最終完整後端測試共 78 項：**77 通過、0 失敗、1 略過**（既有 #121 的隔離 MySQL migration 測試，未提供 socket）。型別檢查及 `git diff --check` 通過；新增限流單元／HTTP 案例與修改後的既有 limiter 案例均通過。

```sh
# backend/
PATH=/private/tmp/node-v24.23.0-darwin-arm64/bin:$PATH DOTENV_CONFIG_PATH=/dev/null npm test
/private/tmp/node-v24.23.0-darwin-arm64/bin/node node_modules/typescript/bin/tsc --noEmit
# repository root
git diff --check
```

尚待 PR 審查／合併、#123 可信來源整合、正式門檻校準與受控驗收；#122／#119 保持開啟。前端未修改，不重跑前端測試；本批沒有資料庫變更，不啟動隔離 MySQL 重跑既有 #121 migration 測試。

2026-12-21 提交前複驗：本機 Node.js 26.15.1，以 `DOTENV_CONFIG_PATH=/dev/null npm test` 執行後端完整測試，78 項中 77 通過、0 失敗、1 項因未提供隔離 MySQL socket 略過；`DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/tsc --noEmit` 與 `git diff --check` 通過。本次環境未提供上述 Node.js 24 執行檔，因此此筆結果屬 Node.js 26 複驗，與前述 Node.js 24 歷史驗證分開記錄。
