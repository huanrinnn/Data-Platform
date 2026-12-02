-- qData model planning cleanup
-- Scope:
--   Business categories
--   Data domains
--   Theme domains
--   Data layers and layer specifications
--
-- This script does not delete users, menus, roles, permissions, logical
-- models, metadata tables, datasources or API services.

SET NAMES utf8mb4;
USE `qdata`;

SET @old_foreign_key_checks := @@FOREIGN_KEY_CHECKS;
SET @old_sql_safe_updates := @@SQL_SAFE_UPDATES;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

START TRANSACTION;

-- Remove relations before their parent planning records.
DELETE FROM dm_business_domain_rel;

-- Remove theme planning and business classification data.
DELETE FROM dm_theme_domain;
DELETE FROM dm_business_category;
DELETE FROM dm_data_domain;

-- Remove data warehouse layer definitions and specifications.
DELETE FROM dm_data_layer_specification;
DELETE FROM dm_data_layer;

COMMIT;

SET FOREIGN_KEY_CHECKS = @old_foreign_key_checks;
SET SQL_SAFE_UPDATES = @old_sql_safe_updates;

-- Verify the cleanup.
SELECT 'dm_business_category' AS table_name, COUNT(*) AS remaining_rows
FROM dm_business_category
UNION ALL
SELECT 'dm_business_domain_rel', COUNT(*)
FROM dm_business_domain_rel
UNION ALL
SELECT 'dm_data_domain', COUNT(*)
FROM dm_data_domain
UNION ALL
SELECT 'dm_data_layer', COUNT(*)
FROM dm_data_layer
UNION ALL
SELECT 'dm_data_layer_specification', COUNT(*)
FROM dm_data_layer_specification
UNION ALL
SELECT 'dm_theme_domain', COUNT(*)
FROM dm_theme_domain;
