-- Xóa mềm tiết mục: tiết mục bị xóa được chuyển vào "Thùng rác", phiếu chấm và điểm vẫn được giữ nguyên.
ALTER TABLE entries ADD COLUMN deleted_at TEXT;
ALTER TABLE entries ADD COLUMN deleted_meta TEXT;
CREATE INDEX IF NOT EXISTS idx_entries_deleted ON entries(deleted_at);
