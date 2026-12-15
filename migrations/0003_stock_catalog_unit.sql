ALTER TABLE stock_count_items ADD COLUMN unit TEXT;

UPDATE stock_count_items
SET unit = (
    SELECT line.unit
    FROM stock_count_lines AS line
    WHERE line.code_key = stock_count_items.code_key
    ORDER BY line.session_id DESC
    LIMIT 1
);
