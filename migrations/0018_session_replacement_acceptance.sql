-- The accepted result of a Session Replacement. It stays authoritative for
-- readiness and every verified export while the line's evidence still matches
-- accepted_basis; any ordinary edit after a return to counting ends it.
ALTER TABLE stock_count_lines ADD COLUMN accepted_micros INTEGER;
ALTER TABLE stock_count_lines ADD COLUMN accepted_status TEXT;
ALTER TABLE stock_count_lines ADD COLUMN accepted_keterangan TEXT;
ALTER TABLE stock_count_lines ADD COLUMN accepted_basis TEXT;
ALTER TABLE stock_count_lines ADD COLUMN accepted_revision INTEGER;
ALTER TABLE stock_count_lines ADD COLUMN accepted_by TEXT;
ALTER TABLE stock_count_lines ADD COLUMN accepted_at TEXT;
