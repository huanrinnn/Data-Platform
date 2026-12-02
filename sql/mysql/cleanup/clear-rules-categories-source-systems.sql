-- qData rule/category/source-system cleanup
-- Scope:
--   audit_rule_templates     -> att_audit_rule
--   clean_rule_templates     -> att_clean_rule
--   clean_rule_categories    -> att_clean_cat
--   quality_rule_categories  -> att_quality_cat
--   category_management_rows -> att_*_cat tables listed below
--   source_systems            -> att_source_system
--
-- This script does not delete users, menus, roles, permissions, models,
-- metadata, assets, datasources, ETL tasks or API services.

SET NAMES utf8mb4;
USE `qdata`;

SET @old_foreign_key_checks := @@FOREIGN_KEY_CHECKS;
SET @old_sql_safe_updates := @@SQL_SAFE_UPDATES;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

START TRANSACTION;

-- Rule templates.
DELETE FROM att_audit_rule;
DELETE FROM att_clean_rule;

-- Rule category tables.
DELETE FROM att_clean_cat;
DELETE FROM att_quality_cat;

-- Category management rows shown by the historical cleanup preview.
DELETE FROM att_api_cat;
DELETE FROM att_asset_cat;
DELETE FROM att_data_dev_cat;
DELETE FROM att_data_elem_cat;
DELETE FROM att_discover_task_cat;
DELETE FROM att_doc_cat;
DELETE FROM att_document_cat;
DELETE FROM att_job_cat;
DELETE FROM att_model_cat;
DELETE FROM att_tag_cat;
DELETE FROM att_task_cat;

-- Source systems.
DELETE FROM att_source_system;

COMMIT;

SET FOREIGN_KEY_CHECKS = @old_foreign_key_checks;
SET SQL_SAFE_UPDATES = @old_sql_safe_updates;

-- Verify the cleanup.
SELECT 'audit_rule_templates' AS table_name, COUNT(*) AS remaining_rows
FROM att_audit_rule
UNION ALL
SELECT 'clean_rule_templates', COUNT(*)
FROM att_clean_rule
UNION ALL
SELECT 'clean_rule_categories', COUNT(*)
FROM att_clean_cat
UNION ALL
SELECT 'quality_rule_categories', COUNT(*)
FROM att_quality_cat
UNION ALL
SELECT 'category_management_rows', SUM(row_count)
FROM (
    SELECT COUNT(*) AS row_count FROM att_api_cat
    UNION ALL SELECT COUNT(*) FROM att_asset_cat
    UNION ALL SELECT COUNT(*) FROM att_data_dev_cat
    UNION ALL SELECT COUNT(*) FROM att_data_elem_cat
    UNION ALL SELECT COUNT(*) FROM att_discover_task_cat
    UNION ALL SELECT COUNT(*) FROM att_doc_cat
    UNION ALL SELECT COUNT(*) FROM att_document_cat
    UNION ALL SELECT COUNT(*) FROM att_job_cat
    UNION ALL SELECT COUNT(*) FROM att_model_cat
    UNION ALL SELECT COUNT(*) FROM att_tag_cat
    UNION ALL SELECT COUNT(*) FROM att_task_cat
) category_counts
UNION ALL
SELECT 'source_systems', COUNT(*)
FROM att_source_system;
