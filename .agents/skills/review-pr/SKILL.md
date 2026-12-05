---
name: review-pr
description: 審查 GitHub PR 的實際差異與行為，將獨立、可執行的問題整理為附證據的 review 項目；使用者授權發布時，一個問題建立一個行內 thread，供後續逐項對照修正 commit。適用於審查 PR、重新審查或拆分 review 意見；處理既有 threads 的程式修正使用 fix-pr。
---

# 審查 PR 與發布逐項討論

遵守專案 `AGENTS.md`。產出可查證、可獨立處理的問題，讓後續修正能對照原始 thread 與 commit。

## 審查與發布範圍

- 一般「review 這份 PR」先審查並回報；使用者要求發布到 GitHub、建立 threads，或本次工作已有相應授權時，直接完成發布，不重複詢問。
- 此 skill 不自行修改業務程式、commit、push、merge、關閉議題或 resolve threads。需要修正既有意見時，依使用者要求交由 [fix-pr](../fix-pr/SKILL.md) 的流程處理。
- 已授權的發布包含一份簡短 review 總評及逐項 thread；不自行觸發 `@codex review` 或通知其他人。

## 確認版本與既有討論

1. 取得 PR 的目的、關聯需求、base／head 完整 SHA、全部差異及必要的周邊程式，核對本機審查版本與遠端 head 一致。保留使用者未提交的變更。
2. 讀取既有 review 與 thread-aware 資料：thread ID、原始 comment ID、檔案／行號、resolved／outdated 狀態及回覆。不要只用扁平留言推測問題是否仍待處理。
3. 重審時確認既有問題是否已被修正；同一問題已有適用 thread 時，沿用並補證據，避免重新開一條。已修正的問題不重新列為待修。

## 判斷問題與證據

- 沿著變更追查呼叫端、依賴、資料與測試；優先檢查行為錯誤、回歸、權限與資料影響、錯誤路徑，以及與需求不符的測試。
- 程式缺陷需有具體觸發條件、實際／預期差異及影響，並能由程式路徑或實測支持。排除純風格偏好、與此次變更無關的舊問題及未證實的猜測。
- 缺少必要實測、回歸測試或驗收證據時，標示「驗證缺口」，解釋缺少什麼與影響哪個結論；不要偽裝成已重現的缺陷。
- 可重現時，使用本機或隔離環境取得最小案例、指令、退出碼及必要日誌；無法執行則註明原因與靜態證據。不得為取證而擅自操作正式資料或服務。
- 清楚區分本輪實跑、同版本既有證據、歷史結果與使用者回報；不要將案例載入、建置成功或模擬測試通過寫成完整功能驗收。
- 未發現可執行問題時明說，不為了產生 review 而捏造問題。

## 拆分原則

- 以能獨立修正與驗收的原因／失敗行為為單位，一個問題一個 thread；一個根因跨多個檔案仍可放在同一條。
- 不同觸發條件若需要不同修正，且可以獨立判定完成，才拆開。不要依檔案數、案例數或清單數硬拆；同一批 E2E 尚未執行通常是一個驗證缺口，實跑發現不同根因後才各開 thread。
- 問題使用穩定編號 `R<PR 編號>-NN`，例如 `R116-01`；先查既有編號，不重複使用或改編尚在追蹤的項目。
- 缺陷可標 P1／P2／P3 並解釋影響；單純驗證缺口或建議直接標明性質，不任意賦予缺陷嚴重度。

## 發布到 GitHub

發布前讀取 [行內問題模板](references/thread-template.md)，依實際證據精簡填寫，不保留空白提示。

1. 再次核對遠端 head；版本有變時先確認發現仍適用及行號正確，再發布。
2. 以最小相關異動行作為錨點，綁定審查的完整 commit SHA；建立正式 PR review 的行內留言，讓每則留言各自形成 thread，不用單一 Conversation 長留言堆放多個問題。
3. 純驗證缺口錨定缺少證據的相關案例或文件，清楚註明不是該行已確認有 bug。跨檔問題選最直接的根因位置，內文連結其他相關位置。
4. 優先使用可建立行內 review 的 GitHub 連接器；缺少能力或寫入權限時，使用已登入的 `gh api`。無權發布時保留可審閱的內容並回報，不反覆重試，也不宣稱已建立 thread。
5. 預設提交 `COMMENT` review，總評只列審查 SHA、問題數量、驗證範圍與限制；除非另有要求，不發出 approve 或 request changes。
6. 發布結果不明時先重讀 review／threads 確認，避免重送產生重複。發布後核對每個項目都有正確的檔案、行號、內容與獨立 thread，並保留 unresolved。

若工具無法建立適當的行內或檔案 thread，說明限制並交付草稿；不要把普通 Conversation 留言冒稱為 thread。既有總評可保留作歷史紀錄，後續以獨立 thread 追蹤。

## 修正交接與回報

- 每條 thread 列出可判定完成的條件。後續修正預設以獨立問題對應獨立 commit，並在原 thread 回覆可點擊的完整 SHA、修改內容及驗證結果；耦合修正需共用 commit 時說明對應關係。
- 僅補實測證據時直接回覆結果；程式早已修正時引用實際修正 commit，不要求建立空 commit。
- 簡短回報問題數、各 thread 連結、已執行與未執行的驗證，以及仍需使用者提供的資訊。相關工作若要求交接紀錄，更新同一份文件。

## 設計參考

- [Microsoft VS Code 的 review skill](https://github.com/microsoft/vscode/blob/main/.github/skills/code-review/SKILL.md)：聚焦可執行且有證據的發現，區分驗證缺口。
- [Google 的 review 留言指南](https://google.github.io/eng-practices/review/reviewer/comments.html)：說明原因，清楚表達影響與建議性質。
- [GitHub 行內 review 說明](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request)：將問題附在相關異動位置。
