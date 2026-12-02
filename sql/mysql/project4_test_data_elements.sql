-- 默认项目组1（project_id=4）测试资产的标准数据元与关联（一次性执行）
-- 覆盖资产：94/95（ODS 客户/订单）、99~103（dim_product/dim_user/app_log/order_item/payment）

INSERT INTO dp_data_elem
(name, eng_name, cat_code, type, column_type, status, valid_flag, del_flag, create_by, creator_id, create_time, update_time, description)
SELECT v.name, v.eng_name, 'A01', '1', v.column_type, '1', '1', '0', 'admin', 1, NOW(), NOW(), v.description
FROM (
    SELECT '金额' AS name, 'amount' AS eng_name, 'VARCHAR' AS column_type, '行金额字符串' AS description
    UNION ALL SELECT '生日', 'birthday', 'VARCHAR', '生日（多格式混存）'
    UNION ALL SELECT '品牌', 'brand', 'VARCHAR', '商品品牌'
    UNION ALL SELECT '类目', 'category', 'VARCHAR', '商品类目'
    UNION ALL SELECT '成本', 'cost', 'VARCHAR', '成本字符串'
    UNION ALL SELECT '创建时间', 'create_time', 'VARCHAR', '创建时间字符串'
    UNION ALL SELECT '邮箱', 'email', 'VARCHAR', '邮箱'
    UNION ALL SELECT '事件时间', 'event_time', 'VARCHAR', '事件时间字符串'
    UNION ALL SELECT '事件类型', 'event_type', 'VARCHAR', '事件类型'
    UNION ALL SELECT '扩展字段', 'ext_json', 'TEXT', '扩展 JSON'
    UNION ALL SELECT '性别', 'gender', 'VARCHAR', '性别'
    UNION ALL SELECT '主键ID', 'id', 'BIGINT', '表主键'
    UNION ALL SELECT '身份证号', 'id_card', 'VARCHAR', '身份证号'
    UNION ALL SELECT '删除标记', 'is_deleted', 'VARCHAR', '删除标记'
    UNION ALL SELECT '是否VIP', 'is_vip', 'VARCHAR', '是否 VIP'
    UNION ALL SELECT '日志ID', 'log_id', 'BIGINT', '日志 ID'
    UNION ALL SELECT '手机号', 'mobile', 'VARCHAR', '手机号'
    UNION ALL SELECT '订单ID', 'order_id', 'VARCHAR', '订单 ID'
    UNION ALL SELECT '支付金额', 'pay_amount', 'DECIMAL', '支付金额'
    UNION ALL SELECT '支付渠道', 'pay_channel', 'VARCHAR', '支付渠道'
    UNION ALL SELECT '支付状态', 'pay_status', 'VARCHAR', '支付状态'
    UNION ALL SELECT '支付时间', 'pay_time', 'DATETIME', '支付时间'
    UNION ALL SELECT '支付ID', 'payment_id', 'VARCHAR', '支付 ID'
    UNION ALL SELECT '价格', 'price', 'VARCHAR', '价格字符串'
    UNION ALL SELECT '商品ID', 'product_id', 'VARCHAR', '商品 ID'
    UNION ALL SELECT '商品名称', 'product_name', 'VARCHAR', '商品名称'
    UNION ALL SELECT '省份', 'province', 'VARCHAR', '省份'
    UNION ALL SELECT '数量', 'qty', 'VARCHAR', '数量字符串'
    UNION ALL SELECT '原始JSON', 'raw_json', 'TEXT', '原始 JSON'
    UNION ALL SELECT '注册时间', 'register_time', 'DATETIME', '注册时间'
    UNION ALL SELECT '状态', 'status', 'TINYINT', '状态'
    UNION ALL SELECT '库存', 'stock', 'VARCHAR', '库存字符串'
    UNION ALL SELECT '单位', 'unit', 'VARCHAR', '单位'
    UNION ALL SELECT '单价', 'unit_price', 'VARCHAR', '单价字符串'
    UNION ALL SELECT '更新时间', 'update_time', 'DATETIME', '更新时间'
    UNION ALL SELECT '用户ID', 'user_id', 'VARCHAR', '用户 ID'
    UNION ALL SELECT '姓名', 'user_name', 'VARCHAR', '姓名'
) v
WHERE NOT EXISTS (
    SELECT 1 FROM dp_data_elem e WHERE e.eng_name = v.eng_name AND e.del_flag = '0'
);

-- 按字段英文名绑定数据元（每个字段保留一条关系）
INSERT INTO dp_data_elem_asset_rel
(data_elem_type, data_elem_id, asset_id, table_name, column_id, column_name,
 valid_flag, del_flag, create_by, creator_id, create_time, update_time)
SELECT '1', e.id, c.asset_id, a.table_name, c.id, c.column_name,
       '1', '0', 'admin', 1, NOW(), NOW()
FROM da_asset_column c
         JOIN da_asset a ON a.id = c.asset_id AND a.del_flag = '0'
         JOIN dp_data_elem e ON e.eng_name = c.column_name AND e.del_flag = '0'
WHERE c.asset_id IN (94, 95, 99, 100, 101, 102, 103)
  AND c.del_flag = '0'
  AND e.id = (SELECT MIN(e2.id) FROM dp_data_elem e2 WHERE e2.eng_name = e.eng_name AND e2.del_flag = '0')
  AND NOT EXISTS (
      SELECT 1 FROM dp_data_elem_asset_rel r
      WHERE r.asset_id = c.asset_id AND r.column_id = c.id AND r.del_flag = '0'
  );

-- 回写资产字段上的数据元 id / 标记
UPDATE da_asset_column c
    JOIN dp_data_elem_asset_rel r ON r.asset_id = c.asset_id AND r.column_id = c.id AND r.del_flag = '0'
SET c.data_elem_code_id = r.data_elem_id,
    c.data_elem_code_flag = '1',
    c.rel_data_elme_flag = '1'
WHERE c.asset_id IN (94, 95, 99, 100, 101, 102, 103)
  AND c.del_flag = '0';
