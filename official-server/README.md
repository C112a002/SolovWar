# SolovWar 官方多人伺服器（測試）

這是獨立的 Socket.IO staging 原型，與現有線上服務分離。原型可驗證 Discord 玩家連線、公開房間同步與基本訊息防護；目前所有房間都明確標示為非排位，且不呼叫 Worker 的賽果 API。

## 本機／Preview 執行

需求：Node.js 22 與 pnpm 11.25.0。

```sh
pnpm install
pnpm test
pnpm dev
```

開發服務監聽 `0.0.0.0:$PORT`（未設定時使用 3000）。`GET /health` 是無登入 readiness；根路徑回傳非敏感服務狀態；Socket.IO 使用 `/socket.io`。

## 環境變數

| 名稱 | 用途 | 預設／限制 |
|---|---|---|
| `PORT` | HTTP 與 Socket.IO listener | 預設 `3000` |
| `AUTH_WORKER_URL` | Discord session 與玩家封鎖狀態驗證 Worker | 預設 `https://solovwar-discord-auth.solovwar-auth.workers.dev`；正式環境需 HTTPS |
| `ALLOWED_ORIGINS` | 逗號分隔的瀏覽器 Origin allowlist | 預設只允許 `https://c112a002.github.io`；不要使用 `*` |

玩家 session 只可使用 Socket.IO handshake 的 `auth.discordSession` 傳入；不得放入 query string、程式碼、環境設定檔或日誌。服務端透過 Worker `/api/me` 及 `/api/player/status` 驗證，遇到未登入、過期、封鎖或 Worker 無法確認時拒絕連線。

## 測試範圍與限制

測試使用內部注入的假身份 adapter，不連線真實帳戶、不修改 D1。實際有效 Discord session、真實封鎖名單及正式遊戲頁面到新伺服器的瀏覽器 WSS 流程尚未驗證。

現有客戶端會自行提供命中目標、傷害值和爆頭判斷。原型只以休閒／非排位用途處理相容 hit event，並限制 payload、目標房間與傷害範圍；這不是伺服器權威射擊裁判。排位賽果提交沒有實作，沒有設定任何排名伺服器密鑰。

目前只做本機／WebDev Preview；沒有公開服務網址。房間資料只在程序記憶體，程序重啟後會消失。未經使用者另行同意，不發布、啟用 Reserved Hosting、不切換舊 endpoint、不部署 Worker、不設定 secrets。
