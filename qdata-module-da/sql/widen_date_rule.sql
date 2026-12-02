-- 放宽「日期格式化」规则：同时支持纯日期与"日期+时间"
-- 支持输入：
--   yyyyMMdd / yyyy-MM-dd / yyyy/MM/dd
--   yyyy-MM-dd HH:mm / HH:mm:ss、yyyy/MM/dd HH:mm
--   yyyyMMddHHmmss（14位）
-- 输出：
--   纯日期 → yyyy-MM-dd
--   带时间 → yyyy-MM-dd HH:mm:ss
-- 其它（not-a-date、空值等）→ 保留原值，永不报错（全程不调用 STR_TO_DATE）

SET @tpl = 'CASE WHEN TRIM({{column}}) REGEXP ''^[0-9]{4}[-/][0-9]{2}[-/][0-9]{2}$'' THEN CONCAT(SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 1, 4), ''-'', SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 5, 2), ''-'', SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 7, 2)) WHEN TRIM({{column}}) REGEXP ''^[0-9]{4}[-/][0-9]{2}[-/][0-9]{2} [0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$'' THEN CONCAT(SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 1, 4), ''-'', SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 5, 2), ''-'', SUBSTR(REPLACE(REPLACE(LEFT(TRIM({{column}}), 10), ''-'', ''''), ''/'', ''''), 7, 2), '' '', LPAD(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM({{column}}), 11)), '':'', 1), 2, ''0''), '':'', SUBSTRING_INDEX(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM({{column}}), 11)), '':'', 2), '':'', -1), '':'', CASE WHEN TRIM(SUBSTRING(TRIM({{column}}), 11)) LIKE ''%:%:%'' THEN LPAD(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM({{column}}), 11)), '':'', -1), 2, ''0'') ELSE ''00'' END) WHEN TRIM({{column}}) REGEXP ''^[0-9]{8}$'' THEN CONCAT(SUBSTR(TRIM({{column}}), 1, 4), ''-'', SUBSTR(TRIM({{column}}), 5, 2), ''-'', SUBSTR(TRIM({{column}}), 7, 2)) WHEN TRIM({{column}}) REGEXP ''^[0-9]{14}$'' THEN CONCAT(SUBSTR(TRIM({{column}}), 1, 4), ''-'', SUBSTR(TRIM({{column}}), 5, 2), ''-'', SUBSTR(TRIM({{column}}), 7, 2), '' '', SUBSTR(TRIM({{column}}), 9, 2), '':'', SUBSTR(TRIM({{column}}), 11, 2), '':'', SUBSTR(TRIM({{column}}), 13, 2)) ELSE TRIM({{column}}) END';

UPDATE att_clean_rule
   SET sql_template = @tpl,
       param_schema = '[]',
       description = '统一日期/日期时间格式：纯日期→yyyy-MM-dd，带时间→yyyy-MM-dd HH:mm:ss；无法识别保留原值'
 WHERE code IN ('T01', 'DATE_FORMAT_NORMALIZE');

SELECT code, length(sql_template) len FROM att_clean_rule WHERE code = 'DATE_FORMAT_NORMALIZE';

-- 用真实订单表验证三个时间列
SELECT order_id,
       order_time AS 原值,
       CASE WHEN TRIM(order_time) REGEXP '^[0-9]{4}[-/][0-9]{2}[-/][0-9]{2}$' THEN CONCAT(SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 1, 4), '-', SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 5, 2), '-', SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 7, 2)) WHEN TRIM(order_time) REGEXP '^[0-9]{4}[-/][0-9]{2}[-/][0-9]{2} [0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$' THEN CONCAT(SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 1, 4), '-', SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 5, 2), '-', SUBSTR(REPLACE(REPLACE(LEFT(TRIM(order_time), 10), '-', ''), '/', ''), 7, 2), ' ', LPAD(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM(order_time), 11)), ':', 1), 2, '0'), ':', SUBSTRING_INDEX(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM(order_time), 11)), ':', 2), ':', -1), ':', CASE WHEN TRIM(SUBSTRING(TRIM(order_time), 11)) LIKE '%:%:%' THEN LPAD(SUBSTRING_INDEX(TRIM(SUBSTRING(TRIM(order_time), 11)), ':', -1), 2, '0') ELSE '00' END) WHEN TRIM(order_time) REGEXP '^[0-9]{8}$' THEN CONCAT(SUBSTR(TRIM(order_time), 1, 4), '-', SUBSTR(TRIM(order_time), 5, 2), '-', SUBSTR(TRIM(order_time), 7, 2)) WHEN TRIM(order_time) REGEXP '^[0-9]{14}$' THEN CONCAT(SUBSTR(TRIM(order_time), 1, 4), '-', SUBSTR(TRIM(order_time), 5, 2), '-', SUBSTR(TRIM(order_time), 7, 2), ' ', SUBSTR(TRIM(order_time), 9, 2), ':', SUBSTR(TRIM(order_time), 11, 2), ':', SUBSTR(TRIM(order_time), 13, 2)) ELSE TRIM(order_time) END AS 清洗结果
  FROM qdata_platform_ods.ods_app_orders
 ORDER BY order_id;
