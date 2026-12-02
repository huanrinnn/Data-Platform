package tech.qiantong.qdata.neo4j.service;

import lombok.extern.slf4j.Slf4j;
import org.neo4j.driver.AuthTokens;
import org.neo4j.driver.Driver;
import org.neo4j.driver.GraphDatabase;
import org.neo4j.driver.Session;
import org.neo4j.driver.SessionConfig;
import org.neo4j.driver.Values;
import org.springframework.stereotype.Service;
import tech.qiantong.qdata.neo4j.config.Neo4jProperties;

import javax.annotation.Resource;
import java.util.ArrayList;
import java.util.List;

/**
 * 数据血缘登记（写入侧）。
 *
 * <p>任务执行成功后，把「读表 → 任务 → 写表」写进 Neo4j。
 *
 * <p>这里直接用 Bolt Cypher 写，而不是走 Spring Data Neo4j 的 repository.save()：
 * TableNode/TaskNode 是双向嵌套的实体（Table.tableToTaskRels.task.tableToTaskRels...），
 * 序列化时会无限递归（StackOverflowError），所以改成 MERGE 语句显式建点建关系。
 *
 * <p>节点标签/关系类型与读取侧 {@link LineageDataService#lineage(String, String)} 保持一致：
 * (:Table)-[:TABLE_TO_TASK]->(:Task)-[:TASK_TO_TABLE]->(:Table)
 *
 * <p>所有异常都在这里吞掉并记日志——血缘登记失败绝不能影响任务执行结果。
 */
@Slf4j
@Service
public class LineageRecorder {

    @Resource
    private Neo4jProperties neo4jProperties;

    /** 一张参与血缘的表 */
    public static class TableRef {
        private final String tableName;
        private final String datasourceHostPort;
        private final String datasourceName;
        private final String datasourceType;
        private final String dbName;

        private TableRef(String tableName, String datasourceHostPort, String datasourceName,
                         String datasourceType, String dbName) {
            this.tableName = trim(tableName);
            this.datasourceHostPort = trim(datasourceHostPort);
            this.datasourceName = trim(datasourceName);
            this.datasourceType = trim(datasourceType);
            this.dbName = trim(dbName);
        }

        public static TableRef of(String tableName, String hostPort, String datasourceName,
                                  String datasourceType, String dbName) {
            return new TableRef(tableName, hostPort, datasourceName, datasourceType, dbName);
        }

        private static String trim(String value) {
            return value == null ? null : value.trim();
        }

        public boolean isUsable() {
            return tableName != null && !tableName.isEmpty()
                    && datasourceHostPort != null && !datasourceHostPort.isEmpty();
        }
    }

    private static final String MERGE_TABLE =
            "MERGE (t:Table {tableName: $tableName, datasourceHostPort: $hostPort, dbName: $dbName}) "
                    + "SET t.name = $tableName, t.datasourceName = $datasourceName, "
                    + "t.datasourceType = $datasourceType, t.dbName = $dbName";

    private static final String MERGE_TASK =
            "MERGE (k:Task {taskId: $taskId}) "
                    + "SET k.name = $taskName, k.taskCode = $taskCode, k.type = $taskType, "
                    + "k.taskType = $taskType, k.taskStatus = $taskStatus, k.taskTime = toString(datetime())";

    private static final String LINK_READER =
            "MATCH (t:Table {tableName: $tableName, datasourceHostPort: $hostPort, dbName: $dbName}) "
                    + "MATCH (k:Task {taskId: $taskId}) "
                    + "MERGE (t)-[r:TABLE_TO_TASK]->(k) "
                    + "SET r.taskId = $taskId, r.taskCode = $taskCode, "
                    + "r.tableName = $tableName, r.datasourceHostPort = $hostPort, r.dbName = $dbName";

    private static final String LINK_WRITER =
            "MATCH (k:Task {taskId: $taskId}) "
                    + "MATCH (w:Table {tableName: $tableName, datasourceHostPort: $hostPort, dbName: $dbName}) "
                    + "MERGE (k)-[r:TASK_TO_TABLE]->(w) "
                    + "SET r.taskId = $taskId, r.taskCode = $taskCode, "
                    + "r.tableName = $tableName, r.datasourceHostPort = $hostPort, r.dbName = $dbName";

    /** 重新登记前先清掉该任务的旧关系，避免链路残留 */
    private static final String DELETE_TASK_RELS =
            "MATCH (k:Task {taskId: $taskId})-[r]-() DELETE r";

    /**
     * 登记一次任务的读写血缘。
     *
     * @param taskId     任务 id
     * @param taskName   任务名称
     * @param taskCode   任务编码（可为空）
     * @param taskType   任务类型（1 同步 / 3 加工）
     * @param readers    读取的表
     * @param writers    写入的表
     * @param taskStatus 本次实例状态
     */
    public void record(Long taskId, String taskName, String taskCode, String taskType,
                       List<TableRef> readers, List<TableRef> writers, String taskStatus) {
        if (taskId == null) {
            return;
        }
        List<TableRef> in = filter(readers);
        List<TableRef> out = filter(writers);
        if (in.isEmpty() && out.isEmpty()) {
            return;
        }
        Driver driver = null;
        try {
            driver = GraphDatabase.driver(neo4jProperties.getUri(),
                    AuthTokens.basic(neo4jProperties.getUsername(), neo4jProperties.getPassword()));
            try (Session session = driver.session(SessionConfig.forDatabase("neo4j"))) {
                session.writeTransaction(tx -> {
                    tx.run(DELETE_TASK_RELS, Values.parameters("taskId", taskId));
                    tx.run(MERGE_TASK, Values.parameters(
                            "taskId", taskId,
                            "taskName", taskName == null ? String.valueOf(taskId) : taskName,
                            "taskCode", taskCode == null ? String.valueOf(taskId) : taskCode,
                            "taskType", taskType == null ? "1" : taskType,
                            "taskStatus", taskStatus == null ? "" : taskStatus));
                    for (TableRef reader : in) {
                        tx.run(MERGE_TABLE, tableParams(reader));
                        tx.run(LINK_READER, linkParams(taskId, taskCode, reader));
                    }
                    for (TableRef writer : out) {
                        tx.run(MERGE_TABLE, tableParams(writer));
                        tx.run(LINK_WRITER, linkParams(taskId, taskCode, writer));
                    }
                    return null;
                });
            }
            log.info("Lineage recorded: taskId={}, readers={}, writers={}", taskId, in.size(), out.size());
        } catch (Exception e) {
            // 血缘登记失败不影响任务结果
            log.warn("Lineage record failed: taskId={}, reason={}", taskId, e.getMessage());
        } finally {
            if (driver != null) {
                try {
                    driver.close();
                } catch (Exception ignored) {
                    // 关闭失败无需处理
                }
            }
        }
    }

    private org.neo4j.driver.Value tableParams(TableRef ref) {
        return Values.parameters(
                "tableName", ref.tableName,
                "hostPort", ref.datasourceHostPort,
                "datasourceName", ref.datasourceName == null ? "" : ref.datasourceName,
                "datasourceType", ref.datasourceType == null ? "" : ref.datasourceType,
                "dbName", ref.dbName == null ? "" : ref.dbName);
    }

    private org.neo4j.driver.Value linkParams(Long taskId, String taskCode, TableRef ref) {
        return Values.parameters(
                "taskId", taskId,
                "taskCode", taskCode == null ? String.valueOf(taskId) : taskCode,
                "tableName", ref.tableName,
                "hostPort", ref.datasourceHostPort,
                "dbName", ref.dbName == null ? "" : ref.dbName);
    }

    private List<TableRef> filter(List<TableRef> refs) {
        List<TableRef> result = new ArrayList<>();
        if (refs == null) {
            return result;
        }
        for (TableRef ref : refs) {
            if (ref != null && ref.isUsable()) {
                result.add(ref);
            }
        }
        return result;
    }
}
