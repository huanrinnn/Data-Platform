-- 把任务 29 写节点的写入方式从 3（按主键更新）改为 1（全量覆盖）
-- 原因：当前后端（未重新打包）生成的是 rdbmswriter，不支持 writeMode=replace，
--       会导致任务直接报"不支持配置参数项 writeMode"、0 行写入。
UPDATE qdata.dpp_etl_node
   SET parameters = REPLACE(parameters, '"writeModeType":3', '"writeModeType":1')
 WHERE id = 209;

SELECT id,
       SUBSTRING(parameters, LOCATE('writeModeType', parameters), 22) AS after_update,
       ROW_COUNT() AS dummy
  FROM qdata.dpp_etl_node
 WHERE id = 209;
