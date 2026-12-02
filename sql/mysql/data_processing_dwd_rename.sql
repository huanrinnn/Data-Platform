-- 数据加工 DWD 物理表改为 dwd_原表名（MySQL，一次性执行）
-- 1) 物理表在 qdata_platform_ods；2) 元数据/资产/任务引用在 qdata。

USE qdata_platform_ods;

RENAME TABLE dwd_customer_profile TO dwd_dim_user,
             dwd_products          TO dwd_dim_product,
             dwd_device_events     TO dwd_app_log,
             dwd_order_items       TO dwd_order_item,
             dwd_payments          TO dwd_payment;

USE qdata;

-- 任务节点 SQL
UPDATE dpp_etl_node
SET parameters = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        parameters,
        'dwd_customer_profile', 'dwd_dim_user'),
        'dwd_products', 'dwd_dim_product'),
        'dwd_device_events', 'dwd_app_log'),
        'dwd_order_items', 'dwd_order_item'),
        'dwd_payments', 'dwd_payment')
WHERE code IN ('1795015515341','1795015516277','1795015516018','1795015515797','1795015516228');

-- 任务草稿 / 描述
UPDATE dpp_etl_task
SET draft_json = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        draft_json,
        'dwd_customer_profile', 'dwd_dim_user'),
        'dwd_products', 'dwd_dim_product'),
        'dwd_device_events', 'dwd_app_log'),
        'dwd_order_items', 'dwd_order_item'),
        'dwd_payments', 'dwd_payment'),
    description = CASE id
        WHEN 999080 THEN '清洗 dim_user -> dwd_dim_user'
        WHEN 999081 THEN '清洗 dim_product -> dwd_dim_product'
        WHEN 999082 THEN '清洗 app_log -> dwd_app_log'
        WHEN 999083 THEN '清洗 order_item -> dwd_order_item'
        WHEN 999084 THEN '清洗 payment -> dwd_payment'
    END
WHERE id BETWEEN 999080 AND 999084;

-- 已发布 DWD 资产
UPDATE da_asset
SET name = CASE id
        WHEN 104 THEN 'dwd_dim_user'
        WHEN 105 THEN 'dwd_app_log'
        WHEN 106 THEN 'dwd_order_item'
        WHEN 108 THEN 'dwd_payment'
    END,
    table_name = CASE id
        WHEN 104 THEN 'dwd_dim_user'
        WHEN 105 THEN 'dwd_app_log'
        WHEN 106 THEN 'dwd_order_item'
        WHEN 108 THEN 'dwd_payment'
    END
WHERE id IN (104,105,106,108);

-- 数据元-资产字段绑定
UPDATE dp_data_elem_asset_rel
SET table_name = CASE table_name
        WHEN 'dwd_customer_profile' THEN 'dwd_dim_user'
        WHEN 'dwd_products' THEN 'dwd_dim_product'
        WHEN 'dwd_device_events' THEN 'dwd_app_log'
        WHEN 'dwd_order_items' THEN 'dwd_order_item'
        WHEN 'dwd_payments' THEN 'dwd_payment'
        ELSE table_name
    END
WHERE table_name IN ('dwd_customer_profile','dwd_products','dwd_device_events','dwd_order_items','dwd_payments');

-- 元数据台账
UPDATE mc_table
SET table_name = CASE table_name
        WHEN 'dwd_customer_profile' THEN 'dwd_dim_user'
        WHEN 'dwd_products' THEN 'dwd_dim_product'
        WHEN 'dwd_device_events' THEN 'dwd_app_log'
        WHEN 'dwd_order_items' THEN 'dwd_order_item'
        WHEN 'dwd_payments' THEN 'dwd_payment'
        ELSE table_name
    END
WHERE table_name IN ('dwd_customer_profile','dwd_products','dwd_device_events','dwd_order_items','dwd_payments');

UPDATE mc_table_log
SET table_name = CASE table_name
        WHEN 'dwd_customer_profile' THEN 'dwd_dim_user'
        WHEN 'dwd_products' THEN 'dwd_dim_product'
        WHEN 'dwd_device_events' THEN 'dwd_app_log'
        WHEN 'dwd_order_items' THEN 'dwd_order_item'
        WHEN 'dwd_payments' THEN 'dwd_payment'
        ELSE table_name
    END
WHERE table_name IN ('dwd_customer_profile','dwd_products','dwd_device_events','dwd_order_items','dwd_payments');
