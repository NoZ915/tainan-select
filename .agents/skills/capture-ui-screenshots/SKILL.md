---
name: capture-ui-screenshots
description: 用 Playwright 在本機操作台南選前端，以相同資料與視窗寬度截取 base 分支與目前版本的畫面，供 PR「畫面前後對照」使用。適用於替畫面相關的 PR 補截圖、重拍前後對照或檢查版面；PR 描述本身用 write-pr 撰寫。
---

# 截取畫面前後對照

遵守專案 [AGENTS.md](../../../AGENTS.md)。對照表格式以 [PR 撰寫指南與模板](../../../docs/templates/pr-writing.md) 的「畫面前後對照」為準，本 skill 只負責操作與截圖。參考腳本：[scripts/capture-example.mjs](scripts/capture-example.mjs)。

## 事前確認

- 確認本機後端與前端開發伺服器已在跑：用 `lsof -iTCP -sTCP:LISTEN -P` 找 port，再以行程的 cwd 確認屬於本專案。前端預設 `5173`、後端 `8080`，實際以 `.env` 與輸出為準。不要重啟或停掉使用者自己開的伺服器。
- 確認 `frontend/.env` 的 API 網址指向本機後端；只檢查變數名稱與是否為本機，不輸出值。
- Playwright 已列在 `frontend/` 的 devDependencies。瀏覽器用系統 Chrome：`chromium.launch({ channel: 'chrome' })`，不另外下載瀏覽器。
- 所有腳本、暫存副本與截圖都放在本次工作階段的暫存資料夾，不放進 repo，也不 commit。

## 準備「之前」的版本

- 「之前」預設是 PR 的 base 分支（通常是 `origin/main`），先 `git fetch` 並記下短 SHA，寫進對照表的說明。
- 用 `git archive <base> frontend | tar -x -C <暫存資料夾>` 取出前端，不建立 git worktree，也不切換使用者的分支。
- `node_modules`、`.env`、`.env.development.local` 用 symlink 指回專案的 `frontend/`，不複製 `.env` 內容。先 `git diff <base> -- frontend/package.json frontend/package-lock.json`，依賴不同時改在暫存副本內另行安裝，並在回報中說明。
- 另寫一份 Vite 設定：`cacheDir` 指到暫存資料夾、`server.port` 用未佔用的 port（例如 `5175`）並設 `strictPort`，避免蓋掉使用者開發伺服器的 `node_modules/.vite` 快取。以背景工作啟動，截完立即停止。

## 截圖規則

- 後端 CORS 只允許設定的前端網址，另開的 port 會被擋。在 Playwright 的 `context.route` 攔截 API：要轉送的 GET 用 `route.fetch` 並把 `origin`、`referer` 改成允許的前端網址，再補上對應的 `access-control-allow-*` header；不改後端設定。
- 截圖過程不寫入後端，只轉送已確認唯讀的 GET（參考腳本的 `READ_ONLY_GET_ROUTES`），轉送時拿掉 `cookie` 與 `X-Analytics-Client-Id`。非 GET、OPTIONS 與不在清單內的 GET 一律在瀏覽器端直接回應，不送到後端。
- GET 也可能寫入：`GET /api/courses/:id` 會記錄瀏覽並累加瀏覽次數，`GET /api/timetables` 找不到課表時會建立。要加進唯讀清單前，先查該路由的 controller 與 service 確認沒有寫入。
- 課程詳情、登入後的帳號課表等畫面，用場景的 `mocks` 直接回應假資料，不轉送到後端。腳本遇到未轉送的 GET 會印出警告，照著補 mock。
- 前後版本執行完全相同的操作：相同身分、學期、加入的課程與順序。預設截電腦版 `1280px` 與手機版 `390px`（`isMobile`、`hasTouch`），`deviceScaleFactor: 2`；整頁用 `fullPage`，彈窗改用較高的 viewport 或先捲到頂端。
- 截整頁或彈窗前移開滑鼠、移除操作後留下的 hover 與焦點外框，並用 `page.screenshot` 的 `style` 選項隱藏通知（參考腳本的 `settleForScreenshot` 與 `HIDE_NOTIFICATIONS_STYLE`）；通知有進出場動畫，逐一點關閉並不穩定。要截通知本身時先關閉彈窗再截，因為通知會被彈窗的遮罩蓋住。時間相關的畫面（「現在」的節次等）前後版本在同一段時間內連續截取。
- 檔名使用 `before-<畫面>.png`、`after-<畫面>.png`；本次新增、之前沒有的畫面只截 `after`，對照表寫「（之前沒有這個畫面）」。
- 截完逐張開啟檢查內容是否正確、是否被遮罩或卷軸切掉；需要時量元素尺寸佐證（例如左右欄是否同高、是否還有內部卷軸）。
- 預設不加標註；操作步驟不直觀時，才在對照表的畫面名稱下補一句怎麼操作。

## 測試資料

- 優先用訪客課表與本機 dev 資料庫的既有資料；查詢資料庫只做唯讀查詢。
- 找不到需要的情境時（例如缺時段課程），先提出不改資料庫的做法，例如在瀏覽器修改訪客課表的 localStorage。使用者明確授權修改本機資料庫時，先確認連線目標是本機、挑選不影響其他資料的筆數，在單一交易內修改，並把原始值與還原 SQL 交給使用者。
- 不修改 production 或其他遠端資料庫。

## 交付與清理

- GitHub 沒有公開的 PR 圖片上傳 API：開啟截圖資料夾（macOS 用 `open <路徑>`），請使用者把圖拖進 PR 描述或留言的輸入框，再把產生的附件網址貼回。不要把圖片 commit 到 repo 或其他分支充當圖床。
- 拿到網址後依 write-pr 與模板更新「畫面前後對照」；使用者授權更新遠端 PR 時，只改這一小節並回讀確認。
- 圖片已上傳後，刪除暫存資料夾內的截圖、腳本、暫存副本、Vite 快取與 Finder 產生的 `.DS_Store`，停止為「之前」版本啟動的伺服器，並確認暫存資料夾已清空。
- 回報時交代截圖條件、base 短 SHA、轉送與 mock 了哪些請求，以及無法重現或未截取的畫面。
