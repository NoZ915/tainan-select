# CourseViews 來源標記（#121）

更新日期：2026-12-11（Asia/Taipei）。關聯：[#121](https://github.com/NoZ915/tainan-select/issues/121)、母議題 [#119](https://github.com/NoZ915/tainan-select/issues/119)。本批已完成本機實作、隔離驗證與正式 migration，應用程式尚未部署。

## 分類與證據

| 欄位 | 語意 |
| --- | --- |
| `source_category` | `unknown` 未確認、`claimed_bot` UA 自稱已知爬蟲、`verified_bot` 自稱且通過正反向 DNS |
| `source_crawler` | `googlebot`、`bingbot`、`ahrefsbot` 或 NULL；自稱身分不等於已驗證 |
| `source_reason` | 判定原因，見下表 |
| `source_version` | 本版規則 `fcrdns-v1`；歷史與舊程式寫入為 NULL |
| `source_checked_at` | 本次分類／驗證時間；快取命中沿用原驗證時間；歷史為 NULL |

| 原因 | 分類與意義 |
| --- | --- |
| `no_evidence` | 未確認；既有紀錄或舊版程式寫入，沒有新證據 |
| `no_known_crawler_ua` | 未確認；未自稱本版支援的爬蟲，不能據此判定真人 |
| `no_socket_ip` | 自稱爬蟲；缺少有效 socket IP |
| `fcrdns_match` | 已驗證爬蟲；PTR 為允許的子網域，正向 A／AAAA 包含原 IP |
| `fcrdns_mismatch` | 自稱爬蟲；PTR 網域或正向 IP 不相符 |
| `dns_error`／`dns_timeout` | 自稱爬蟲；驗證失敗或逾時 |
| `verifier_busy` | 自稱爬蟲；驗證併發額滿，立即回退 |
| `verifier_error` | 未確認；分類器非預期故障，仍走原有紀錄與計數流程 |

只匹配 Googlebot、bingbot、AhrefsBot 的 UA token，不以廣泛的 `bot` 子字串判定身分。其餘爬蟲與自動化流量可能留在 unknown；本功能不是完整機器人偵測或安全授權。

本版依官方驗證方式採正反向 DNS：Googlebot 僅允許 `.googlebot.com`，bingbot 為 `.search.msn.com`，AhrefsBot 為 `.ahrefs.com`／`.ahrefs.net`。完整標籤邊界與正向回查可避免 `evilgooglebot.com`、`googlebot.com.evil.test` 或只有 PTR 自稱的情境。IPv4、IPv4 mapped IPv6 與 IPv6 壓縮形式均正規化比對。

官方依據：[Google](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests)、[Bing](https://www.bing.com/webmasters/help/how-to-verify-bingbot-3905dc26)、[Ahrefs](https://ahrefs.com/robot/)。不擴張至 Google 特殊抓取器或 AhrefsSiteAudit。

## 信任邊界、成本與資料保存

- 控制器僅傳入 `req.socket.remoteAddress` 與 UA。忽略 `req.ip`、X-Forwarded-For、CF-Connecting-IP 及任意分類標頭；不因 Express 的 hop 設定就採信轉送來源。
- Railway／其他代理後方的 socket 通常是代理位址，無法據此驗證實際爬蟲。這些請求可保留 claimed_bot；本版不宣稱正式來源識別已完成。#123 建立並驗證可信邊界後，才可另行接入真實來源或代理訊號。
- 原有身分資格與 10 分鐘去重先執行，通過後才分類。每次驗證總預算 250 ms，逾時取消 resolver；最多 8 個不同來源驗證並行，同爬蟲／IP 合併請求，不排無界佇列。PTR 最多檢查 8 個主機名稱。
- 程序內快取最多 2048 筆，成功有效期 1 小時、失敗 1 分鐘。到期不再採用；新驗證完成時清除過期項目，額滿淘汰最舊項目。忙碌回退不快取。重啟後重新驗證，沒有跨實例一致性承諾。
- 快取／進行中索引使用每個分類器隨機金鑰的 HMAC，不保存明文 IP 作為索引；金鑰只存在程序記憶體。原始 socket IP 與 UA 僅供當次分類，新增資料庫欄位及分類日誌不保存原始 IP、完整 UA、DNS 主機名稱或 Client ID 副本。
- 五個新欄位隨 CourseViews 使用既有資料庫存取權限，不新增公開 API。#98 的舊 IP／UA 欄位保留相容，本批不清理舊資料，也不更改 CourseViews 既有保存政策。分類依據是有限原因代碼，不新增原始來源明細的永久保存。
- 驗證故障不阻止課程回應或原計數流程；紀錄寫入本身故障仍沿用現有處理。已驗證爬蟲仍依既有規則累加，不扣數、不刪紀錄、不更新歷史分類。

## 分析篩選示例

以下只示範未來分析查詢；本批沒有建立推薦功能或重算 `Courses.view_count`。

```sql
-- 政策 A：只排除已驗證爬蟲，納入自稱與未確認紀錄。
SELECT course_id, COUNT(*) AS eligible_views
FROM CourseViews
WHERE source_category <> 'verified_bot'
GROUP BY course_id;

-- 政策 B：同時排除自稱爬蟲，只納入未確認紀錄。
-- unknown 仍可能包含爬蟲；不能把結果稱為真人瀏覽數。
SELECT course_id, COUNT(*) AS unconfirmed_views
FROM CourseViews
WHERE source_category = 'unknown'
GROUP BY course_id;
```

沒有證據的舊紀錄為 unknown／no_evidence，不從 Client ID、時間或歷史調查猜測補標。五個新欄位沒有新增分析索引，日後大範圍分析須另評估成本。

## 部署與回復

1. 先在目標環境核對版本、備份與變更窗口，再執行 `20261211090000-add-source-to-course-views.js`。舊版程式在遷移後仍可寫入，新增欄位有 unknown／no_evidence 預設或允許 NULL。MySQL DDL 非交易式；部分完成可重跑，但不取代變更窗口與資料量／鎖定成本評估。
2. 確認五欄、歷史列數與既有計數未異常，再部署本版程式。新模型需五欄都存在，不可先部署程式。
3. 正式受控驗收公開詳情、正常訪客與登入去重、分類故障回退；不得把代理 IP 當作客戶端證據。可信來源驗收由 #123 接續。
4. 回復優先退回舊版程式，保留相容欄位與已取得的分類。若需執行 migration down，須先停用本版寫入，另確認會移除新增分類證據；down 不修改 CourseViews 列數或 Courses.view_count。

正式 migration 已於 2026-12-11 23:42:56（Asia/Taipei）依使用者授權完成：核對同一 server UUID 後，透過 MySQL 容器既有管理 socket 連線，只執行這支 migration 產生的五個 ADD COLUMN，額外強制 INSTANT 及 5 秒鎖等待限制；欄位與原資料驗證通過後，登記一筆 SequelizeMeta（30 → 31）。原應用帳號缺少 ALTER 權限的第一次嘗試沒有產生部分欄位，未因此提高應用帳號權限。

正式前後 CourseViews 均 116,835 筆、Courses 均 4,595 筆、總 view_count 均 117,335；舊資料全為 unknown／no_evidence，其餘來源欄位 NULL。原應用帳號回讀與公開 health／課程列表 200、未登入 auth/status 401 通過。新分類程式尚未部署；沒有歷史回填、業務寫入、平台配置變更或新備份排程。完整執行方法、來源檔 SHA-256、時間與證據見 [正式 migration 交接](../migration/handoff.md#121-正式-migration-完成2026-12-11-234256asiataipei)。

## 本次驗證

環境：Node.js 24.23.0、隔離 MySQL 8.0.46，全新 `/private/tmp/tainan-121-mysql` 資料目錄、僅 Unix socket 且停用 TCP；隨機命名合成 schema 測完移除。

```sh
# backend/，PATH 使用 Node.js 24
DOTENV_CONFIG_PATH=/dev/null COURSE_VIEW_TEST_MYSQL_SOCKET=/private/tmp/tainan-121-mysql/mysql.sock npm test
npx tsc --noEmit
git diff --check
```

一般 `npm test` 未設定隔離 socket 時明確略過 DB 測試，不讀取正式連線變數。DB 測試只接受 `/private/tmp/tainan-121-*` 的 socket。tsx IPC／HTTP 測試與 MySQL 啟動需本機 socket 權限，已在允許該權限的執行環境重跑。

- AC-01：控制器 → 服務 → 儲存庫測試驗證爬蟲分類隨紀錄保存、仍加計一次，重複瀏覽不再分類／插入／加計；匿名與登入去重原測試保留。
- AC-02：模擬三種爬蟲、偽造網域／正向 IP 不符、IPv4／IPv6、DNS 錯誤／逾時取消、快取過期／容量、同來源合併／併發額滿；控制器測試確認轉送與分類標頭未傳入分類器；非預期分類故障仍可記錄。
- AC-03：真實隔離 MySQL 測試部分完成／重跑 up、舊版寫入、新分類及兩種篩選政策、down／重跑 down；歷史列數與既有計數不變。

完整測試及型別檢查結果記錄於 [交接文件](../migration/handoff.md)。上述自動化測試是合成 DNS 與本機隔離 DB 證據；正式 migration 與舊版相容確認另依前節記錄，不宣稱正式代理來源或新版部署後流程已驗收。#121 保持開啟，待審查、應用部署與可信來源缺口核對；#122–#124 尚未由本批完成。
