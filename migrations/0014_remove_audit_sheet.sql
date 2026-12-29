-- Print Presets print labels only: remove saved Stock Opname audit sheets and their flag.
DELETE FROM page_designs WHERE is_audit_sheet = 1;
ALTER TABLE page_designs DROP COLUMN is_audit_sheet;
