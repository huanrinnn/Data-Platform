-- 删除「幽灵任务8」（id=52）：无节点、无扩展记录的同步任务空壳
-- 1) 记录被删内容（便于回溯）
SELECT id, name, code, type, status, project_code, del_flag, create_time
  FROM qdata.dpp_etl_task WHERE id = 52;

-- 2) 清理它遗留的调度记录 / 实例 / 节点日志
DELETE FROM qdata.dpp_etl_scheduler WHERE task_id = 52;
DELETE FROM qdata.dpp_etl_node_instance_log
 WHERE node_instance_id IN (SELECT id FROM qdata.dpp_etl_node_instance WHERE task_instance_id IN (SELECT id FROM qdata.dpp_etl_task_instance WHERE task_id = 52));
DELETE FROM qdata.dpp_etl_node_instance WHERE task_instance_id IN (SELECT id FROM qdata.dpp_etl_task_instance WHERE task_id = 52);
DELETE FROM qdata.dpp_etl_task_instance_log WHERE task_instance_id IN (SELECT id FROM qdata.dpp_etl_task_instance WHERE task_id = 52);
DELETE FROM qdata.dpp_etl_task_instance WHERE task_id = 52;
DELETE FROM qdata.dpp_etl_task_node_rel WHERE task_id = 52;
DELETE FROM qdata.dpp_etl_task_log WHERE code = '145287383569747007';

-- 3) 删除任务本体（物理删除，避免再出现在同步列表里）
DELETE FROM qdata.dpp_etl_task WHERE id = 52;

-- 4) 校验
SELECT COUNT(*) AS still_exists FROM qdata.dpp_etl_task WHERE id = 52;
SELECT COUNT(*) AS dangling_sched FROM qdata.dpp_etl_scheduler WHERE task_id = 52;
