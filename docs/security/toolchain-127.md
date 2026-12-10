# #127 工具鏈安全修補與驗證（2026-12-09）

關聯：[#127](https://github.com/NoZ915/tainan-select/issues/127)、[#120](https://github.com/NoZ915/tainan-select/issues/120)。本批基於 `main@a9cfb88`，已包含 #128／#129；不改業務程式或資料庫結構。

## 掃描與版本選擇

環境：macOS arm64、Node.js 24.23.0、npm 11.21.3。下表為 2026-12-09 歷史實測；2026-12-10 複查見下節。數字是 audit 標記套件數，包含間接依賴及連帶標記，不代表獨立漏洞數。

在前後端各自執行，更新前使用 HEAD 鎖檔複本，更新後使用本批最終鎖檔：

```bash
npm audit --package-lock-only --ignore-scripts --json
npm audit --package-lock-only --ignore-scripts --omit=dev --json
```

| 範圍 | 更新前 low／moderate／high／critical | 更新後 low／moderate／high／critical | 總數 |
| --- | --- | --- | --- |
| 前端完整 | 3／3／11／1 | 0／0／0／0 | 18 → 0 |
| 前端正式 | 0／0／0／0 | 0／0／0／0 | 0 → 0 |
| 後端完整 | 1／3／6／1 | 0／9／0／0 | 11 → 9 |
| 後端正式 | 0／3／6／1 | 0／9／0／0 | 10 → 9 |

| 直接工具 | 更新前 → 更新後 | 相容性 |
| --- | --- | --- |
| Vite | 6.2.0 → 6.4.6 | 維持 6.x，支援 Node.js 24 |
| ESLint／@eslint/js | 9.21.0 → 9.39.5 | 維持 9.x 與現有 flat config |
| @vitejs/plugin-react | 4.3.4 → 4.7.0 | peer 支援 Vite 6，維持 4.x |
| typescript-eslint | 8.26.0 → 8.75.0 | 支援 ESLint 9、目前 TypeScript 5.x；解除舊 minimatch 限制 |
| tsx（兩側） | 4.19.3 → 4.23.15 | 維持 4.x，仍支援 Node.js 24 的 --import 啟動 |
| nodemon | 3.1.9 → 3.1.14 | 維持 3.x，剩餘 minimatch 理由見下節 |
| sequelize-cli | 6.6.2 → 6.6.5 | 維持 6.x、Sequelize 6，明確釘 js-beautify 1.15.4 |
| @types/node | 前端 22.13.9／後端 22.13.5 → 24.19.4 | 對齊執行環境；型別檢查通過 |

未使用 overrides 或 `npm audit fix --force`。間接依賴以指定套件名稱的 `npm update` 在上游允許範圍內更新。

Vite 的 npm audit 資料只列至 6.4.3，但本次另核對官方 [6.4.4 fs.deny 繞過公告](https://github.com/vitejs/vite/security/advisories/GHSA-8g5g-mxqh-grgj) 與 [<=6.4.5 開發伺服器程式執行公告](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7)，因此選 6.4.6。問題依賴開發伺服器對外暴露等條件，不能直接當作 Pages 靜態站漏洞。6.4 仍在[官方安全支援線](https://vite.dev/releases)。

## 依賴分類

- 移除前端 `@types/axios` stub；Axios 自帶型別。
- 前端 `dotenv` 被 `e2e/environment.ts` 使用，保留並移至 devDependencies。
- 後端 `@types/cookie-parser`、`@types/jsonwebtoken` 移至 devDependencies。
- 後端 scripts 都使用 tsx；移除未使用的 ts-node 與 tsconfig 專用設定，連帶移除 diff 等依賴。
- 後端 tsx 保留在 dependencies。nodemon／sequelize-cli 也維持既有分類，保留 production 安裝下的開發／migration 作業入口；沒有移除任何 script。
- google-auth-library 沿用 #125 的保留決定，本批未移除。

## 已處理的風險

下表按用途分組；更新前後的所有直接公告與鎖檔副本版本另列於後方「公告與版本對照」。

| 路徑 | 條件與處置 |
| --- | --- |
| Vite → Rollup／PostCSS／source-map-js／nanoid／picomatch | 修補開發伺服器路徑限制、建置 source map 檔案存取、不可信 CSS／generator size／glob 導致的 DoS；沿用原主版本 |
| React plugin → Babel core／helpers／Browserslist | 修補 sourceMappingURL 讀取、轉譯正規表示式與不可信瀏覽器查詢／stats 問題；仍是 Babel 7 |
| ESLint → plugin-kit／humanfs／ajv／flatted／js-yaml | 修補惡意 config comment、symlink copy、$data schema、cache／YAML 的 DoS 或原型污染 |
| ESLint／CLI → cross-spawn | 7.0.6 → 7.1.2，修補 Windows batch command／參數注入；不能宣稱 Linux 正式站具同一路徑 |
| lint／CLI → brace-expansion／minimatch | 更新相容副本，修補惡意 glob 的回溯、展開與遞迴耗盡；前端剩餘副本透過 typescript-eslint 8.75.0 解除，後端限制見下節 |
| nodemon → picomatch | 2.3.1 → 2.3.2，修補 extglob ReDoS 與 POSIX class 比對問題 |
| sequelize-cli → js-beautify／js-cookie／glob | js-beautify 1.15.3 → 1.15.4、js-cookie 3.0.5 → 3.0.8、glob 10.4.5 → 10.5.0；修補 cookie 屬性 prototype hijack 與 glob CLI shell injection，保留新公告限制 |
| ts-node → diff | ts-node 未被使用，移除後不再安裝 diff；消除不可信 patch 解析 DoS 路徑 |

## 2026-12-09 後端剩餘 9 筆 moderate（歷史結果）

標記套件為 editorconfig、gaxios、glob、js-beautify、minimatch、nodemon、sequelize、sequelize-cli、uuid。完整與 omit=dev 相同，因維運工具仍在 dependencies，不代表 9 個 API 漏洞。已用 `npm explain glob minimatch uuid gaxios --json` 與安裝後程式碼核對。

| 根因及連帶標記 | 路徑／版本 | 條件、保留理由及後續 |
| --- | --- | --- |
| minimatch；連帶 nodemon、editorconfig | nodemon 3.1.14 → minimatch 10.2.6；js-beautify → glob／editorconfig → minimatch 9.0.9 | [globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) 需要不可信 pattern 且 optimizationLevel >= 2；[escape 語意問題](https://github.com/advisories/GHSA-c859-jr93-m5j4) 需要把 escape 當安全邊界。nodemon／editorconfig 讀本機受控設定，沒有使用 escape 或 level 2。glob 內部用 level 2，但屬 js-beautify CLI，API 沒有呼叫。修補需 minimatch 11.x，超出上游 9／10 範圍；不跨主版本 override，待上游相容更新後重掃。 |
| glob；連帶 js-beautify、sequelize-cli | sequelize-cli 6.6.5 明確釘 js-beautify 1.15.4 → glob ^10.4.2，目前 10.5.0 | [AbortSignal 取消後遍歷](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)、[括號 cwd 的 absolute ignore 繞過](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)。Sequelize CLI 引用 beautify 程式 API，沒有呼叫 glob CLI；beautify CLI 的 globSync 只設相對 ignore，沒有 signal。兩公告合計需 glob >=14.0.6，超出 10.x；等待上游更新。若改用外部 beautify CLI 或不可信 pattern，須先重評與遷移。 |
| uuid；連帶 sequelize、gaxios | sequelize 6.37.8 → uuid 8.3.2；google-auth-library 9.15.1 → gaxios 6.7.1 → uuid 9.0.1 | [公告](https://github.com/advisories/GHSA-w5hq-g745-h8pq) 影響 v3／v5／v6 搭配外部 buffer／offset。Sequelize 實作只用 v1／v4，gaxios boundary 使用 v4；本站未 import google-auth-library。沿用 #125 理由，未強制跨主版本替換 uuid；啟用該 Google library 或改變 UUID 用法時重評。 |

這些是有條件保留的已知風險；不使用 audit 提議的舊 Sequelize／nodemon 回退來歸零。後續掃描仍需涵蓋這些路徑；若新增外部輸入，不能沿用目前的風險判斷。

## 2026-12-10 review 複查：後端 13 筆 moderate

針對 [R130-01](https://github.com/NoZ915/tainan-select/pull/130#discussion_r4872772077)，於 2026-12-10（Asia/Taipei）以 PR head `94bd82f81e10b6961c0f64d2b7896fd84600bbb7` 的鎖檔重新執行前述完整與 `--omit=dev` audit。本輪環境為 macOS arm64、Node.js 26.9.0、npm 11.19.1；只讀鎖檔及公告資料，未安裝或執行應用，不將這次掃描當作 Node.js 24 runtime 驗收。

| 範圍 | low／moderate／high／critical | audit 退出碼 |
| --- | --- | --- |
| 前端完整 | 0／0／0／0 | 0 |
| 前端正式（omit=dev） | 0／0／0／0 | 0 |
| 後端完整 | 0／13／0／0 | 1 |
| 後端正式（omit=dev） | 0／13／0／0 | 1 |

後端相較 12-09 多出 `css-what`、`css-select`、`cheerio-select`、`cheerio` 四個標記，根因是 css-what 的三則公告於 12-10 納入 GitHub Advisory Database，並非四個獨立漏洞。原有九個標記及保留評估仍適用。比對本 PR base `main@8b56e918895d46e11229f599762b4a69b92e46ec` 與上述 head 的鎖檔，兩側均為 `cheerio@1.0.0 → cheerio-select@2.1.0 → css-select@5.1.0 → css-what@6.1.0`；cheerio-select 也直接依賴 css-what `^6.1.0`。這條路徑在 dependencies 中，完整／正式掃描均會標記；不是本批工具升級引入的回歸。

### 三則新增公告與實際輸入邊界

| 公告／觸發條件 | 本站使用與判斷 |
| --- | --- |
| [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4)：解析不可信 selector 後輸出到 stylesheet，結構分隔符或 stringify 丟失跳脫可能造成 CSS injection／逃逸 scope；影響 >=3.0.0、<8.1.0 | 本站未接受外部 selector，也未將 selector 或 selector AST 序列化後寫入 stylesheet，未發現此公告的可達路徑。 |
| [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942)：不可信、深層巢狀的 selector-valued pseudo-class 交給 parse，遞迴導致 RangeError；未處理可能使請求失敗或程序終止；影響 >=2.0.0、<8.1.0 | 查詢均為程式固定、淺層 selector；外部 HTML 是 DOM 解析輸入，沒有被用作 selector。未發現可由外部控制巢狀 selector 的路徑。 |
| [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)：不可信的深層 selector AST 交給 stringify，遞迴耗盡堆疊；僅捕捉 parse 錯誤仍不足；影響 >=3.0.0、<8.1.0 | 本站沒有直接 import css-what／css-select／cheerio-select 或接受 selector AST；安裝的 css-select／cheerio-select 實作使用 parse，沒有 stringify 呼叫。HTML 的 DOM 序列化與 selector AST stringify 不同，不能混為同一輸入路徑。 |

逐一核對全部五個 Cheerio 使用入口（含管理員 API，並非只看爬蟲）：

- `backend/scraper/parseCourseList.ts`：學校 HTML 經 load，查詢固定 `#label_title2`、`table > tbody > tr`、`td`、`a[href*="tea_preview_detail"]` 與 `a`；`$(this)` 包裝已取得的 DOM 節點。
- `backend/scraper/scraper.ts`：學校課程詳情 HTML 經 load，固定查詢 `#Label10`、`#Label11`、`#Label16`、`#Label5` 與 `br`。
- `backend/scraper/scraperEwant.ts`：EWANT HTML 經 load，只查詢固定 `#ctl00_hv_token`。
- `backend/scripts/backfillCourseClassName.ts`：課程 HTML 經 load，只查詢固定 `#Label5` 與 `br`；本輪僅讀程式，未執行回填。
- `backend/utils/dcardImportParser.ts`：管理員提供的 HTML 經 load，固定查詢 canonical、og meta、title、`#__NEXT_DATA__` 及 JSON-LD script；`$(element)` 包裝 DOM 節點。`backend/routes/admin.ts` 的預覽與匯入入口均經 authenticateJWT／authenticateAdmin；即使輸入 HTML 不可信，也沒有將其文字、屬性或 JSON 內容轉成 selector／selector AST。保留判斷基於資料流，不僅基於管理員身分。

處置：三則公告目標修補版本皆為 css-what 8.1.0，超出 css-select／cheerio-select 目前的 `^6.1.0` 範圍。本批維持鎖檔，將此列為 #127／#120 追蹤的有條件保留風險；不採用 audit 建議的 Cheerio 0.22.0 跨主版本回退，也不對間接套件強制 override。待上游提供可採用 css-what >=8.1.0 的相容依賴鏈時，核對 Cheerio／爬蟲／Dcard 匯入相容性後更新並重掃。若未來新增外部 selector、selector AST、動態 selector 拼接或 CSS 輸出功能，必須先重評並修補，不得沿用本次保留結論；這不代表所有惡意 HTML 的風險已驗收。

AC-01 判定：本輪補齊最新四個標記後，前後端完整／正式掃描、全部剩餘 13 個標記的用途、輸入條件、環境、目標版本與處置均有紀錄，可判定「通過（本機盤點；有條件保留已知風險）」。#127／#120 仍開啟，待 PR 審查合併與正式部署驗收。本輪僅補文件與靜態核對，未重跑 12-09 應用測試，未部署或連線資料庫。原始掃描暫存於 `/private/tmp/tainan-r130-evidence/`，不提交本機產物。

## 2026-12-09 本機驗證（歷史結果）

更新前：Node.js 24 乾淨 `npm ci --ignore-scripts`，後端測試 52 項、前端測試 24 項、lint／build 皆通過。更新後正常 `npm ci`，沒有新增或改寫測試程式。

| 檢查 | 本次結果 |
| --- | --- |
| 前後端 `npm ci` | 通過；前端最終鎖檔再做乾淨安裝，沒有 peer 衝突 |
| 後端 `npm test`、`tsc --noEmit` | 52 項通過，型別通過 |
| 前端 `npm test`、`npm run lint`、`npm run build` | 24 項、lint／build 通過；最終乾淨安裝後重跑亦通過 |
| 前端 `tsc -p tsconfig.e2e.json --noEmit` | 通過 |
| Vite dev：`npm run test:e2e -- e2e/core.spec.ts e2e/network.spec.ts` | 8 passed（5.8 秒） |
| production build + `npm run preview`：core.spec.ts | 5 passed（2.7 秒） |
| 隔離複本 `npm ci --omit=dev` | tsx／nodemon／sequelize-cli 存在；開發型別與 ts-node 不存在 |
| 隔離 production runtime `npm start` | health 200、課程列表 200（1 筆）、未登入 auth/status 401、CORS 預檢 204，精確 origin／credentials 正確 |
| CLI／開發入口 | production 安裝中 migration status 顯示 30 筆 up；只在 tmp 產生 migration 範本；js-beautify 程式 API 可用；npm run dev 啟動後 health 200 |

E2E 環境：Chrome 158.0.8127.108，前端 localhost:15173、API localhost:13000/api、MySQL 8.0.46 的 127.0.0.1:13316/tainan_r116_e2e，僅一筆合成課程及既有 30 筆 migration。沒有執行 migration、匯入、爬取或回填；登入測試在跟隨 Google 前攔截。

production runtime 使用 NODE_ENV=production、模擬 HTTPS URL／OAuth 與同一隔離 DB 的暫時帳號、13001 埠；驗證後刪除帳號並停止本輪所有服務。首次沿用 root 空密碼被既有 production 必填檢查拒絕，改用限此 schema 的非空測試帳號後通過，沒有修改程式。CLI 模組檢查使用 package.json，因 sequelize-cli 沒有一般 main 入口。

限制：

- 本機沒有 Docker，未建置 Node 24 Alpine 映像或於 Linux 執行；以排除 .env 的複本實跑 production 安裝與 production runtime，不宣稱等同容器驗收。
- build 保留既有 >500 kB chunk 提示。測試 API URL 下主 JS 903.56 → 921.48 kB，gzip 都是 294.95 kB；沒有為本批另外拆包。
- 未部署或測試正式站，未進行真實 Google 登入或正式寫入。#125／#126 的人工驗收屬本批更新前版本，不能直接等同本批部署後驗收。

## 部署、回復與結案

- 不需要新增環境變數或 migration；沿用 Pages build、後端 Dockerfile／npm start，正式 Node.js 仍為 24。
- 回復：revert 本批依賴／設定提交，乾淨安裝後依原流程建置部署。更新前基準 main@a9cfb88 已含 #128／#129，不以早於前兩批安全修補的版本作首選回復。
- AC-01：12-10 已追加最新完整／正式掃描及 css-what 等四個新增標記評估，13 筆 moderate 有條件保留的路徑／理由已記錄；AC-02：本機檢查通過；AC-03：production 安裝／啟動及維運入口有本機實測，Docker／正式平台限制如上。
- 目前交付修補與可審查 PR；待審查合併、正式建置／啟動確認後更新 #127／#120，不因本機測試通過提前關票。

暫存 audit／測試日誌在 `/private/tmp/tainan-127-evidence/`，不提交原始本機產物、環境檔或憑證。本文件保存公開公告與可追查摘要。

## 公告與版本對照

以下為更新前 audit 有直接公告的套件；列出全部公告識別及鎖檔副本版本。條件及處置見前方分組與剩餘清單。

| 位置／套件 | 更新前 → 更新後 | 公告 |
| --- | --- | --- |
| frontend `@babel/core` | 7.26.9 → 7.29.17 | [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8) |
| frontend `@babel/helpers` | 7.26.9 → 7.29.17 | [GHSA-968p-4wvh-cqc8](https://github.com/advisories/GHSA-968p-4wvh-cqc8) |
| frontend `@eslint/plugin-kit` | 0.2.7 → 0.4.1 | [GHSA-xffm-g5w8-qvg7](https://github.com/advisories/GHSA-xffm-g5w8-qvg7) |
| frontend `@humanfs/node` | 0.16.6 → 0.16.8 | [GHSA-p498-v437-472g](https://github.com/advisories/GHSA-p498-v437-472g) |
| frontend `ajv` | 6.12.6 → 6.15.0 | [GHSA-2g4f-4pwh-qvx6](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6) |
| frontend `brace-expansion` | 1.1.11, 2.0.1 → 1.1.22, 5.1.4 | [GHSA-v6h2-p8h4-qcjw](https://github.com/advisories/GHSA-v6h2-p8h4-qcjw), [GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v), [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg), [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895), [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) |
| frontend `browserslist` | 4.24.4 → 4.29.6 | [GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx), [GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g) |
| frontend `cross-spawn` | 7.0.6 → 7.1.2 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| frontend `flatted` | 3.3.3 → 3.6.1 | [GHSA-25h7-pfq9-p65f](https://github.com/advisories/GHSA-25h7-pfq9-p65f), [GHSA-rf6f-7fwh-wjgh](https://github.com/advisories/GHSA-rf6f-7fwh-wjgh) |
| frontend `js-yaml` | 4.1.0 → 4.3.3 | [GHSA-mh29-5h37-fv8m](https://github.com/advisories/GHSA-mh29-5h37-fv8m), [GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68), [GHSA-52cp-r559-cp3m](https://github.com/advisories/GHSA-52cp-r559-cp3m), [GHSA-5p4m-2wfm-xmqj](https://github.com/advisories/GHSA-5p4m-2wfm-xmqj), [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) |
| frontend `minimatch` | 3.1.2, 9.0.5 → 11.0.12, 3.1.5 | [GHSA-3ppc-4f35-3m26](https://github.com/advisories/GHSA-3ppc-4f35-3m26), [GHSA-7r86-cg39-jmmj](https://github.com/advisories/GHSA-7r86-cg39-jmmj), [GHSA-23c5-xmqv-rm74](https://github.com/advisories/GHSA-23c5-xmqv-rm74), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| frontend `nanoid` | 3.3.8 → 3.3.20 | [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv), [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8), [GHSA-xwg4-73v4-xw9w](https://github.com/advisories/GHSA-xwg4-73v4-xw9w) |
| frontend `picomatch` | 2.3.1 → 4.0.7 | [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p), [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) |
| frontend `postcss` | 8.5.3 → 8.5.34 | [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93), [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q), [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp), [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) |
| frontend `rollup` | 4.34.9 → 4.70.2 | [GHSA-mw96-cpmx-2vgc](https://github.com/advisories/GHSA-mw96-cpmx-2vgc) |
| frontend `source-map-js` | 1.2.1 → 1.3.0 | [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) |
| frontend `vite` | 6.2.0 → 6.4.6 | [GHSA-x574-m823-4x7w](https://github.com/advisories/GHSA-x574-m823-4x7w), [GHSA-356w-63v5-8wf4](https://github.com/advisories/GHSA-356w-63v5-8wf4), [GHSA-859w-5945-r5v3](https://github.com/advisories/GHSA-859w-5945-r5v3), [GHSA-xcj6-pq6g-qj4x](https://github.com/advisories/GHSA-xcj6-pq6g-qj4x), [GHSA-g4jq-h2w9-997c](https://github.com/advisories/GHSA-g4jq-h2w9-997c), [GHSA-jqfw-vq24-v9c3](https://github.com/advisories/GHSA-jqfw-vq24-v9c3), [GHSA-93m4-6634-74q7](https://github.com/advisories/GHSA-93m4-6634-74q7), [GHSA-4r4m-qw57-chr8](https://github.com/advisories/GHSA-4r4m-qw57-chr8), [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9), [GHSA-p9ff-h696-f583](https://github.com/advisories/GHSA-p9ff-h696-f583), [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3), [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22), [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff) |
| backend `brace-expansion` | 1.1.11, 2.0.1 → 2.1.8, 5.1.4 | [GHSA-v6h2-p8h4-qcjw](https://github.com/advisories/GHSA-v6h2-p8h4-qcjw), [GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v), [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg), [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895), [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) |
| backend `cross-spawn` | 7.0.6 → 7.1.2 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| backend `diff` | 4.0.2 → 已移除 | [GHSA-73rr-hh4g-fpgx](https://github.com/advisories/GHSA-73rr-hh4g-fpgx) |
| backend `glob` | 10.4.5 → 10.5.0 | [GHSA-5j98-mcp5-4vw2](https://github.com/advisories/GHSA-5j98-mcp5-4vw2), [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) |
| backend `js-cookie` | 3.0.5 → 3.0.8 | [GHSA-qjx8-664m-686j](https://github.com/advisories/GHSA-qjx8-664m-686j) |
| backend `minimatch` | 3.1.2, 9.0.1, 9.0.5 → 10.2.6, 9.0.9 | [GHSA-3ppc-4f35-3m26](https://github.com/advisories/GHSA-3ppc-4f35-3m26), [GHSA-7r86-cg39-jmmj](https://github.com/advisories/GHSA-7r86-cg39-jmmj), [GHSA-23c5-xmqv-rm74](https://github.com/advisories/GHSA-23c5-xmqv-rm74), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| backend `picomatch` | 2.3.1 → 2.3.2 | [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p), [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) |
| backend `uuid` | 8.3.2, 9.0.1 → 8.3.2, 9.0.1 | [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) |
