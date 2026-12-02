-- qData deployment cleanup script
-- Keep login accounts: admin, qData
-- IMPORTANT: TRUNCATE implicitly commits in MySQL. Take a database backup
-- before running this script; this script is not rollbackable.

USE qdata;

SET FOREIGN_KEY_CHECKS = 0;
-- Remove business/demo data. System menu, role, permission, dictionary and
-- department tables are intentionally preserved.
TRUNCATE TABLE ai_chat_message;
TRUNCATE TABLE ai_chat_conversation;
TRUNCATE TABLE da_asset_api_param;
TRUNCATE TABLE da_asset_api;
TRUNCATE TABLE da_asset_apply;
TRUNCATE TABLE da_asset_audit_alert;
TRUNCATE TABLE da_asset_audit_rule;
TRUNCATE TABLE da_asset_column;
TRUNCATE TABLE da_asset_file;
TRUNCATE TABLE da_asset_files;
TRUNCATE TABLE da_asset_geo;
TRUNCATE TABLE da_asset_gis;
TRUNCATE TABLE da_asset_operate_apply;
TRUNCATE TABLE da_asset_operate_log;
TRUNCATE TABLE da_asset_project_rel;
TRUNCATE TABLE da_asset_theme_rel;
TRUNCATE TABLE da_asset_video;
TRUNCATE TABLE da_asset;
TRUNCATE TABLE da_datasource_project_rel;
TRUNCATE TABLE da_datasource;
TRUNCATE TABLE da_discovery_column;
TRUNCATE TABLE da_discovery_table_log;
TRUNCATE TABLE da_discovery_table;
TRUNCATE TABLE da_discovery_task_log;
TRUNCATE TABLE da_discovery_task;
TRUNCATE TABLE ds_api_log;
TRUNCATE TABLE ds_api_apply;
TRUNCATE TABLE ds_api;
TRUNCATE TABLE att_client_api_rel;
TRUNCATE TABLE att_client;
TRUNCATE TABLE att_api_cat;
TRUNCATE TABLE dp_model_materialized;
TRUNCATE TABLE dp_model_column;
TRUNCATE TABLE dp_model;
TRUNCATE TABLE dp_data_elem_rule_rel;
TRUNCATE TABLE dp_data_elem_asset_rel;
TRUNCATE TABLE dp_data_elem_code;
TRUNCATE TABLE dp_code_map;
TRUNCATE TABLE dp_data_elem;
TRUNCATE TABLE dp_document;
TRUNCATE TABLE att_model_cat;
TRUNCATE TABLE att_data_elem_cat;
TRUNCATE TABLE att_data_dev_cat;
TRUNCATE TABLE dm_business_domain_rel;
TRUNCATE TABLE dm_theme_domain;
TRUNCATE TABLE dm_data_layer_specification;
TRUNCATE TABLE dm_data_domain;
TRUNCATE TABLE dm_business_category;
TRUNCATE TABLE dm_data_layer;
TRUNCATE TABLE mc_column_log;
TRUNCATE TABLE mc_table_column_rel_log;
TRUNCATE TABLE mc_table_log;
TRUNCATE TABLE mc_task_instance_log;
TRUNCATE TABLE mc_task_instance;
TRUNCATE TABLE mc_task_scheduler;
TRUNCATE TABLE mc_task_scope;
TRUNCATE TABLE mc_task;
TRUNCATE TABLE mc_column;
TRUNCATE TABLE mc_table;
TRUNCATE TABLE mc_db;
TRUNCATE TABLE mc_domain;
TRUNCATE TABLE dpp_etl_task_node_rel_log;
TRUNCATE TABLE dpp_etl_task_node_rel;
TRUNCATE TABLE dpp_etl_task_instance_log;
TRUNCATE TABLE dpp_etl_task_instance;
TRUNCATE TABLE dpp_etl_task_log;
TRUNCATE TABLE dpp_etl_task_ext;
TRUNCATE TABLE dpp_etl_task;
TRUNCATE TABLE dpp_etl_node_instance_log;
TRUNCATE TABLE dpp_etl_node_instance;
TRUNCATE TABLE dpp_etl_node_log;
TRUNCATE TABLE dpp_etl_node;
TRUNCATE TABLE dpp_etl_scheduler;
TRUNCATE TABLE dpp_quality_task_evaluate;
TRUNCATE TABLE dpp_quality_task_obj;
TRUNCATE TABLE dpp_quality_log;
TRUNCATE TABLE dpp_quality_task;
TRUNCATE TABLE att_project_user_rel;
TRUNCATE TABLE att_project;
TRUNCATE TABLE mc_task_instance_log;
TRUNCATE TABLE mc_task_instance;
TRUNCATE TABLE mc_task_scheduler;
TRUNCATE TABLE mc_task_scope;
TRUNCATE TABLE mc_task;
TRUNCATE TABLE mc_table_column_rel_log;
TRUNCATE TABLE mc_table_log;
TRUNCATE TABLE mc_table;
TRUNCATE TABLE mc_db;
TRUNCATE TABLE mc_domain;
TRUNCATE TABLE jimu_report_export_log;
TRUNCATE TABLE jimu_report_export_job;
TRUNCATE TABLE jimu_report_share;
TRUNCATE TABLE jimu_report;
TRUNCATE TABLE system_logininfor;
TRUNCATE TABLE system_oper_log;
TRUNCATE TABLE system_job_log;

-- Delete all users except the two retained login accounts.
CREATE TEMPORARY TABLE tmp_keep_user_ids AS
SELECT user_id
FROM system_user
WHERE LOWER(user_name) IN ('admin', 'qdata');

DELETE FROM system_user_post
WHERE user_id NOT IN (SELECT user_id FROM tmp_keep_user_ids);

DELETE FROM system_user_role
WHERE user_id NOT IN (SELECT user_id FROM tmp_keep_user_ids);

DELETE FROM auth_client_user
WHERE user_id NOT IN (SELECT user_id FROM tmp_keep_user_ids);

DELETE FROM rel_user_auth_product
WHERE user_id NOT IN (SELECT user_id FROM tmp_keep_user_ids);

DELETE FROM system_user
WHERE user_id NOT IN (SELECT user_id FROM tmp_keep_user_ids);

DROP TEMPORARY TABLE tmp_keep_user_ids;

SET FOREIGN_KEY_CHECKS = 1;

SELECT user_id, user_name, nick_name, status, del_flag
FROM system_user
ORDER BY user_id;
