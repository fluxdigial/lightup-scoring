CREATE TABLE ranking_decisions (
  group_key TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  round_id TEXT NOT NULL,
  ordered_entry_ids TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
