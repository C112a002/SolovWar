# 本次任務 TODO

- [x] **遊戲 C 幣 HUD**：依照「給遊戲添加C幣（先暫時不在遊戲裡添加C幣獲取方式，只添加顯示C幣的欄）」新增顯示欄；登入 Discord 的玩家顯示其共用餘額，訪客不得讀取他人餘額。原先「不增加遊戲內任何 C 幣獲取方式」的限制已由使用者最新請求覆蓋；HUD 原有訪客／載入／不可用狀態保持不變。
- [ ] **遊戲內波次 C 幣獎勵**：使用者要求「在遊戲裡添加C幣獲取方法」。Discord 登入玩家完成每波可獲 10 C 幣，每個 game session／波次僅可入帳一次且必須依序請領；每滾動 24 小時最多 10 次、成功領取間隔至少 15 秒、session 建立至少 25 秒後才可領取。Worker 需驗證有效登入、session 所屬玩家、session 未結束及玩家未封鎖；使用現有 `GAME_SESSION_LIMITER` 限流。訪客不發幣；餘額只寫入 bot 共用 D1，API 故障時不得改成本地獨立餘額；HUD 顯示伺服器確認後的共用餘額。Pages 前端已上線、D1 migration 0004 已套用，但 production Worker 尚未部署新增路由；目前不能實際領取。由於敵人與勝利狀態在瀏覽器端模擬，Worker 無法獨立證明波次真的完成，現有限額只能限制可領總額與頻率，不是完整反作弊。
- [x] **Discord 登入與安全讀取**：只有使用有效 Discord 登入 session 的玩家，才能由遊戲查詢對應 Discord ID 的 C 幣餘額；bot 服務端憑證不得放進前端或 Git；餘額讀取失敗時不可誤顯示為 0。Worker 已部署；無登入 session 的 `/api/player/coins` smoke test 回應 401；secret binding 只核對名稱，沒有讀出或輸出其值。
- [ ] **bot 與遊戲雙向共用同一份餘額**：bot 現有 C 幣操作與遊戲顯示採用同一權威資料源；保留 bot 的既有簽到、轉帳、下注、挖礦、管理發放與礦場消費行為，並避免負餘額、重複發放或 API 故障時切換成互相分裂的本地餘額。共用 Worker API 與 D1 已部署；修改版 bot 檔案已交付，但使用者 bot 主機尚未安裝修改版、設定 `SOLVOWAR_COINS_API_URL` 和 `SOLVOWAR_COINS_API_SECRET` 並重啟，因此雙向同步尚未啟用。
- [ ] **保留既有餘額資料**：確認要使用的舊 bot SQLite 資料庫後，僅匯入 `coins` 資料所需的 Discord ID、餘額和冷卻資料；匯入不得覆蓋已存在的共用餘額。已確認以附件 `Bot/bot.db` 為來源；匯入程式只新增 D1 不存在的錢包並保留簽到／挖礦冷卻。D1 目前錢包與操作紀錄皆為 0，尚未匯入；待使用者以修改版設定啟動 bot 後，才會從該 bot 的本機資料庫自動匯入。
- [x] **bot 檔案交付與秘密保護**：只提供實際修改的 bot 檔案，不提供完整 bot ZIP；附件中的 AI API key、token 及其他 secret 不得複述、寫入提交或放進交付檔。已交付精簡 ZIP，僅含五個修改檔；敏感字串掃描未發現疑似憑證。
- [ ] **發佈準備與線上核驗**：更新 Pages 發佈用遊戲 ZIP 與 Worker/migration 原始碼；完成適用的語法與餘額路徑測試。已完成 Python／Worker ESM 語法檢查、Wrangler dry-run bundle、SQLite migration／交易冪等測試、礦場逾時恢復測試與 ZIP integrity check；程式碼已推送至 `origin/main`。D1 migration history 已核對並記錄 `0001`–`0004`。GitHub Pages 最新工作流成功，首頁與獎勵相關 JS 均回應 HTTP 200。Production Worker 尚未部署 `reward-wave` 路由；對該路由的未登入 POST 實測回應 HTTP 200，而非預期 401，因此目前不可宣稱波次獎勵 API 已上線。Worker 部署待完成；bot 主機設定與舊餘額匯入亦仍待完成。
- [x] **主選單 C 幣圖標**：讓遊戲裡的主選單在顯示 C 幣時會使用使用者提供的圖標。已以原始透明 PNG 替換餘額欄的文字標籤，加入自適應像素化圖示樣式；C 幣讀取與訪客／錯誤狀態邏輯不變。已驗證圖檔 hash、透明通道、HTML/CSS 資源引用及 ZIP 完整性。
- [x] **根目錄主選單 C 幣面板**：「遊戲的主選單並未正常顯示C幣的面板在右上角」；在主選單右上角顯示提供的金幣圖標及登入玩家的 Discord 共用 C 幣餘額，訪客顯示登入提示，並處理載入／不可用狀態，失敗時不得顯示為 0；登入或登出時重新更新，且不新增遊戲內獲幣方式。已完成主選單 HTML/CSS/JS，圖標載入自 `./game/assets/ui/coin-icon.png`，沿用現有登入 session 查詢 `/api/player/coins`。
- [x] **主選單遊戲模式選擇頁**：「開始遊戲」不再直接進入遊戲，改為先開啟模式選擇頁，並以文字按鈕「無盡征途」保留原本與人機對戰的波次玩法。已將開始鈕改為按鈕、新增 `#mode-screen` 頁面（標題、模式卡、Discord／C 幣提示、返回主選單），支援 `#modes` 深層連結、瀏覽器上一頁與 Esc 返回；原有的 Discord 封鎖／驗證狀態檢查仍會在開啟模式頁與進入模式時各檢查一次。已用 Chromium 於 1440×900、1024×768、390×844、844×390 驗證版面與流程，無水平溢出。
- [x] **玩家第一人稱全身模型**：「給玩家添加完整的模型（用目前人機的建模去改）」。新增 `js/playermodel.js`，沿用 `bots.js` 的盒狀人形比例與 `armIK` 兩段手臂 IK，建立 70 個 mesh 的完整玩家身體（頭盔與夜視鏡座、臉部貼圖、戰術背心與胸掛彈匣袋、無線電天線、肩帶、背包、腰後包、青色識別臂帶、兩段手臂與手套指節護片、髖膝踝三段腿與護膝、槍套、靴子）。第一人稱下頭部實體隱藏、只留 `layers.set(2)` 陰影代理球參與 shadow map，模型手臂亦隱藏以免與持槍視模型重疊；`scene.js` 移除舊的五個膠囊代理並改由 `syncPlayerShadow()` 每幀驅動 `updatePlayerModel()`，身體相對相機後移 0.12。行走、蹲下、滑鏟與落地的姿勢方向已依玩家面向 -z 修正，踝關節反向補償讓鞋底貼平地面（站姿最低點 -0.007、蹲姿 +0.003、滑鏟 -0.000）。已於本機與線上 Chromium 驗證低頭 45–75 度、第三人稱除錯視角與 `node --check` 語法檢查。

- [x] **Socket.IO 多人連線模式入口**：在「選擇遊戲模式」新增「多人連線」卡片，導向 `game/?mode=multiplayer`；遊戲頁載入 Socket.IO CDN 與多人伺服器面板，支援玩家名稱、選擇 3 個公開伺服器、成員狀態、返回模式頁。
- [x] **多人玩家同步與基礎射擊同步**：使用 Socket.IO 廣播玩家位置、旋轉角度、生命值與 `combat:shot` 事件；遠端玩家以目前玩家模型複製品顯示並平滑插值；多人模式停用單人 AI 波次，加入房間後才進入戰場。
- [x] **WebDev 後端部署**：Express + Socket.IO 後端已部署至 `https://solovwarserv-eoqvavot.manus.space`，Autoscale／on_demand、閒置 30 分鐘、健康端點 `/health`、固定 3 個公開伺服器且每台最多 4 人；前端明確提示冷啟動與伺服器容量限制。後端本機多客戶端容量測試已通過。
- [ ] **公開存取設定**：目前公開後端網址仍被 WebDev App Auth 導向登入頁（`/health` 回傳 302），GitHub Pages 無法匿名建立 Socket.IO 連線；需在 WebDev 專案設定中將後端服務設為公開匿名存取後，才能完成線上 Socket.IO smoke test。
- [x] **GitHub Pages 遊戲包整合**：已更新遊戲 ZIP 內容，包含多人 HTML、CSS、loader、main、combat 與 multiplayer 模組；原有完整 `css/style.css` 已保留並安全追加多人樣式。

- [x] **遊戲內返回主選單**：新增固定「主選單」按鈕，單人與多人遊戲均可返回 `../#modes`；多人離開前會通知 Socket.IO 伺服器並清理遠端玩家模型。
- [x] **三個公開多人伺服器**：多人入口改為顯示 3 個固定公開伺服器，不再建立或輸入房間代碼；每台最多 4 人，滿載伺服器不可選擇。既有 Discord 封鎖驗證仍阻止被封鎖玩家進入。

- [x] **自訂伺服器模式**：模式選擇頁新增「自訂伺服器」，遊戲頁支援輸入玩家自架 Socket.IO 網址、房間名稱／代碼與可選密碼；建立與加入房間均直接連線至使用者指定的伺服器，官方三台公開伺服器模式保留，Discord 封鎖驗證流程不變。
- [x] **自訂伺服器範本**：新增 `custom-server/`，提供 Node.js 20、Express、Socket.IO、可選密碼、每房容量、玩家狀態同步、射擊事件同步、健康檢查與 Dockerfile；房間資料只保存在自架伺服器記憶體中。
- [x] **自訂模式驗證**：完成 loader／多人客戶端／伺服器語法檢查，並以本機多 Socket.IO 客戶端驗證無密碼、有密碼、錯誤密碼、玩家狀態與射擊事件。
- [x] **自訂伺服器 P2P 模式**：自訂伺服器頁面新增最多兩人的 P2P 手動交換選項；房主產生 WebRTC SDP Offer／ICE 邀請碼，訪客產生 SDP Answer／ICE 回覆碼，房主貼回後透過 RTCDataChannel 直接同步玩家狀態與射擊事件。使用 Google 公開 STUN，並明確警告 P2P 無法提供伺服器端防外掛。

## 靶場模式（2026-11-28）
- [x] 在模式選擇頁新增「靶場」，置於「無盡征途」與「多人連線」之間。
- [x] 匯入使用者提供的靶場 OBJ、MTL 與 13 張材質貼圖，修正 OBJ 的 MTL 檔名參照。
- [x] 新增 `?mode=range` 單人路由；不啟動 Socket.IO、P2P 或多人房間面板。
- [x] 使用原始靶場模型渲染地圖，並建立輕量化地面／外牆碰撞邊界，避免行動裝置體素化高成本。
- [x] 靶場模式停用 AI 波次，保留移動、瞄準、射擊、設定與返回主選單功能。
- [ ] GitHub Pages 部署完成後進行行動裝置實機驗證。

## 後台清場測試（2026-11-29）
- [x] 在現有 Discord 管理員後台新增「清場測試」分頁與「直接觸發清場」按鈕；可選擇全部官方公開伺服器或 `server-1`–`server-3`，操作前顯示破壞性操作確認，執行中防止重複點擊並顯示成功／無在線玩家／失敗狀態。
- [x] Worker 新增僅限 `requireAdmin()` 通過的 `POST /api/admin/clear-sweep`，由伺服器端 RSA 私密簽章呼叫官方多人後端；私密簽章金鑰不進前端或 Git。
- [x] 官方多人後端新增短時效 RSA 簽章驗證的 `/admin/clear-sweep`，向指定公開伺服器廣播 `combat:clear` 並將在線玩家生命同步為 0；自訂伺服器與 P2P 房間不受中央按鈕控制。
- [x] 已完成後台／Worker／後端語法檢查、Wrangler dry-run、未授權拒絕、RSA 簽章成功、冷卻限制及兩名 Socket.IO 客戶端清場事件廣播測試。

## 地圖建模細節升級（2026-12-10）

- [x] **主戰場環境細節**：新增 7 組低矮排水格柵、2 組區域地面標記，以及 3 組牆面通風盒與格柵。貼花以 quaternion 平貼地面；近距離不佔用主要通道。
- [x] **靶場訓練設施**：在既有五處靶位加上人形靶紙與低面數金屬支架；新增合併站點標牌與發射線標記。靶紙材質帶低強度自發光，以維持暗場景辨識度。
- [x] **手機效能與玩法相容**：重複零件採共用幾何與 `InstancedMesh`；新增網格標記為視覺專用，不加入射線判定、碰撞或導航資料。未改動 AI、武器、玩家移動與既有地圖 OBJ。
- [x] **載入與驗證**：新增 `js/map-details.js`，更新遊戲模組載入順序與 cache-bust。兩種模式均以 Chromium 載入並確認新增網格建立且沒有 page error；靶場近景已目視檢查，主戰場地貼高度已以幾何 bounds 驗證。尚未在實體手機量測效能。

## 手機操控位置與尺寸設定（2026-12-10）

- [x] **手機按鈕版面編輯**：設定新增「調整按鈕位置」入口，可拖曳跳躍、直接開火、開鏡開火、換彈、瞄準、蹲下及武器列；原本浮動式移動搖桿行為不變。
- [x] **小幅尺寸調整**：增加 90%–110%、每次 5% 的觸控按鈕縮放控制；按鈕位置以螢幕比例保存，旋轉或縮放時自動限制在畫面內。
- [x] **設定保存與安全操作**：沿用本機 `solovwar-settings` 保存位置與尺寸；編輯時暫停遊戲操作，完成或按 Esc 返回設定；還原設定會一併重設新項目。
- [x] **自動化驗證**：Chromium 觸控模擬器以 390×844 直向測試按鈕拖曳、尺寸 110%、位置保存與重設；844×390 橫向檢查按鈕仍在畫面內；page error 為 0。尚未在實體手機測試手感。

## 設定面板的主選單按鈕（2026-12-11）

- [x] **設定開啟時隱藏主選單按鈕**：原因為設定面板 `#settings` 的 `z-index: 20`，低於主選單按鈕 `.game-menu-button` 的 `z-index: 31`，且 `openSet()` 只加了 `body.setopen`，沒有隱藏該按鈕；既有的 `body.setopen #gear`／`#nightVisionToggle` 隱藏規則也漏了它。已在 `SolovWar/css/style.css` 沿用同一寫法新增 `body.setopen .game-menu-button, body.setopen .admin-clear-sweep-button { display: none }`，關閉設定（`closeSet()` 移除 `setopen`）後按鈕會恢復；多人模式的 `hidden` 狀態不受影響。已重新打包 `SolovWar-textures-updated.zip`，zip 內僅 `css/style.css` 有變動並通過完整性檢查。

## 天空渲染：雙層雲與雲遮太陽（2026-12-11）

- [x] **雙層雲**：天空 shader 新增高空卷雲層（`cloudFieldHigh`，只有 broad + broken 兩個倍頻，薄、細、帶狀），中低層積雲沿用原本四倍頻 `cloudField`；低層漂移 0.001265/秒（沿用原本漂移量），高層 0.0029/秒約 2.3 倍快，兩層用不同 UV 縮放與高度淡出。
- [x] **雲底／太陽方向對比加強**：`cloudLight` 範圍從 0.48~1.0 拉大到 0.38~1.0，雲暗部底色從 0.37 降到 0.30，薄邊乘 0.80~1.0，再乘 `0.72+0.28*sunSide` 做方向性遮光；迎陽面仍亮，背陽面與雲底明顯變暗，近太陽的亮邊從 0.35 提高到 0.42 保留銀邊。
- [x] **雲遮太陽壓暗主光**：shader 原本只降 `sunColor`（`1.0-cloudCover*0.65`）。新增 CPU 版雲場（與 shader 同一組 hash／noise 常數）算太陽方向的雙層雲量 `cloudCoverAtSun()`，`animateLamps` 每幀平滑後同步降低 `concreteKey` 強度，滿遮時最多降 55%（降到 45%），夜間不壓暗；`updateAtmosphere` 只重算無雲基準強度。已用 Node 抽取實際程式碼測試：1 小時模擬中太陽方向雲量在 0~1 之間變化，夜間為 0。
- [x] **風向一致**：`config.js` 新增全場唯一風向 `WIND_TRAVEL`（雲目視往西北偏西走，沿用原本雲漂移的方向）與 `WIND_FROM`（上風處，東南偏東）；天空 shader 用 uniform `windTravel` 驅動兩層雲漂移，風聲音效在 `audio.js` 用 `StereoPanner` 把聲源放在上風處，並以與 `snd()` 定位音效同一條公式按玩家 yaw 每幀更新聲像，轉身時風聲會跟著換邊；無 StereoPanner 的瀏覽器退回原本不分左右的接法。Path Tracer 環境貼圖的低解析雲仍維持原本的軟漂移，未改。
- [ ] GitHub Pages 部署完成後，實際進遊戲看雙層雲、雲底明暗與雲遮太陽時場景變暗的效果，並確認風聲方向感。

## 指數霧與主選單畫質選項同步（2026-12-11）

- [x] **線性霧改 FogExp2**：`SolovWar/js/scene.js` 的 `scene.fog` 由 `THREE.Fog(0xc8c4b8, 10, 42)` 改為 `THREE.FogExp2(0xc8c4b8, 0.032)`；密度按舊線性霧中點對齊（26 公尺處都是約 50%，20 公尺 34% 對舊 31%、30 公尺 60% 對舊 63%），近處略有薄霧、遠處不會完全死白。`updateAtmosphere` 的 `scene.fog.color` 日夜調色不變，程式裡沒有其他 `fog.near`／`fog.far` 引用。
- [x] **主選單畫質選項與遊戲內同步**：主選單 `index.html` 的畫質下拉原本只有省電／平衡／細緻三個，遊戲內 `game/index.html` 的 `#quality` 有六個（另有高級／超高／終極），共用同一份 `localStorage["solovwar-settings"]`，所以遊戲內選了高級以上再回主選單會顯示不出來。已補上高級／超高／終極三個選項，文字與遊戲內完全相同；`menu.js` 新增 `QUALITY_OPTIONS` 六值清單，讀檔時未知畫質值回平衡、觸控裝置的終極降為超高，開啟設定與改選時也比照遊戲內 `ui.js` 停用終極選項並防呆，終極標籤在觸控裝置顯示「終極（僅電腦版）」。已用程式比對確認主選單與遊戲內六個選項的值與文字完全一致，`menu.js` 與 `scene.js` 語法檢查通過，zip 內僅 `js/scene.js` 有變動。
- [ ] GitHub Pages 部署完成後，在主選單設定確認畫質有六個選項、在遊戲內選高級／超高後回主選單仍正確顯示，並進遊戲確認霧感沒有異常。

## 自訂按鈕時隱藏暫停畫面（2026-12-11）

- [x] **自訂按鈕位置時不顯示「繼續戰鬥」**：原因為開設定時 `openSet()` 會 `setActive(false)` 並顯示暫停畫面 `#overlay`（中間的「繼續戰鬥」按鈕），設定面板 `#settings`（z-index 20）蓋得住它；但點設定裡的「調整按鈕位置」後，`body.touch-layout-edit` 會把 `#settings` 藏起來、只顯示編輯器，`#overlay` 卻還在螢幕中間且可以點到，誤觸會在編輯中途把遊戲恢復、狀態錯亂。已在 `css/style.css` 沿用同一寫法新增 `body.touch-layout-edit #overlay { display: none !important }`（`!important` 蓋過 `setActive(false)` 寫的 inline `display: flex`，結束編輯拿掉 class 後暫停畫面會恢復）；另在 `player.js` 的 `#start` 點擊處理加一道防線，編輯中點到也直接忽略。zip 內僅 `css/style.css` 與 `js/player.js` 有變動，`player.js` 語法檢查通過。
- [ ] GitHub Pages 部署完成後，實際進設定點「調整按鈕位置」，確認螢幕中間沒有「繼續戰鬥」按鈕，結束編輯後暫停畫面與設定都正常回來。

## 塑膠管套用刮痕材質（2026-12-11）

- [x] **牆邊工業塑膠管換材質**：截圖裡從天花板垂下來的深灰色細管是 `js/scene.js` 的 `map-detail-industrial-pipes`（`CylinderGeometry` 半徑 .055，垂直立管＋沿牆短橫管共用同一個 `InstancedMesh`），原本只有素色 `0x62666a`。已把使用者提供的灰色刮痕圖轉成 512×512（方便重複平鋪與 mipmap）存為 `assets/textures/plastic_pipe.jpg`（平均色 `#5e5d62`，與舊素色相近，整體色調不變，只多了刮痕），管子材質改為 `map` 貼圖、粗糙度 .6、金屬度 .05（塑膠感），`repeat (2, 5)` 讓刮痕在管徑約 0.35 公尺的圓周與數公尺管長上不會被拉成一條條長紋。貼圖以 `TextureLoader` 非同步載入（與玻璃貼圖備援相同寫法），載入失敗也不會卡住遊戲。zip 內僅 `js/scene.js` 有變動並新增該貼圖檔，`scene.js` 語法檢查通過。
- [ ] GitHub Pages 部署完成後，實際進遊戲看牆邊塑膠管，確認刮痕有貼上去、色調沒有變太亮或太暗，橫管與立管都正常。
