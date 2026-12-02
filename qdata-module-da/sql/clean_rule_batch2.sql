-- 清洗规则第二批：只新增"现有 23 条里没有的"，重复的不重复录入
-- 现有已覆盖：去空格/合并空格、大小写、空值替换(字符串)、空串转NULL、正则替换、截断、
--             补零、小数位、数值区间、前后缀、值映射、全角转半角、手机号/身份证/邮箱、
--             日期格式、时间戳转日期、按列去重、过期过滤、条件字段

-- ---------- 字段级：类型转换 ----------
INSERT INTO att_clean_rule (name, code, type, level, scope, data_types, sql_template, param_schema, use_case, example, strategy_key, description, valid_flag, del_flag, create_time, update_time) VALUES
('字符串转数值','TO_NUMBER','0','2','field','varchar,text',
 'CASE WHEN TRIM({{column}}) REGEXP ''^-?[0-9]+(\\.[0-9]+)?$'' THEN CAST(TRIM({{column}}) AS DECIMAL(24,6)) ELSE NULL END','[]',
 '数值以文本存储（含脏值）需转成数值','''123.45'' → 123.45；''abc'' → NULL','TO_NUMBER','纯数字字符串转数值，非法转NULL，不报错','1','0',NOW(),NOW()),

('字符串转日期','TO_DATE','0','2','field','varchar,text',
 'CASE WHEN TRIM({{column}}) REGEXP ''^[0-9]{4}-[0-9]{2}-[0-9]{2}$'' OR TRIM({{column}}) REGEXP ''^[0-9]{4}/[0-9]{2}/[0-9]{2}$'' OR TRIM({{column}}) REGEXP ''^[0-9]{8}$'' THEN CONCAT(SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),1,4),''-'',SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),5,2),''-'',SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),7,2)) ELSE NULL END','[]',
 '文本日期转标准日期字符串','''19900101'' → ''1990-01-01''','TO_DATE','支持 8 位数字/横线/斜杠，非法转NULL','1','0',NOW(),NOW()),

('转布尔值','TO_BOOLEAN','0','2','field','varchar,text,bigint',
 'CASE WHEN LOWER(TRIM({{column}})) IN (''是'',''1'',''true'',''y'',''yes'') THEN 1 WHEN LOWER(TRIM({{column}})) IN (''否'',''0'',''false'',''n'',''no'') THEN 0 ELSE NULL END','[]',
 '中英文/数字混用的布尔值统一成 1/0','''是'' → 1；''false'' → 0','TO_BOOLEAN','是/否、1/0、true/false → 1/0，其他转NULL','1','0',NOW(),NOW()),

('首字母大写','CAPITALIZE','0','3','field','varchar,text',
 'CONCAT(UPPER(LEFT(TRIM({{column}}),1)), LOWER(SUBSTR(TRIM({{column}}),2)))','[]',
 '英文姓名/城市名规范大小写','''new york'' → ''New york''','CAPITALIZE','首字母大写、其余小写','1','0',NOW(),NOW()),

-- ---------- 字段级：空值填充（按类型） ----------
('数值空值填充','NULL_TO_NUMBER','0','2','field','bigint,decimal,double',
 'COALESCE({{column}}, {{defaultValue}})','[{"key":"defaultValue","label":"默认数值","type":"number","default":0,"required":true}]',
 '数值列有 NULL 影响聚合','NULL → 0','NULL_TO_NUMBER','数值空值填充为指定数值','1','0',NOW(),NOW()),

('布尔空值填充','NULL_TO_BOOLEAN','0','2','field','varchar,text,bigint',
 'COALESCE({{column}}, {{defaultValue}})','[{"key":"defaultValue","label":"默认值(1/0)","type":"number","default":0,"required":true}]',
 '布尔列有空值','NULL → 0','NULL_TO_BOOLEAN','布尔空值填充为 1 或 0','1','0',NOW(),NOW()),

('日期空值填充','NULL_TO_DATE','0','2','field','varchar,text,date,datetime',
 'COALESCE(NULLIF(TRIM({{column}}), ''''), DATE_FORMAT(NOW(), ''{{format}}''))','[{"key":"format","label":"日期格式","type":"string","default":"%Y-%m-%d","required":true}]',
 '日期为空时填当天','NULL → 2025-10-31','NULL_TO_DATE','日期空值填充为当前日期（可配格式）','1','0',NOW(),NOW()),

('空时间为当前时间','NULL_TO_NOW','0','2','field','varchar,text,datetime',
 'COALESCE(NULLIF(TRIM({{column}}), ''''), DATE_FORMAT(NOW(), ''%Y-%m-%d %H:%i:%s''))','[]',
 '创建/更新时间缺失','NULL → 当前时间','NULL_TO_NOW','空时间填充为系统当前时间','1','0',NOW(),NOW()),

-- ---------- 字段级：替换非法值 ----------
('替换无效数值','INVALID_TO_NUMBER','0','2','field','varchar,text,bigint,decimal,double',
 'CASE WHEN TRIM({{column}}) REGEXP ''^-?[0-9]+(\\.[0-9]+)?$'' THEN CAST(TRIM({{column}}) AS DECIMAL(24,6)) ELSE {{defaultValue}} END','[{"key":"defaultValue","label":"非法时替换为","type":"number","default":0,"required":true}]',
 '数值列混入非数字','''abc'' → 0','INVALID_TO_NUMBER','非数字值替换为指定数值','1','0',NOW(),NOW()),

('替换非法枚举值','INVALID_TO_ENUM','0','2','field','varchar,text',
 'CASE WHEN TRIM({{column}}) IN (''{{allowed}}'') THEN TRIM({{column}}) ELSE ''{{defaultValue}}'' END','[{"key":"allowed","label":"允许值(逗号分隔)","type":"text","required":true},{"key":"defaultValue","label":"非法时替换为","type":"string","default":"未知"}]',
 '状态/等级值域外数据','''UNKNOWN'' → ''未知''','INVALID_TO_ENUM','不在值域内的替换为默认值','1','0',NOW(),NOW()),

('替换无效时间格式','INVALID_TO_DATE','0','2','field','varchar,text,datetime',
 'CASE WHEN REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'','''') REGEXP ''^[0-9]{8}$'' AND CAST(SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),5,2) AS UNSIGNED) BETWEEN 1 AND 12 AND CAST(SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),7,2) AS UNSIGNED) BETWEEN 1 AND DAY(LAST_DAY(CONCAT(SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),1,4),''-'',SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),5,2),''-01''))) THEN CONCAT(SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),1,4),''-'',SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),5,2),''-'',SUBSTR(REPLACE(REPLACE(TRIM({{column}}),''-'',''''),''/'',''''),7,2)) ELSE ''{{defaultValue}}'' END','[{"key":"defaultValue","label":"非法时替换为","type":"string","default":"1970-01-01","required":true}]',
 '时间列有乱码污染','''not-a-date'' → ''1970-01-01''','INVALID_TO_DATE','非法日期替换为默认日期','1','0',NOW(),NOW()),

('替换非法布尔值','INVALID_TO_BOOLEAN','0','2','field','varchar,text,bigint',
 'CASE WHEN LOWER(TRIM({{column}})) IN (''是'',''1'',''true'',''y'',''yes'') THEN 1 WHEN LOWER(TRIM({{column}})) IN (''否'',''0'',''false'',''n'',''no'') THEN 0 ELSE {{defaultValue}} END','[{"key":"defaultValue","label":"非法时替换为(1/0)","type":"number","default":0,"required":true}]',
 '布尔列混入其他值','''maybe'' → 0','INVALID_TO_BOOLEAN','非布尔值替换为默认布尔','1','0',NOW(),NOW()),

-- ---------- 字段级：脱敏与敏感词 ----------
('关键词脱敏','MASK_KEYWORD','0','2','field','varchar,text',
 'CASE WHEN {{column}} IS NULL THEN NULL WHEN CHAR_LENGTH({{column}}) <= {{keepStart}} + {{keepEnd}} THEN REPEAT(''{{maskChar}}'', CHAR_LENGTH({{column}})) ELSE CONCAT(LEFT({{column}}, {{keepStart}}), REPEAT(''{{maskChar}}'', CHAR_LENGTH({{column}}) - {{keepStart}} - {{keepEnd}}), RIGHT({{column}}, {{keepEnd}})) END','[{"key":"keepStart","label":"保留前几位","type":"number","default":3,"required":true},{"key":"keepEnd","label":"保留后几位","type":"number","default":4},{"key":"maskChar","label":"掩码字符","type":"string","default":"*"}]',
 '手机号/身份证在展示层脱敏','13800138000 → 138****8000','MASK_KEYWORD','保留首尾、中间用掩码替换','1','0',NOW(),NOW()),

('敏感词替换','SENSITIVE_REPLACE','0','2','field','varchar,text',
 'REPLACE(REPLACE({{column}}, ''{{word1}}'', ''{{replacement}}''), ''{{word2}}'', ''{{replacement}}'')','[{"key":"word1","label":"敏感词1","type":"string","required":true},{"key":"word2","label":"敏感词2","type":"string"},{"key":"replacement","label":"替换为","type":"string","default":"***"}]',
 '内容表中命中词表的词','''违规内容'' → ''***''','SENSITIVE_REPLACE','命中敏感词替换为指定文本','1','0',NOW(),NOW()),

-- ---------- 字段级：单位与时间边界 ----------
('单位标准化','UNIT_CONVERT','0','2','field','bigint,decimal,double',
 'ROUND(CAST({{column}} AS DECIMAL(24,6)) * {{factor}}, {{scale}})','[{"key":"factor","label":"换算系数","type":"number","default":1000,"required":true},{"key":"scale","label":"保留小数位","type":"number","default":2}]',
 '元→分、米→毫米等单位不统一','1.5(米) ×1000 → 1500','UNIT_CONVERT','按系数换算并保留指定精度','1','0',NOW(),NOW()),

('修正未来时间值','FUTURE_TIME_FIX','0','2','field','varchar,text,datetime',
 'CASE WHEN {{column}} IS NULL THEN NULL WHEN {{column}} > NOW() THEN DATE_FORMAT(NOW(), ''%Y-%m-%d %H:%i:%s'') ELSE {{column}} END','[]',
 '出现晚于当前时间的异常时间','2099-01-01 → 当前时间','FUTURE_TIME_FIX','晚于当前时间的值修正为当前时间','1','0',NOW(),NOW()),

('校正超前时间差值','AHEAD_TIME_CLAMP','0','2','field','varchar,text,datetime',
 'CASE WHEN {{column}} IS NULL THEN NULL WHEN {{column}} > DATE_ADD(NOW(), INTERVAL {{days}} DAY) THEN DATE_FORMAT(DATE_ADD(NOW(), INTERVAL {{days}} DAY), ''%Y-%m-%d %H:%i:%s'') ELSE {{column}} END','[{"key":"days","label":"允许超前天数","type":"number","default":7,"required":true}]',
 '超前时间超过阈值时收敛','超前30天(阈值7) → 当前+7天','AHEAD_TIME_CLAMP','超过阈值的修正到阈值边界','1','0',NOW(),NOW()),

('修正历史时间边界','EARLIEST_TIME_FIX','0','2','field','varchar,text,datetime',
 'CASE WHEN {{column}} IS NULL THEN NULL WHEN {{column}} < ''{{earliest}}'' THEN ''{{earliest}}'' ELSE {{column}} END','[{"key":"earliest","label":"最早可接受时间","type":"string","default":"1970-01-01 00:00:00","required":true}]',
 '出现 1900-01-01 这类占位时间','1900-01-01 → 1970-01-01','EARLIEST_TIME_FIX','早于边界的替换为边界值','1','0',NOW(),NOW()),

-- ---------- 行级 ----------
('组合字段为空删除','DROP_ROW_IF_NULL','1','1','row','',
 'NOT ({{column}} IS NULL OR TRIM({{column}}) = '''')','[{"key":"column","label":"关键字段","type":"field","required":true}]',
 '主键/业务键为空的行是脏数据','customer_id 为空 → 丢弃该行','DROP_ROW_IF_NULL','关键字段为空则过滤整行（WHERE 条件）','1','0',NOW(),NOW()),

('全字段为空删除','DROP_ROW_IF_ALL_NULL','1','2','row','',
 'NOT ({{columns}} 全为空)','[{"key":"columns","label":"参与判断的字段","type":"list","required":true}]',
 '整行都是空值时无意义','所有列为空 → 丢弃','DROP_ROW_IF_ALL_NULL','整行为空则过滤（WHERE 条件）','1','0',NOW(),NOW()),

('按优先级字段保留','KEEP_BY_PRIORITY','1','2','row','',
 'ROW_NUMBER() OVER (PARTITION BY {{partitionColumn}} ORDER BY {{priorityColumn}} ASC) = 1','[{"key":"partitionColumn","label":"分组字段","type":"field","required":true},{"key":"priorityColumn","label":"优先级字段","type":"field","required":true}]',
 '多来源同一条数据取优先级高的','source_level 越小越优先','KEEP_BY_PRIORITY','按分组取优先级最高的一条','1','0',NOW(),NOW()),

('按非空字段优先保留','KEEP_BY_COMPLETENESS','1','3','row','',
 'ROW_NUMBER() OVER (PARTITION BY {{partitionColumn}} ORDER BY ({{nullableColumn}} IS NULL) ASC) = 1','[{"key":"partitionColumn","label":"分组字段","type":"field","required":true},{"key":"nullableColumn","label":"优先非空的字段","type":"field","required":true}]',
 '重复记录中优先保留信息完整的','取 full_name 非空的那条','KEEP_BY_COMPLETENESS','按分组优先保留关键字段非空的记录','1','0',NOW(),NOW());
