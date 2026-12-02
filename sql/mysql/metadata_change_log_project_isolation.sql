-- 元数据变更记录项目隔离（MySQL，一次性执行）

ALTER TABLE mc_table_log
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_mc_table_log_project (project_id);

ALTER TABLE mc_column_log
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_mc_column_log_project (project_id);

-- 表变更：优先跟随元数据表
UPDATE mc_table_log l
    JOIN mc_table t ON t.id = l.table_id
SET l.project_id = t.project_id,
    l.project_code = t.project_code
WHERE l.project_id IS NULL;

-- 表变更：表已删除时，按数据源绑定项目兜底
UPDATE mc_table_log l
    JOIN da_datasource_project_rel r ON r.datasource_id = l.datasource_id
SET l.project_id = r.project_id,
    l.project_code = r.project_code
WHERE l.project_id IS NULL;

-- 字段变更：table_id 实际存的是表变更日志 id，先按表日志继承
UPDATE mc_column_log l
    JOIN mc_table_log tl ON tl.id = l.table_id
SET l.project_id = tl.project_id,
    l.project_code = tl.project_code
WHERE l.project_id IS NULL;

-- 字段变更：再按数据源兜底
UPDATE mc_column_log l
    JOIN da_datasource_project_rel r ON r.datasource_id = l.datasource_id
SET l.project_id = r.project_id,
    l.project_code = r.project_code
WHERE l.project_id IS NULL;
