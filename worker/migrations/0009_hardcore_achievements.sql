-- 硬核成就新指標（2026-12-16）
ALTER TABLE player_stats ADD COLUMN total_headshots INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN total_knife_kills INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN flawless_waves INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN best_kills_run INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN stats_headshots_counted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN stats_knife_kills_counted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN stats_flawless_counted INTEGER NOT NULL DEFAULT 0;
