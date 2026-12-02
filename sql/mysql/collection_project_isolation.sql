-- 采集任务 / 采集实例项目隔离（MySQL，一次性执行）

ALTER TABLE mc_task
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_mc_task_project (project_id);

ALTER TABLE mc_task_instance
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_mc_task_instance_project (project_id);

-- 历史采集任务跟随数据源项目
UPDATE mc_task t
    JOIN da_datasource_project_rel r ON r.datasource_id = t.datasource_id
SET t.project_id = r.project_id,
    t.project_code = r.project_code
WHERE t.project_id IS NULL;

-- 历史采集实例跟随采集任务
UPDATE mc_task_instance i
    JOIN mc_task t ON t.id = i.task_id
SET i.project_id = t.project_id,
    i.project_code = t.project_code
WHERE i.project_id IS NULL;
