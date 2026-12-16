# SolovWar 官方多人伺服器（測試）架構

## 產品邊界
此專案是獨立的 Socket.IO 測試服務，不是舊官方伺服器的覆蓋部署，也不包含遊戲前端。唯一使用情境是為 SolovWar 官方多人遊戲提供安全測試端點。Preview 根路徑提供非敏感 JSON 服務狀態，`/health` 提供 readiness；不建置玩家儀表板或公開管理介面。

## 核心架構
- Node.js 22、pnpm 11（固定至目前工作環境版本）、Socket.IO 4.x。使用 Node 原生 HTTP server，Socket.IO 共用同一個 3000/`PORT` listener；不新增資料庫或 Redis。
- 實際模組：`src/server.js`（程序入口）、`src/app.js`（HTTP／Socket.IO server factory 與短期房間狀態）、`src/worker-auth.js`（Discord session 驗證）、`src/protocol.js`（事件 schema 與速率限制）、`test/`（Node test runner + Socket.IO clients）。
- `/health` 與根狀態資訊不需登入，回應不包含 token、個人資料或密鑰；`/manus-routes.json` 列出應用頁面路由（本服務不提供 HTML 頁面）。

## 驗證流程
1. Socket.IO handshake 僅從 `auth.discordSession` 讀取 session，不使用 query string。
2. Node server 在短 timeout 下透過 HTTPS 呼叫 Worker `/api/me`，以 `Authorization: Bearer <session>` 驗證；再呼叫 `/api/player/status` 確認未封鎖。
3. 401/無效回應拒絕為未驗證；Worker 逾時、非成功狀態或不可解析時 fail closed。只把已驗證的 Discord ID 放在 socket 連線資料中；不保存 token，不把 token 寫入日誌或錯誤。
4. Browser Origin 以明確 allowlist 驗證，預設只有 `https://c112a002.github.io`。測試程式以測試 factory 注入 auth adapter，不使用可被部署環境開啟的 bypass flag。

## 房間與事件
- 固定 3 個公開大廳，每個最多 4 個玩家；每個玩家至多佔一席。Socket 只可修改自己的目前席位資料；房間事件只發送給同一房間其他玩家。
- 相容既有客戶端的公開伺服器列舉、加入／離開、狀態同步、開火、命中與清場事件。狀態輸入採嚴格 schema、數值界限與長度限制；每類事件設獨立頻率上限，Socket.IO 最大訊息大小固定。
- 房間與位置狀態只在程序記憶體中，重啟或替換後重新開始；不保證可恢復。不得把玩家位置或房間狀態持久化到 D1。
- 休閒多人相容事件與排位結果明確分離。可見的 client health 僅為遊戲同步資料，不能作為裁判依據。Server 不在此原型中產生可信勝負，不呼叫 Worker ranked API。

## 測試方式
Node 內建 `node:test` 測 HTTP 與 socket 行為；`socket.io-client` 建立兩個隔離連線。測試認證使用直接注入的 fake Worker adapter（模擬有效／過期／封鎖／服務不可用），不接觸真實帳戶或 D1。對房間隔離、房間人數、事件 payload、頻率、斷線清理及超大訊息驗證 observable server response。

## 運行與部署
- Preview 開發服務由 WebDev `runtime/dev-commands` 管理，listener 綁定 `0.0.0.0:$PORT`；本機／Preview 測試不會切換 production endpoint。
- 本階段不建立公開部署或 worker secret。記憶體房間服務未經證明可在多程序/無狀態 Autoscale 安全運作；如要新網址長時間提供 Socket.IO，需使用單一持續程序的 WebDev Reserved Hosting，另行取得使用者同意並確認平台資格與用量成本。
- 新服務公開測試前另行核對 Origin allowlist、WSS、有效 session、封鎖流程及兩個真實瀏覽器 client。正式 endpoint 只在新服務驗證完成、且使用者明確授權時才考慮切換。
