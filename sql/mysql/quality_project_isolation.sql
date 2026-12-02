-- 数据质量任务项目隔离（MySQL，一次性执行）
-- 任务表增加 project_id / project_code，并按资产或校验对象的数据源回填历史数据。

ALTER TABLE dpp_quality_task
    ADD COLUMN project_id BIGINT NULL,
    ADD COLUMN project_code VARCHAR(32) NULL,
    ADD INDEX idx_quality_task_project (project_id);

-- 资产级质量任务：跟随资产所属项目
UPDATE dpp_quality_task t
    LEFT JOIN da_asset_project_rel ar
        ON ar.asset_id = t.asset_id AND ar.del_flag = '0'
SET t.project_id = ar.project_id,
    t.project_code = ar.project_code
WHERE t.asset_flag = '1'
  AND ar.id IS NOT NULL;

-- 项目级质量任务：跟随校验对象数据源所属项目
UPDATE dpp_quality_task t
    JOIN (
        SELECT o.task_id,
               MIN(r.project_id) AS project_id,
               MIN(r.project_code) AS project_code
        FROM dpp_quality_task_obj o
                 JOIN da_datasource_project_rel r ON r.datasource_id = o.datasource_id
        WHERE o.del_flag = '0'
        GROUP BY o.task_id
    ) x ON x.task_id = t.id
SET t.project_id = x.project_id,
    t.project_code = x.project_code
WHERE t.project_id IS NULL
  AND x.project_id IS NOT NULL;
