-- Normalize legacy page-design settings and persist the default tracking mode.
UPDATE page_designs
SET settings_json = '{}'
WHERE json_valid(settings_json) = 0;

UPDATE page_designs
SET settings_json = json_set(
    settings_json,
    '$.media_tracking',
    CASE
        WHEN json_extract(settings_json, '$.media_tracking') IN ('continuous', 'web', 'mark')
            THEN json_extract(settings_json, '$.media_tracking')
        ELSE 'continuous'
    END
)
WHERE json_valid(settings_json) = 1;
