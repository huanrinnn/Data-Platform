-- 资产项目隔离：给历史资产补项目关系（MySQL，一次性执行）
-- 资产没有自己的 project 字段，项目归属存 da_asset_project_rel；
-- 历史资产默认继承其数据源绑定的项目。

INSERT INTO da_asset_project_rel
    (asset_id, project_id, project_code, valid_flag, del_flag, create_by, creator_id, create_time, update_time)
SELECT a.id, r.project_id, r.project_code, '1', '0', 'system', 1, NOW(), NOW()
FROM da_asset a
         JOIN da_datasource_project_rel r ON r.datasource_id = a.datasource_id
         LEFT JOIN da_asset_project_rel ar
                   ON ar.asset_id = a.id AND ar.project_id = r.project_id AND ar.del_flag = '0'
WHERE a.del_flag = '0'
  AND ar.id IS NULL;
