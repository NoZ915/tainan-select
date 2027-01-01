# 自動檢查與部署放行

`.github/workflows/ci.yml` 在目標為 `main` 的 PR（含草稿）及 `main` push 執行，使用 Node.js 24、各自的 lockfile 與 `npm ci` 安裝前後端依賴。所有 PR 都執行兩個固定名稱的檢查，不用路徑篩選，避免必要檢查因文件或單側修改而一直等待。

| 檢查名稱 | 指令（於對應目錄執行） |
| --- | --- |
| `Backend checks` | `node node_modules/typescript/bin/tsc --noEmit`、`npm test` |
| `Frontend checks` | `npm run lint`、`npm test`、`npm run build` |

workflow 只有 `contents: read`，不保留 checkout 憑證，不讀取 production secrets，也不執行部署。`DOTENV_CONFIG_PATH=/dev/null` 避免 dotenv 載入本機設定；測試使用合成身份與模擬服務，前端建置使用 `https://api.invalid/api`，產物只作為建置檢查，不發布到正式站。

需要隔離 MySQL 的三個後端案例未配置測試 DB 時會略過；完整瀏覽器 E2E、真實 Google 登入與舊 Pages staging 建置腳本的 `.test.mjs` 案例不包含在這兩個 job，不能把 CI 綠燈當成完整功能驗收。E2E 執行方式見 [核心流程驗證](core-e2e.md)。

## 合併與部署門檻

workflow 檔只會產生檢查結果，不會自動修改 GitHub 分支保護或平台設定。啟用順序如下：

1. 先確認本 PR 的 `Backend checks`、`Frontend checks` 都在 GitHub Actions 成功。
2. 在 `main` 的分支保護或 ruleset 中要求這兩個檢查通過才能合併；只新增 workflow 不會阻止失敗的 PR 被合併。[GitHub 官方說明](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
3. 沿用既有 Railway／Cloudflare Pages 的 main 自動部署。Railway 可啟用 **Wait for CI**，等待該 commit 的 GitHub Actions 完成；這不取代 PR 的必要檢查或服務啟動驗證。[Railway 官方說明](https://docs.railway.com/deployments/github-autodeploys)
4. 合併後分別核對前後端成功部署的 commit；CI 成功、平台部署成功與功能驗收各自記錄。

2026-12-23 本輪唯讀查詢 `main` 的分支保護回傳 `Branch not protected`；本文件所列門檻是啟用步驟，不代表已配置。未在本次新增 CI 時修改平台設定或觸發正式部署。Railway Wait for CI 與 GitHub rulesets 的即時狀態尚未重新核對。

## 實際 production ENV 在服務啟動時檢查

GitHub runner 的 ENV 與 Railway 容器的 ENV 是兩份不同設定。即使 CI 通過，也不能證明 production 已設定學校網域，因此在 `server.ts` 載入 DB／Passport、監聽 HTTP 前，由 `readRuntimeConfig(process.env)` 驗證實際部署設定：

- `NODE_ENV=production` 預設要求 `ALLOWED_EMAIL_DOMAIN` 非空且為單一有效網域；不寫死正式網址或預期網域。
- 缺漏或格式錯誤會非零退出，無法通過部署健康檢查。CI 測試此行為，部署容器則執行真正的檢查。
- 隔離 production 要只用白名單時，必須明確設定 `ALLOW_EMPTY_EMAIL_DOMAIN=true`。development 維持可留空。正式服務必須移除例外或設為 `false`。
- 合法但填錯的網域無法由格式驗證判斷；正式站仍須比對預期學校網域與成功部署快照，見[學校登入部署放行清單](../operations/school-login-2026-12-23.md)。

## 本輪本機驗證（2026-12-23）

Node.js 24.23.0、`DOTENV_CONFIG_PATH=/dev/null`：後端 `npm test` 為 106 項通過、0 失敗、3 略過，`tsc --noEmit` 通過；前端 `npm test` 為 24 項通過，lint 與 build 通過。前端 build 使用上述合成 API URL，只有既有的大型 chunk 提醒。GitHub runner 的實際執行結果另記於 PR，不以本機結果冒充遠端通過。
