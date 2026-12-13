-- 遊戲 session 心跳與進度回報（波次獎勵反作弊合理性核對）
ALTER TABLE game_sessions ADD COLUMN last_heartbeat_at INTEGER;
ALTER TABLE game_sessions ADD COLUMN heartbeat_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN reported_wave INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN reported_kills INTEGER NOT NULL DEFAULT 0;
