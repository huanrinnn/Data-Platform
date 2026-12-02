-- 清理源资产重复字段（历史重复发布/同步造成）
-- 仅处理已知重复的资产 99–103；保留每个 asset_id + column_name 的最小 id。

CREATE TEMPORARY TABLE vfy_col_keep AS
SELECT c.id AS old_id,
       (SELECT MIN(c2.id)
        FROM da_asset_column c2
        WHERE c2.asset_id = c.asset_id
          AND c2.column_name = c.column_name
          AND c2.del_flag = '0') AS keep_id
FROM da_asset_column c
WHERE c.asset_id BETWEEN 99 AND 103
  AND c.del_flag = '0';

-- 数据元绑定先指向保留字段
UPDATE dp_data_elem_asset_rel r
JOIN vfy_col_keep k ON k.old_id = r.column_id AND k.old_id <> k.keep_id
SET r.column_id = k.keep_id,
    r.update_time = NOW();

-- 去重绑定关系
DELETE r1
FROM dp_data_elem_asset_rel r1
JOIN dp_data_elem_asset_rel r2
  ON r1.asset_id = r2.asset_id
 AND r1.column_id = r2.column_id
 AND r1.data_elem_id = r2.data_elem_id
 AND r1.del_flag = r2.del_flag
 AND r1.id > r2.id
WHERE r1.asset_id BETWEEN 99 AND 103;

-- 删除重复字段
DELETE c
FROM da_asset_column c
JOIN vfy_col_keep k ON k.old_id = c.id AND k.old_id <> k.keep_id;

-- 修正资产字段数
UPDATE da_asset a
SET a.field_count = (
    SELECT COUNT(*)
    FROM da_asset_column c
    WHERE c.asset_id = a.id
      AND c.del_flag = '0'
)
WHERE a.id BETWEEN 99 AND 103;

DROP TEMPORARY TABLE vfy_col_keep;
