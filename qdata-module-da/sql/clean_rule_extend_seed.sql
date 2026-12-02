-- 方案A 第一步：清洗规则表结构化扩展 + 规范化种子数据
-- 目的：让"清洗规则"成为可无限扩展的数据（参数定义 + SQL 模板），
--      数据加工页的"清洗配方"直接读这张表，新增规则无需改前端。

ALTER TABLE att_clean_rule
  ADD COLUMN scope       varchar(16)  NULL COMMENT '作用域：field=字段级 row=行级',
  ADD COLUMN param_schema text        NULL COMMENT '参数定义 JSON（驱动前端表单）',
  ADD COLUMN sql_template text        NULL COMMENT 'SQL 模板，用 {{column}}/{{参数}} 占位',
  ADD COLUMN data_types   varchar(255) NULL COMMENT '适用字段类型，逗号分隔，空=全部';

-- 已存在的 1 条（日期格式转换）补上结构化定义
UPDATE att_clean_rule
   SET scope = 'field',
       data_types = 'varchar,text,datetime',
       sql_template = 'DATE_FORMAT(STR_TO_DATE({{column}}, ''{{inFormat}}''), ''{{outFormat}}'')',
       param_schema = '[{"key":"inFormat","label":"原格式","type":"string","default":"%Y%m%d","required":true},{"key":"outFormat","label":"目标格式","type":"string","default":"%Y-%m-%d","required":true}]'
 WHERE code = 'T01';

-- 规范化清洗规则（字段级）
INSERT INTO att_clean_rule (name, code, type, level, scope, data_types, sql_template, param_schema, use_case, example, strategy_key, description, valid_flag, del_flag, create_time, update_time)
VALUES
('去首尾空格','TRIM_SPACE','0','1','field','varchar,text','TRIM({{column}})','[]','文本字段两端常有录入空格',' '' 张三 '' → ''张三'' ','TRIM_SPACE','去除首尾空格（含制表符、换行）','1','0',NOW(),NOW()),
('合并连续空格','COLLAPSE_SPACE','0','2','field','varchar,text','TRIM(REGEXP_REPLACE({{column}}, ''[[:space:]]+'', '' ''))','[]','多空格导致匹配/去重失败','''张  三'' → ''张 三''','COLLAPSE_SPACE','把连续空白合并成一个空格','1','0',NOW(),NOW()),
('转小写','LOWER_CASE','0','1','field','varchar,text','LOWER({{column}})','[]','编码类字段大小写不统一','''ABC'' → ''abc''','LOWER_CASE','统一转小写','1','0',NOW(),NOW()),
('转大写','UPPER_CASE','0','1','field','varchar,text','UPPER({{column}})','[]','省份代码等约定大写','''sh'' → ''SH''','UPPER_CASE','统一转大写','1','0',NOW(),NOW()),
('空值替换','EMPTY_REPLACE','0','1','field','varchar,text,bigint,decimal,datetime','COALESCE(NULLIF(TRIM({{column}}), ''''), ''{{defaultValue}}'')','[{"key":"defaultValue","label":"替换值","type":"string","default":"-","required":true}]','NULL/空串统一成占位值','NULL → ''-''','EMPTY_REPLACE','把空值替换成指定默认值','1','0',NOW(),NOW()),
('空值过滤为NULL','EMPTY_TO_NULL','0','2','field','varchar,text','NULLIF(TRIM({{column}}), '''')','[]','空串应视为 NULL 参与后续判断',''''' → NULL','EMPTY_TO_NULL','把空串转成真正的 NULL','1','0',NOW(),NOW()),
('正则替换','REGEX_REPLACE','0','2','field','varchar,text','REGEXP_REPLACE({{column}}, ''{{pattern}}'', ''{{replacement}}'')','[{"key":"pattern","label":"匹配正则","type":"regex","required":true},{"key":"replacement","label":"替换为","type":"string","default":""}]','去掉非数字、去掉不可见字符等','''138-0013-8000'' → ''13800138000''','REGEX_REPLACE','按正则替换内容','1','0',NOW(),NOW()),
('截断到N位','LENGTH_LIMIT','0','2','field','varchar,text','LEFT({{column}}, {{maxLen}})','[{"key":"maxLen","label":"最大长度","type":"number","default":255,"required":true}]','超长字段写入会报错','长度120 → 截断100','LENGTH_LIMIT','超长内容截断','1','0',NOW(),NOW()),
('补足到N位','LENGTH_PAD','0','2','field','varchar,text','LPAD({{column}}, {{len}}, ''{{padChar}}'')','[{"key":"len","label":"目标长度","type":"number","default":10,"required":true},{"key":"padChar","label":"补位字符","type":"string","default":"0"}]','编号需要定长','''123'' → ''0000000123''','LENGTH_PAD','左侧补位到定长','1','0',NOW(),NOW()),
('保留N位小数','DECIMAL_SCALE','0','2','field','decimal,double','ROUND(CAST({{column}} AS DECIMAL(20,6)), {{scale}})','[{"key":"scale","label":"小数位","type":"number","default":2,"required":true}]','金额/比率小数位不统一','1.23456 → 1.23','DECIMAL_SCALE','四舍五入到指定小数位','1','0',NOW(),NOW()),
('数值区间','NUM_RANGE','0','2','field','bigint,decimal,double','LEAST(GREATEST(CAST({{column}} AS DECIMAL(20,6)), {{min}}), {{max}})','[{"key":"min","label":"最小值","type":"number","default":0},{"key":"max","label":"最大值","type":"number","default":999999}]','异常值（负数金额、超大值）','-5 → 0','NUM_RANGE','把数值夹到合法区间','1','0',NOW(),NOW()),
('加前后缀','AFFIX','0','3','field','varchar,text','CONCAT(''{{prefix}}'', {{column}}, ''{{suffix}}'')','[{"key":"prefix","label":"前缀","type":"string"},{"key":"suffix","label":"后缀","type":"string"}]','统一加业务前缀','''A1'' → ''ORD-A1''','AFFIX','拼接固定前后缀','1','0',NOW(),NOW()),
('值映射','VALUE_MAP','0','2','field','varchar,text,bigint','CASE {{column}} {{cases}} ELSE {{column}} END','[{"key":"cases","label":"映射（旧=新，换行分隔）","type":"text","required":true}]','编码翻译成名称','''1'' → ''男''','VALUE_MAP','按映射表替换取值','1','0',NOW(),NOW()),
('全角转半角','FULLWIDTH_TO_HALFWIDTH','0','3','field','varchar,text','CONVERT({{column}} USING ascii)','[]','中文标点/全角数字混入','''１２３'' → ''123''','FULLWIDTH_TO_HALFWIDTH','全角字符转半角','1','0',NOW(),NOW()),
('手机号标准化','PHONE_NORMALIZE','0','1','field','varchar,text','LEFT(REGEXP_REPLACE(TRIM({{column}}), ''[^0-9]'', ''''), 11)','[]','手机号带空格/横线/国码','''+86 138-0013-8000'' → ''13800138000''','PHONE_NORMALIZE','去除非数字并截取11位','1','0',NOW(),NOW()),
('身份证标准化','IDCARD_NORMALIZE','0','1','field','varchar,text','UPPER(REGEXP_REPLACE(TRIM({{column}}), ''[^0-9Xx]'', ''''))','[]','身份证含空格、小写x','''110101 19900101 123x'' → ''11010119900101123X''','IDCARD_NORMALIZE','去除非数字X并转大写','1','0',NOW(),NOW()),
('邮箱标准化','EMAIL_NORMALIZE','0','2','field','varchar,text','LOWER(TRIM({{column}}))','[]','邮箱大小写/空格不一致',''' A@B.COM '' → ''a@b.com''','EMAIL_NORMALIZE','去空格并转小写','1','0',NOW(),NOW()),
('日期格式化','DATE_FORMAT_NORMALIZE','0','2','field','varchar,text,datetime','DATE_FORMAT(STR_TO_DATE({{column}}, ''{{inFormat}}''), ''{{outFormat}}'')','[{"key":"inFormat","label":"原格式","type":"string","default":"%Y%m%d","required":true},{"key":"outFormat","label":"目标格式","type":"string","default":"%Y-%m-%d","required":true}]','日期格式五花八门','20250101 → 2025-01-01','DATE_FORMAT_NORMALIZE','按格式解析后重新格式化','1','0',NOW(),NOW()),
('时间戳转日期','TIMESTAMP_TO_DATE','0','3','field','bigint,varchar','FROM_UNIXTIME(CAST({{column}} AS UNSIGNED))','[]','上游给的是秒级时间戳','1735689600 → 2025-01-01 08:00:00','TIMESTAMP_TO_DATE','秒级时间戳转日期时间','1','0',NOW(),NOW());

-- 行级规则
INSERT INTO att_clean_rule (name, code, type, level, scope, data_types, sql_template, param_schema, use_case, example, strategy_key, description, valid_flag, del_flag, create_time, update_time)
VALUES
('按列去重','DEDUP_BY_COLUMNS','1','1','row','','ROW_NUMBER() OVER (PARTITION BY {{columns}} ORDER BY {{orderBy}} {{orderDir}}) = 1','[{"key":"columns","label":"去重列","type":"list","required":true},{"key":"orderBy","label":"排序字段","type":"field"},{"key":"orderDir","label":"排序方向","type":"enum","options":["ASC","DESC"],"default":"DESC"}]','同一业务主键出现多条','客户ID重复 → 保留最新','DEDUP_BY_COLUMNS','按指定列去重，可指定保留规则','1','0',NOW(),NOW()),
('过期数据清理','EXPIRE_FILTER','1','2','row','','{{column}} >= DATE_SUB(NOW(), INTERVAL {{days}} DAY)','[{"key":"column","label":"时间列","type":"field","required":true},{"key":"days","label":"保留最近N天","type":"number","default":30,"required":true}]','历史数据过多','只保留近30天','EXPIRE_FILTER','按时间列过滤过期数据','1','0',NOW(),NOW()),
('条件字段','CONDITIONAL_FIELD','1','3','row','','CASE WHEN {{condition}} THEN {{thenValue}} ELSE {{elseValue}} END','[{"key":"condition","label":"条件表达式","type":"text","required":true},{"key":"thenValue","label":"满足时取值","type":"text"},{"key":"elseValue","label":"否则取值","type":"text"}]','按条件派生新值','金额>1000 标记大额','CONDITIONAL_FIELD','按条件生成字段值','1','0',NOW(),NOW());
