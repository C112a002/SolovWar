# SolovWar 官方多人伺服器（測試）需求

## 目標
建立獨立的官方 Socket.IO 測試服務原型，先驗證玩家身分與現有公開多人房間協定。舊官方伺服器與正式遊戲 endpoint 維持不變；本階段只允許本機與 WebDev Preview 測試，不公開部署。

## 玩家身分與存取
- 官方測試服務需以 Socket.IO `auth.discordSession` 收到 Discord session；不得放在 URL query、日誌、錯誤訊息或伺服器回傳資料中。
- 伺服器透過 HTTPS 呼叫 `https://solovwar-discord-auth.solovwar-auth.workers.dev/api/me` 驗證 session，使用回應中的 `user.id` 作為 Discord ID；再呼叫 `/api/player/status`。
- 沒有 token、token 無效／過期、玩家已封鎖，或 Worker 無法確認玩家狀態時，拒絕官方伺服器連線（fail closed）。伺服器只保留連線所需的 Discord ID，不持久化 token。
- 瀏覽器 Origin 使用明確 allowlist，預設只允許 `https://c112a002.github.io`；不使用萬用字元。自訂伺服器及 P2P 模式不可收到官方 Discord session token。

## 多人協定
- 服務端與現有客戶端相容：`server:list`、`server:join`、`server:state`、`server:leave`、`player:state`、`combat:shot`、`combat:hit`、`combat:damage`、`combat:kill`、`combat:clear`。
- 公開大廳原型提供 3 個伺服器，每台最多 4 位玩家；房間狀態只保存在記憶體，程序重啟後房間與座位會消失，不能宣稱資料持久。
- 驗證訊息結構、欄位型別／長度／數值範圍、房間與 socket 座位關係、每事件速率及最大 payload；不同房間不得互相接收狀態或戰鬥事件。
- `player:state.health`、客戶端 `combat:hit.targetId/amount/head` 及所有客戶端勝負／擊殺報告都視為不可信。可為現有遊戲的休閒模式維持有界限、明確標記為非排位的相容行為，但不得用於排名、獎勵或可信比賽結果。

## 排位／賽季約束
- 本階段不實作、呼叫或測試排位賽果 API，也不宣告任何比賽結果為排位結果；不設定、不讀取或保存任何排名伺服器密鑰。
- 只有在後端權威命中、傷害與勝負判定設計通過安全審查，並由使用者另行授權後，才接入賽果回報。
- 保留既有排位產品規格：每季三個月；段位順序為青銅、白銀、白金、黃金、鑽石、傳奇、不朽傳奇。既有 Worker 每勝 +25、每敗 -20、平手 0；本服務原型不更動該規則或 D1 schema。

## 測試與驗收
- 自動測試服務健康端點、缺少／失效 session、封鎖與身份服務不可用時拒絕連線、合法測試身份連線、雙客戶端房間加入與狀態同步、容量限制、斷線清理、惡意或超大 payload、越房間操作與速率限制。
- 身分 Worker 的自動測試使用注入的測試 adapter，不提供任何可在 production 開啟的「免驗證」環境變數或路徑。真實 Worker 有效登入、封鎖名單與正式遊戲前端連線仍需後續在新測試網址驗證。
- 測試結果需區分已驗證、未驗證及刻意停用項目；本機或 Preview 成功不等於新公開 WSS 部署成功。

## 不可做事項
- 不覆寫、下線或切換 `https://solovwarserv-eoqvavot.manus.space`；不修改正式 Pages endpoint 或部署前端。
- 本階段不部署公開 Socket.IO 服務、不啟用 Reserved Hosting、不設定 Worker secret、不部署 Worker、不寫入 D1。
- 未有伺服器權威裁判前，不以瀏覽器提供的傷害、擊殺、勝負或分數送交排名系統。
