(() => {
  const aboutButton = document.querySelector(".about-item");
  const aboutDialog = document.querySelector("#about-dialog");
  const aboutClose = document.querySelector(".dialog-close");
  const settingsButton = document.querySelector(".settings-item");
  const settingsDialog = document.querySelector("#settings-dialog");
  const settingsClose = document.querySelector(".settings-close");
  const exitButton = document.querySelector(".exit-item");
  const notice = document.querySelector("#notice");
  const startLink = document.querySelector(".start-item");
  const announcementButton = document.querySelector("#announcement-open");
  const announcementDialog = document.querySelector("#announcement-dialog");
  const announcementClose = document.querySelector(".announcement-close");
  const announcementList = document.querySelector("#announcement-list");
  const announcementLoading = document.querySelector("#announcement-loading");
  const rankingButton = document.querySelector("#ranking-open");
  const rankingDialog = document.querySelector("#ranking-dialog");
  const rankingClose = document.querySelector("#ranking-close");
  const rankingList = document.querySelector("#ranking-list");
  const rankingLoading = document.querySelector("#ranking-loading");
  const achievementList = document.querySelector("#achievement-list");
  const rankedStatus = document.querySelector("#ranked-status");
  const rankedProfile = document.querySelector("#ranked-profile");
  const rankedLoginButton = document.querySelector("#ranked-login");
  const rankedRetryButton = document.querySelector("#ranked-retry");
  const rankedLeaderboard = document.querySelector("#ranked-leaderboard");
  const rankedLeaderboardStatus = document.querySelector("#ranked-leaderboard-status");
  const status = document.querySelector("#settings-status");
  const keybindList = document.querySelector("#keybind-list");
  const coinBalancePanel = document.querySelector("[data-coin-balance]");
  const coinAmount = document.querySelector("[data-coin-amount]");
  const modeScreen = document.querySelector("#mode-screen");
  const modeBack = document.querySelector(".mode-back");
  const modeAccount = document.querySelector("[data-mode-account]");
  const modeButtons = Array.from(document.querySelectorAll("[data-mode]"));
  const desktopKeys = window.matchMedia("(pointer: fine)");
  const touchDevice = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
  const STORAGE_KEY = "solovwar-settings";
  const MODE_HASH = "#modes";
  const DEFAULT_BIND = {
    fwd: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", jump: "Space",
    run: "ShiftLeft", crouch: "KeyC", aim: "KeyV", respawn: "KeyT", reload: "KeyR"
  };
  const ACTIONS = [
    ["fwd", "前進"], ["back", "後退"], ["left", "向左"], ["right", "向右"],
    ["jump", "跳躍"], ["run", "衝刺"], ["crouch", "蹲下／滑鏟"],
    ["aim", "瞄準"], ["reload", "換彈"], ["respawn", "重新出生"]
  ];
  const DEFAULTS = {
    sens: 1, gyroSens: 1, fov: 75, resolution: 1, quality: "medium", concreteRoughness: .95,
    vol: .7, diff: 1, showPos: false, gyro: false, kf: true, chat: true,
    blood: true, showTouchControls: touchDevice, best: 0, bind: { ...DEFAULT_BIND }
  };
  /* 畫質選項必須與遊戲內設定（game/index.html 的 #quality 與 js/config.js 的
     QUALITY_PROFILES）同步，都是 low / lowest / medium / high / advanced / ultra / ultimate
     七個；主選單以前只有前三個，遊戲內選了高級以上再回主選單會顯示不出來。
     終極只限電腦版，與遊戲內 ui.js 的 canUseUltimateQuality 規則相同。
     最低只用舊匕首模型，其他畫質一律用新匕首模型（見 js/loader.js 與 js/combat.js）。 */
  const QUALITY_OPTIONS = ["low", "lowest", "medium", "high", "advanced", "ultra", "ultimate"];
  let noticeTimer;
  let capturing = null;
  let coinRequestId = 0;
  let rankedRequestId = 0;
  let rankedCountdownTimer = null;
  let rankedSeasonTimes = null;
  let modeHistoryPushed = false;

  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      const prefs = { ...DEFAULTS, ...(saved && typeof saved === "object" ? saved : {}), bind: { ...DEFAULT_BIND, ...(saved?.bind || {}) } };
      prefs.gyroSens = typeof saved?.gyroSens === "number" && Number.isFinite(saved.gyroSens) ? Math.min(3, Math.max(.25, saved.gyroSens)) : DEFAULTS.gyroSens;
      /* 畫質只接受遊戲內也有的六個值，舊存檔或手改的值一律回平衡；
         觸控裝置的「終極」降為「超高」，與遊戲內規則相同，避免選單顯示空白。 */
      if (!QUALITY_OPTIONS.includes(prefs.quality)) prefs.quality = "medium";
      if (prefs.quality === "ultimate" && touchDevice) prefs.quality = "ultra";
      return prefs;
    } catch {
      return { ...DEFAULTS, bind: { ...DEFAULT_BIND } };
    }
  }

  let prefs = readSettings();

  function saveSettings(message = "設定已儲存，開始遊戲時會套用。") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      status.textContent = message;
    } catch {
      status.textContent = "無法儲存設定，請檢查瀏覽器儲存空間。";
    }
  }

  function showNotice(message) {
    notice.textContent = message;
    notice.hidden = false;
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 3800);
  }

  function updateStartAvailability() {
    const auth = window.SolovWarDiscord;
    const loggedIn = Boolean(auth?.getUser());
    const access = auth?.getPlayerAccess();
    const statusValue = access?.status || "unknown";
    const unavailable = loggedIn && statusValue !== "allowed";
    startLink.classList.toggle("player-banned", statusValue === "banned");
    startLink.setAttribute("aria-disabled", String(unavailable));
  }

  function startBlockedMessage() {
    const auth = window.SolovWarDiscord;
    if (!auth?.getUser()) return "";
    const access = auth.getPlayerAccess();
    if (access?.status === "allowed") return "";
    if (access?.status === "banned") return `此 Discord 帳戶已被封鎖，無法開始遊戲。${access.reason ? `原因：${access.reason}` : ""}`;
    if (access?.status === "checking") return "正在確認 Discord 帳戶狀態，請稍候再開始遊戲。";
    return "目前無法確認 Discord 帳戶狀態，請稍後再試；也可以先登出後以訪客身分遊玩。";
  }

  function canStartGame() {
    const message = startBlockedMessage();
    if (!message) return true;
    showNotice(message);
    return false;
  }

  function updateModeAccount() {
    if (!modeAccount) return;
    const auth = window.SolovWarDiscord;
    const user = auth?.getUser();
    if (!user) {
      modeAccount.textContent = "目前以訪客身分遊玩：C 幣獎勵需要先回主選單登入 Discord。";
      return;
    }
    const status = auth.getPlayerAccess()?.status || "unknown";
    const name = user.global_name || user.username || "玩家";
    if (status === "allowed") modeAccount.textContent = `已連結 Discord：${name}。完成波次可獲得 10 枚 C 幣。`;
    else if (status === "banned") modeAccount.textContent = "此 Discord 帳戶已被封鎖，無法進入任何模式。";
    else if (status === "checking") modeAccount.textContent = "正在確認 Discord 帳戶狀態…";
    else modeAccount.textContent = "目前無法確認 Discord 帳戶狀態，請稍後再試。";
  }

  function openModeSelect({ pushHistory = true } = {}) {
    if (!modeScreen || !modeScreen.hidden) return;
    modeScreen.hidden = false;
    startLink.setAttribute("aria-expanded", "true");
    document.body.classList.add("mode-select-open");
    updateModeAccount();
    if (pushHistory && location.hash !== MODE_HASH) {
      try {
        history.pushState({ solovwarMode: "select" }, "", `${location.pathname}${location.search}${MODE_HASH}`);
        modeHistoryPushed = true;
      } catch {
        modeHistoryPushed = false;
      }
    }
    modeScreen.focus({ preventScroll: true });
  }

  function closeModeSelect({ restoreFocus = true, updateHistory = true } = {}) {
    if (!modeScreen || modeScreen.hidden) return;
    modeScreen.hidden = true;
    startLink.setAttribute("aria-expanded", "false");
    document.body.classList.remove("mode-select-open");
    if (updateHistory && location.hash === MODE_HASH) {
      if (modeHistoryPushed) {
        modeHistoryPushed = false;
        history.back();
      } else {
        history.replaceState(null, "", `${location.pathname}${location.search}`);
      }
    }
    if (restoreFocus) startLink.focus({ preventScroll: true });
  }

  function syncModeFromHash() {
    if (!modeScreen) return;
    if (location.hash === MODE_HASH) {
      if (modeScreen.hidden) openModeSelect({ pushHistory: false });
    } else {
      modeHistoryPushed = false;
      closeModeSelect({ restoreFocus: false, updateHistory: false });
    }
  }

  async function refreshCoinBalance() {
    const requestId = ++coinRequestId;
    const auth = window.SolovWarDiscord;
    const token = auth?.getToken();
    if (!token) {
      coinBalancePanel.dataset.state = "guest";
      coinAmount.textContent = "登入後查看";
      return;
    }

    const workerUrl = auth?.getWorkerUrl();
    if (!workerUrl) {
      coinBalancePanel.dataset.state = "error";
      coinAmount.textContent = "暫時不可用";
      return;
    }
    coinBalancePanel.dataset.state = "loading";
    coinAmount.textContent = "載入中…";
    try {
      const response = await fetch(`${workerUrl}/api/player/coins`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      if (!response.ok) throw new Error("coin_balance_unavailable");
      const result = await response.json();
      if (requestId !== coinRequestId || auth.getToken() !== token) return;
      if (!Number.isSafeInteger(result.balance) || result.balance < 0) throw new Error("invalid_coin_balance");
      coinBalancePanel.dataset.state = "ready";
      coinAmount.textContent = result.balance.toLocaleString("zh-TW");
    } catch {
      if (requestId !== coinRequestId) return;
      coinBalancePanel.dataset.state = "error";
      coinAmount.textContent = "暫時不可用";
    }
  }

  function renderAnnouncements(items) {
    announcementList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "announcement-empty";
      empty.textContent = "目前沒有已發布的公告。";
      announcementList.append(empty);
      return;
    }
    for (const item of items) {
      const card = document.createElement("li");
      card.className = "announcement-card";
      const title = document.createElement("h2");
      title.textContent = item.title;
      const time = document.createElement("time");
      const seconds = Number(item.published_at);
      if (Number.isFinite(seconds) && seconds > 0) {
        const date = new Date(seconds * 1000);
        time.dateTime = date.toISOString();
        time.textContent = date.toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short" });
      } else {
        time.textContent = "發布時間未提供";
      }
      const body = document.createElement("p");
      body.textContent = item.body;
      card.append(title, time, body);
      announcementList.append(card);
    }
  }

  async function loadAnnouncements() {
    const workerUrl = window.SolovWarDiscord?.getWorkerUrl();
    if (!workerUrl) {
      announcementLoading.textContent = "公告服務尚未設定，請稍後再試。";
      renderAnnouncements([]);
      return;
    }
    announcementLoading.textContent = "正在載入公告…";
    try {
      const response = await fetch(`${workerUrl}/api/announcements`);
      if (!response.ok) throw new Error("announcement_load_failed");
      const result = await response.json();
      renderAnnouncements(Array.isArray(result.announcements) ? result.announcements : []);
      announcementLoading.textContent = "公告由遊戲管理後台即時更新。";
    } catch {
      announcementLoading.textContent = "目前無法連線至公告服務，請稍後再試。";
      renderAnnouncements([]);
    }
  }

  function renderLeaderboard(items) {
    rankingList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "announcement-empty";
      empty.textContent = "尚無排行資料，Discord 登入並完成一波即可上榜。";
      rankingList.append(empty);
      return;
    }
    for (const item of items) {
      const row = document.createElement("li");
      row.className = "ranking-row";
      const rank = document.createElement("span");
      rank.className = "ranking-rank";
      rank.textContent = `#${item.rank}`;
      row.append(rank);
      if (item.avatarUrl) {
        const img = document.createElement("img");
        img.src = item.avatarUrl;
        img.alt = "";
        img.loading = "lazy";
        row.append(img);
      }
      const name = document.createElement("span");
      name.className = "ranking-name";
      name.textContent = item.name;
      const stats = document.createElement("span");
      stats.className = "ranking-stats";
      stats.textContent = `最佳 ${item.bestWavesCleared} 波 · 擊殺 ${item.totalKills}`;
      row.append(name, stats);
      rankingList.append(row);
    }
  }

  function renderAchievements(items, loggedIn) {
    achievementList.replaceChildren();
    if (!loggedIn) {
      const empty = document.createElement("li");
      empty.className = "announcement-empty";
      empty.textContent = "Discord 登入後可查看與解鎖成就。";
      achievementList.append(empty);
      return;
    }
    for (const item of items) {
      const card = document.createElement("li");
      card.className = `achievement-card${item.unlockedAt ? " unlocked" : ""}`;
      const title = document.createElement("h3");
      title.textContent = `${item.unlockedAt ? "🏆" : "🔒"} ${item.name}`;
      const desc = document.createElement("p");
      desc.textContent = item.desc;
      const progress = document.createElement("p");
      progress.className = "achievement-progress";
      progress.textContent = item.unlockedAt
        ? `已解鎖 ${new Date(item.unlockedAt * 1000).toLocaleDateString("zh-TW")}`
        : `${item.progress} / ${item.threshold}`;
      card.append(title, desc, progress);
      achievementList.append(card);
    }
  }

  /* 賽季排位（僅前端顯示）：積分與勝敗只由官方伺服器驗證結算，前端不計分、
     不提交勝負；自訂伺服器／P2P 不列入。契約為 GET /api/ranked/profile 與
     GET /api/ranked/leaderboard?seasonId=...，解析容忍扁平或巢狀包裝、
     epoch 秒／毫秒／ISO 時間與中英文段位值；欄位缺失或載入失敗時顯示明確
     狀態，絕不把缺值假顯示為 0 分。段位順序依需求：青銅、白銀、白金、
     黃金、鑽石、傳奇、不朽傳奇（白金在黃金之前）。 */
  const RANKED_TIERS = [
    { key: "bronze", label: "青銅" },
    { key: "silver", label: "白銀" },
    { key: "platinum", label: "白金" },
    { key: "gold", label: "黃金" },
    { key: "diamond", label: "鑽石" },
    { key: "legend", label: "傳奇" },
    { key: "immortal", label: "不朽傳奇" }
  ];
  const RANKED_TIER_ALIASES = {
    bronze: 0, "青銅": 0, silver: 1, "白銀": 1, platinum: 2, plat: 2, "白金": 2,
    gold: 3, "黃金": 3, diamond: 4, "鑽石": 4, legend: 5, "傳奇": 5,
    immortal: 6, immortal_legend: 6, "immortal-legend": 6, immortallegend: 6,
    "不朽傳奇": 6, "不朽": 6
  };

  function rankedTierInfo(value) {
    if (typeof value !== "string") return null;
    const normalized = value.trim().toLowerCase();
    if (!normalized) return null;
    const index = RANKED_TIER_ALIASES[normalized];
    if (index === undefined) return { key: "unknown", label: value.trim(), index: -1 };
    return { ...RANKED_TIERS[index], index };
  }

  function rankedNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    return null;
  }

  function rankedTime(value) {
    const number = rankedNumber(value);
    if (number !== null) {
      if (number > 1e12) return number;
      if (number > 1e9) return number * 1000;
      return null;
    }
    if (typeof value === "string") {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function rankedPick(source, keys) {
    if (!source || typeof source !== "object") return undefined;
    for (const key of keys) {
      if (source[key] !== undefined && source[key] !== null) return source[key];
    }
    return undefined;
  }

  function rankedFormatNumber(value) {
    return value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
  }

  function rankedDurationText(milliseconds) {
    const totalMinutes = Math.max(1, Math.ceil(milliseconds / 60000));
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `${days} 天 ${hours} 小時`;
    if (hours > 0) return `${hours} 小時 ${minutes} 分鐘`;
    return `${minutes} 分鐘`;
  }

  function rankedRemainingText() {
    if (!rankedSeasonTimes) return "";
    const now = Date.now();
    const { startAt, endAt } = rankedSeasonTimes;
    if (startAt !== null && now < startAt) return `尚未開始，${rankedDurationText(startAt - now)}後開始`;
    if (endAt !== null && now <= endAt) return `剩餘 ${rankedDurationText(endAt - now)}`;
    if (endAt !== null) return "本季已結束，等待下一季開始";
    return "";
  }

  function updateRankedCountdown() {
    const remaining = rankedProfile?.querySelector("#ranked-season-remaining");
    if (remaining) remaining.textContent = rankedRemainingText();
  }

  function renderRankedSeason(season) {
    rankedSeasonTimes = null;
    const startAt = rankedTime(season.startAt);
    const endAt = rankedTime(season.endAt);
    if (!season.seasonId && !season.seasonName && startAt === null && endAt === null) return null;
    const box = document.createElement("p");
    box.className = "ranked-season";
    const title = document.createElement("strong");
    title.textContent = season.seasonName || (season.seasonId ? `賽季 ${season.seasonId}` : "目前賽季");
    box.append(title);
    if (startAt !== null || endAt !== null) {
      rankedSeasonTimes = { startAt, endAt };
      const format = ms => new Date(ms).toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short" });
      box.append(document.createTextNode("："));
      if (startAt !== null) {
        const start = document.createElement("time");
        start.dateTime = new Date(startAt).toISOString();
        start.textContent = format(startAt);
        box.append(start);
      } else {
        box.append(document.createTextNode("開始時間未提供"));
      }
      box.append(document.createTextNode(" – "));
      if (endAt !== null) {
        const end = document.createElement("time");
        end.dateTime = new Date(endAt).toISOString();
        end.textContent = format(endAt);
        box.append(end);
      } else {
        box.append(document.createTextNode("結束時間未提供"));
      }
      const remaining = document.createElement("span");
      remaining.id = "ranked-season-remaining";
      remaining.textContent = rankedRemainingText();
      box.append(document.createTextNode("（"), remaining, document.createTextNode("）"));
    } else {
      box.append(document.createTextNode("：賽季起訖時間尚未提供。"));
    }
    return box;
  }

  function renderRankedCard(profile) {
    const tier = rankedTierInfo(profile.tier);
    const card = document.createElement("div");
    card.className = "ranked-card";
    const badge = document.createElement("span");
    badge.className = `ranked-badge tier-${tier.key}`;
    badge.textContent = tier.label;
    badge.setAttribute("aria-label", `目前段位：${tier.label}`);
    const rating = document.createElement("div");
    rating.className = "ranked-rating";
    const ratingValue = document.createElement("strong");
    ratingValue.textContent = rankedFormatNumber(profile.rating);
    rating.append(document.createTextNode("積分 "), ratingValue);
    const record = document.createElement("div");
    record.className = "ranked-record";
    const recordLine = document.createElement("div");
    recordLine.textContent = `勝 ${rankedFormatNumber(profile.wins)} · 敗 ${rankedFormatNumber(profile.losses)}`;
    const rateLine = document.createElement("div");
    const total = profile.wins + profile.losses;
    rateLine.textContent = total > 0 ? `勝率 ${Math.round((profile.wins / total) * 100)}%（共 ${rankedFormatNumber(total)} 場）` : "尚無排位對局紀錄";
    record.append(recordLine, rateLine);
    card.append(badge, rating, record);

    const wrap = document.createElement("div");
    wrap.className = "ranked-progress-wrap";
    const nextRating = rankedNumber(profile.nextTierRating);
    const nextTier = rankedTierInfo(profile.nextTier)
      || (tier.index >= 0 && tier.index < RANKED_TIERS.length - 1 ? RANKED_TIERS[tier.index + 1] : null);
    let progressText = "";
    let percent = null;
    if (nextRating === null) {
      progressText = tier.index === RANKED_TIERS.length - 1
        ? `已達最高段位「${tier.label}」。`
        : "下一階門檻尚未提供，積分以官方伺服器結算為準。";
      if (tier.index === RANKED_TIERS.length - 1) percent = 100;
    } else if (profile.rating >= nextRating) {
      progressText = `已達下一階門檻（${rankedFormatNumber(nextRating)} 分），段位將由官方伺服器結算更新。`;
      percent = 100;
    } else {
      const floor = rankedNumber(profile.tierFloorRating);
      percent = floor !== null && floor < nextRating
        ? ((profile.rating - floor) / (nextRating - floor)) * 100
        : (nextRating > 0 ? (profile.rating / nextRating) * 100 : 0);
      percent = Math.min(100, Math.max(0, percent));
      progressText = `距下一階${nextTier ? `「${nextTier.label}」` : ""}還差 ${rankedFormatNumber(nextRating - profile.rating)} 分（門檻 ${rankedFormatNumber(nextRating)} 分）`;
    }
    if (percent !== null) {
      const label = document.createElement("label");
      label.htmlFor = "ranked-progress";
      label.textContent = progressText;
      const progress = document.createElement("progress");
      progress.id = "ranked-progress";
      progress.className = "ranked-progress";
      progress.max = 100;
      progress.value = Math.round(percent);
      progress.textContent = `${Math.round(percent)}%`;
      wrap.append(label, progress);
    } else {
      const note = document.createElement("p");
      note.className = "ranked-status";
      note.textContent = progressText;
      wrap.append(note);
    }
    card.append(wrap);
    return card;
  }

  function renderRankedLeaderboard(items) {
    rankedLeaderboard.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "announcement-empty";
      empty.textContent = "本季尚無排位紀錄，完成官方伺服器排位對局後即可上榜。";
      rankedLeaderboard.append(empty);
      return;
    }
    items.slice(0, 20).forEach((item, index) => {
      const row = document.createElement("li");
      row.className = "ranking-row ranked-row";
      const rankValue = rankedNumber(item?.rank);
      const rank = document.createElement("span");
      rank.className = "ranking-rank";
      rank.textContent = `#${rankValue !== null && rankValue > 0 ? rankedFormatNumber(rankValue) : index + 1}`;
      row.append(rank);
      const avatarUrl = typeof item?.avatarUrl === "string" ? item.avatarUrl : "";
      if (avatarUrl) {
        try {
          if (new URL(avatarUrl).protocol === "https:") {
            const img = document.createElement("img");
            img.src = avatarUrl;
            img.alt = "";
            img.loading = "lazy";
            row.append(img);
          }
        } catch { /* 頭像網址無效時不顯示，不影響排行文字 */ }
      }
      const name = document.createElement("span");
      name.className = "ranking-name";
      name.textContent = String(item?.name ?? item?.displayName ?? "").trim() || "未命名玩家";
      row.append(name);
      const tier = rankedTierInfo(item?.tier);
      if (tier) {
        const badge = document.createElement("span");
        badge.className = `ranked-badge ranked-badge-small tier-${tier.key}`;
        badge.textContent = tier.label;
        row.append(badge);
      }
      const rating = rankedNumber(item?.rating);
      const wins = rankedNumber(item?.wins);
      const losses = rankedNumber(item?.losses);
      const stats = document.createElement("span");
      stats.className = "ranking-stats";
      stats.textContent = [
        rating !== null ? `積分 ${rankedFormatNumber(rating)}` : "積分 —",
        `勝 ${wins !== null ? rankedFormatNumber(wins) : "—"}`,
        `敗 ${losses !== null ? rankedFormatNumber(losses) : "—"}`
      ].join(" · ");
      row.append(stats);
      rankedLeaderboard.append(row);
    });
  }

  async function loadRankedLeaderboard(workerUrl, seasonId, requestId) {
    try {
      const query = seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : "";
      const response = await fetch(`${workerUrl}/api/ranked/leaderboard${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error("ranked_leaderboard_load_failed");
      const result = await response.json();
      if (requestId !== rankedRequestId) return;
      const seasonSource = rankedPick(result, ["season", "currentSeason"]) || {};
      const boardSeason = {
        seasonId: String(rankedPick(seasonSource, ["seasonId", "id"]) ?? rankedPick(result, ["seasonId"]) ?? seasonId ?? ""),
        seasonName: String(rankedPick(seasonSource, ["name", "seasonName"]) ?? rankedPick(result, ["seasonName"]) ?? ""),
        startAt: rankedPick(seasonSource, ["startAt", "startsAt", "start_at"]) ?? rankedPick(result, ["startAt", "startsAt", "start_at"]),
        endAt: rankedPick(seasonSource, ["endAt", "endsAt", "end_at"]) ?? rankedPick(result, ["endAt", "endsAt", "end_at"])
      };
      if (!rankedSeasonTimes && (boardSeason.seasonId || boardSeason.startAt != null || boardSeason.endAt != null)) {
        const seasonBox = renderRankedSeason(boardSeason);
        const existingSeason = rankedProfile.querySelector(".ranked-season");
        if (seasonBox && existingSeason) existingSeason.replaceWith(seasonBox);
        else if (seasonBox) rankedProfile.prepend(seasonBox);
        if (rankedSeasonTimes && !rankingDialog.hidden && !rankedCountdownTimer) {
          rankedCountdownTimer = window.setInterval(updateRankedCountdown, 60000);
        }
      }
      const items = Array.isArray(result)
        ? result
        : rankedPick(result, ["leaderboard", "entries", "players", "results", "top"]);
      if (!Array.isArray(items)) throw new Error("ranked_leaderboard_invalid");
      rankedLeaderboardStatus.textContent = "";
      renderRankedLeaderboard(items);
    } catch {
      if (requestId !== rankedRequestId) return;
      rankedLeaderboard.replaceChildren();
      rankedLeaderboardStatus.textContent = "目前無法載入當季前 20 名排行，請稍後再試。";
      rankedRetryButton.hidden = false;
    }
  }

  async function loadRanked() {
    if (!rankedStatus || !rankedProfile || !rankedLeaderboard) return;
    const requestId = ++rankedRequestId;
    const auth = window.SolovWarDiscord;
    const workerUrl = auth?.getWorkerUrl();
    const token = auth?.getToken();
    window.clearInterval(rankedCountdownTimer);
    rankedCountdownTimer = null;
    rankedSeasonTimes = null;
    rankedProfile.replaceChildren();
    rankedLeaderboard.replaceChildren();
    rankedLoginButton.hidden = true;
    rankedRetryButton.hidden = true;
    rankedStatus.textContent = "正在載入賽季排位…";
    rankedLeaderboardStatus.textContent = "正在載入當季排行…";
    if (!workerUrl) {
      rankedStatus.textContent = "排位服務尚未設定，請稍後再試。";
      rankedLeaderboardStatus.textContent = "當季排行暫時無法載入。";
      rankedRetryButton.hidden = false;
      return;
    }

    let seasonId = "";
    try {
      const response = await fetch(`${workerUrl}/api/ranked/profile`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store"
      });
      if (requestId !== rankedRequestId) return;
      if (response.status === 401 || response.status === 403) {
        rankedStatus.textContent = token
          ? "Discord 登入已失效，請重新登入後查看你的段位、積分與勝敗紀錄。"
          : "登入 Discord 後可查看你的段位徽章、積分與勝敗紀錄。";
        rankedLoginButton.hidden = false;
      } else if (!response.ok) {
        throw new Error("ranked_profile_load_failed");
      } else {
        const result = await response.json();
        if (requestId !== rankedRequestId) return;
        if (!result || typeof result !== "object") throw new Error("ranked_profile_invalid");
        const seasonSource = rankedPick(result, ["season", "currentSeason"]) || {};
        const profileSource = rankedPick(result, ["profile", "player", "ranked"]) || {};
        const season = {
          seasonId: String(rankedPick(seasonSource, ["seasonId", "id"]) ?? rankedPick(result, ["seasonId"]) ?? ""),
          seasonName: String(rankedPick(seasonSource, ["name", "seasonName"]) ?? rankedPick(result, ["seasonName"]) ?? ""),
          startAt: rankedPick(seasonSource, ["startAt", "startsAt", "start_at"]) ?? rankedPick(result, ["startAt", "startsAt", "start_at"]),
          endAt: rankedPick(seasonSource, ["endAt", "endsAt", "end_at"]) ?? rankedPick(result, ["endAt", "endsAt", "end_at"])
        };
        seasonId = season.seasonId;
        const seasonBox = renderRankedSeason(season);
        if (seasonBox) rankedProfile.append(seasonBox);
        if (!token) {
          /* 未登入時不顯示任何個人積分，避免把訪客預設值誤認為玩家成績。 */
          rankedStatus.textContent = "登入 Discord 後可查看你的段位徽章、積分與勝敗紀錄。";
          rankedLoginButton.hidden = false;
        } else {
          const profile = {
            rating: rankedNumber(rankedPick(profileSource, ["rating"]) ?? rankedPick(result, ["rating"])),
            tier: rankedPick(profileSource, ["tier"]) ?? rankedPick(result, ["tier"]),
            nextTierRating: rankedPick(profileSource, ["nextTierRating", "nextTierThreshold"]) ?? rankedPick(result, ["nextTierRating", "nextTierThreshold"]),
            nextTier: rankedPick(profileSource, ["nextTier"]) ?? rankedPick(result, ["nextTier"]),
            tierFloorRating: rankedPick(profileSource, ["tierFloorRating", "floorRating", "currentTierRating"]) ?? rankedPick(result, ["tierFloorRating", "floorRating", "currentTierRating"]),
            wins: rankedNumber(rankedPick(profileSource, ["wins"]) ?? rankedPick(result, ["wins"])),
            losses: rankedNumber(rankedPick(profileSource, ["losses"]) ?? rankedPick(result, ["losses"]))
          };
          const valid = profile.rating !== null && profile.rating >= 0
            && profile.wins !== null && profile.wins >= 0
            && profile.losses !== null && profile.losses >= 0
            && rankedTierInfo(profile.tier) !== null;
          if (!valid) {
            rankedStatus.textContent = "排位資料不完整，無法顯示段位與積分，請稍後再試。";
            rankedRetryButton.hidden = false;
          } else {
            rankedProfile.append(renderRankedCard(profile));
            rankedStatus.textContent = "賽季排位由官方伺服器結算，以下為你的目前段位。";
          }
        }
      }
    } catch {
      if (requestId !== rankedRequestId) return;
      rankedStatus.textContent = "目前無法連線至排位服務，請稍後再試。";
      rankedRetryButton.hidden = false;
    }

    if (rankedSeasonTimes && !rankingDialog.hidden) {
      rankedCountdownTimer = window.setInterval(updateRankedCountdown, 60000);
    }
    await loadRankedLeaderboard(workerUrl, seasonId, requestId);
  }

  async function loadRanking() {
    const workerUrl = window.SolovWarDiscord?.getWorkerUrl();
    const token = window.SolovWarDiscord?.getToken();
    if (!workerUrl) {
      rankingLoading.textContent = "排行服務尚未設定，請稍後再試。";
      renderLeaderboard([]);
      renderAchievements([], Boolean(token));
      return;
    }
    rankingLoading.textContent = "正在載入…";
    try {
      const leaderboardResponse = await fetch(`${workerUrl}/api/leaderboard`);
      if (!leaderboardResponse.ok) throw new Error("leaderboard_load_failed");
      const leaderboard = await leaderboardResponse.json();
      renderLeaderboard(Array.isArray(leaderboard.leaderboard) ? leaderboard.leaderboard : []);
      /* 成就載入失敗（例如登入過期）不應拖垮已載入的排行 */
      let achievementsOk = false;
      if (token) {
        try {
          const achievementsResponse = await fetch(`${workerUrl}/api/player/achievements`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (!achievementsResponse.ok) throw new Error("achievements_load_failed");
          const result = await achievementsResponse.json();
          renderAchievements(Array.isArray(result.achievements) ? result.achievements : [], true);
          achievementsOk = true;
        } catch {
          renderAchievements([], false);
        }
      } else {
        renderAchievements([], false);
      }
      rankingLoading.textContent = token && !achievementsOk
        ? "排行依單局最佳完成波次排序。成就載入失敗，登入可能已過期，請重新登入 Discord。"
        : "排行依單局最佳完成波次排序，成就綁定 Discord 帳號。";
    } catch {
      rankingLoading.textContent = "目前無法連線至排行服務，請稍後再試。";
      renderLeaderboard([]);
      renderAchievements([], Boolean(token));
    }
  }

  function closeRanking({ restoreFocus = true } = {}) {
    if (rankingDialog.hidden) return;
    rankingDialog.hidden = true;
    rankingButton.setAttribute("aria-expanded", "false");
    rankedRequestId += 1;
    window.clearInterval(rankedCountdownTimer);
    rankedCountdownTimer = null;
    if (restoreFocus) rankingButton.focus();
  }

  function closeAnnouncements({ restoreFocus = true } = {}) {
    if (announcementDialog.hidden) return;
    announcementDialog.hidden = true;
    if (restoreFocus) announcementButton.focus();
  }

  function displayCode(code) {
    const names = { Space: "空白鍵", ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl", AltLeft: "Alt", AltRight: "Alt", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
    if (names[code]) return names[code];
    return code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "數字 ");
  }

  function renderSettings() {
    /* 終極只限電腦版：觸控裝置停用該選項並改標籤，遊戲內選了終極再回主選單時改顯示超高。 */
    const qualityControl = document.querySelector('[data-setting="quality"]');
    const ultimateOption = qualityControl?.querySelector('option[value="ultimate"]');
    if (ultimateOption) {
      ultimateOption.disabled = touchDevice;
      ultimateOption.textContent = touchDevice ? "終極（僅電腦版）" : "終極";
    }
    if (prefs.quality === "ultimate" && touchDevice) prefs.quality = "ultra";
    document.querySelectorAll("[data-setting]").forEach(control => {
      const key = control.dataset.setting;
      if (control.type === "checkbox") control.checked = Boolean(prefs[key]);
      else if (control.type === "range") {
        const percentKeys = { sens: prefs.sens * 100, gyroSens: prefs.gyroSens * 100, resolution: prefs.resolution * 100, concreteRoughness: prefs.concreteRoughness * 100, vol: prefs.vol * 100 };
        control.value = percentKeys[key] ?? prefs[key];
        const output = document.querySelector(`[data-value="${key}"]`);
        if (output) output.value = key === "fov" ? `${control.value}°` : `${control.value}%`;
      } else control.value = String(prefs[key]);
    });
    keybindList.replaceChildren();
    ACTIONS.forEach(([action, label]) => {
      const row = document.createElement("div");
      row.className = "keybind-row";
      const name = document.createElement("span");
      name.textContent = label;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `keybind-button${capturing === action ? " waiting" : ""}`;
      button.textContent = capturing === action ? "請按鍵…" : displayCode(prefs.bind[action] || DEFAULT_BIND[action]);
      button.setAttribute("aria-label", `${label}按鍵：${button.textContent}`);
      button.addEventListener("click", () => {
        capturing = capturing === action ? null : action;
        renderSettings();
        if (capturing) keybindList.querySelector(".waiting")?.focus();
      });
      row.append(name, button);
      keybindList.append(row);
    });
  }

  function openSettings() {
    aboutDialog.hidden = true;
    renderSettings();
    settingsDialog.hidden = false;
    settingsButton.setAttribute("aria-expanded", "true");
    settingsClose.focus();
  }

  function closeSettings({ restoreFocus = true } = {}) {
    if (settingsDialog.hidden) return;
    capturing = null;
    settingsDialog.hidden = true;
    settingsButton.setAttribute("aria-expanded", "false");
    if (restoreFocus) settingsButton.focus();
  }

  function toggleSettings() {
    if (settingsDialog.hidden) openSettings();
    else closeSettings();
  }

  function updateSetting(control) {
    const key = control.dataset.setting;
    let value;
    if (control.type === "checkbox") value = control.checked;
    else if (control.type === "range") {
      const number = Number(control.value);
      value = ({ sens: number / 100, gyroSens: number / 100, resolution: number / 100, concreteRoughness: number / 100, vol: number / 100 })[key] ?? number;
      const output = document.querySelector(`[data-value="${key}"]`);
      if (output) output.value = key === "fov" ? `${number}°` : `${number}%`;
    } else value = key === "diff" ? Number(control.value) : control.value;
    /* 觸控裝置選了「終極」時改存「超高」，與遊戲內 ui.js 的防呆規則相同。 */
    if (key === "quality" && value === "ultimate" && touchDevice) {
      value = "ultra";
      control.value = "ultra";
    }
    prefs[key] = value;
    saveSettings();
  }

  function closeAbout() {
    aboutDialog.hidden = true;
    aboutButton.focus();
  }

  settingsButton.setAttribute("aria-expanded", "false");
  settingsButton.addEventListener("click", openSettings);
  settingsClose.addEventListener("click", () => closeSettings());
  settingsDialog.addEventListener("click", event => {
    if (event.target === settingsDialog) closeSettings();
  });
  settingsDialog.querySelectorAll("[data-setting]").forEach(control => {
    control.addEventListener(control.type === "range" ? "input" : "change", () => updateSetting(control));
  });

  document.querySelector(".reset-settings").addEventListener("click", () => {
    prefs = { ...DEFAULTS, best: prefs.best, bind: { ...DEFAULT_BIND } };
    renderSettings();
    saveSettings("已還原預設設定。");
  });

  aboutButton.addEventListener("click", () => {
    aboutDialog.hidden = false;
    aboutClose.focus();
  });
  aboutClose.addEventListener("click", closeAbout);
  aboutDialog.addEventListener("click", event => {
    if (event.target === aboutDialog) closeAbout();
  });
  announcementButton.addEventListener("click", () => {
    announcementDialog.hidden = false;
    announcementClose.focus();
    loadAnnouncements();
  });
  announcementClose.addEventListener("click", () => closeAnnouncements());
  rankingButton.addEventListener("click", () => {
    rankingDialog.hidden = false;
    rankingButton.setAttribute("aria-expanded", "true");
    rankingClose.focus();
    loadRanking();
    /* 排位獨立載入：任一邊失敗都不會清空另一邊已顯示的內容。 */
    loadRanked();
  });
  rankingClose.addEventListener("click", () => closeRanking());
  rankingDialog.addEventListener("click", event => {
    if (event.target === rankingDialog) closeRanking();
  });
  /* 對話框鍵盤可及性：Tab 焦點留在面板內循環，Esc 關閉與焦點還原沿用既有行為。 */
  rankingDialog.addEventListener("keydown", event => {
    if (event.key !== "Tab" || rankingDialog.hidden) return;
    const focusable = Array.from(rankingDialog.querySelectorAll(
      'button:not([hidden]):not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(element => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  rankedLoginButton?.addEventListener("click", () => {
    if (window.SolovWarDiscord?.login) window.SolovWarDiscord.login();
    else rankedStatus.textContent = "Discord 登入服務尚未設定，請稍後再試。";
  });
  rankedRetryButton?.addEventListener("click", () => loadRanked());
  announcementDialog.addEventListener("click", event => {
    if (event.target === announcementDialog) closeAnnouncements();
  });
  startLink.addEventListener("click", () => {
    if (!canStartGame()) return;
    openModeSelect();
  });
  modeBack?.addEventListener("click", () => closeModeSelect());
  modeButtons.forEach(button => {
    button.addEventListener("click", () => {
      if (!canStartGame()) return;
      window.location.assign(button.dataset.href || "./game/");
    });
  });
  window.addEventListener("popstate", syncModeFromHash);
  window.addEventListener("hashchange", syncModeFromHash);
  window.addEventListener("solovwar:auth-updated", () => {
    updateStartAvailability();
    refreshCoinBalance();
    updateModeAccount();
    if (!rankingDialog.hidden) loadRanked();
  });
  updateStartAvailability();
  refreshCoinBalance();
  loadAnnouncements();
  if (location.hash === MODE_HASH) openModeSelect({ pushHistory: false });

  document.addEventListener("keydown", event => {
    if (capturing) {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "KeyO") {
        status.textContent = "O 鍵保留作設定開關，請選擇其他按鍵。";
        capturing = null;
        renderSettings();
        return;
      }
      if (["Escape", "Tab", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"].includes(event.code)) {
        if (event.code === "Escape") { capturing = null; renderSettings(); }
        return;
      }
      prefs.bind[capturing] = event.code;
      capturing = null;
      renderSettings();
      saveSettings("按鍵已儲存。");
      return;
    }

    if (event.code === "KeyO" && desktopKeys.matches && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input,select,textarea"))) return;
      event.preventDefault();
      toggleSettings();
      return;
    }
    if (event.key === "Escape") {
      if (!settingsDialog.hidden) closeSettings();
      else if (!aboutDialog.hidden) closeAbout();
      else if (!announcementDialog.hidden) closeAnnouncements();
      else if (!rankingDialog.hidden) closeRanking();
      else if (modeScreen && !modeScreen.hidden) closeModeSelect();
    }
  });

  exitButton.addEventListener("click", () => {
    window.close();
    window.setTimeout(() => {
      if (!document.hidden) showNotice("瀏覽器不允許網頁關閉此分頁，請手動關閉分頁離開遊戲。");
    }, 120);
  });
})();
