-- 给所有标准数据元补「字段非空校验」规则，供资产详情批量生成质量任务使用。
-- 已有 NOT_NULL_VALIDATION 规则的数据元不重复插入。

INSERT INTO dp_data_elem_rule_rel
(data_elem_id, name, type, status, rule_id, rule, rule_code, rule_name,
 dimension_type, rule_type, valid_flag, del_flag, create_by, creator_id, create_time, update_time)
SELECT e.id,
       '字段非空校验',
       '1',
       '1',
       37,
       '{"evaColumns":[]}',
       'NOT_NULL_VALIDATION',
       '字段非空校验',
       '1',
       'NOT_NULL_VALIDATION',
       '1',
       '0',
       'admin',
       1,
       NOW(),
       NOW()
FROM dp_data_elem e
WHERE e.del_flag = '0'
  AND NOT EXISTS (
    SELECT 1
    FROM dp_data_elem_rule_rel r
    WHERE r.data_elem_id = e.id
      AND r.rule_code = 'NOT_NULL_VALIDATION'
      AND r.del_flag = '0'
  );
