CREATE TABLE users (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
 password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','judge')),
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE categories (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE
);
CREATE TABLE rounds (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE
);
CREATE TABLE entries (
 id TEXT PRIMARY KEY, entry_code TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
 contestant_name TEXT NOT NULL, school TEXT NOT NULL DEFAULT '', category_id TEXT NOT NULL,
 round_id TEXT NOT NULL, level TEXT NOT NULL DEFAULT '', video_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','withdrawn')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(category_id) REFERENCES categories(id), FOREIGN KEY(round_id) REFERENCES rounds(id)
);
CREATE TABLE criteria (
 id TEXT PRIMARY KEY, category_id TEXT NOT NULL, round_id TEXT NOT NULL,
 name TEXT NOT NULL, max_score REAL NOT NULL CHECK(max_score > 0), sort_order INTEGER NOT NULL,
 FOREIGN KEY(category_id) REFERENCES categories(id), FOREIGN KEY(round_id) REFERENCES rounds(id),
 UNIQUE(category_id, round_id, sort_order)
);
CREATE TABLE assignments (
 id TEXT PRIMARY KEY, judge_id TEXT NOT NULL, entry_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(judge_id) REFERENCES users(id), FOREIGN KEY(entry_id) REFERENCES entries(id),
 UNIQUE(judge_id, entry_id)
);
CREATE TABLE submissions (
 id TEXT PRIMARY KEY, judge_id TEXT NOT NULL, entry_id TEXT NOT NULL,
 total_score REAL NOT NULL, comment TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'submitted',
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, reopened_at TEXT, reopen_reason TEXT,
 FOREIGN KEY(judge_id) REFERENCES users(id), FOREIGN KEY(entry_id) REFERENCES entries(id),
 UNIQUE(judge_id, entry_id)
);
CREATE TABLE score_details (
 id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, criterion_id TEXT NOT NULL,
 score REAL NOT NULL CHECK(score >= 0), FOREIGN KEY(submission_id) REFERENCES submissions(id),
 FOREIGN KEY(criterion_id) REFERENCES criteria(id), UNIQUE(submission_id, criterion_id)
);
CREATE TABLE audit_logs (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL,
 target_type TEXT NOT NULL, target_id TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(actor_id) REFERENCES users(id)
);
CREATE INDEX idx_entries_round_category ON entries(round_id, category_id, status);
CREATE INDEX idx_assignments_judge ON assignments(judge_id);
CREATE INDEX idx_submissions_entry ON submissions(entry_id);
