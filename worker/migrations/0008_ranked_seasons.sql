-- Ranked seasons and authoritative match results. Closed seasons remain queryable as history.
CREATE TABLE IF NOT EXISTS ranked_seasons (
  season_id TEXT PRIMARY KEY,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  status TEXT NOT NULL CHECK (status IN ('active', 'closed')),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ranked_one_active_season_idx
  ON ranked_seasons(status) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS ranked_seasons_start_idx
  ON ranked_seasons(starts_at DESC);

CREATE TABLE IF NOT EXISTS ranked_player_seasons (
  season_id TEXT NOT NULL,
  discord_id TEXT NOT NULL CHECK (length(discord_id) BETWEEN 17 AND 20 AND discord_id NOT GLOB '*[^0-9]*'),
  rating INTEGER NOT NULL DEFAULT 0 CHECK (rating >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, discord_id),
  FOREIGN KEY (season_id) REFERENCES ranked_seasons(season_id)
);
CREATE INDEX IF NOT EXISTS ranked_player_seasons_board_idx
  ON ranked_player_seasons(season_id, rating DESC, wins DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS ranked_matches (
  match_id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 64),
  finished_at INTEGER NOT NULL,
  FOREIGN KEY (season_id) REFERENCES ranked_seasons(season_id)
);
CREATE INDEX IF NOT EXISTS ranked_matches_season_idx
  ON ranked_matches(season_id, finished_at DESC);

CREATE TABLE IF NOT EXISTS ranked_match_players (
  match_id TEXT NOT NULL,
  season_id TEXT NOT NULL,
  discord_id TEXT NOT NULL CHECK (length(discord_id) BETWEEN 17 AND 20 AND discord_id NOT GLOB '*[^0-9]*'),
  outcome TEXT NOT NULL CHECK (outcome IN ('win', 'loss', 'draw')),
  rating_delta INTEGER NOT NULL CHECK (rating_delta IN (-20, 0, 25)),
  applied_at INTEGER NOT NULL,
  PRIMARY KEY (match_id, discord_id),
  FOREIGN KEY (match_id) REFERENCES ranked_matches(match_id),
  FOREIGN KEY (season_id) REFERENCES ranked_seasons(season_id)
);

-- The trigger applies rating exactly once: duplicate match/player rows are ignored by the primary key.
CREATE TRIGGER IF NOT EXISTS ranked_apply_match_player
AFTER INSERT ON ranked_match_players
BEGIN
  INSERT INTO ranked_player_seasons (season_id, discord_id, rating, wins, losses, draws, updated_at)
  VALUES (
    NEW.season_id,
    NEW.discord_id,
    MAX(0, NEW.rating_delta),
    CASE WHEN NEW.outcome = 'win' THEN 1 ELSE 0 END,
    CASE WHEN NEW.outcome = 'loss' THEN 1 ELSE 0 END,
    CASE WHEN NEW.outcome = 'draw' THEN 1 ELSE 0 END,
    NEW.applied_at
  )
  ON CONFLICT(season_id, discord_id) DO UPDATE SET
    rating = MAX(0, ranked_player_seasons.rating + NEW.rating_delta),
    wins = ranked_player_seasons.wins + CASE WHEN NEW.outcome = 'win' THEN 1 ELSE 0 END,
    losses = ranked_player_seasons.losses + CASE WHEN NEW.outcome = 'loss' THEN 1 ELSE 0 END,
    draws = ranked_player_seasons.draws + CASE WHEN NEW.outcome = 'draw' THEN 1 ELSE 0 END,
    updated_at = NEW.applied_at;
END;
