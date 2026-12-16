/* 成就與簡易排行（Discord 綁定）。
   進度由遊戲端回報，但 Worker 以心跳回報（reported_wave / reported_kills）
   與 session 年齡核對合理性，且同一 session 只計入增量，避免重複灌水。
   瀏覽器端模擬無法被伺服器完全證明，限制與波次獎勵相同。 */

export const ACHIEVEMENTS = [
  { id: "first_clear", name: "初戰告捷", desc: "完成第 1 波", metric: "total_waves_cleared", threshold: 1 },
  { id: "wave_5", name: "漸入佳境", desc: "單局完成 5 波", metric: "best_waves_cleared", threshold: 5 },
  { id: "wave_10", name: "身經百戰", desc: "單局完成 10 波", metric: "best_waves_cleared", threshold: 10 },
  { id: "wave_20", name: "戰場傳說", desc: "單局完成 20 波", metric: "best_waves_cleared", threshold: 20 },
  { id: "kills_50", name: "初露鋒芒", desc: "累計擊殺 50 名敵人", metric: "total_kills", threshold: 50 },
  { id: "kills_250", name: "百人斬", desc: "累計擊殺 250 名敵人", metric: "total_kills", threshold: 250 },
  { id: "kills_1000", name: "千人斬", desc: "累計擊殺 1000 名敵人", metric: "total_kills", threshold: 1000 },
  { id: "waves_25", name: "波次獵手", desc: "累計完成 25 波", metric: "total_waves_cleared", threshold: 25 },
  { id: "waves_100", name: "無盡征途", desc: "累計完成 100 波", metric: "total_waves_cleared", threshold: 100 },
  { id: "games_5", name: "常客", desc: "遊玩 5 局", metric: "games_played", threshold: 5 },
  { id: "games_25", name: "老兵", desc: "遊玩 25 局", metric: "games_played", threshold: 25 },
  { id: "coins_100", name: "小有積蓄", desc: "波次獎勵累計獲得 100 C 幣", metric: "coins_earned", threshold: 100 },
  { id: "coins_500", name: "富甲一方", desc: "波次獎勵累計獲得 500 C 幣", metric: "coins_earned", threshold: 500 },
  { id: "night_hawk", name: "夜鷹", desc: "使用戰術匕首連續一擊擊敗 10 名敵人，中途不受任何傷害", metric: "best_knife_streak", threshold: 10 },
  /* 硬核成就（2026-12-16） */
  { id: "wave_30", name: "不朽征途", desc: "單局完成 30 波", metric: "best_waves_cleared", threshold: 30 },
  { id: "wave_50", name: "弒神者", desc: "單局完成 50 波", metric: "best_waves_cleared", threshold: 50 },
  { id: "kills_3000", name: "萬夫莫敵", desc: "累計擊殺 3000 名敵人", metric: "total_kills", threshold: 3000 },
  { id: "kills_10000", name: "戰爭機器", desc: "累計擊殺 10000 名敵人", metric: "total_kills", threshold: 10000 },
  { id: "waves_300", name: "永恆戰線", desc: "累計完成 300 波", metric: "total_waves_cleared", threshold: 300 },
  { id: "games_100", name: "百戰老兵", desc: "遊玩 100 局", metric: "games_played", threshold: 100 },
  { id: "coins_2000", name: "軍火大亨", desc: "波次獎勵累計獲得 2000 C 幣", metric: "coins_earned", threshold: 2000 },
  { id: "headshots_500", name: "爆頭專家", desc: "累計爆頭擊殺 500 名敵人", metric: "total_headshots", threshold: 500 },
  { id: "headshots_2000", name: "狙擊之神", desc: "累計爆頭擊殺 2000 名敵人", metric: "total_headshots", threshold: 2000 },
  { id: "knife_100", name: "刺客", desc: "累計使用匕首擊殺 100 名敵人", metric: "total_knife_kills", threshold: 100 },
  { id: "knife_500", name: "影武者", desc: "累計使用匕首擊殺 500 名敵人", metric: "total_knife_kills", threshold: 500 },
  { id: "flawless_10", name: "完美主義", desc: "累計 10 波無傷通關", metric: "flawless_waves", threshold: 10 },
  { id: "flawless_50", name: "不滅之軀", desc: "累計 50 波無傷通關", metric: "flawless_waves", threshold: 50 },
  { id: "run_kills_300", name: "屠戮", desc: "單局擊殺 300 名敵人", metric: "best_kills_run", threshold: 300 },
  { id: "run_kills_600", name: "滅絕", desc: "單局擊殺 600 名敵人", metric: "best_kills_run", threshold: 600 }
];

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEARTBEAT_MAX_AGE_SECONDS = 40;
const cumulativeKillsThroughWave = wave => wave * (wave + 4);

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

async function readStats(env, discordId) {
  const row = await env.ADMIN_DB.prepare(
    "SELECT display_name, avatar, best_waves_cleared, total_kills, total_waves_cleared, games_played, best_knife_streak, total_headshots, total_knife_kills, flawless_waves, best_kills_run FROM player_stats WHERE discord_id = ?"
  ).bind(discordId).first();
  const coins = await env.ADMIN_DB.prepare(
    "SELECT COALESCE(SUM(amount), 0) AS earned FROM game_coin_rewards WHERE discord_id = ?"
  ).bind(discordId).first();
  return {
    displayName: row?.display_name || null,
    avatar: row?.avatar || null,
    best_waves_cleared: Number(row?.best_waves_cleared || 0),
    total_kills: Number(row?.total_kills || 0),
    total_waves_cleared: Number(row?.total_waves_cleared || 0),
    games_played: Number(row?.games_played || 0),
    best_knife_streak: Number(row?.best_knife_streak || 0),
    total_headshots: Number(row?.total_headshots || 0),
    total_knife_kills: Number(row?.total_knife_kills || 0),
    flawless_waves: Number(row?.flawless_waves || 0),
    best_kills_run: Number(row?.best_kills_run || 0),
    coins_earned: Number(coins?.earned || 0)
  };
}

async function unlockEligible(env, discordId, stats, now) {
  const unlocked = await env.ADMIN_DB.prepare(
    "SELECT achievement_id FROM player_achievements WHERE discord_id = ?"
  ).bind(discordId).all();
  const have = new Set((unlocked.results || []).map(r => r.achievement_id));
  const newly = ACHIEVEMENTS.filter(a => !have.has(a.id) && Number(stats[a.metric] || 0) >= a.threshold);
  if (newly.length) {
    await env.ADMIN_DB.batch(newly.map(a => env.ADMIN_DB.prepare(
      "INSERT OR IGNORE INTO player_achievements (discord_id, achievement_id, unlocked_at) VALUES (?, ?, ?)"
    ).bind(discordId, a.id, now)));
  }
  return newly.map(a => ({ id: a.id, name: a.name, desc: a.desc }));
}

/* 遊戲端進度回報：{ sessionId, wavesCleared, kills }（本局累計值）。
   以心跳 reported_* 為上限，同一 session 只把增量計入總成績。 */
export async function reportPlayerProgress(request, env, sessionFromRequest, corsHeaders) {
  const headers = corsHeaders(request, env);
  const session = await sessionFromRequest(request, env);
  if (!session) return json({ error: "unauthorized" }, 401, headers);
  let body;
  try {
    const text = await request.text();
    if (text.length > 512) return json({ error: "request_too_large" }, 413, headers);
    body = JSON.parse(text);
  } catch { return json({ error: "invalid_json" }, 400, headers); }
  const sessionId = body?.sessionId;
  const wavesCleared = body?.wavesCleared;
  const kills = body?.kills;
  const knifeStreak = body?.knifeStreak ?? 0;
  const headshots = body?.headshots ?? 0;
  const knifeKills = body?.knifeKills ?? 0;
  const flawlessWaves = body?.flawlessWaves ?? 0;
  if (typeof sessionId !== "string" || !SESSION_ID_RE.test(sessionId)
    || !Number.isSafeInteger(wavesCleared) || wavesCleared < 0 || wavesCleared > 10000
    || !Number.isSafeInteger(kills) || kills < 0 || kills > 100000000
    || !Number.isSafeInteger(knifeStreak) || knifeStreak < 0 || knifeStreak > 10000
    || !Number.isSafeInteger(headshots) || headshots < 0 || headshots > 100000000
    || !Number.isSafeInteger(knifeKills) || knifeKills < 0 || knifeKills > 100000000
    || !Number.isSafeInteger(flawlessWaves) || flawlessWaves < 0 || flawlessWaves > 10000) {
    return json({ error: "invalid_progress" }, 400, headers);
  }
  try {
    const now = Math.floor(Date.now() / 1000);
    const gameSession = await env.ADMIN_DB.prepare(
      `SELECT started_at, ended_at, last_heartbeat_at, reported_wave, reported_kills,
              stats_kills_counted, stats_waves_counted, stats_game_counted,
              stats_headshots_counted, stats_knife_kills_counted, stats_flawless_counted
       FROM game_sessions WHERE session_id = ? AND discord_id = ? LIMIT 1`
    ).bind(sessionId, session.sub).first();
    if (!gameSession) return json({ error: "game_session_invalid" }, 403, headers);
    const heartbeatAge = gameSession.last_heartbeat_at == null ? Infinity : now - Number(gameSession.last_heartbeat_at);
    if (heartbeatAge > HEARTBEAT_MAX_AGE_SECONDS
      || wavesCleared > Number(gameSession.reported_wave || 0)
      || kills > Number(gameSession.reported_kills || 0)
      || cumulativeKillsThroughWave(wavesCleared) > kills
      || knifeStreak > Number(gameSession.reported_kills || 0)
      || headshots > kills || knifeKills > kills || flawlessWaves > wavesCleared) {
      return json({ error: "progress_not_attested" }, 409, headers);
    }
    const killsDelta = Math.max(0, kills - Number(gameSession.stats_kills_counted || 0));
    const wavesDelta = Math.max(0, wavesCleared - Number(gameSession.stats_waves_counted || 0));
    const gameDelta = Number(gameSession.stats_game_counted || 0) ? 0 : 1;
    const headshotsDelta = Math.max(0, headshots - Number(gameSession.stats_headshots_counted || 0));
    const knifeKillsDelta = Math.max(0, knifeKills - Number(gameSession.stats_knife_kills_counted || 0));
    const flawlessDelta = Math.max(0, flawlessWaves - Number(gameSession.stats_flawless_counted || 0));
    const displayName = String(session.global_name || session.username || "").slice(0, 64) || null;
    await env.ADMIN_DB.batch([
      env.ADMIN_DB.prepare(`
        INSERT INTO player_stats (discord_id, display_name, avatar, best_waves_cleared, total_kills, total_waves_cleared, games_played, best_knife_streak, total_headshots, total_knife_kills, flawless_waves, best_kills_run, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(discord_id) DO UPDATE SET
          display_name = COALESCE(excluded.display_name, player_stats.display_name),
          avatar = COALESCE(excluded.avatar, player_stats.avatar),
          best_waves_cleared = MAX(player_stats.best_waves_cleared, excluded.best_waves_cleared),
          best_knife_streak = MAX(player_stats.best_knife_streak, excluded.best_knife_streak),
          total_kills = player_stats.total_kills + ?,
          total_waves_cleared = player_stats.total_waves_cleared + ?,
          games_played = player_stats.games_played + ?,
          total_headshots = player_stats.total_headshots + ?,
          total_knife_kills = player_stats.total_knife_kills + ?,
          flawless_waves = player_stats.flawless_waves + ?,
          best_kills_run = MAX(player_stats.best_kills_run, excluded.best_kills_run),
          updated_at = excluded.updated_at
      `).bind(session.sub, displayName, session.avatar || null, wavesCleared,
        killsDelta, wavesDelta, gameDelta, knifeStreak, headshotsDelta, knifeKillsDelta, flawlessDelta, kills, now,
        killsDelta, wavesDelta, gameDelta, headshotsDelta, knifeKillsDelta, flawlessDelta),
      env.ADMIN_DB.prepare(`
        UPDATE game_sessions SET stats_kills_counted = MAX(stats_kills_counted, ?),
          stats_waves_counted = MAX(stats_waves_counted, ?), stats_game_counted = 1,
          stats_headshots_counted = MAX(stats_headshots_counted, ?),
          stats_knife_kills_counted = MAX(stats_knife_kills_counted, ?),
          stats_flawless_counted = MAX(stats_flawless_counted, ?)
        WHERE session_id = ? AND discord_id = ?
      `).bind(kills, wavesCleared, headshots, knifeKills, flawlessWaves, sessionId, session.sub)
    ]);
    const stats = await readStats(env, session.sub);
    const newlyUnlocked = await unlockEligible(env, session.sub, stats, now);
    return json({ ok: true, stats, newlyUnlocked }, 200, headers);
  } catch (error) {
    console.error("Player progress report failed", error);
    return json({ error: "achievements_unavailable" }, 503, headers);
  }
}

export async function getPlayerAchievements(request, env, sessionFromRequest, corsHeaders) {
  const headers = corsHeaders(request, env);
  const session = await sessionFromRequest(request, env);
  if (!session) return json({ error: "unauthorized" }, 401, headers);
  try {
    const stats = await readStats(env, session.sub);
    /* 讀取時也補解鎖（例如 C 幣成就在領獎後才達成）。 */
    await unlockEligible(env, session.sub, stats, Math.floor(Date.now() / 1000));
    const unlocked = await env.ADMIN_DB.prepare(
      "SELECT achievement_id, unlocked_at FROM player_achievements WHERE discord_id = ?"
    ).bind(session.sub).all();
    const unlockedMap = new Map((unlocked.results || []).map(r => [r.achievement_id, Number(r.unlocked_at)]));
    return json({
      stats,
      achievements: ACHIEVEMENTS.map(a => ({
        id: a.id, name: a.name, desc: a.desc,
        progress: Math.min(Number(stats[a.metric] || 0), a.threshold),
        threshold: a.threshold,
        unlockedAt: unlockedMap.get(a.id) || null
      }))
    }, 200, headers);
  } catch (error) {
    console.error("Player achievements unavailable", error);
    return json({ error: "achievements_unavailable" }, 503, headers);
  }
}

/* 簡易排行：公開讀取，依單局最佳波次、累計擊殺排序（Discord 綁定名稱）。 */
export async function getLeaderboard(request, env, corsHeaders) {
  const headers = corsHeaders(request, env);
  try {
    const rows = await env.ADMIN_DB.prepare(`
      SELECT discord_id, display_name, avatar, best_waves_cleared, total_kills, total_waves_cleared, games_played
      FROM player_stats
      WHERE best_waves_cleared > 0 OR total_kills > 0
      ORDER BY best_waves_cleared DESC, total_kills DESC, updated_at ASC
      LIMIT 20
    `).all();
    return json({
      leaderboard: (rows.results || []).map((row, index) => ({
        rank: index + 1,
        name: row.display_name || "Discord 玩家",
        avatarUrl: row.avatar ? `https://cdn.discordapp.com/avatars/${row.discord_id}/${row.avatar}.png?size=64` : null,
        bestWavesCleared: Number(row.best_waves_cleared || 0),
        totalKills: Number(row.total_kills || 0),
        totalWavesCleared: Number(row.total_waves_cleared || 0),
        gamesPlayed: Number(row.games_played || 0)
      }))
    }, 200, headers);
  } catch (error) {
    console.error("Leaderboard unavailable", error);
    return json({ error: "achievements_unavailable" }, 503, headers);
  }
}
