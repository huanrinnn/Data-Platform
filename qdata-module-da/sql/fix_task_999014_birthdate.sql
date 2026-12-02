-- 修正任务 999014 里 birth_date 的清洗表达式（之前存成了裸字段，导致字符串塞进 DATE 列变 NULL）
UPDATE dpp_etl_task
   SET draft_json = REPLACE(
         draft_json,
         '"kind":"clean","expr":"birth_date"',
         CONCAT('"kind":"clean","expr":"',
                'COALESCE(DATE_FORMAT(STR_TO_DATE(NULLIF(TRIM(birth_date), ''''), ''%Y%m%d''), ''%Y-%m-%d''), ',
                'DATE_FORMAT(STR_TO_DATE(NULLIF(TRIM(birth_date), ''''), ''%Y-%m-%d''), ''%Y-%m-%d''), ',
                'DATE_FORMAT(STR_TO_DATE(NULLIF(TRIM(birth_date), ''''), ''%Y/%m/%d''), ''%Y-%m-%d''), ',
                'DATE_FORMAT(STR_TO_DATE(NULLIF(TRIM(birth_date), ''''), ''%Y-%m-%d %H:%i:%s''), ''%Y-%m-%d''), ',
                'birth_date)',
                '"')
       )
 WHERE id = 999014
   AND draft_json LIKE '%"kind":"clean","expr":"birth_date"%';

SELECT id,
       CASE WHEN draft_json LIKE '%STR_TO_DATE%' THEN 'expr 已修正' ELSE '未修改' END AS result
  FROM dpp_etl_task WHERE id = 999014;
