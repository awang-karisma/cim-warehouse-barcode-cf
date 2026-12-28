-- Company name from the first row of a native Accurate Snapshot report, shown
-- in the Stok Opname Form heading. NULL for mapped imports, which carry none.
ALTER TABLE stock_count_sessions ADD COLUMN company_name TEXT;
