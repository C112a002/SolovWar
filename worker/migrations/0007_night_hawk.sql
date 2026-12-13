-- 夜鷹成就：最佳匕首連續一擊擊殺（不受傷）
ALTER TABLE player_stats ADD COLUMN best_knife_streak INTEGER NOT NULL DEFAULT 0;
