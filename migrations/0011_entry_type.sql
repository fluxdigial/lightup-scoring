-- Phân biệt hình thức dự thi: cá nhân hoặc nhóm
ALTER TABLE entries ADD COLUMN entry_type TEXT NOT NULL DEFAULT 'individual';
