ALTER TABLE stock_count_pending_issues ADD COLUMN direction TEXT NOT NULL DEFAULT 'dispatch' CHECK (direction IN ('receipt', 'dispatch'));
ALTER TABLE stock_count_pending_issues ADD COLUMN arrival_date TEXT;
ALTER TABLE stock_count_lines ADD COLUMN item_notes TEXT;
