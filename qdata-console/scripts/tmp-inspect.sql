-- 查看任务 29 写节点参数里 writeModeType 前后的原始字符（含转义情况）
SELECT id,
       SUBSTRING(parameters, GREATEST(1, LOCATE('writeModeType', parameters) - 40), 110) AS raw_slice
  FROM qdata.dpp_etl_node
 WHERE id = 209;
