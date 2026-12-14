-- Enforce the one-Admin-account rule even if setup requests arrive concurrently.
CREATE UNIQUE INDEX idx_users_single_admin ON users(role) WHERE role='admin';
