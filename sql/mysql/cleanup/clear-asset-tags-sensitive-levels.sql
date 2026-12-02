-- qData asset tag and sensitive-level cleanup
-- Scope:
--   Asset tags and tag categories
--   Sensitive levels
--   Data categories and desensitization relations
--
-- This script does not delete assets, asset columns, users, menus, roles,
-- permissions, models, datasources or API services.

SET NAMES utf8mb4;
USE `qdata`;

SET @old_foreign_key_checks := @@FOREIGN_KEY_CHECKS;
SET @old_sql_safe_updates := @@SQL_SAFE_UPDATES;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

START TRANSACTION;

-- Remove asset-to-tag links before deleting tags and tag categories.
DELETE FROM att_tag_asset_rel;
DELETE FROM att_tag;
DELETE FROM att_tag_cat;

-- Remove desensitization relations and data categories.
DELETE FROM dg_desensitize_assetcolumn;
DELETE FROM dg_data_category;

-- Remove sensitive-level references from asset columns before deleting levels.
UPDATE da_asset_column
SET sensitive_level_id = NULL
WHERE sensitive_level_id IS NOT NULL
  AND sensitive_level_id <> '';

DELETE FROM da_sensitive_level;

COMMIT;

SET FOREIGN_KEY_CHECKS = @old_foreign_key_checks;
SET SQL_SAFE_UPDATES = @old_sql_safe_updates;

-- Verify the cleanup.
SELECT 'att_tag' AS table_name, COUNT(*) AS remaining_rows
FROM att_tag
UNION ALL
SELECT 'att_tag_cat', COUNT(*)
FROM att_tag_cat
UNION ALL
SELECT 'att_tag_asset_rel', COUNT(*)
FROM att_tag_asset_rel
UNION ALL
SELECT 'da_sensitive_level', COUNT(*)
FROM da_sensitive_level
UNION ALL
SELECT 'dg_data_category', COUNT(*)
FROM dg_data_category
UNION ALL
SELECT 'dg_desensitize_assetcolumn', COUNT(*)
FROM dg_desensitize_assetcolumn
UNION ALL
SELECT 'asset_columns_with_sensitive_level', COUNT(*)
FROM da_asset_column
WHERE sensitive_level_id IS NOT NULL
  AND sensitive_level_id <> '';
