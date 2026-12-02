-- 把任务 999015 里存的旧日期表达式替换成"正则前置判断"版本
-- （expr 是保存时的快照，规则模板改了不会自动生效，所以这里直接订正）
SET @new = 'COALESCE(CASE WHEN TRIM(birth_date) REGEXP ''^[0-9]{8}$'' THEN DATE_FORMAT(STR_TO_DATE(TRIM(birth_date), ''%Y%m%d''), ''%Y-%m-%d'') WHEN TRIM(birth_date) REGEXP ''^[0-9]{4}-[0-9]{2}-[0-9]{2}'' THEN DATE_FORMAT(STR_TO_DATE(LEFT(TRIM(birth_date), 10), ''%Y-%m-%d''), ''%Y-%m-%d'') WHEN TRIM(birth_date) REGEXP ''^[0-9]{4}/[0-9]{2}/[0-9]{2}'' THEN DATE_FORMAT(STR_TO_DATE(REPLACE(LEFT(TRIM(birth_date), 10), ''/'', ''-''), ''%Y-%m-%d''), ''%Y-%m-%d'') END, birth_date)';

SET @pos = LOCATE('"kind":"clean","expr":"', draft_json);
SELECT 1;
