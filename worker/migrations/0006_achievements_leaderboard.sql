-- 成就與簡易排行（Discord 綁定）
CREATE TABLE IF NOT EXISTS player_stats (
  discord_id TEXT PRIMARY KEY CHECK (length(discord_id) BETWEEN 17 AND 20 AND discord_id NOT GLOB '*[^0-9]*'),
  display_name TEXT,
  avatar TEXT,
  best_waves_cleared INTEGER NOT NULL DEFAULT 0,
  total_kills INTEGER NOT NULL DEFAULT 0,
  total_waves_cleared INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS player_achievements (
  discord_id TEXT NOT NULL CHECK (length(discord_id) BETWEEN 17 AND 20 AND discord_id NOT GLOB '*[^0-9]*'),
  achievement_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (discord_id, achievement_id)
);
ALTER TABLE game_sessions ADD COLUMN stats_kills_counted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN stats_waves_counted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN stats_game_counted INTEGER NOT NULL DEFAULT 0;
