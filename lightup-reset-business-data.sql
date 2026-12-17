-- LIGHT UP: reset dữ liệu nghiệp vụ, giữ tài khoản và cấu hình
-- Chạy sau khi đã sao lưu database.

DELETE FROM score_details;
DELETE FROM submissions;
DELETE FROM assignments;
DELETE FROM ranking_decisions;
DELETE FROM audit_logs;
DELETE FROM notifications;
DELETE FROM entries;
DELETE FROM login_attempts;

-- Giữ nguyên:
-- users, categories, rounds, criteria, app_settings
