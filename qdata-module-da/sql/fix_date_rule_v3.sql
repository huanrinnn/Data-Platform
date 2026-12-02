-- 日期规则第三次修正：完全不使用 STR_TO_DATE
-- 原因：STR_TO_DATE 对"格式匹配但日期非法"的值（1989-02-30、1970-13-01）会抛错，
--       MongoDB/COALESCE 都兜不住，直接让整条 SQL 失败。
-- 方案：先归一成 8 位数字，再用 LAST_DAY 校验月份/天数，合法才拼成 'YYYY-MM-DD'，
--       非法返回 NULL（不再报错）。

SET @tpl = 'CASE WHEN REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', '''') REGEXP ''^[0-9]{8}$'' AND CAST(SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 5, 2) AS UNSIGNED) BETWEEN 1 AND 12 AND CAST(SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 7, 2) AS UNSIGNED) BETWEEN 1 AND DAY(LAST_DAY(CONCAT(SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 1, 4), ''-'', SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 5, 2), ''-01''))) THEN CONCAT(SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 1, 4), ''-'', SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 5, 2), ''-'', SUBSTR(REPLACE(REPLACE(TRIM({{column}}), ''-'', ''''), ''/'', ''''), 7, 2)) END';

UPDATE att_clean_rule
   SET sql_template = @tpl,
       param_schema = '[]',
       description = '把 8位数字 / yyyy-MM-dd / yyyy/MM/dd 统一成 yyyy-MM-dd；非法日期（如 1989-02-30）返回 NULL，不报错'
 WHERE code IN ('T01', 'DATE_FORMAT_NORMALIZE');

SELECT code, length(sql_template) len FROM att_clean_rule WHERE code = 'DATE_FORMAT_NORMALIZE';

-- 看源表里哪些日期是"格式对但日历非法"的脏数据
SELECT customer_id, birth_date,
       CASE WHEN REPLACE(REPLACE(TRIM(birth_date),'-',''),'/','') REGEXP '^[0-9]{8}$'
             AND CAST(SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),5,2) AS UNSIGNED) BETWEEN 1 AND 12
             AND CAST(SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),7,2) AS UNSIGNED)
                 BETWEEN 1 AND DAY(LAST_DAY(CONCAT(SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),1,4),'-',SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),5,2),'-01')))
            THEN CONCAT(SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),1,4),'-',SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),5,2),'-',SUBSTR(REPLACE(REPLACE(TRIM(birth_date),'-',''),'/',''),7,2))
            ELSE NULL END AS 清洗结果
  FROM qdata_platform_ods.ods_app_customers
 ORDER BY customer_id;
