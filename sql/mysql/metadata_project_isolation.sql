-- 元数据台账项目隔离（MySQL，一次性执行）
-- mc_table 增加 project_id/project_code；历史数据按数据源绑定项目回填。

ALTER TABLE mc_table
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_mc_table_project (project_id);

UPDATE mc_table t
    JOIN da_datasource_project_rel r ON r.datasource_id = t.datasource_id
SET t.project_id = r.project_id,
    t.project_code = r.project_code
WHERE t.project_id IS NULL;
