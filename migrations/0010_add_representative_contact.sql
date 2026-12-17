-- Bổ sung thông tin liên hệ người đại diện tiết mục
ALTER TABLE entries ADD COLUMN representative_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE entries ADD COLUMN representative_email TEXT NOT NULL DEFAULT '';