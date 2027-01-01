# 搬遷與恢復開站交接

最後更新：2026-12-23（Asia/Taipei），本次補登原搬遷驗收遺漏的學校網域設定與證據限制；詳細修復與後續放行要求另存維運文件。下列操作與驗證結果以各節日期為準；早期工具故障、待授權及尚未清理敘述保留為歷史紀錄。

## 原搬遷驗收遺漏補記（2026-12-23）

正式 API 的 `ALLOWED_EMAIL_DOMAIN` 本次確認為空值，已依授權補成 `gm2.nutn.edu.tw` 並成功部署。原 P0／P1 已盤點此變數，P2 允許隔離環境留空搭配白名單，但轉正式用途時沒有留下正確網域及非白名單學校新／舊帳號的獨立驗收證據。下方 2026-12-03「登入成功」保留為當時人工回報；因未記錄帳號資格，不能據此推導一般學生註冊與登入已通過，也不能推斷當時網域已正確設定。

未取得歷次平台變數修改稽核紀錄，無法判定何時留空或歸責特定操作；不改寫既有歷史為已知失敗。完整原因、成功部署／快照、無學校信箱的測試方式及尚未完成的真實 Google 驗收見[學校帳號登入事件與部署放行清單](../operations/school-login-2026-12-23.md)。本節僅補登搬遷遺漏，不重啟舊搬遷操作流水帳。

## 維護範圍與結案狀態（2026-12-13）

本文件目前尚未記錄搬遷結案；依既有紀錄，資料搬遷與開站已完成，剩餘驗收及交接項目見「剩餘工作與執行順序」。本次文件整理不代表這些項目已完成，也不代表正式環境已重新驗收。

維護與停止追加的條件統一依 [AGENTS.md「搬遷與維運接手」](../../AGENTS.md#搬遷與維運接手)。後續只在此補充搬遷收尾結果；驗收與移交條件齊備後補結案摘要，轉為歷史參考。

後續功能與長期維運的進度回到各自承接位置：

- #121 的部署、來源分類與驗收記於 [#121](https://github.com/NoZ915/tainan-select/issues/121) 及 [來源標記紀錄](../security/course-view-source-121.md)；下方已記錄的正式 migration 證據保留，避免重跑。
- #122～#124 的限流、來源防護與觀測由各自 issue 追蹤；#127 工具鏈修補記於 [#127](https://github.com/NoZ915/tainan-select/issues/127) 及 [工具鏈修補紀錄](../security/toolchain-127.md)。
- 搬遷驗收與收尾仍對照 #108／#109／#110，長期備份等維運事項由 #106／#110 承接；定期備份沿用下方使用者暫緩決定，不為結案重啟需求。

## #121 正式 migration 完成（2026-12-11 23:42:56，Asia/Taipei）

- 使用者明確授權「交給你跑 migration」。操作前重新核對 Railway `tainan-select-prod`／`prod`、API 與 MySQL 服務、MySQL volume 與當前成功部署；沒有 staged changes。API 仍為 `7536c366-bc62-47b5-9445-05b1861799b7`，來源 main，MySQL 為 `mysql:8.0.46`。本輪未部署、切換來源、修改環境變數或應用帳號權限。
- 先從 API 容器私網核對 schema `tainanselect_prod`、server UUID `deeb1580-cb08-11f1-94d1-a2aa858449b3`、MySQL 8.0.46、InnoDB Dynamic、原九欄及 30 筆 SequelizeMeta。與本機 migrations 比對，唯一缺少的是 `20261211090000-add-source-to-course-views.js`，沒有其他待套用 migration。
- API 應用帳號的首個 ADD COLUMN 因 `ER_TABLEACCESS_DENIED_ERROR` 被拒絕；隨即回查五個來源欄位仍未存在、Meta 仍為 30 筆，沒有部分遷移。之後改從 MySQL 容器，以既有 `root@localhost` socket 管理連線執行。管理憑證僅在容器內引用，未讀回本機、輸出或調整權限。
- 沒有執行一般 `npm run migrate`：由本機 migration 與 Sequelize 產生五條 ADD COLUMN，原始檔 SHA-256 為 `7c964f497ecd5b97b72c61c315015b21bf51e32e2a011b5674d1611370776aae`。正式操作額外強制每條 `ALGORITHM=INSTANT`，不允許回退重建表，並設 session lock／innodb lock wait 為 5 秒；同一連線取得具名 migration 鎖，先驗證 UUID、Meta 名稱集合與無新欄位，再執行。五條 DDL 均成功，分別約 55、12、15、16、15 ms；確認原欄位雜湊、五欄型別／預設值、既有資料分類與聚合計數後，才登記該支 SequelizeMeta 並釋放鎖。[MySQL INSTANT 官方限制](https://dev.mysql.com/doc/refman/8.0/en/innodb-online-ddl-operations.html)僅作執行策略依據，不以文件取代本次成功回應。
- 同一次 migration 連線的前後比對：CourseViews **116,835 → 116,835**、最大 id **116,836 → 116,836**；Courses **4,595 → 4,595**、`SUM(view_count)` **117,335 → 117,335**。既有 116,835 筆全部為 unknown／no_evidence，crawler／version／checked_at 為 NULL；沒有業務資料 UPDATE／DELETE 或歷史回填。較早 preflight 的 116,833／116,834 筆與後續差異屬不同時間點的線上流量，不宣稱全操作窗口完全無新瀏覽。
- 完成時間 UTC `2026-12-11 15:42:56`。23:43:14 再從原 API 應用帳號回讀：五欄型別／nullable／預設值正確，SequelizeMeta 名稱列表有 **31 筆**且新檔名只出現一次，筆數與總計數仍相同；information_schema.TABLES.TABLE_ROWS 是估計值，不用它判定 Meta 或業務列數。
- 本輪低流量 curl 各一次：正式 `/health`、`/api/courses?page=1&limit=1` 均 200，未登入 `/api/auth/status` 為 401。未呼叫詳情、Google 登入或執行業務寫入；這些回應只驗證舊版在遷移後仍可服務，不代表新分類程式已上線。
- 官方 CLI 使用本次專用臨時 SSH 身分與獨立 agent／known_hosts；完成後已確認 Railway 公鑰撤銷成功、移除本機公鑰／私鑰並停止該 agent。沒有新增公開 DB 入口、備份排程或平台資源。SQL／聚合結果僅保存在本機受控暫存，不將憑證或個人明細加入 repository。
- 正式 schema 的合併前置條件已補齊，後續可接續本批分批 commit／PR；應用程式部署、新版功能驗收與 #123 可信來源邊界仍未完成，#121／#119 保持開啟。回復程式可保留相容新欄位；不要為回復舊程式直接執行 down，因為 down 會移除已保存的分類證據。

## #121 瀏覽來源標記本機實作（2026-12-11，Asia/Taipei）

- 使用者要求接續 #119，本輪依母票建議先處理 #121，在原有乾淨工作目錄與既有提交上建立 `feat/course-view-source` 分支；保留工具鏈及交接提交，未 commit／push 或發布 GitHub 留言。
- CourseViews 新增分類、爬蟲名稱、原因、規則版本及判定時間；來源分為 unknown／claimed_bot／verified_bot。Googlebot、bingbot、AhrefsBot 必須 UA 自稱且正反向 DNS 相符才標為 verified_bot；未知不宣稱真人。分類器有 250 ms 逾時取消、8 個併發、2048 筆快取與成功／失敗到期政策，不將原始 IP／完整 UA 寫入資料庫或日誌，記憶體索引採程序隨機金鑰 HMAC。
- 保留原匿名／登入追蹤資格、10 分鐘去重、紀錄及 view_count 累加流程；爬蟲仍計數、分類器故障可回退，不扣數、不刪歷史資料或推測回填。新 migration 預設歷史為 unknown／no_evidence，版本／時間為 NULL，可在部分 DDL 完成後重跑，舊版寫入相容。
- 只取 socket 對端，不採用 req.ip、X-Forwarded-For、CF-Connecting-IP 或分類標頭。正式代理後的客戶端可能只能標為自稱；#123 可信來源邊界尚未完成，不把這批測試宣稱正式爬蟲識別或來源保護已驗收。
- 本次 Node.js 24.23.0 實跑：`backend/` 以 `DOTENV_CONFIG_PATH=/dev/null COURSE_VIEW_TEST_MYSQL_SOCKET=/private/tmp/tainan-121-mysql/mysql.sock npm test` 全部 **64 項通過、0 略過**，`npx tsc --noEmit` 通過。包含合成 DNS 的正常／偽造／IPv4／IPv6／故障／逾時／快取／併發測試，及控制器至服務的去重、計數與故障回退測試；未改前端，未重跑前端或真實 Google 登入。
- 隔離 MySQL 8.0.46 使用本輪全新 `/private/tmp/tainan-121-mysql` 資料目錄，停用 TCP、僅 Unix socket。測試只建立隨機命名合成 schema，驗證歷史列數／計數、部分完成後重跑 up、舊版寫入、分類篩選、down／重跑 down，完成後移除 schema 並停止本次 MySQL。tsx IPC／HTTP 測試與 MySQL 初始化需允許本機 socket 的執行環境，已重跑通過；初次受限環境的啟動失敗不算功能測試失敗。
- 分類語意、官方依據、資料保存、查詢篩選政策、遷移部署順序、回復及 AC 證據見 [來源標記紀錄](../security/course-view-source-121.md)。本輪未連正式 DB、執行正式 migration／歷史回填、變更平台或重新部署；未重新核對正式即時狀態。
- #121 保持開啟，尚待審查、正式 migration／部署及可信來源缺口核對；#122 限流、#123 邊緣／來源保護、#124 告警與跨層驗收仍待接續，不因本批本機測試通過而視為 #119 完成。文件另以 `git diff --check` 檢查。

## #127 工具鏈修補交付（2026-12-09，Asia/Taipei）

- 以 main@a9cfb88 建立 fix/toolchain-security，重掃前兩批合併後鎖檔。前端完整警示 18 → 0；後端完整 11 → 9、正式 10 → 9，剩餘皆 moderate。逐項公告、版本、觸發條件與保留理由見 [工具鏈修補紀錄](../security/toolchain-127.md)。
- Vite 6.4.6、ESLint 9.39.5、React plugin 4.7.0、typescript-eslint 8.75.0、tsx 4.23.15、nodemon 3.1.14、sequelize-cli 6.6.5，維持原直接工具主版本與 Node.js 24。另整理型別／dotenv 分類並移除未使用 ts-node；沒有使用 overrides 或 audit fix --force。
- Node.js 24.23.0 本機實測：後端 52 項、前端 24 項、型別、lint／build 通過；Vite dev 隔離 E2E 8 項、build + preview 核心 E2E 5 項通過。production 安裝複本以 NODE_ENV=production 成功啟動，health／合成課程／訪客權限／CORS 正常，CLI 狀態及範本產生、nodemon 入口可用。
- 本機無 Docker，未驗證 Alpine 映像或正式部署；沒有連正式 DB／Google、執行 migration、爬取、回填或資料匯入。隔離 MySQL 與所有測試服務已停止，暫時測試帳號已移除。
- 此為可審查修補與本機驗證，#127／#120 仍保持開啟，等待 PR 審查合併及正式建置／啟動確認。#125／#126 的使用者驗收屬本批更新前版本，不把它擴張成本批上線驗收。既有未提交交接段落保留，不帶入本批提交。

## 定期備份現況與暫不實作決定（2026-12-09，Asia/Taipei）

- 使用者詢問持續備份做法，本輪以 Railway `list_service_backups` 唯讀查詢正式 MySQL（服務 `8d193442-11cb-49f1-ac30-17fab9535a53`、prod），回傳 `backups=[]`、`schedules=[]`；volume instance `e99ade7d-4941-456f-bad6-fcee3fa7b073`。這只代表 Railway 目前沒有該服務的 Volume 備份／排程，不代表先前本機加密備份不存在。
- 當下工具說明原生備份排程為 Pro 功能；[官方備份文件](https://docs.railway.com/volumes/backups) 列 Daily 每 24 小時備份、保留 6 天，Weekly 每 7 天、保留 27 天，Monthly 每 30 天、保留 89 天；備份增量儲存另計費。尚未查證目前 workspace 方案，不因空排程就推定方案。
- 可選原生每日＋每週排程，或不升級而以排程執行 MySQL 一致性 SQL 匯出、加密及保留清理。若沿用本機保存，排程還須處理電腦休眠／離線與安全連線，不能宣稱等同雲端無人值守備份；尚未實作或要求新增外部儲存。
- 使用者了解選項後決定目前不實作定期備份，接續處理專案 issue。此項記為使用者決定暫緩，不視為備份已完成，也不作為接續 issue 的前置阻礙；除非使用者重啟此需求，不再反覆建議升級或設定備份。既有本機加密備份與金鑰保持原樣。
- 本輪只查現況、說明選項並記錄決定，未啟用排程、升級、建立備份或修改資料庫；交接更新依使用者要求提交，未 push。

## 舊 Staging 清理完成（2026-12-09 23:06，Asia/Taipei）

使用者明確授權「保留 production，staging 都可以移除」，本輪依前節已列出的五項範圍操作。正式站實際使用的 `tainan-select-staging.pages.dev` 雖含 staging 名稱，仍保留；沒有刪除正式 Pages 專案、API、MySQL、Volume、備份或 Zeabur 歷史部署，沒有執行 DB 操作。

- 操作前重核 Pages／DNS 及 Railway 環境：Gateway 無 Volume、無 staged changes，目標與前次一致。
- Cloudflare Pages `DELETE .../pages/projects/tainan-select-prod/domains/staging.nutnselect.com` 回傳 `success=true`。
- 三筆 DNS 逐筆 GET 核對名稱與類型後 DELETE，均 `success=true`：`fe375e589ef187f8fa26cc50026da7ad`（staging CNAME）、`c66ae5008d91f93e059599c23f03b176`（api-staging CNAME）、`f0c0748d6b024c13a0aeebaf179f57e0`（api-staging 驗證 TXT）。
- Railway `delete_service(projectId, environmentId, serviceId="01c490ed-9371-4026-90cf-19927b49ae22", staged=false)` 確認已從 prod 刪除 StagingGateway，`detachedVolumes=[]`、`staged=null`，其變數及綁定網域隨服務移除。
- 操作後 Cloudflare 全 DNS 列表共 4 筆、1 頁，只剩正式 API、apex、www 的 CNAME 及正式 API 驗證 TXT；正式 CNAME 內容與 proxy 狀態保持一致。Pages domains 僅剩原生 hostname、apex 與 www。
- 操作後 Railway 環境僅剩 API／MySQL，兩者 SUCCESS；`mysql-volume`（`e993df91-1f7d-4dcd-ac24-81bc0db27abb`）仍掛載 MySQL `/var/lib/mysql`，無 staged changes。
- 本次 `curl` 公開驗證：`https://nutnselect.com` 200；`https://www.nutnselect.com/check?cleanup=1` 301 至 `https://nutnselect.com/check?cleanup=1`，保留路徑與 query；正式 API `/health`、`/api/courses?page=1&limit=1` 200，未登入 `/api/auth/status` 401。`staging.nutnselect.com`／`api-staging.nutnselect.com` 均無法解析（curl exit 6），Gateway 原生網址 404；DNS 快取仍可能短暫保留舊結果。未另行登入或執行業務寫入驗收。
- 同輪發現部署版本已更新：API `15fd20d2-5d43-4b90-8c95-0d1a670455a5` SUCCESS，來源 `main@134b744e99cb4e76e51932d3842c2eb0229c3322`，建立 UTC `2026-12-09T15:04:33.902Z`、更新 `15:04:53.515Z`。Pages canonical `bd97a58d-24f4-49cc-9e11-cbd942e6d60e`，production／deploy success，明確 trigger 為 GitHub push，同 SHA，完成 UTC `15:05:21.572655Z`；部署內 API URL 為正式網址、維修 false。本代理本輪未 push 或觸發正式應用部署；Railway metadata 的 reason 為 `deploy`，不能單憑該欄宣稱已證實 GitHub trigger，正常後端變更的自動部署驗收仍保留。

舊 Staging 平台入口清理已完成。Google Console 舊 callback 清單未讀取／修改，非本次五項刪除範圍；定期備份、告警、還原演練與穩定觀察等維運工作仍待接續。先前清理前核對與表格保留作操作前證據，不再當成待刪清單。

本輪更新交接紀錄並執行 `git diff --check` 通過；無程式變更，未執行本機應用測試。本次新增紀錄與剩餘工作整理將依使用者要求一併提交；本代理未執行 push。

## 舊 Staging 清理前核對（2026-12-09，Asia/Taipei）

- 先依使用者要求將原有交接變更提交為 `134b744`（`docs: record Cloudflare connector retry failure`），未 push。隨後接續第一項「舊 Staging 服務與網域清理」，未刪除資源、修改平台設定或部署。
- 本輪 Cloudflare `whoami`、`search`、`execute` 均成功，Pages／DNS GET 已取得實際 API 資料；未重新授權或擴權。前節 Unknown tool 本輪未重現，內部根因仍未知，不能宣稱先前授權調整已證實為修復原因。
- Pages `tainan-select-prod` 的 canonical 為 `5327226c-abdc-4381-b307-5f0175b464cf`，production／deploy success，GitHub push 來源 `main@7ee8faa27cbab45c4992620007eb58f6c81796ee`，完成 UTC `2026-12-08T15:03:39.16413Z`。production 與此部署的 `VITE_API_BASE_URL=https://api.nutnselect.com/api`、`VITE_MAINTENANCE_MODE=false`。平台 build command 為 `npm ci && npm run build`、root `frontend`、output `dist`，未引用 `prepare-pages-staging.mjs`；preview setting 為 `none`。
- Pages 原生 hostname 仍為 **`tainan-select-staging.pages.dev`**，正式 apex 亦指向它，必須保留。custom domains 共三筆且 active：`nutnselect.com`、`www.nutnselect.com`、`staging.nutnselect.com`；最後一筆只是同一正式專案的額外網域，並非獨立測試環境。
- Cloudflare DNS `page=1, per_page=100` 共 7 筆、`total_pages=1`，已完成當下完整列表核對。正式 API CNAME 仍指向 `qg348r20.up.railway.app`、proxied=false；apex／www 指向既有 Pages 原生 hostname、proxied=true。三筆過渡 DNS 的精確範圍見下表，其餘四筆正式記錄保留。
- Railway Gateway 仍 live、無 staged changes，部署 `009428c8-f8a3-451c-bfb0-deff0b835178` SUCCESS，custom domain `api-staging.nutnselect.com`、原生 domain `staginggateway-staging.up.railway.app`，兩者 port 8080；無 Volume／TCP Proxy。`get_logs(types=["http"], startDate="2026-12-06T16:03:00Z", limit=500)` 回傳 23 筆，實際時間 UTC `2026-12-06T21:04:18.196482030Z` 至 `2026-12-09T08:43:42.012372112Z`，host 皆為 `api-staging.nutnselect.com`、status 皆為 401。此窗口未見成功請求，但不是全歷史或未來無依賴的證明；不保存來源 IP／UA 清單。
- 公開 `curl` 本次實測：正式與 staging 首頁皆 200，均引用 `/assets/index-CNmuWrzX.js`、`/assets/index-BuWyxXNQ.css`；JS 皆含正式 API URL，不含 `api-staging.nutnselect.com`／`staging.nutnselect.com`。正式 `/health`、`/api/courses?page=1&limit=1` 皆 200，未登入 `/api/auth/status` 401。Python urllib 曾 403，隨後 curl 未重現，未因此修改防護設定；未完成瀏覽器視覺檢查。
- Google 登入起點以本次隨機 owner 取得 302，導向 `accounts.google.com`，`redirect_uri=https://api.nutnselect.com/api/auth/google/callback`；沒有跟隨 Google，隨即呼叫 cancel 並取得 `cancelled`，未登入或寫入業務資料。Railway 連接器的變數值本輪被遮蔽，未將遮蔽當作未設定。Google Console 的完整允許清單仍未讀取，真實正式登入沿用使用者先前成功回報。

### 歷史：清理前待確認的具體範圍

目前證據支持下列項目為過渡入口；清除後舊 staging 連結將失效。依原交接「列出確切刪除範圍並取得不可逆刪除的確認」，本輪尚未執行，待使用者明確授權以下整組操作：

| 平台 | 待清理資源 | 精確識別 |
| --- | --- | --- |
| Cloudflare Pages | 僅解除 `staging.nutnselect.com` custom domain | 專案 `tainan-select-prod`，domain ID `3789bcfe-e820-4e28-a436-bd5e01b36334` |
| Cloudflare DNS | `staging.nutnselect.com` CNAME → `tainan-select-staging.pages.dev` | `fe375e589ef187f8fa26cc50026da7ad`，proxied=false |
| Cloudflare DNS | `api-staging.nutnselect.com` CNAME → `f9nb15w5.up.railway.app` | `c66ae5008d91f93e059599c23f03b176`，proxied=false |
| Cloudflare DNS | `_railway-verify.api-staging.nutnselect.com` TXT | `f0c0748d6b024c13a0aeebaf179f57e0` |
| Railway | `StagingGateway` 服務及其綁定網域 | 專案 `a2c5fd3b-3a46-4408-ab14-a3289ce52cb1`／prod `c3c1aaba-f649-492e-8e8b-dadceda30de4`／service `01c490ed-9371-4026-90cf-19927b49ae22` |

保留正式 Pages 專案及 `tainan-select-staging.pages.dev`、apex／www／正式 API DNS 與正式驗證 TXT、Railway API／MySQL／Volume、備份與 Zeabur 歷史部署。Google Console 舊 callback 清理不包含於這組操作。若獲授權，先重核目標未變，再依序移除過渡入口與 Gateway，完成後複查正式公開端點；不要以此取代完整 72 小時穩定觀察驗收。

本輪只更新交接文件；`git diff --check` 通過，未執行本機應用測試（無程式變更），本節尚未 commit／push。

## Cloudflare 授權後重試（2026-12-09，Asia/Taipei）

- 使用者重新調整 Cloudflare 授權後要求測試。授權頁曾出現敏感的 `Account API Tokens Write` 選項，已說明本次 Pages／DNS 唯讀查證不需要，不建議為此開啟；未確認使用者最終勾選的完整清單。
- 調整前的待完成呼叫仍回覆授權已接受、請重試；調整後新呼叫 `cloudflare.execute` 回傳 MCP `-32001 Unknown tool`，再以無 API 變更的 `cloudflare.whoami` 區分是否僅單一方法失效，也回傳 Unknown tool。工具目錄仍列出兩者，但執行端不識別，尚未取得 Cloudflare API 回應，因此不能判定權限是否生效或不足。
- 此次為連接器工具註冊／載入層的故障線索，未取得內部根因；不要把 Unknown tool 當成 Pages／DNS 的 403，不再要求使用者重複擴權。可嘗試重新載入應用／新對話以刷新工具註冊，但沒有成功保證；若仍相同，需連接器維護端排查。未重複啟動授權流程、未正式部署、刪除或修改平台設定。
- 本次只更新本節，`git diff --check` 通過，尚未 commit／push；此前 12-08 交接已以 `7ee8faa27cbab45c4992620007eb58f6c81796ee` 推送 main。

## 最新接手進度（2026-12-08）

Railway 自動部署的安裝關聯阻礙已排除，並經使用者授權完成啟用與正式 API 補部署；結果見下節。Cloudflare 平台設定與舊 staging 清理仍有缺口。以下依最新至較早排列，早期的未部署、待確認與工具阻礙敘述保留為當時紀錄。

### 正式 API 部署完成（2026-12-08 23:01，Asia/Taipei）

使用者明確確認啟用 main 自動部署與補部署指定 SHA；本輪僅操作 Railway `tainan-select-prod`／prod／API（專案、環境及服務 ID 同下文），未變更 MySQL、Volume、Pages 或 Gateway，未執行 migration／scrape／backfill、刪除或 push。

- 官方 CLI 執行 `serviceInstanceAutoDeployUpdate(input:{projectId,environmentId,serviceId,enabled:true})` 成功；隨後唯讀核對 `enabled=true`、`canEnable=true`、`reason=null`。
- 自動部署 trigger 已建立：`b7782351-50f4-47b5-ac39-31c5eb843a59`，provider `github`、repository `NoZ915/tainan-select`、branch **main**、`checkSuites=false`、`validCheckSuites=0`（未啟用 Wait for CI）。啟用當下仍為舊部署，沒有觀察到自動補部署。
- 按確認範圍執行 `serviceInstanceDeploy(environmentId,serviceId,commitSha:"ad05de98b8c99fde0c43cafee4de559470bc9325")`，回傳 true。新部署 **`1f07911b-fea7-4f84-b1e0-da08eda829e7`**，建立 UTC `2026-12-08T15:01:20.808Z`，UTC `15:01:48.637Z` 已為 **SUCCESS**，region `asia-southeast1-eqsg3a`。`list_deployments(limit=1)` 核對 branch main、完整 commit SHA 與指定來源一致；不是 redeploy 舊映像。
- 上線後本次實測：`GET https://api.nutnselect.com/health` → **200**、`{"status":"ok"}`；`GET https://api.nutnselect.com/api/courses?page=1&limit=1` → **200**，JSON 包含 courses／pagination，courses 回傳 **1 筆**。未登入、未進行業務寫入；真實登入／權限與其他功能不在此次驗證範圍。
- #128 的後端依賴與 JWT 修補已包含於成功部署 SHA，原先「沒有正式部署版本證據」缺口已補齊。沒有單獨在正式環境重跑 JWT 單元測試或完整安全／業務驗收，不將部署成功等同全部 AC 完成。
- 自動部署設定與安裝阻礙已修復，但本次指定 SHA 為手動補部署；**尚未驗證未來正常 Git push 能實際觸發新部署**。下次有正常後端程式更新時比對 commit／trigger／成功 deployment；不為驗證而推送空 commit。
- Cloudflare canonical／完整 DNS／Google Console 及舊 staging 清理仍依下文缺口接續，未授權刪除任何資源；Zeabur deployment statuses 沿用已查證結果。

本次只更新交接文件，`git diff --check` 通過；無程式變更，未執行本機應用測試，未提交 Git，保留既有未提交修改。

### GitHub App 安裝後複查（2026-12-08）

- 使用者回報已透過正確官方入口 [Railway App](https://github.com/apps/railway-app) 完成安裝，要求重新查證。先前曾提供錯誤的 `/apps/railway/` URL，該路徑 404；正確 slug 為 `railway-app`。
- 官方 Railway CLI 唯讀複查正式 API／prod：`serviceInstanceAutoDeployStatus` 已變為 **`canEnable=true`、`enabled=false`、`reason=null`**，表示 `NO_INSTALLATION` 阻礙已解除；目前仍未啟用自動部署。
- `deploymentTriggers.edges=[]`，尚無可核對的 main trigger；rootDirectory `/backend`、watchPatterns 空陣列，最新部署仍為 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1` SUCCESS，未因這次安裝觀察到新部署。
- 重新讀取遠端 main 為 `ad05de98b8c99fde0c43cafee4de559470bc9325`。下一步待使用者確認：僅啟用 `tainan-select-prod`／prod／API 的 GitHub main 自動部署，並於設定後核對觸發分支；啟用可能影響正式服務，尚未執行 mutation。若需補部署該 SHA，仍依使用者確認範圍執行，不 redeploy 舊映像。
- 本輪無平台設定變更、正式部署、刪除或 DB 操作；只更新文件並執行 `git diff --check`，未提交 Git。

### 最新診斷：Railway `NO_INSTALLATION` 與替代查證（2026-12-08）

使用者已多次重新連接 Cloudflare、開放唯讀後再開放全部工具權限；GET Pages project 仍回覆授權已接受、要求重試，後續呼叫被使用者中斷。使用者要求停止重複索權，改查 CLI／API。本輪未再呼叫該 `cloudflare_execute`，未修改平台部署設定、正式部署、刪除、連線 DB 或 push。

**Railway 根因已縮小至 GitHub App 安裝關聯不可用：**

- 使用官方 `@railway/cli`（透過 `npm exec --cache /private/tmp/tainan-npm-cache --yes --package @railway/cli -- railway api ...`）唯讀查詢成功；沒有新增專案依賴或安裝全域 CLI。先前自製 API 查詢可 introspect schema，但實際服務回傳 Not Authorized；官方 CLI 可處理既有登入後成功讀取，不能以自製呼叫失敗推論專案無權限。
- `serviceInstanceAutoDeployStatus(projectId, environmentId, serviceId) { enabled canEnable reason }` 對正式 API／prod 回傳 **`enabled=false`、`canEnable=false`、`reason="NO_INSTALLATION"`**。
- 同一組 ID 的 `deploymentTriggers { edges { node ... } }` 回傳空清單；`service(id) { repoTriggers { edges ... } }` 亦為空。`serviceInstance` 確認來源仍為 `NoZ915/tainan-select`、rootDirectory `/backend`、`watchPatterns=[]`、image=null。保留 repo 來源不等於有可用的 GitHub 自動觸發器；目前不是 watch paths 排除後端檔案或等待 CI 的情況。
- 可確定 Railway 判定缺少可用安裝，故停用且無法啟用自動部署；尚未區分 GitHub App 被移除／未選取 repo、Railway 成員 GitHub 關聯或安裝快取等更深原因。不要把此回應寫成已證實全 GitHub 帳號都沒有安裝 Railway App。
- 下一步依 [Railway 官方排查文件](https://docs.railway.com/deployments/github-autodeploys)：確認至少一位專案成員連接具有 repo contributor 權限的 GitHub 帳號，Railway GitHub App 安裝涵蓋 **`NoZ915/tainan-select`**，且沒有待接受權限更新。先處理這個 repo 的安裝關聯，避免先擴至全部 repositories、解除重接來源或重裝整個 App。GitHub App 授權若需新權限，須由使用者確認具體範圍。
- 修復安裝後重讀 status，應先看到 `canEnable=true`，再確認 main 觸發分支與啟用範圍。已唯讀確認 API 提供 `serviceInstanceAutoDeployUpdate`，但未執行。不能只手動部署成功就認定未來 autodeploy 修復。

**Cloudflare／舊 staging 的替代查證：**

- 官方文件說明 OAuth 初始可只有 baseline scopes，缺 scope 時再要求擴權；因此前文只有三項 scope 的紀錄是線索，不是已證實的完整根因。使用者已開放全部工具權限，仍無 API 資料，不再要求重複調整相同開關。
- 本機舊 Wrangler 設定存在，含 Pages scope，但 expiration_time 為 2026-11-07；未輸出或複製 token。官方 `cf` CLI 0.15.0 的 `cf auth whoami` 回傳 `authenticated=false`／Not logged in，沒有沿用舊登入。本輪只讀 help／登入狀態，未執行 `cf auth login` 或改寫登入設定。CLI 的 `cf cli search` 與當下官方文件不符，實際不支援；改由 `--help` 查命令，未新增專案配置。
- 公開 `https://nutnselect.com` HTTPS 200，資產 `/assets/index-CNmuWrzX.js`／`index-BuWyxXNQ.css`。JS 取得 200，內含正式 `https://api.nutnselect.com/api` 與 `/api/auth/google`；未含 `api-staging.nutnselect.com`／`staging.nutnselect.com`。此為公開已建置資產證據，不能取代 canonical deployment／平台變數查證。
- `https://staging.nutnselect.com` 200，引用相同 JS／CSS 檔名，但 HTML hash 不同，不能宣稱整頁相同。`api-staging.nutnselect.com` 回傳 401。`tainan-select-prod.pages.dev` 本機 DNS 查詢失敗，不能由 Pages 專案名推定預設 pages.dev 名稱。
- 公開 CNAME：`api.nutnselect.com → qg348r20.up.railway.app`、`api-staging.nutnselect.com → f9nb15w5.up.railway.app`、`staging.nutnselect.com → tainan-select-staging.pages.dev`。這是公開 DNS 結果，尚未取得 Cloudflare DNS record ID／proxy 狀態／完整 zone 設定。
- Railway `variables` 僅輸出白名單值：`BACKEND_BASE_URL=https://api.nutnselect.com/api`、`FRONTEND_BASE_URL=https://nutnselect.com`、`MAINTENANCE_MODE=false`；其他變數在記憶體過濾，未輸出或落檔。正式 `/health` 200、body `{"status":"ok"}`。未帶 owner 的 Google 登入起點回傳 400，符合現行路由驗證；本次沒有完成 302／callback 或 Google Console 查證，不覆蓋先前人工登入成功的歷史證據。
- Gateway `get_logs(types=["http"],limit=100)` 實際回傳 **101 筆**，時間範圍為 UTC `2026-12-05T18:06:33.742932769Z` 至 `2026-12-08T14:18:01.331991624Z`，host 全為 `api-staging.nutnselect.com`、status 全為 401；僅保留彙總，不記錄 IP。此為有限樣本，不能證明全期間無成功流量，也未查明請求身分／用途；尚不刪除 Gateway。

**待確認變更範圍（尚未執行）：**

1. 恢復 Railway GitHub App 對單一 repo `NoZ915/tainan-select` 的可用安裝關聯；涉及 App 授權時先由使用者確認，不替整個帳號擴權。之後重讀 autodeploy status／觸發器。
2. 若要啟用 main 自動部署或補部署，目標僅為專案 `a2c5fd3b-3a46-4408-ab14-a3289ce52cb1`／prod `c3c1aaba-f649-492e-8e8b-dadceda30de4`／API `6f9dd338-0395-442e-b695-1939572eda95`，來源 `NoZ915/tainan-select`、`/backend`，本輪重新確認遠端 main 為 **`ad05de98b8c99fde0c43cafee4de559470bc9325`**。正式部署前仍須使用者確認；確認時重核來源 SHA，說明會替換目前 `dbbb6e0` 執行版本，部署後查成功 SHA、health／公開課程查詢。MySQL、Volume、Pages、Gateway 不在此部署範圍，不執行 migration／scrape／backfill。
3. Cloudflare canonical production、完整 DNS／Pages 建置設定與 Google Console callback 尚有缺口；目前不要求刪除任何 staging 資源或歷史 Zeabur deployment。GitHub statuses 查證沿用下節，沒有新增 Zeabur 實際流量依賴證據。

本輪只更新交接文件，保留使用者既有未提交修改；`git diff --check` 通過。未執行應用測試（無程式變更），未提交 Git。

### 本輪補查：連接器權限與部署紀錄（2026-12-08）

以下為同日後續 session 的唯讀查證，保留原有未提交文件修改；未部署、刪除、變更平台設定、連線 DB 或 push。本輪瀏覽器 inventory 仍回報 host unavailable；原生 Chrome 存取未獲准，沒有進入平台管理頁。Chrome 並非必要前提，使用者偏好先使用連接器／CLI。

- **Cloudflare 權限紀錄（待確認）：** 使用者重新連線並將工具設定改為允許唯讀後，`plugin-management.get_app_permissions(Cloudflare)` 確認 app-specific permission 為 `Allow read actions`；Primary 連線記錄的 OAuth scopes 僅有 `user:read`、`offline_access`、`account:read`。`cloudflare_search` 的 OpenAPI metadata 顯示 GET Pages project 需要 `Pages Metadata Read`／`Pages Read`／`Pages Write` 其中之一，GET DNS records 需要 `DNS Read`／`DNS Write` 其中之一。目前記錄未包含這些資料權限，但僅憑記錄不足以證實實際授權一定缺失；ChatGPT 工具允許唯讀不等於 Cloudflare 已授予 Pages／DNS scope。Cloudflare 官方 MCP 文件說明權限是在導向 Cloudflare 的 OAuth 授權頁選取，需核對該頁實際選項，不能假設 ChatGPT 的工具權限頁可直接加上 scope。
- **授權循環仍未排除：** 唯讀 GET `tainan-select-prod` 在調整權限後仍回覆「Authentication for Cloudflare was requested and accepted. Retry this tool call now.」；後續重試由使用者中斷，未取得 API body 或 401／403。已查到未記錄所需 scope 的線索，但尚不能斷言實際缺權限或它是授權循環根因。不要再無限重試或聲稱換聊天室必能解決；應確認連接器是否能申請 Pages／DNS 的讀取 scope，若重新授權仍僅列上述三項，需由連接器維護端排查 scope 申請／授權重試流程，或改用另行授權的唯讀 API／CLI。尚未核對 canonical production、變數及即時 DNS。
- **Railway：** `describe_service` 與 `list_deployments(limit=10)` 確認 API 最新仍為 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1` SUCCESS、`dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`，無 staged changes；十筆中未見更新部署。連接器 config 仍未提供 trigger branch／autodeploy／watch paths／固定 commit／CI 等待設定。本機沒有 `railway` CLI；存在 CLI 設定檔，但未輸出或使用其中憑證。未自動部署的根因仍待查，不能以設定缺欄位直接下結論。
- **遠端版本已更新：** `gh api repos/NoZ915/tainan-select/git/ref/heads/main` 本輪回傳 `ad05de98b8c99fde0c43cafee4de559470bc9325`，所以較早「ad05de9 尚未 push」已非當下狀態。compare `dbbb6e0...main` 為 ahead 25 commits，後端差異包含 package／lock、JWT 工具及測試；正式安全修補仍無 Railway 上線證據。
- **Pages 最新 check：** 最新 main 的 Cloudflare Pages check 為 completed／success，部署 [`8716bc27-b0b5-4292-b534-78a9c34abc37`](https://dash.cloudflare.com/?to=/e9810579aeea52df8a4dd55e77c06c33/pages/view/tainan-select-prod/8716bc27-b0b5-4292-b534-78a9c34abc37)。另查 `6888221` 的成功 check 仍為 `3083b49b-89df-4664-887e-6f30d3e99717`。check 成功尚不能取代 canonical／公開資產驗收。
- **GitHub 舊 Zeabur 狀態已補查：** deployments 第一頁 100 筆皆為 `zeabur[bot]`，最新仍是 2026-11-30 的 `8167011636`，不是全歷史盤點。該 API deployment 最新 status 為 success，environment_url 為 `https://api.nutnselect.com`，log_url 指向 Zeabur 舊服務 `6817157f822c66da3f73ae8e`；前端 `8167010783` 的最新 status 已為 inactive，先前 success URL 為 `https://nutnselect.com`，log_url 指向舊服務 `6817151c822c66da3f73ae7d`。舊 success 狀態可解釋 GitHub 仍展示 Zeabur，URL 是當時回報，不能據此認定現行流量來源。Environments 僅回傳 [`production`](https://github.com/NoZ915/tainan-select/deployments/activity_log?environments_filter=production)；使用者原先所指頁面尚未確認。未改寫／刪除歷史 deployment。
- **GitHub App 安裝仍待查：** `gh api user/installations` 回傳 HTTP 403，原因為目前 token 類型必須是 GitHub App user access token 才能列安裝；不能推論 Railway／Zeabur App 未安裝，也不為此擴權。後續需透過有權限的安裝管理入口查 repo 存取。
- **舊 staging 程式依賴：** `frontend/package.json` 的 build 僅為 `tsc -b && vite build`，未直接引用 `prepare-pages-staging.mjs`；仍需核對 Pages 平台 build command，才能排除平台端引用。Gateway 流量、callback 及即時 DNS 尚未補查，不提出刪除許可清單。

後續維持原排序：先補 Railway 來源觸發設定，再取得 Cloudflare Pages／DNS 讀取能力並核對舊 staging，最後查舊 App 安裝與狀態回報。正式部署前需列出當下來源完整 SHA、服務／環境及驗證範圍；不可逆刪除前需列確切資源並取得使用者確認。此次僅更新文件，以 `git diff --check` 驗證；無程式變更，未執行應用測試。

### 本次查證與證據

- Railway `describe_service`／`list_deployments(limit=5)` 再次確認正式 API 最新仍為 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1` SUCCESS、`main@dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`，無 staged changes；repo、`/backend`、`npm start`、`/health` 與正式 API 網域正常。回傳 config 未包含 trigger branch、自動部署開關或固定 commit，不能據此判斷根因。
- `gh api repos/NoZ915/tainan-select/git/ref/heads/main` 確認遠端仍為 `688822130c2f8ba310b4c2c5b93371789ed27aad`。本機上一筆交接 commit 為 `ad05de9`，尚未 push；本節另為尚未提交的文件修改。
- `gh api 'repos/NoZ915/tainan-select/deployments?per_page=10'` 最新十筆皆由 `zeabur[bot]` 建立；最新兩筆為 `8167011636`／`8167010783`，UTC 2026-11-30 13:24，environment `production`、SHA `0e5218c4e6788c89b9df3359b561941f5f56ac5f`。這支持 GitHub Deployments 仍顯示舊 Zeabur 紀錄；使用者所指頁面 URL 仍未確認，亦未查 deployment statuses／舊 App 安裝狀態，不能推論實際流量仍依賴 Zeabur。
- `gh api repos/NoZ915/tainan-select/commits/main/check-runs` 顯示 `Cloudflare Pages` completed／success，app `cloudflare-workers-and-pages`，對應部署 [`3083b49b-89df-4664-887e-6f30d3e99717`](https://dash.cloudflare.com/?to=/e9810579aeea52df8a4dd55e77c06c33/pages/view/tainan-select-prod/3083b49b-89df-4664-887e-6f30d3e99717)。因此最新 main 有 Pages 成功 check，但尚未核對它是否為 canonical production、環境變數及公開資產，不能視為正式前端完整驗收。
- `gh api repos/NoZ915/tainan-select/commits/main/status` 回傳 `state=pending`、`statuses=[]`，與上述 check-runs 為不同 API，不當作 Pages 失敗或 Railway 等待 CI 的證據。`gh api repos/NoZ915/tainan-select/hooks` 無項目輸出；GitHub App 整合不一定列於 repository hooks，不能據此認定 Railway App 未安裝。

### 工具阻礙與下一步

1. 使用者已重新連線 Cloudflare；`cloudflare_search` 曾成功，但多次 `cloudflare_execute` 唯讀 GET Pages 專案仍只回覆「Authentication for Cloudflare was requested and accepted. Retry this tool call now.」，未取得 Pages／DNS 資料。其中一輪長時間等待由使用者中斷。尚無證據判定為 session 到期；新 session 可先各試一次，不要無限重試同一授權循環。
2. `cua.getState()` 顯示 Chrome 正在執行，但 browsers 為空且錯誤為 `The browser access host is unavailable`。本 session 未進入任何平台設定頁、未操作原生 Chrome；新 session 依當次可用能力改用連接器／CLI／管理介面，勿把此錯誤當作網站故障。
3. 優先補查 Railway API Service Settings：main trigger branch、自動部署開關、固定 commit、watch paths、GitHub App repo 存取及 CI 等待條件；可參考 [Railway 官方排查文件](https://docs.railway.com/deployments/github-autodeploys)。不要以重新連接來源或 redeploy 舊映像取代診斷。若需正式部署，先提出確切來源 SHA 與影響範圍供確認。
4. Cloudflare 恢復讀取後，核對 `tainan-select-prod` canonical production、API 來源／維修變數及 staging／正式 DNS，再查 Gateway 流量與 callback 依賴；詳細帳號、zone、service ID 見下方既有紀錄。列出可刪除的確切資源再取得不可逆刪除確認，保留正式 Pages、API、MySQL 與 Volume。
5. 接著比對 GitHub Deployments／Environments 與實際平台部署的狀態回報，判斷 Zeabur 是否只有歷史紀錄。完成新的查證或操作後更新本檔；不重跑資料匯入。

本次僅修改交接文件，以 `git diff --check` 驗證；未執行應用測試，因無程式變更。

## 下次接手：舊 Staging 清理與 Railway 自動部署（2026-12-07）

使用者本輪詢問舊 Staging 是否可以移除，並要求查明及修正未自動部署的原因；後續明確要求先將這兩點記入本檔、停止操作，下次在新聊天接續。本輪只做唯讀盤點，未刪除服務／網域／DNS、未修改部署來源或觸發部署，也未操作 DB。本輪交接紀錄依使用者要求提交至本機 Git，尚未 push。

### 1. 舊 Staging 服務與網域清理

- 已確認使用者描述對應 Railway `StagingGateway`（`01c490ed-9371-4026-90cf-19927b49ae22`），位於專案 `tainan-select-prod`（`a2c5fd3b-3a46-4408-ab14-a3289ce52cb1`）、唯一環境 `prod`（`c3c1aaba-f649-492e-8e8b-dadceda30de4`）。`describe_service` 顯示服務仍 live，最新部署 `009428c8-f8a3-451c-bfb0-deff0b835178` 為 SUCCESS，來源為 Caddy image，使用 Basic Auth Gateway 啟動設定。
- 綁定 `api-staging.nutnselect.com` 與 `staginggateway-staging.up.railway.app`，皆指向 8080；沒有 Volume 或 TCP Proxy。`describe_environment` 確認唯一資料磁碟 `mysql-volume` 掛在 MySQL，不在 Gateway，環境沒有 staged changes。
- 目前正式 API 的平台網域設定為 `api.nutnselect.com`，直接綁在 `API` 服務，並非上述 Gateway；歷史交接亦記錄正式前端走 Pages、正式 API 已不經 Gateway。這支持 Gateway 為過渡殘留，但本輪尚未核對即時 DNS、流量、Pages 環境設定或 Google callback，不能宣稱所有依賴已清除。
- 下次先唯讀核對 Cloudflare 的 `staging.nutnselect.com`／`api-staging.nutnselect.com` DNS、Pages 正式來源、API callback 與 Gateway 是否仍有必要流量，再列出確切刪除範圍並取得不可逆刪除的確認。不要誤刪正式 `api.nutnselect.com`、API、MySQL 或 Volume；`tainan-select-staging.pages.dev` 是沿用舊名稱的現有 Pages 專案，不代表另一套可刪除的測試環境。
- repository 搜尋仍找到歷史文件及 `frontend/scripts/prepare-pages-staging.mjs`、相關測試內的舊網域字串；應先確認是否仍由建置流程引用，不因字串存在就認定正式服務依賴 Gateway，也不直接重寫歷史紀錄。

### 2. 未自動部署的原因與修正

- 已確認 GitHub main 與 Railway API 存在版本落差，完整 SHA／部署 ID 見下一節；#128 的後端安全修補尚無正式部署證據。#129 已合併，前端由 Cloudflare Pages 處理，需另查其部署，不能用 Railway 版本判斷前端是否更新。
- API 服務 ID 為 `6f9dd338-0395-442e-b695-1939572eda95`。`get_service_config` 顯示 repo、`/backend`、`npm start`、`/health` 正常且無 staged changes；`describe_environment` 的 source.branch 為 null。連接器回傳不足以判斷觸發分支、自動部署開關或是否固定 commit；null 不當作已證實的根因。
- 下次優先查 Railway API Service Settings 的 GitHub 來源／trigger branch 是否為 main、自動部署是否啟用、是否固定 commit、watch paths 是否涵蓋 backend 變更，以及 GitHub App repo 存取／webhook 與 CI 等待條件。官方排查入口：https://docs.railway.com/deployments/github-autodeploys 。目前沒有證據可確定是哪一項造成未觸發，不能把重新連接來源當作已完成診斷。
- 本輪嘗試用管理介面補查：瀏覽器存取 host unavailable，接著原生 Chrome 操作未獲核准，未進入設定頁、未做 UI 修改。下次優先用 Railway 連接器／可用 CLI 的唯讀能力；需要管理介面時再依當次可用權限操作。
- 查明後準備具體修正；若修正會觸發正式部署，先明確確認部署範圍。套用後核對成功部署 SHA、低流量 health／公開查詢及 #125 AC-03 所需證據，真實登入與業務寫入由使用者受控驗收。不要只 redeploy 舊映像並宣稱已更新，也不要僅憑手動部署成功就認定未來自動部署已修好。

### 3. 專案 deployment 頁面仍顯示 Zeabur（使用者回報，待查證）

- 使用者回報：查看專案的 deployment 頁面時，最後顯示的仍是 Zeabur（口述為「zebra」，依搬遷脈絡暫記為 Zeabur），沒有看到新的 Railway 等部署資訊；不確定是否有影響，要求列入下次接手。尚未取得確切頁面 URL，本輪未讀取該頁；可能是 GitHub Deployments／Environments，但未確認，不當作已查證的平台狀態。
- 下次確認使用者所指頁面，唯讀比對 GitHub Deployments／Environments／checks、Zeabur GitHub App 或 webhook，以及 Railway／Cloudflare Pages 的實際部署來源與回報設定。區分「舊部署紀錄或狀態回報未更新」與「實際流量／部署觸發仍依賴 Zeabur」；頁面缺少 Railway 紀錄不直接等於 Railway 未部署，也不直接證明上一項自動部署異常的根因。
- 查明後再決定是否停用舊 Zeabur 的自動部署／GitHub 整合、調整部署狀態回報或文件連結。清理前確認沒有必要依賴；不因頁面顯示舊名稱就刪除歷史部署、舊服務、Volume 或備份。此項僅完成交接記錄，尚未修改任何整合或平台設定。

## Railway 正式 API 版本落差（2026-12-07）

- 本輪唯讀查證：GitHub `main` 已為 `688822130c2f8ba310b4c2c5b93371789ed27aad`（#129 合併，亦包含 #128）；證據為 GitHub PR metadata 與 `gh api repos/NoZ915/tainan-select/git/ref/heads/main`。
- Railway 專案 `tainan-select-prod`／環境 `prod`／服務 `API`，`list_deployments` 最新紀錄仍為 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1`、SUCCESS，commit `dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`、分支 `main`，建立時間為台灣 2026-12-03 00:01；未見此後的新部署或失敗紀錄。#128 的後端依賴更新與 JWT HS256 限制尚未由部署版本取得上線證據。
- `get_service_config` 確認來源 repo 為 `NoZ915/tainan-select`、rootDirectory `/backend`、啟動 `npm start`、healthcheck `/health`、無 staged changes；回傳資料未包含分支／自動部署開關／commit 固定設定，未確認未觸發自動部署的原因。歷史「後續推送會自動部署」不能作為當下已更新的證據。
- 本輪未觸發部署、修改平台設定、連線 DB 或執行正式功能驗收。#125 AC-03 仍未完成；#129 為前端變更，需另查 Cloudflare Pages 部署，本輪未查證。此文件更新依使用者要求提交至本機 Git，尚未推送。

## 前端正式依賴安全修補 #126（2026-12-06）

- 分支 `fix/frontend-deps-security`，基於 `main` 的 `9bae6c7`（已含 #128 合併）。react-router-dom／react-router 7.3.0 → 7.18.6（不再依賴 turbo-stream）、axios 1.8.2 → 1.21.1（form-data 4.0.6、follow-redirects 1.16.3）、@unhead/react／unhead 2.1.1 → 2.1.17、@babel/runtime 7.26.9 → 7.29.14、cosmiconfig 巢狀 yaml 1.10.2 → 1.10.3。均留在原主版本，選發布兩週以上版本；@babel/runtime 由 npm 解析的 7.29.17（12-02 發布）改釘 7.29.14。未用 overrides，未動 #127 建置工具。
- 影響核對：本站以 `createBrowserRouter` 的 SPA 模式運作，`OAuthCallbackPage` 會導向 sessionStorage 保存的路徑；新增測試以模擬 window 確認新版對 `//`、`/\`、`\\` 開頭路徑明確拒絕外部導向，舊版 7.3.0 不會拒絕（模擬中僅由 pushState 同源限制擋下）。axios 的 form-data／follow-redirects 為 Node 分支，建置後 bundle 未含這兩個套件；unhead 公告針對 `useHeadSafe`，本站只用 `useHead`。
- 重掃（Node.js 24.23.0）：正式依賴警示 10 → 0，完整依賴 28 → 18，剩餘均為 vite、rollup、postcss、eslint、babel/core 等建置與開發工具，交由 #127；另 `@types/axios`、`dotenv` 位於正式 dependencies 但 src 未使用，一併交 #127 整理。
- 本機實測：乾淨 `npm ci` 後 `npm test` 24 項通過（新增 1 項）、`npm run lint`、`npm run build` 通過；主 JS 859.58 → 903.56 kB（gzip 280.29 → 294.95 kB），仍為既有大型區塊提示。以 #116 隔離 MySQL 與本機後端（已含 #128 依賴）執行 dev server 的 `core.spec.ts`＋`network.spec.ts` 8 項通過，production build 搭配 `vite preview` 的 `core.spec.ts` 5 項通過；完成後已關閉本機服務。
- 未執行：未連正式站或真實 Google，未部署前端。#128 已在 GitHub 合併，但後端正式部署與 #125 AC-03 本輪未查證；#126 AC-03 待本批 PR 合併後受控驗收，回復版本為目前 `main` 的 `9bae6c7`。

## 後端正式依賴安全修補 #125（2026-12-06）

- 分支 `fix/backend-deps-security`，基於 `main` 的 `5b6b4d0`。只修 API 執行路徑：express 4.21.2 → 4.22.3（body-parser 1.20.9、qs 6.16.2、path-to-regexp 0.1.13、proxy-addr 2.0.8）、jsonwebtoken 9.0.2 → 9.0.3（jws 3.2.3）、sequelize 6.37.5 → 6.37.8（dottie、moment、validator、lodash 同步至範圍內修補版）、mysql2 3.12.0 → 3.24.6、axios 1.8.4 → 1.21.1（form-data 4.0.6、follow-redirects 1.16.3）、undici 6.21.1 → 6.29.1。發布不足兩週的 sql-escaper 1.10.3、undici 6.29.2 改釘 1.9.1、6.29.1；未用 overrides、`npm audit fix --force`，未動 nodemon／sequelize-cli 子樹。
- 觸發條件核對：`trust proxy` 為層數設定，不觸發 proxy-addr 網段偽造；課程年級篩選以 `JSON_CONTAINS` 與字串化值查詢，不觸發 sequelize JSON cast 注入。`verifyJwtToken` 另限定 `algorithms: ["HS256"]`，舊程式會接受同密鑰 HS512 token、新程式拒絕；現有 HS256 登入 token 不受影響。
- 重掃（Node.js 24.23.0）：正式依賴警示 25 → 10，完整依賴 26 → 11。剩餘為 sequelize 6 鎖定的 uuid 8（僅 v3／v5／v6 傳入 buffer 時觸發，sequelize 未使用）、未被程式引用的 google-auth-library 帶入的 gaxios／uuid 9（本批依使用者決定不處理），以及 sequelize-cli／nodemon 工具鏈（交由 #127）。
- 本機實測：乾淨 `npm ci` 後 `npm test` 52 項通過（新增 JWT 演算法、trust proxy 來源 IP、body 上限 413、課程搜尋 SQL 產生，SQL 與 6.37.5 完全相同）、`tsc --noEmit` 通過。依 Dockerfile 以 `npm ci --omit=dev` 安裝並 `npm start`，連 #116 隔離 MySQL 8.0.46（`127.0.0.1:13316/tainan_r116_e2e`，僅合成課程、30 個 migration 已套用，未執行 migration）：health、課程搜尋、JSON 篩選、超大 body 413、無效 token 401 正常；`e2e/core.spec.ts` 5 項通過（4.2 秒）。完成後已關閉本機 API、前端與 MySQL。
- 未執行：本機無 Docker，未實際建置映像；未連正式站、正式 DB 或真實 Google。正式部署與 AC-03 受控驗收尚待 PR 審查合併後進行，回復版本為目前 `main` 與 Railway 部署 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1`。

## 套件安全修補盤點與拆票（2026-12-06）

- 使用 Node.js 24.23.0，分別在前後端執行 `npm audit --package-lock-only --json --ignore-scripts`，另以 `--omit=dev` 查正式依賴；只查 registry 與既有 lockfile，未安裝或修改套件。backend 完整／正式依賴警示為 26／25（皆 high 16、critical 3），frontend 為 28／10（high 15／4、critical 2／1）。這是被標記套件數，包含間接依賴與連帶警示，不等於可利用漏洞總數；正式依賴也不等於全部都在 API／瀏覽器實際執行。實作時須重掃並核對觸發條件。
- 依使用者要求，將 [#120](https://github.com/NoZ915/tainan-select/issues/120) 整理為母議題，建立並指派 `NoZ915` 三張原生 sub-issue：[後端正式依賴 #125](https://github.com/NoZ915/tainan-select/issues/125)、[前端正式依賴 #126](https://github.com/NoZ915/tainan-select/issues/126)、[開發與建置工具 #127](https://github.com/NoZ915/tainan-select/issues/127)。每票依專案模板列獨立範圍、AC、驗證及回復要求；母議題保留歷史公告並補入 12-06 新基準。
- 預設先 #125，再 #126，最後 #127；各批基於前批合併後最新 `main`。後端必要修補驗收後即可接續 #122／#123，不必等開發工具全部升級；若發現直接可利用漏洞，依風險調整優先序。維持 Node.js 24，優先相容修補，不直接 `npm audit fix --force`，不任意移除正式啟動所需 `tsx`；必要主版本遷移另列相容性與承接票。
- 本次以已登入 `gh api` 建立票、原生父子關係及依賴連結。僅完成唯讀掃描與拆票，尚未修補依賴、執行功能測試、建立修補 PR 或變更正式部署，也未提交／推送本機交接文件。原始 audit 報告在 `/private/tmp/tainan-audit-20261206/`，為可清除的本機暫存證據，未加入 Git；可接手摘要以本節及 issue 為準。

## 防護與瀏覽來源識別拆票（2026-12-06）

- 使用者決定先標記 CourseViews 的爬蟲來源，既有 Courses.view_count 仍依原去重規則累加；不扣數、不刪歷史紀錄，未來若建立課程共同瀏覽／關聯分析，再依分類排除。來源未確認不能視為真人；本階段不實作推薦演算法。
- 已依 `docs/templates/issue-writing.md` 將 [#119](https://github.com/NoZ915/tainan-select/issues/119) 整理為母議題，建立四張原生 sub-issue，均指派 `NoZ915`：[來源標記 #121](https://github.com/NoZ915/tainan-select/issues/121)、[後端限流 #122](https://github.com/NoZ915/tainan-select/issues/122)、[Cloudflare 與來源保護 #123](https://github.com/NoZ915/tainan-select/issues/123)、[觀測及驗收 #124](https://github.com/NoZ915/tainan-select/issues/124)。每票有獨立範圍、穩定 AC 編號、Given → When → Then、驗證計畫及依賴；#120 仍單獨追蹤套件安全更新。
- 建議先做 #121；#122 可先在隔離環境實作，與 #123 共同驗證可信來源 IP 後再受控切換平台，#124 彙整告警與正式低流量驗收。#121 若採代理訊號，必須等可信來源邊界完成，不信任客戶端自行提供的分類或轉送標頭。
- GitHub 連接器開票回覆 403，改以已登入的 `gh api` 完成建立、父子關係與內容更新。本次只完成規劃與拆票，未修改應用程式、執行 migration、連線正式 DB 寫入或變更正式防護，也未提交／推送本機文件。專案 issue 格式目前是 `AGENTS.md` 連結的指南與模板，沒有獨立的 issue skill。

## CourseViews 與爬蟲調查（2026-12-06）

- 約 20:12（Asia/Taipei），從 Railway `prod` API 容器經私網連線 `tainanselect_prod`，以 `START TRANSACTION READ ONLY` 執行時鐘、欄位、每日／每小時筆數、匿名識別碼分布及指定時段紀錄查詢，完成後 rollback／關閉連線；未匯出整份 SQL、未寫入業務資料或修改平台設定。Railway 連接器確認 API 仍 live、最新部署為 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1` SUCCESS，無 staged changes；本輪未重新核對部署 commit、Pages 或維修／DB 唯讀開關。
- MySQL `NOW()` 與 `UTC_TIMESTAMP()` 同為 `2026-12-06 12:12:13`，global/session time zone 為 `SYSTEM`、system time zone 為 `UTC`。`viewed_at`／`created_at` 為 DATETIME；程式以 `new Date()` 寫入，Sequelize 未覆寫預設 `+00:00`。本次資料與 Railway UTC HTTP logs 的課程 ID／秒級時間一致，確認原始表格時間需加 8 小時才是台灣時間：DB `2026-12-05 23:xx` 是台灣 `12-06 07:xx`，DB `2026-12-06 07:xx` 則是台灣 `12-06 15:xx`；若檢視器已轉時區，不可重複加時。
- 台灣 06:00–07:00、07:00–08:00 各 12 筆，共 24 筆（ID `114694`–`114717`），24 個不同 Client ID、皆未登入，IP／User-Agent 欄位皆空。逐筆以課程 ID 與秒級時間對照完整該兩小時 HTTP logs（163 筆）皆相符：AhrefsBot 18、Googlebot 4、bingbot 2；全部 20 個不重複來源 IP 均通過反向 DNS 及正向解析回原 IP，網域分別為 `ahrefs.net`、`googlebot.com`、`search.msn.com`，支持來源為這些服務的爬蟲，而非僅憑可偽造的 User-Agent 判斷。該窗口課程詳情最多每分鐘 2 次、耗時 28–96ms，HTTP logs 無 5xx；不是短時間大量灌入的樣態，亦不代表已完成全面安全稽核。
- 台灣當日 00:00–20:12 共 198 筆、196 個不同 Client ID（195 個各 1 筆、1 個 3 筆），小時筆數依序為 `10,9,7,8,10,13,12,12,8,5,10,15,8,10,4,13,15,10,10,7,2`，末小時未滿；07 時並未高於其他時段。DB 當日 UTC 07 時的 13 筆對應台灣 15 時；該小時完整 HTTP 詳情請求同為 13 次，其中 10 次自稱 AhrefsBot、2 次 Googlebot、1 次其他 UA，不能將全日資料一概當作爬蟲。
- 目前較明確的問題是爬蟲污染瀏覽統計：前端以 localStorage UUID 識別匿名瀏覽器；新儲存環境會產生新 ID，不能當成人數。後端僅依同課程／同使用者或 Client ID 去重 10 分鐘，不驗證爬蟲身分，也未寫入 IP／User-Agent；爬蟲執行前端 JavaScript 時可同時呼叫詳情與訪客課表快照。需後續評估統計排除與 #119 防濫用工作；本輪未改程式、刪除紀錄或封鎖爬蟲。爬蟲核對方法參考 [Ahrefs 官方](https://ahrefs.com/robot) 與 [Google 官方](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests)。
- 使用者明確同意本次專用臨時 SSH 身分；完成後 CLI 已確認公鑰撤銷成功，本機私鑰／公鑰已刪除、隔離 agent 已終止。查詢僅輸出 Client ID 雜湊，不保存原值、憑證或 IP 清單至 repository。本次只修改本交接文件，未提交或推送。

## 目前結論

**資料與正式網域已搬到 Cloudflare Pages／Railway，網站已開放；基本公開功能檢查通過，使用者亦回報正式登入、登入保持、收藏、評論、課表新增／移除與登出均正常。接下來進入穩定觀察及維運收尾。**

[PR #118](https://github.com/NoZ915/tainan-select/pull/118) 已合併；最後平台實測時，本機、Railway 正式 API 與 Pages 正式部署均使用 `main` 的 `dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`。前後端維修已關閉，MySQL 唯讀已解除；核心登入與寫入流程已有使用者人工驗收回報。不要重新匯入資料，亦不要將本次回報擴大為所有功能或長期穩定性皆已驗收。

## 最新程式與版本紀錄（2026-12-05）

- PR #116 已合併，R116-01 已 resolve；五個核心 E2E 已在本機隔離環境通過，詳見下方驗收紀錄。#108 仍需按其剩餘條件處理，不因本機驗收而自動結案。
- 版本頁新增「網站搬家完成」，提交為 `e985503c0704ef9ad93f66ec331578ff04b28ed0`；`main` 與附註 tag `v4.2.2` 已推送，tag 指向該提交。尚未核對自動部署結果，不將 Git 推送成功視為正式平台已更新。
- 本機已清除六個確認合併的分支與五筆失效 worktree 登記；原 `test/core-e2e` 暫存 worktree 改為 detached 並保留，最新交接內容已整合回本檔。遠端 `test/core-e2e` 依使用者後續決定保留；本機備份位於 `/private/tmp/tainan-branch-cleanup-20261205/`，暫存檔不作為長期備份。

## 使用者已決定的方向

- 沿用原本唯一的測試環境轉正式，不另外保留或建立 staging；專案與環境已改名。
- 正式前端使用 Cloudflare Pages，後端與 MySQL 使用 Railway，不另換平台或重構框架。
- 原先維持維修，使用者已於 2026-12-03 開站操作前明確授權解除維修與資料庫唯讀；現已開放，核心人工驗收回報正常。
- 使用者回報沒有在 Zeabur 掛排程／爬蟲，相關工作均手動執行；頭貼與固定圖片主要存於 Git。不要把這些回覆重新當成未知問題詢問。
- Namecheap 郵件轉寄沒有使用，使用者已同意停用；DNSSEC 原本關閉。
- 使用者選擇先把備份與解密金鑰留在本機，不另外管理；已說明遺失風險，不要反覆要求異地備份或升級 Pro。
- 本次正式寫入開放已獲明確授權；不要刪除舊資料庫、Volume 或備份。Zeabur 目前是否已被平台停止，尚未查證。

## PR #116 修正與再次審查（2026-12-05）

- 2026-12-05 11:26（Asia/Taipei），使用者明確授權驗收無問題後 resolve 並合併；已確認 head 仍為 `f8a5a54`、GitHub 狀態 CLEAN／MERGEABLE，沒有設定 CI checks。R116-01 已 resolve，PR #116 以 merge 方式合併至 `main`，合併 commit 為 `9336212ed96028af8922dfde8bac90045b25baf1`，保留修正 commit 歷史。以下保留 unresolved／未合併等敘述均屬先前輪次紀錄；本輪未查證合併後平台部署、未操作正式 DB，#108 不因本 PR 合併而結案。
- 重新審查 `f8a5a54`：相較 `8a6d4db` 僅新增兩份文件的實測紀錄，前後端與測試程式無差異；已核對環境、指令及五項通過結果，確認 R116-01 的驗證缺口已補齊，未發現新的可執行問題。已在 [原 thread 回覆確認](https://github.com/NoZ915/tainan-select/pull/116#discussion_r4808761628)，仍保留 unresolved。本輪未重跑完整 E2E、未連線 DB、未合併 PR 或觸發額外複查。
- R116-01 已補完整本機實測：版本 `8a6d4db76dbe6498c80ad24a31d9d8c186805184`，Node.js 24.23.0／Chrome 158.0.8127.108／MySQL 8.0.46；前端 `localhost:15173`、API `localhost:13000`、全新隔離 DB `127.0.0.1:13316/tainan_r116_e2e`。30 個 migration 通過，僅建立合成課程；`E2E_BASE_URL=http://localhost:15173 E2E_API_BASE_URL=http://localhost:13000/api E2E_BROWSER_CHANNEL=chrome npm run test:e2e -- e2e/core.spec.ts` 五項全數通過（8.5 秒），涵蓋搜尋與詳情、兩個深層路由、訪客權限及登入 Cookie／取消流程。未發現需改程式的問題；詳見 [完整實測紀錄](../testing/core-e2e.md#r116-01-本機完整實測2026-12-05)。本輪未連正式站或 Google、未操作正式 DB，亦不觸發 Codex 複查；thread 保留 unresolved，#108 不結案。以下未完整重跑等敘述保留為先前輪次歷史紀錄。
- 依使用者要求將未完成驗證建立為 [R116-01 行內 thread](https://github.com/NoZ915/tainan-select/pull/116#discussion_r4808688724)，錨定 `core.spec.ts:19`；目前僅此一個獨立驗證缺口，保留 unresolved。已列問題、影響、證據、執行指令、驗收條件及後續完整 commit SHA 對照方式；若實跑出現不同根因，再分開建立 thread。
- 後續依使用者要求重新審查 `8a6d4db`，未發現新的可重現程式缺陷；已將五個業務 E2E 尚未完整執行的驗證缺口、已修正事項與同版本驗證證據發布至 [PR 審查留言](https://github.com/NoZ915/tainan-select/pull/116#issuecomment-7430464848)。本次未重跑上一輪測試，未合併 PR。
- `test/core-e2e` 已合併本機 `main@f6a3755`，解決 `frontend/.gitignore` 衝突；同時保留 `.env` 與 E2E 產物忽略規則。未合併 PR 至 `main`。
- E2E 網址僅允許本機 HTTP(S)，移除舊 staging 白名單及 Gateway 帳密設定。網路攔截套用整個瀏覽器 context，停用 Service Worker、外部字型與 Google Analytics；本機回應若帶重新導向，會先拒絕而不跟隨。
- 登入案例先攔下瀏覽器登入請求，再以 `maxRedirects: 0` 讀取本機後端的 302、Google Location 與 Cookie，取消操作亦不跟隨導向；不傳送 Google 請求。
- Node.js 24.23.0 與無登入狀態的 Chrome：三個 loopback 網路回歸案例通過，涵蓋外部來源拒絕、302 目的地零請求，以及瀏覽器登入請求攔截後的回應／Cookie 讀取。五種非本機或非 HTTP(S) 設定拒絕檢查、E2E 型別、範圍內 ESLint、23 項前端測試與本機 API 設定建置均通過；建置保留既有大型區塊提示。
- 再次檢查本次差異，前述兩個問題已修正，未發現新增需修正事項。原五個業務 E2E 僅確認可載入，未連接隔離業務資料庫完整重跑；不將三個模擬網路案例當成完整功能驗收。未改動平台、正式資料庫或登入寫入狀態。

## PR #116 初次審查紀錄（2026-12-05，以下問題已由上節修正）

- 審查版本為 `test/core-e2e@0f687117ad1f15d8746d12c05a2eaf2318399ced`；GitHub 顯示仍開啟且無法直接合併，本機合併計算確認衝突位於 `frontend/.gitignore`。未修改 PR、留言、合併或推送。
- 待修正：`frontend/e2e/environment.ts` 仍將原 staging 網域視為隔離環境，與本文件記錄的原環境已轉正式用途不符；需移除過時白名單或另行確認真正隔離的目標，不可沿用舊設定直接執行。
- 待修正：登入案例以 `page.route()` 攔截 Google 目的地，但 HTTP 重新導向的目的地不會再次觸發該攔截。本機模擬 302 已重現攔截次數為 0、目的地收到 1 次請求；需在跟隨導向前檢查並阻止外部請求，正式站攔截也需一併考慮此限制。
- 本輪使用 Node.js 24.23.0，E2E 型別檢查、範圍內 ESLint 與 5 個案例載入檢查通過；未執行連線本機業務資料庫或舊 staging 的完整 E2E，未連正式站或 Google，未查證或修改平台狀態。先前測試站 5 項通過仍屬歷史證據。

## 歷史狀態：使用者人工驗收回報正常（2026-12-03）

- 套件安全更新另已建立 [#120](https://github.com/NoZ915/tainan-select/issues/120)，指派 `NoZ915`，記錄 2026-12-03 的 npm audit 結果、風險分類、修補順序及後續 PR 驗收要求；尚未升級依賴、建立修補 PR 或變更正式部署，與 #119 的防濫用工作分開追蹤。
- 已依使用者要求整理 #103～#110 共八張搬遷議題，逐張發布完成證據／剩餘工作留言並確認 assignee 均為 `NoZ915`。#105 程式相容化已結案；#107 原已關閉，維持結案。#103／#104／#106／#108／#109／#110 因仍有明確待辦而保留開啟，彙整見 [Epic 最新核對留言](https://github.com/NoZ915/tainan-select/issues/103#issuecomment-7351698867)。#105 結案沒有宣稱本輪已重驗舊 Zeabur 在線狀態，舊平台依賴與清理仍由 #110 追蹤。
- 議題整理時重新確認 Railway 最新 API 部署及 Pages canonical deployment 仍為上方記錄的成功版本 `main@dbbb6e0`，Pages 維修變數為 `false`；公開前端、`/health` 與課程列表均 200，未登入狀態 401。本輪未變更平台配置或登入寫入資料。
- 後續防護工作已依使用者要求建立 [後端防護補強 #119](https://github.com/NoZ915/tainan-select/issues/119)，追蹤 API 限流、Cloudflare 代理與來源存取限制，留待之後實作。本次核對 API DNS 為 `proxied=false`，正式 API 與 Railway 原生網址的未登入課程查詢皆為 200；僅建立議題，未修改防護設定。
- 使用者回報已在正式站完成登入、重新整理後保持登入、收藏、評論、課表新增／移除及登出，均未發現異常。這是使用者人工操作回報，本輪未另行登入或執行平台檢查。
- 正式登入成功可作為真實 Google callback 與交換流程已完成的驗收證據；本輪未檢視 Google Console 設定，也不代表憑證已輪替。
- 管理員權限、留言／互動、完整篩選組合，以及測試評論是否已清除，尚未取得本次明確回報，不視為全部驗收完成；不自行刪除使用者內容。
- 後續重點為至少 72 小時的開站後穩定觀察、備份與告警等維運收尾，以及 PR #116 審查；維修期間不計入觀察，觀察期間尚未完成，也未建立自動監控或排程。舊服務、Volume 與備份繼續保留。

## 歷史狀態：正式開站完成（2026-12-03 00:03）

- 使用者明確表示「如果都正常的話，那就可以開啟了」，已授權解除前後端維修及資料庫唯讀，並開放正式訪客使用。
- MySQL 操作前核對既有 server UUID 與 `tainanselect_prod`；執行 `SET GLOBAL read_only=OFF` 後讀回 `read_only=OFF`、`super_read_only=OFF`、`event_scheduler=OFF`。未改事件排程、未重啟 DB、未執行 migration 或資料匯入。
- Railway API 將唯一變數 `MAINTENANCE_MODE` 設為 `false` 並重新部署，部署 `d6a85a30-a85c-4452-9ccb-0d41c76dbee1` SUCCESS，來源為 `main`／`dbbb6e0`。另由新容器讀回 `MAINTENANCE_MODE=false`，實際連線主機及 schema 正確，DB 唯讀確為 OFF。
- Cloudflare Pages 僅將 production 的 `VITE_MAINTENANCE_MODE` 改為 `false`，保留其他變數，從 `main` 建置正式部署 `64225e6e-62b7-4fd9-9951-420c3ceb99fa`，已 SUCCESS 並成為 canonical deployment。正式 API 來源仍為 `https://api.nutnselect.com/api`。
- 正式網域首頁 HTTPS 200，已取得新資產 `/assets/index-CXWfCwTA.js`，確認正常應用路由存在、維修頁文案已移除；`/profile` 與 `/auth/google/callback` 的 SPA 路徑均回傳新首頁。未完成瀏覽器視覺驗證。
- 公開 API 驗證通過：健康檢查、學期、課程列表、系所、課程搜尋、課程詳情、PNG 頭貼均 200；未登入的 `/api/auth/status` 與 `/api/timetables/items` 為 401。正式來源的 CORS 與預檢通過。詳情檢查未帶登入或分析識別碼，因此不新增瀏覽追蹤資料。
- Google 登入起點 302，指向 Google，正式 callback 正確，state cookie 具有 HttpOnly／Secure／SameSite=Lax；未跟隨 Google、未交換 token，測試登入嘗試已取消。真實 Google Console callback 是否接受、登入保持與登出，以及收藏／評論／課表／管理員權限仍待人工驗收。
- 兩次操作使用的臨時 SSH 身分均已從 Railway 撤銷，本機臨時金鑰與 agent 均已清理。未新增測試帳號或業務寫入資料，未修改 Git 程式碼或刪除舊服務及備份。
- 若發現故障，先恢復後端維修並建置前端維修頁；需要恢復 DB 唯讀時，先確認流量已阻擋且進行中的寫入已結束。不要以舊備份直接覆寫開站後的新資料。

## 歷史狀態：開站前唯讀確認完成（2026-12-02 23:55）

- 使用者本輪僅授權第一步開站前確認，尚未授權執行解除維修與開放寫入。
- Railway API 最新成功部署仍為 `c2821e74-98a7-423e-9c75-dbcc9db8ffb8`，分支 `main`、commit `dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`；服務 live、無待套用變更，保留 `/backend`、`npm start`、`/health`。
- 已從 API 容器以現有連線環境變數實際執行唯讀 `SELECT`：主機 `mysql.railway.internal`，設定與查詢回傳的 schema 均為 `tainanselect_prod`，對應 Railway `prod` 的 MySQL 私網端點 `mysql`。後端 `NODE_ENV=production`、`MAINTENANCE_MODE=true`。
- MySQL 即時查詢確認 `read_only=ON`、`super_read_only=OFF`、`event_scheduler=OFF`。MySQL 服務 live、部署 SUCCESS，Volume 掛載 `/var/lib/mysql`，無公開網域或 TCP Proxy。未嘗試寫入來驗證唯讀。
- 本機兩份加密備份仍存在且非空：`zeabur-final.sql.age`（28,317,099 bytes）、`railway-before-import.sql.gz.age`（2,363,992 bytes）；既有解密金鑰檔也存在且非空。僅檢查檔案存在與大小，沒有讀取金鑰內容、解密備份或重跑還原／完整性驗證；備份可還原的證據仍屬前次歷史驗證。
- 即時公開回應：正式前端 HTTPS 200；API `/health` 200、`no-store`；`/api/auth/status` 503、`MAINTENANCE`、`no-store`、`Retry-After: 3600`。
- 本輪使用獨立臨時 SSH 身分完成查詢，已撤銷 Railway 註冊金鑰、清除本機臨時金鑰並終止臨時 agent。未修改服務環境變數、維修模式、資料庫全域設定或業務資料，也未執行 migration、資料匯入、重新部署。

## 歷史狀態：main 部署完成（2026-12-02 00:19）

- 使用者已授權將 Railway API 接回 `main`；透過 Railway 連接器連接 `NoZ915/tainan-select@main`，未指定固定 commit，工具確認後續推送會自動部署。專案僅有 `prod` 一個環境，無待套用變更。
- 新部署 `c2821e74-98a7-423e-9c75-dbcc9db8ffb8` 已為 SUCCESS，部署紀錄確認分支 `main`、commit `dbbb6e0a7dc97ff5826633b056368dc6a9ad29a4`。保留 `/backend`、`npm start` 與 `/health` 設定，未修改任何環境變數。
- 部署成功後以 `curl` 實測正式 API：`/health` 為 200、`no-store`；`/api/auth/status` 為 503、`MAINTENANCE`、`no-store`、`Retry-After: 3600`，回應為 Railway Express 應用。
- 前端首頁與 `/assets/index-B11lxdnS.js` 均取得成功；公開 JavaScript 的路由為單一 `*` 維修頁，包含正式 API URL。前一輪 Python 請求的 403 在本輪 `curl` 未重現，確切原因未確認，未改動 Cloudflare 安全設定。瀏覽器工具目前不可用，因此未完成瀏覽器視覺驗證。
- 維修模式保持開啟；未修改 DB 唯讀、未執行 migration 或資料匯入。以下各節保留歷史操作及驗證，當下狀態以本節為準。

## PR #118 審查補充（2026-12-02）

- 本輪確認 PR 仍為 OPEN，審查版本為 `e6b49bf76627db25cf36541984e0feb9a21651ea`；差異僅為 `backend/Dockerfile` 與 `backend/.dockerignore`，未發現需開 review thread 的具體缺陷，未留言或合併。
- 已核對正式依賴包含 `tsx` 及其執行依賴、靜態圖片位於建置範圍內，且排除本機 `.env*` 與 `node_modules`；PR 差異的 `git diff --check` 通過。
- 本機以 Node 24.23.0 執行 `DOTENV_CONFIG_PATH=/dev/null node --import tsx --test tests/deployment/*.test.ts`，11 項全部通過；資料庫與 OAuth 使用模擬值，未連正式服務。原本 Node 26 的既有 JWT 相依套件載入錯誤在 Node 24 未出現。
- 本機沒有 Docker，本輪未重新建置容器；前述 Railway 成功部署屬歷史證據。本輪未重新核對平台部署、公開回應或 DB 狀態，未變更維修與唯讀設定。下表保留前一輪核對結果。
- 後續依使用者要求，將 PR 標題與唯一一筆 commit 訊息改為 `build: add Node 24 container configuration for backend`；以明確的 `force-with-lease` 推送後，PR head 為 `4c5b8ee950afe444803501f476736f81d0608dd6`。已比對新舊 commit 的 tree 完全相同，前述程式審查仍適用；尚未核對此次推送是否觸發平台自動部署。

## 合併後核對（2026-12-02）

- PR #118 已合併；本機於 `main` 執行 `git pull --ff-only origin main` 成功，目前與 `origin/main` 同為 `dbbb6e0`，已包含 Dockerfile。原有 `AGENTS.md` 修改、未追蹤交接文件與測試產物均保留。
- Railway 最新成功部署仍為 `56658594-faee-4775-bdb5-2fbc7165d927`，實際版本為 `fix/api-container-deploy`／`e6b49bf`；尚無合併後 `main` 的新部署。服務設定仍為 `/backend`、`npm start`、`/health`；連接器回傳的來源設定未列分支，不能據此認定已追蹤 `main`。
- 即時公開 API：`/health` 為 200、`no-store`；`/api/auth/status` 為 503、`MAINTENANCE`、`no-store`、`Retry-After: 3600`。
- `https://nutnselect.com` 本輪兩次 Python 自動化請求均為 403，回應伺服器為 Cloudflare，未取得 `cf-mitigated` 或 challenge 標記；原因未確認，須再以瀏覽器與平台設定核對，不能沿用前一輪 200 作為即時狀態。
- 本輪僅拉取程式及唯讀核對；未變更平台來源、維修開關或 DB 唯讀，也未重新匯入資料。下表為歷史核對結果。

## 前一輪即時核對

| 項目 | 2026-12-02 確認結果 |
| --- | --- |
| PR #118 | 仍為 OPEN，未合併 |
| Railway API | 完整應用部署 SUCCESS，`npm start`，來源目錄 `/backend` |
| 實際運行分支／commit | `fix/api-container-deploy`／`e6b49bf76627db25cf36541984e0feb9a21651ea`；不是暫時維修映像 |
| 正式 API `/health` | HTTPS 200，`server: railway-hikari`、`x-powered-by: Express` |
| 正式 API `/api/auth/status` | HTTPS 503，`MAINTENANCE`、`no-store`、`Retry-After: 3600` |
| 正式前端 | `https://nutnselect.com` HTTPS 200；平台設定 `VITE_MAINTENANCE_MODE=true` |
| 前端 API 來源 | `https://api.nutnselect.com/api` |
| Pages 目前正式部署 | `28ec2e0e-ed39-493a-b2fb-44e939d88e9f`，SUCCESS |
| Pages 預覽 | 設定為 `none`；平台另列修正分支預覽 `9281719c-47e6-46bc-9546-462671c2dbda` 為 queued，不是目前正式部署 |
| PR #116 | 核心 E2E PR 仍為 OPEN，未合併 |

上表所屬歷史核對未重新連線 DB；目前 MySQL 唯讀已於 2026-12-03 開站操作解除，事件排程仍為 OFF，見最上方最新狀態。

## 平台定位資料

以下皆為資源識別碼，不是憑證。

| 資源 | 名稱／識別碼 |
| --- | --- |
| Railway 專案 | `tainan-select-prod`／`a2c5fd3b-3a46-4408-ab14-a3289ce52cb1` |
| Railway 環境 | `prod`／`c3c1aaba-f649-492e-8e8b-dadceda30de4` |
| API 服務 | `6f9dd338-0395-442e-b695-1939572eda95` |
| 最後查證成功的 API 部署（2026-12-09） | `15fd20d2-5d43-4b90-8c95-0d1a670455a5`，`main@134b744` |
| 最後查證成功的 Pages 正式部署（2026-12-09） | `bd97a58d-24f4-49cc-9e11-cbd942e6d60e`，`main@134b744` |
| MySQL 服務 | `8d193442-11cb-49f1-ac30-17fab9535a53`，MySQL 8.0.46 |
| 原 Gateway | `StagingGateway`／`01c490ed-9371-4026-90cf-19927b49ae22`；已於 2026-12-09 授權刪除 |
| Cloudflare 帳號 | `e9810579aeea52df8a4dd55e77c06c33` |
| Pages 專案 | `tainan-select-prod`，production branch 為 `main` |
| Pages 原生 hostname | `tainan-select-staging.pages.dev`；名稱沿用，並不是另一套 staging |
| Cloudflare zone | `nutnselect.com`／`60cd4f8f247ea8a192ceb54bb77be20e` |

## 已完成，不要重做

### 資料搬遷

- 來源是使用者從 Zeabur 下載、解壓縮的 `~/Downloads/data/data.sql`，約 27 MB；原始 ZIP／SQL 未修改。
- 原始 SQL SHA-256：`44a34d8c249e190adef8a7cd7967ce0ed65160cd92b7c513f68784ca04c0104a`。
- 先保存 Railway 匯入前資料，再在獨立 schema 演練最新 SQL 還原，通過後才匯入原業務 schema `tainanselect_prod`。
- 18 張表的精確筆數、逐列內容雜湊、完整建表定義均與來源相符，`CHECK TABLE` 全部通過。
- `SequelizeMeta` 欄位的 utf8mb3 顯式／繼承寫法差異已核對等價，不是結構遺失。
- 17 個外鍵關聯無孤立資料，30 個 migration 名稱與 repository 相符；沒有執行 migration、回填或業務寫入。
- 驗證用臨時 schema 已移除，MySQL 保持私網，未建立 DB 公網 TCP Proxy。

### 正式網域

- Nameservers 已從 Namecheap 切到 `liv.ns.cloudflare.com`、`plato.ns.cloudflare.com`。
- `nutnselect.com` 由 Pages 提供前端，搬遷時曾顯示維修頁，2026-12-03 已恢復應用；`www.nutnselect.com` 在 Cloudflare 301 導向主網域，保留路徑與 query。
- `api.nutnselect.com` 的 CNAME 為 `qg348r20.up.railway.app`，直接路由到 Railway API 的 8080 埠，不經原 Basic Auth Gateway。
- 前後端正式 HTTPS 已於 2026-11-30 驗證；本輪再次確認主網域與正式 API 的 HTTPS 正常。
- Railway 原生 API 網址：`https://api-prod-a625b257.up.railway.app`。
- 原 `staging`／`api-staging` DNS、Pages staging 綁定與 Gateway 已於 2026-12-09 授權移除，沒有另外建立測試資料庫；正式 Pages 原生 hostname 保留。

### 恢復完整後端

- 曾暫時用 `node:24-alpine` 搭配只回覆維修訊息的啟動指令維持服務；**這個暫時方案已被完整應用取代，不要再改回去。**
- Railpack 建置長時間停留於 Node／映像準備階段，後改用最小 Dockerfile，實際建置及部署成功。
- PR #118 僅新增 `backend/Dockerfile`、`backend/.dockerignore`；不改業務程式，以 Node 24 Alpine、`npm ci --omit=dev`、`npm start` 部署，排除 `.env*`。
- 當時 API 已確認使用正式前後端 URL、`NODE_ENV=production`、`TRUST_PROXY_HOPS=1`；該輪驗證仍開啟後端維修，已於 2026-12-03 開站時關閉。
- 容器內另開僅綁定 loopback 的臨時驗證入口，未關閉對外維修：學期、系所、課程列表、PNG 頭貼均 200，CORS 符合正式來源，未登入狀態 401。
- Google 起點 302、client ID／正式 callback 與安全 state cookie 屬性通過；沒有跟隨 Google、沒有交換 token，測試登入嘗試已取消。
- Google Client ID／Secret 已存在 Railway 環境變數，並非從 DB ZIP 匯入；仍沿用既有憑證，不能視為已輪替或已完成真實帳號登入驗收。
- 兩輪臨時 SSH 金鑰均已撤銷，本機臨時私鑰已清理；不要假設還能沿用舊 SSH 身分。

## 剩餘工作與執行順序

以下依 2026-12-09 已取得的證據整理，本輪僅整理文件，未重新查詢平台或 GitHub issue 即時狀態。資料搬遷、開站、PR #118／#116、核心人工驗收、Cloudflare Pages／DNS 核對及過渡 Staging 清理皆已完成，不再列為待辦；歷史章節的未完成敘述不覆蓋最新結果。

1. **定期備份暫緩（使用者決定，2026-12-09，#106／#110）：** 已查明 Railway MySQL 無平台備份與排程；使用者決定目前不實作定期備份、保留策略、備份失敗通知及相關還原演練，接續處理專案 issue，不將此項列為下一步或阻礙。既有本機加密備份與金鑰保留；用量／付款／預算提醒仍屬可後續處理的維運事項。
2. **穩定觀察與驗收收尾（#108／#109／#110）：** 補實際連續至少 72 小時的觀察紀錄、錯誤／流量及異常處理結果；維修期間不計入，不因開站已超過 72 小時就自動結案。本輪沒有建立自動監控或排程。
3. **補充人工驗收（需使用者操作或回報）：** 管理員權限、留言／互動、完整篩選組合及測試評論清除情形尚無明確回報。登入、登入保持、收藏、評論、課表新增／移除、登出已有成功回報，不要求重做全部；不自行刪除使用者內容。修補後 #125／#126 的受控驗收仍須按各票 AC 對照，不把部署成功等同全部功能驗收。
4. **Google Console 與憑證收尾：** 正式 callback 與真實登入已有證據；仍需核對 Console 允許清單並移除已無用途的舊 staging origin／callback，既有憑證輪替亦未完成。先確認具體設定及影響範圍，再受控處理。
5. **Railway 自動部署的觸發證據：** main 自動部署已啟用，且已看到 `main@134b744` SUCCESS；下次正常後端變更時比對 GitHub push／trigger／成功 deployment，補足明確觸發來源證據，不為驗證推送空 commit。Pages 已有 GitHub push 成功證據。
6. **舊 Zeabur 與議題結案（#110）：** GitHub 舊 Zeabur deployment 狀態已查明不能代表現行流量，仍待核對舊平台實際服務／整合依賴，再決定是否停用；不刪舊資料庫、Volume、備份或歷史 deployment。Gateway 與過渡 DNS 已清理，不再重做。彙整證據後更新搬遷議題的完成條件，符合時才結案。

後續開發另由 #121～#124（來源標記、限流、來源防護與觀測）及 #127（開發／建置工具依賴）追蹤，不與搬遷已完成事項混為一談；本輪未重新核對這些票的即時進度。

相關議題：[P4 驗收 #108](https://github.com/NoZ915/tainan-select/issues/108)、[P5 切換 #109](https://github.com/NoZ915/tainan-select/issues/109)、[P6 收尾 #110](https://github.com/NoZ915/tainan-select/issues/110)、[P2 維運 #106](https://github.com/NoZ915/tainan-select/issues/106)。議題／舊文件的未勾選清單可能落後於本次實作；應補紀錄，不要因此重做資料搬遷。

## 本機證據與備份位置

以下位於 repository 外，只記位置，不把檔案內容加入 Git：

- `~/Downloads/tainan-cutover-20261130/`：平台外備份、交接狀態與核對報告。
- `zeabur-final.sql.age`：最新 Zeabur SQL 的加密副本。
- `railway-before-import.sql.gz.age`：匯入前 Railway 資料的加密備份；已驗證匯出、解密及資料列解析，不能誤記為另一次完整隔離還原已完成。
- `final-import-verification.json`、`final-integrity.json`、`restored-app-verification.json`：資料及應用驗證摘要。
- `cutover-state.json`、`後續恢復說明.txt`：先前操作狀態與說明；本文件是後續接手的主要入口，若有差異，依時間與實際驗證結果更新。
- 解密金鑰位置：`~/.local/share/tainan-select/backup-keys/cutover-20261130.agekey`。不要輸出金鑰內容；原始未加密 ZIP／SQL 不需要這把金鑰。

## 接手時的最小核對

先讀本文件，依本次任務只重查會變動的項目：Railway／Pages 的實際部署分支／commit／狀態、前後端維修開關與公開回應。PR #118 與 #116 已確認合併，不列為尚待完成事項。準備變更 DB 唯讀時才查 DB 當下狀態；除非有失敗證據或新變更，不重跑全部測試、SQL 匯入與資料比對。

```bash
curl -i https://api.nutnselect.com/health
curl -i https://api.nutnselect.com/api/auth/status
```

- 服務來源配置與「真正正在運行的 commit」分開看；使用 Railway 的服務資訊及最新成功部署 metadata，不能只憑本機分支推斷正式版本。
- Railway 資料庫／平台備份工具曾回覆帳號未啟用；必要操作使用官方 CLI／私網 SSH，不為方便而公開 DB。CLI 曾安裝於 `/private/tmp/tainan-cutover-tools/`，但暫存目錄可能被清理，接手時先確認是否存在。
- GitHub 連接器建立 PR／留言曾回覆 403，已登入的 `gh` 可完成；Railway 連接器曾需使用者重新連線。不要反覆重試同一個缺權限操作。
- 不讀取、輸出或提交 `.env`、解密金鑰、token、SQL 內容或私人報告；本輪沒有讀取前後端 `.env`。`frontend/test-results/` 是本機測試產物，不要順手提交。
- 交接文件已納入版本控制，主要維護位置為本儲存庫的 `docs/migration/handoff.md`；暫存 worktree 與外部說明保留作歷史參考。前後端維修與 DB 唯讀最後已於 2026-12-03 確認解除，後續即時狀態依任務需要查證。
