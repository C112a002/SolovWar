const RANKS = [
  { name: "青銅", min: 0 },
  { name: "白銀", min: 200 },
  { name: "白金", min: 400 },
  { name: "黃金", min: 600 },
  { name: "鑽石", min: 800 },
  { name: "傳奇", min: 1000 },
  { name: "不朽傳奇", min: 1200 }
];
const WIN_POINTS = 25;
const LOSS_POINTS = -20;
const SEASON_MONTHS = 3;
const DISCORD_ID_RE = /^\d{17,20}$/;
const MATCH_ID_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function seasonIdFor(startAt) {
  return `season-${startAt}`;
}

function addCalendarMonths(timestampSeconds, months) {
  const source = new Date(timestampSeconds * 1000);
  const day = source.getUTCDate();
  const target = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + months, 1, source.getUTCHours(), source.getUTCMinutes(), source.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return Math.floor(target.getTime() / 1000);
}

function rankFor(rating) {
  let rank = RANKS[0];
  for (const candidate of RANKS) {
    if (rating < candidate.min) break;
    rank = candidate;
  }
  const next = RANKS.find(candidate => candidate.min > rating);
  return { tier: rank.name, nextTierRating: next?.min ?? null };
}

async function ensureActiveSeason(db) {
  const now = Math.floor(Date.now() / 1000);
  for (let attempt = 0; attempt < 100; attempt++) {
    const active = await db.prepare(
      "SELECT season_id, starts_at, ends_at FROM ranked_seasons WHERE status = 'active' LIMIT 1"
    ).first();
    if (active && Number(active.ends_at) > now) return active;

    if (active) {
      const nextStart = Number(active.ends_at);
      const nextEnd = addCalendarMonths(nextStart, SEASON_MONTHS);
      const nextId = seasonIdFor(nextStart);
      await db.batch([
        db.prepare("UPDATE ranked_seasons SET status = 'closed' WHERE season_id = ? AND status = 'active'").bind(active.season_id),
        db.prepare("INSERT OR IGNORE INTO ranked_seasons (season_id, starts_at, ends_at, status, created_at) VALUES (?, ?, ?, 'active', ?)")
          .bind(nextId, nextStart, nextEnd, now)
      ]);
      continue;
    }

    const latest = await db.prepare(
      "SELECT season_id, starts_at, ends_at FROM ranked_seasons ORDER BY starts_at DESC LIMIT 1"
    ).first();
    const startsAt = latest ? Number(latest.ends_at) : now;
    const endsAt = addCalendarMonths(startsAt, SEASON_MONTHS);
    await db.prepare(
      "INSERT OR IGNORE INTO ranked_seasons (season_id, starts_at, ends_at, status, created_at) VALUES (?, ?, ?, 'active', ?)"
    ).bind(seasonIdFor(startsAt), startsAt, endsAt, now).run();
  }
  throw new Error("ranked_season_rollover_limit");
}

function seasonResponse(season) {
  return {
    seasonId: season.season_id,
    startAt: Number(season.starts_at),
    endAt: Number(season.ends_at)
  };
}

function hasValidAuthorization(request, secret) {
  const supplied = request.headers.get("Authorization") || "";
  const expected = `Bearer ${secret}`;
  if (supplied.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= supplied.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function getRankedProfile(request, env, sessionFromRequest, corsHeaders) {
  const headers = corsHeaders(request, env);
  const session = await sessionFromRequest(request, env);
  if (!session) return json({ error: "unauthorized" }, 401, headers);
  try {
    const season = await ensureActiveSeason(env.ADMIN_DB);
    const row = await env.ADMIN_DB.prepare(
      "SELECT rating, wins, losses, draws FROM ranked_player_seasons WHERE season_id = ? AND discord_id = ? LIMIT 1"
    ).bind(season.season_id, session.sub).first();
    const rating = Number(row?.rating || 0);
    return json({
      ...seasonResponse(season),
      rating,
      ...rankFor(rating),
      wins: Number(row?.wins || 0),
      losses: Number(row?.losses || 0),
      draws: Number(row?.draws || 0)
    }, 200, headers);
  } catch (error) {
    console.error("Ranked profile unavailable", error);
    return json({ error: "ranked_unavailable" }, 503, headers);
  }
}

export async function getRankedLeaderboard(request, env, corsHeaders) {
  const headers = corsHeaders(request, env);
  try {
    const requestedId = new URL(request.url).searchParams.get("seasonId");
    let season;
    if (requestedId) {
      if (!/^season-\d{1,12}$/.test(requestedId)) return json({ error: "invalid_season_id" }, 400, headers);
      season = await env.ADMIN_DB.prepare(
        "SELECT season_id, starts_at, ends_at FROM ranked_seasons WHERE season_id = ? LIMIT 1"
      ).bind(requestedId).first();
      if (!season) return json({ error: "season_not_found" }, 404, headers);
    } else {
      season = await ensureActiveSeason(env.ADMIN_DB);
    }
    const rows = await env.ADMIN_DB.prepare(`
      SELECT p.discord_id, COALESCE(s.display_name, 'Discord 玩家') AS display_name,
             p.rating, p.wins, p.losses, p.draws
      FROM ranked_player_seasons p
      LEFT JOIN player_stats s ON s.discord_id = p.discord_id
      WHERE p.season_id = ?
      ORDER BY p.rating DESC, p.wins DESC, p.updated_at ASC, p.discord_id ASC
      LIMIT 20
    `).bind(season.season_id).all();
    return json({
      ...seasonResponse(season),
      leaderboard: (rows.results || []).map((row, index) => ({
        rank: index + 1,
        name: row.display_name || "Discord 玩家",
        // Discord CDN avatar URLs embed the user's Discord ID in the path; omit them from the public board.
        avatarUrl: null,
        rating: Number(row.rating || 0),
        ...rankFor(Number(row.rating || 0)),
        wins: Number(row.wins || 0),
        losses: Number(row.losses || 0),
        draws: Number(row.draws || 0)
      }))
    }, 200, headers);
  } catch (error) {
    console.error("Ranked leaderboard unavailable", error);
    return json({ error: "ranked_unavailable" }, 503, headers);
  }
}

export async function submitRankedMatch(request, env, corsHeaders) {
  const headers = corsHeaders(request, env);
  const secret = String(env.RANKED_SERVER_SECRET || "");
  if (!secret) return json({ error: "ranked_server_not_configured" }, 503, headers);
  if (!hasValidAuthorization(request, secret)) return json({ error: "unauthorized" }, 401, headers);

  let body;
  try {
    const text = await request.text();
    if (text.length > 16384) return json({ error: "request_too_large" }, 413, headers);
    body = JSON.parse(text);
  } catch {
    return json({ error: "invalid_json" }, 400, headers);
  }
  const matchId = body?.matchId;
  const seasonId = body?.seasonId;
  const players = body?.players;
  if (typeof matchId !== "string" || !MATCH_ID_RE.test(matchId)
    || typeof seasonId !== "string" || !/^season-\d{1,12}$/.test(seasonId)
    || !Array.isArray(players) || players.length < 2 || players.length > 64) {
    return json({ error: "invalid_match_result" }, 400, headers);
  }
  const seen = new Set();
  const normalizedPlayers = [];
  for (const player of players) {
    const discordId = String(player?.discordId || "");
    const outcome = player?.result;
    if (!DISCORD_ID_RE.test(discordId) || seen.has(discordId) || !["win", "loss", "draw"].includes(outcome)) {
      return json({ error: "invalid_match_players" }, 400, headers);
    }
    seen.add(discordId);
    normalizedPlayers.push({ discordId, outcome });
  }
  const hasWin = normalizedPlayers.some(player => player.outcome === "win");
  const hasLoss = normalizedPlayers.some(player => player.outcome === "loss");
  if ((hasWin && !hasLoss) || (!hasWin && hasLoss)) return json({ error: "inconsistent_match_result" }, 400, headers);

  try {
    const activeSeason = await ensureActiveSeason(env.ADMIN_DB);
    if (activeSeason.season_id !== seasonId) return json({ error: "season_closed" }, 409, headers);
    normalizedPlayers.sort((a, b) => a.discordId.localeCompare(b.discordId));
    const canonical = JSON.stringify({ seasonId, players: normalizedPlayers });
    const payloadHash = await sha256(canonical);
    const now = Math.floor(Date.now() / 1000);

    const existing = await env.ADMIN_DB.prepare(
      "SELECT season_id, payload_hash FROM ranked_matches WHERE match_id = ? LIMIT 1"
    ).bind(matchId).first();
    if (existing && (existing.season_id !== seasonId || existing.payload_hash !== payloadHash)) {
      return json({ error: "match_id_conflict" }, 409, headers);
    }
    if (existing) return json({ ok: true, duplicate: true, matchId, seasonId, playerCount: normalizedPlayers.length }, 200, headers);

    const matchInsert = env.ADMIN_DB.prepare(`
      INSERT OR IGNORE INTO ranked_matches (match_id, season_id, payload_hash, finished_at)
      SELECT ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM ranked_seasons WHERE season_id = ? AND status = 'active' AND ends_at > ?)
    `).bind(matchId, seasonId, payloadHash, now, seasonId, now);
    const inserts = normalizedPlayers.map(player => env.ADMIN_DB.prepare(`
      INSERT OR IGNORE INTO ranked_match_players (match_id, season_id, discord_id, outcome, rating_delta, applied_at)
      SELECT ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM ranked_matches m JOIN ranked_seasons s ON s.season_id = m.season_id
        WHERE m.match_id = ? AND m.season_id = ? AND m.payload_hash = ?
          AND s.status = 'active' AND s.ends_at > ?
      )
    `).bind(
      matchId,
      seasonId,
      player.discordId,
      player.outcome,
      player.outcome === "win" ? WIN_POINTS : player.outcome === "loss" ? LOSS_POINTS : 0,
      now,
      matchId,
      seasonId,
      payloadHash,
      now
    ));
    await env.ADMIN_DB.batch([matchInsert, ...inserts]);
    const saved = await env.ADMIN_DB.prepare(
      "SELECT season_id, payload_hash FROM ranked_matches WHERE match_id = ? LIMIT 1"
    ).bind(matchId).first();
    if (!saved) return json({ error: "season_closed" }, 409, headers);
    if (saved.season_id !== seasonId || saved.payload_hash !== payloadHash) {
      return json({ error: "match_id_conflict" }, 409, headers);
    }
    const applied = await env.ADMIN_DB.prepare(
      "SELECT COUNT(*) AS player_count FROM ranked_match_players WHERE match_id = ?"
    ).bind(matchId).first();
    if (Number(applied?.player_count || 0) !== normalizedPlayers.length) {
      return json({ error: "season_closed" }, 409, headers);
    }
    return json({ ok: true, matchId, seasonId, playerCount: normalizedPlayers.length }, 200, headers);
  } catch (error) {
    console.error("Ranked match result failed");
    return json({ error: "ranked_unavailable" }, 503, headers);
  }
}
