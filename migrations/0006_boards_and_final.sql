-- Bảng thi (A: Tiểu học, B: THCS, C: THPT), điểm trừ vượt giờ và liên kết bản chung kết với bản sơ loại.
ALTER TABLE entries ADD COLUMN board TEXT NOT NULL DEFAULT '';
ALTER TABLE entries ADD COLUMN penalty REAL NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN source_entry_id TEXT;
-- Gán bảng cho dữ liệu cũ dựa trên cột Cấp học (chỗ nào không nhận ra thì để trống để Admin tự chọn).
UPDATE entries SET board = CASE
  WHEN level LIKE '%THCS%' OR level LIKE '%cơ sở%' OR level LIKE '%co so%' THEN 'B'
  WHEN level LIKE '%THPT%' OR level LIKE '%phổ thông%' OR level LIKE '%pho thong%' THEN 'C'
  WHEN level LIKE '%tiểu%' OR level LIKE '%tieu%' OR trim(level) IN ('TH','th','Th') THEN 'A'
  ELSE '' END
WHERE board = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_source ON entries(source_entry_id) WHERE source_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_entries_board ON entries(category_id, round_id, board);
