-- 日期规则修正：先用正则判断格式，再 STR_TO_DATE
-- 原因：STR_TO_DATE('1990-01-01','%Y%m%d') 在严格模式下不是返回 NULL，而是报
--       Incorrect datetime value，导致整条 SQL 失败。
SET @tpl = 'COALESCE(CASE WHEN TRIM({{column}}) REGEXP ''^[0-9]{8}$'' THEN DATE_FORMAT(STR_TO_DATE(TRIM({{column}}), ''%Y%m%d''), ''{{outFormat}}'') WHEN TRIM({{column}}) REGEXP ''^[0-9]{4}-[0-9]{2}-[0-9]{2}'' THEN DATE_FORMAT(STR_TO_DATE(LEFT(TRIM({{column}}), 10), ''%Y-%m-%d''), ''{{outFormat}}'') WHEN TRIM({{column}}) REGEXP ''^[0-9]{4}/[0-9]{2}/[0-9]{2}'' THEN DATE_FORMAT(STR_TO_DATE(REPLACE(LEFT(TRIM({{column}}), 10), ''/'', ''-''), ''%Y-%m-%d''), ''{{outFormat}}'') END, {{column}})';

UPDATE att_clean_rule
   SET sql_template = @tpl,
       param_schema = '[{"key":"outFormat","label":"目标格式","type":"string","default":"%Y-%m-%d","required":true}]',
       description = '按 8位数字 / yyyy-MM-dd / yyyy/MM/dd 三种格式前置判断后格式化；都不匹配则保留原值'
 WHERE code IN ('T01', 'DATE_FORMAT_NORMALIZE');

SELECT code, length(sql_template) tpl_len FROM att_clean_rule WHERE code = 'DATE_FORMAT_NORMALIZE';

-- 用真实源表验证（同一套表达式，展开成 birth_date / %Y-%m-%d）
SELECT birth_date AS 原值,
       COALESCE(
         CASE WHEN TRIM(birth_date) REGEXP '^[0-9]{8}$'
              THEN DATE_FORMAT(STR_TO_DATE(TRIM(birth_date), '%Y%m%d'), '%Y-%m-%d') END,
         CASE WHEN TRIM(birth_date) REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
              THEN DATE_FORMAT(STR_TO_DATE(LEFT(TRIM(birth_date), 10), '%Y-%m-%d'), '%Y-%m-%d') END,
         CASE WHEN TRIM(birth_date) REGEXP '^[0-9]{4}/[0-9]{2}/[0-9]{2}'
              THEN DATE_FORMAT(STR_TO_DATE(REPLACE(LEFT(TRIM(birth_date), 10), '/', '-'), '%Y-%m-%d'), '%Y-%m-%d') END,
         birth_date
       ) AS 清洗结果
  FROM qdata_platform_ods.ods_app_customers
 LIMIT 8;
