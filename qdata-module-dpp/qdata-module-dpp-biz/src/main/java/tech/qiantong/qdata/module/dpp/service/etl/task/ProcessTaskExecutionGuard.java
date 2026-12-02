/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 * You may use qData for commercial purposes, but you may not remove, hide,
 * modify, or replace the qData logo, copyright notices, license notices,
 * or attribution information without a separate commercial license.
 *
 * White-label use, OEM distribution, rebranding, or presenting qData as
 * another product requires separate commercial authorization from
 * Jiangsu Qiantong Technology Co., Ltd.
 *
 * Business License: https://community.qdata.tech/business/policy.html
 * See the LICENSE file in the project root for full license information.
 */

package tech.qiantong.qdata.module.dpp.service.etl.task;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tech.qiantong.qdata.common.exception.ServiceException;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.module.att.api.rule.service.IAttCleanRuleApiService;
import tech.qiantong.qdata.module.dpp.dal.dataobject.etl.DppEtlTaskDO;
import tech.qiantong.qdata.module.dpp.utils.log.LogUtils;

import javax.annotation.Resource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 数据加工任务的「执行期保障」：执行前重编译清洗配方 + 写入前预校验。
 *
 * <p>加工任务的 SQL 由前端可视化配置生成，并存进节点参数（{@code sql}）与任务 {@code draft_json}
 * 的 {@code processConfig} 里。由此带来两个问题，本类负责在执行时兜住：
 *
 * <ol>
 *   <li><b>表达式快照</b>：字段存的是保存时编译好的 SQL 表达式，规则库里的
 *       {@code sql_template} 后来被改了，老任务不会自动跟随。这里按 {@code cleanSteps}
 *       现场重新编译并替换回 SQL，用户不用重新保存任务。</li>
 *   <li><b>先 DELETE 再 INSERT</b>：写入「已有表」时脚本前半段是 {@code DELETE}。
 *       列类型不匹配（源文本 → 目标 datetime）、目标列不存在、必填列没人填这类问题，
 *       不提前拦住就会跑到 INSERT 才失败。这里在连库后、执行任何语句之前校验一遍，
 *       不通过直接抛业务异常 —— 目标表一个字节都不会动。</li>
 * </ol>
 *
 * @author qdata
 */
@Slf4j
@Service
public class ProcessTaskExecutionGuard {

    /** draft_json 里存可视化加工配置的键名 */
    private static final String PROCESS_CONFIG_KEY = "processConfig";

    @Resource
    private IAttCleanRuleApiService attCleanRuleApiService;

    /**
     * 从任务的 {@code draft_json} 里取出可视化加工配置。
     *
     * @param task 加工任务
     * @return 加工配置；非可视化加工任务（数据开发任务等）返回 {@code null}
     */
    public JSONObject readProcessConfig(DppEtlTaskDO task) {
        if (task == null || StringUtils.isEmpty(task.getDraftJson())) {
            return null;
        }
        try {
            JSONObject draft = JSONObject.parseObject(task.getDraftJson());
            if (draft == null) {
                return null;
            }
            Object config = draft.get(PROCESS_CONFIG_KEY);
            if (config instanceof JSONObject) {
                return (JSONObject) config;
            }
            if (config instanceof Map) {
                @SuppressWarnings("unchecked")
                Map<String, Object> map = (Map<String, Object>) config;
                return new JSONObject(map);
            }
        } catch (Exception e) {
            // draft_json 是历史数据，脏了也不能让任务执行不了，退化成"不做执行期保障"
            log.warn("解析加工配置失败，跳过执行期保障：taskId={}, error={}", task.getId(), e.getMessage());
        }
        return null;
    }

    /**
     * 是否处于「手写 SQL」模式。
     *
     * <p>高级模式下 processConfig 里的源表/目标表/字段只是历史快照，SQL 由用户手写 ——
     * 此时再做重编译或预校验，就是在用旧配置干预（甚至拦截）手写 SQL。
     */
    public boolean isAdvanced(JSONObject config) {
        return config != null && Boolean.TRUE.equals(config.getBoolean("advanced"));
    }

    /**
     * 源表与目标表不能是同一张表。
     *
     * <p>生成的脚本是 {@code DELETE FROM t; INSERT INTO t SELECT ... FROM t}
     * （新建表模式是 {@code DROP TABLE IF EXISTS t; CREATE TABLE t AS SELECT ... FROM t}），
     * 源目标同名时前者会写入空表、后者先把源删掉且 DDL 无法回滚 —— 两种都是数据丢失。
     *
     * @param config 可视化加工配置
     */
    public void checkSourceTargetDistinct(JSONObject config) {
        if (isAdvanced(config)) {
            // 高级模式以手写 SQL 为准，配置里的表名可能是过期快照
            return;
        }
        String sourceTable = config == null ? null : config.getString("sourceTable");
        String targetTable = config == null ? null : config.getString("targetTable");
        if (StringUtils.isEmpty(sourceTable) || StringUtils.isEmpty(targetTable)) {
            return;
        }
        if (sourceTable.trim().equalsIgnoreCase(targetTable.trim())) {
            throw new ServiceException("加工任务不能把源表和目标表设成同一张表（" + sourceTable.trim()
                    + "）：脚本会先删除目标表数据（新建表模式会直接删表），导致数据丢失。请改用新的目标表。", 400);
        }
    }

    /**
     * 按规则库的最新模板重新编译清洗字段表达式，并替换进节点 SQL。
     *
     * <p>替换只在「本字段自己的投影」范围内进行（{@code 表达式 AS `别名`}），
     * 不再对整段 SQL 做全局文本替换 —— 否则 A 字段的表达式是 B 字段表达式的子串时
     * （如 {@code TRIM(phone)} 与 {@code LOWER(TRIM(phone))}），改 A 会顺手改坏 B。
     *
     * @param config  可视化加工配置
     * @param sql     节点 SQL
     * @param taskLog 任务日志
     * @return 重编译后的 SQL；没有变化时原样返回
     */
    public String recompileCleanExpressions(JSONObject config, String sql, StringBuilder taskLog) {
        if (isAdvanced(config)) {
            LogUtils.appendLocalLogLine(taskLog, "任务为「手写 SQL」模式，跳过清洗规则现场重编译（以手写 SQL 为准）");
            return sql;
        }
        JSONArray fields = config == null ? null : config.getJSONArray("fields");
        if (fields == null || fields.isEmpty() || StringUtils.isEmpty(sql)) {
            return sql;
        }
        String result = sql;
        int changed = 0;
        for (int i = 0; i < fields.size(); i++) {
            JSONObject field = fields.getJSONObject(i);
            if (field == null || !Boolean.TRUE.equals(field.getBoolean("enabled"))) {
                continue;
            }
            // 只有"清洗配方"字段才依赖规则库；其它加工方式（拼接/映射/常量）本来就不吃模板
            if (!"clean".equalsIgnoreCase(field.getString("kind"))) {
                continue;
            }
            List<Map<String, Object>> steps = readCleanSteps(field);
            if (steps.isEmpty()) {
                continue;
            }
            String column = field.getString("sourceName");
            if (StringUtils.isEmpty(column)) {
                continue;
            }
            String fresh;
            try {
                fresh = attCleanRuleApiService.compileExpression(column, steps);
            } catch (Exception e) {
                LogUtils.appendLocalLogLine(taskLog, "清洗配方编译失败，沿用已保存的表达式（字段："
                        + field.getString("targetName") + "）：" + e.getMessage());
                continue;
            }
            String old = field.getString("expr");
            if (StringUtils.isEmpty(fresh) || StringUtils.equals(fresh, old)) {
                continue;
            }
            String targetName = field.getString("targetName");
            String replaced = replaceFieldExpression(result, old, fresh, targetName);
            if (replaced != null) {
                result = replaced;
                changed++;
                LogUtils.appendLocalLogLine(taskLog, "清洗规则模板已更新，现场重编译字段「"
                        + targetName + "」：" + old + " → " + fresh);
            } else {
                LogUtils.appendLocalLogLine(taskLog, "字段「" + targetName
                        + "」的规则模板有变化，但没能在 SQL 里唯一定位到它的表达式（可能改用了高级模式手写 SQL），本次保持原样");
            }
        }
        if (changed > 0) {
            LogUtils.appendLocalLogLine(taskLog, "本次执行共按最新规则模板重编译 " + changed
                    + " 个清洗字段，无需重新保存任务");
        }
        return result;
    }

    /**
     * 只替换某个字段自己的投影表达式。
     *
     * <p>优先按「表达式 + AS + 别名」定位（生成器为每个输出列都写了别名，定位精确）；
     * 老任务没有别名时，只有在旧表达式整段 SQL 里**只出现一次**才替换，
     * 出现多次就放弃（宁可这次不生效，也不能改坏别的字段）。
     *
     * @param sql        原 SQL
     * @param oldExpr    保存时的表达式
     * @param newExpr    重新编译后的表达式
     * @param targetName 目标列名（别名）
     * @return 替换后的 SQL；无法唯一定位时返回 null
     */
    private String replaceFieldExpression(String sql, String oldExpr, String newExpr, String targetName) {
        if (StringUtils.isEmpty(oldExpr)) {
            return null;
        }
        if (StringUtils.isNotEmpty(targetName)) {
            String alias = "`" + targetName.trim() + "`";
            String oldProjection = oldExpr + " AS " + alias;
            if (sql.contains(oldProjection)) {
                String newProjection = newExpr + " AS " + alias;
                return sql.replace(oldProjection, newProjection);
            }
        }
        int occurrences = countOccurrences(sql, oldExpr);
        if (occurrences == 1) {
            int at = sql.indexOf(oldExpr);
            return sql.substring(0, at) + newExpr + sql.substring(at + oldExpr.length());
        }
        return null;
    }

    /** 统计子串出现次数 */
    private int countOccurrences(String text, String needle) {
        if (StringUtils.isEmpty(text) || StringUtils.isEmpty(needle)) {
            return 0;
        }
        int count = 0;
        int index = text.indexOf(needle);
        while (index >= 0) {
            count++;
            index = text.indexOf(needle, index + needle.length());
        }
        return count;
    }

    /**
     * 写入已有表之前的预校验：目标列是否存在、类型是否会把整条写入打死、必填列是否都有人填。
     *
     * <p>校验不通过直接抛 {@link ServiceException}，由调用方回写任务实例备注；
     * 此时节点 SQL 尚未执行，目标表不会被 DELETE。
     *
     * @param config     可视化加工配置
     * @param connection 目标库连接
     * @param taskLog    任务日志
     */
    public void precheck(JSONObject config, Connection connection, StringBuilder taskLog) {
        if (isAdvanced(config)) {
            // 手写 SQL 模式：配置里的表/字段是历史快照，拿它校验会误拦正确的手写 SQL
            LogUtils.appendLocalLogLine(taskLog, "任务为「手写 SQL」模式，跳过写入前校验（不依据可视化配置干预）");
            return;
        }
        if (config == null || connection == null) {
            return;
        }
        LogUtils.appendLocalLogLine(taskLog, "执行前校验：比对源表/目标表的列类型与必填列");
        String targetTable = config.getString("targetTable");
        if (StringUtils.isEmpty(targetTable)) {
            return;
        }
        // 新建表模式是 DROP + CREATE TABLE AS SELECT，表结构由 SQL 自己决定，没有"写入已有表"的列对齐问题
        if (!"existing".equalsIgnoreCase(config.getString("targetMode"))) {
            LogUtils.appendLocalLogLine(taskLog, "目标表为「新建表」模式，跳过写入前校验（建表语句由 DDL 完成）");
            return;
        }

        Map<String, ColumnInfo> targetColumns = readColumns(connection, targetTable);
        if (targetColumns.isEmpty()) {
            // 读不到元数据（视图/权限/大小写差异）时不做拦截，交给真正执行时报错
            LogUtils.appendLocalLogLine(taskLog, "读不到目标表「" + targetTable + "」的列信息，跳过写入前校验");
            return;
        }
        Map<String, ColumnInfo> sourceColumns = readColumns(connection, config.getString("sourceTable"));

        List<String> missingColumns = new ArrayList<>();
        List<String> temporalRisks = new ArrayList<>();
        List<String> numericRisks = new ArrayList<>();
        Set<String> outputColumns = new LinkedHashSet<>();

        JSONArray fields = config.getJSONArray("fields");
        if (fields != null) {
            for (int i = 0; i < fields.size(); i++) {
                JSONObject field = fields.getJSONObject(i);
                if (field == null || !Boolean.TRUE.equals(field.getBoolean("enabled"))) {
                    continue;
                }
                String targetName = field.getString("targetName");
                if (StringUtils.isEmpty(targetName)) {
                    continue;
                }
                outputColumns.add(targetName.toLowerCase(Locale.ROOT));
                ColumnInfo target = targetColumns.get(targetName.toLowerCase(Locale.ROOT));
                if (target == null) {
                    missingColumns.add(targetName);
                    continue;
                }
                // 只有"原样输出/改列名"的字段类型才和源列一致；清洗/映射/拼接/常量可能已经把值修好了
                if (!isPlainOutput(field.getString("kind"))) {
                    continue;
                }
                String sourceName = field.getString("sourceName");
                if (StringUtils.isEmpty(sourceName)) {
                    continue;
                }
                ColumnInfo source = sourceColumns.get(sourceName.toLowerCase(Locale.ROOT));
                if (source == null) {
                    continue;
                }
                String sourceFamily = typeFamily(source);
                String targetFamily = typeFamily(target);
                if (sourceFamily.equals(targetFamily)) {
                    continue;
                }
                String detail = targetName + "（源 " + source.getTypeName() + " → 目标 " + target.getTypeName() + "）";
                if ("TEMPORAL".equals(targetFamily)) {
                    // 源文本写进 date/datetime：脏值必炸 "Incorrect datetime value"
                    temporalRisks.add(detail);
                } else if ("NUMERIC".equals(targetFamily)) {
                    // 文本数字能被 MySQL 隐式转换，只有脏值才炸，历史任务里这种情况多半能跑通，只提示不拦截
                    numericRisks.add(detail);
                }
            }
        }

        List<String> uncoveredRequired = new ArrayList<>();
        for (ColumnInfo column : targetColumns.values()) {
            if (column.isNullable() || column.isAutoIncrement() || column.isGenerated() || column.hasDefault()) {
                continue;
            }
            if (!outputColumns.contains(column.getName().toLowerCase(Locale.ROOT))) {
                uncoveredRequired.add(column.getName());
            }
        }

        if (!numericRisks.isEmpty()) {
            LogUtils.appendLocalLogLine(taskLog, "【提示】以下列源为文本、目标为数值，脏值会导致整条写入失败："
                    + String.join("、", numericRisks));
        }
        if (missingColumns.isEmpty() && temporalRisks.isEmpty() && uncoveredRequired.isEmpty()) {
            LogUtils.appendLocalLogLine(taskLog, "写入前校验通过：目标表列与输出字段一致");
            return;
        }

        StringBuilder message = new StringBuilder("执行前校验未通过，已阻止本次执行（目标表未做任何改动）：");
        int index = 1;
        if (!missingColumns.isEmpty()) {
            message.append("\n").append(index++).append(". 目标表「").append(targetTable).append("」缺少输出列：")
                    .append(String.join("、", missingColumns))
                    .append("。可在「数据加工 → 目标表」点「自动补齐缺失列」，或取消勾选这些字段。");
        }
        if (!temporalRisks.isEmpty()) {
            message.append("\n").append(index++).append(". 类型不匹配会整条写入失败：")
                    .append(String.join("、", temporalRisks))
                    .append("。可点「按源表对齐列类型」把目标列改成源类型，或给该字段配置清洗配方把非法值转成合法值。");
        }
        if (!uncoveredRequired.isEmpty()) {
            message.append("\n").append(index++).append(". 目标表必填列（NOT NULL 且无默认值）没有输出：")
                    .append(String.join("、", uncoveredRequired))
                    .append("。请把它们保留为输出列（常量列也能填），或把目标列改为可空。");
        }
        message.append("\n建议：按上面提示改完再执行；本次未执行 DELETE/INSERT，目标表数据保持原样。");

        String text = message.toString();
        LogUtils.appendLocalLogLine(taskLog, text);
        throw new ServiceException("dpp.error.process.precheck.failed", text);
    }

    /**
     * 读取表的列元数据（按列名小写索引）。
     *
     * <p>不同数据库对 catalog/schema 的用法不一致，这里依次尝试几种组合，取到即止。
     */
    private Map<String, ColumnInfo> readColumns(Connection connection, String table) {
        Map<String, ColumnInfo> columns = new LinkedHashMap<>();
        if (StringUtils.isEmpty(table)) {
            return columns;
        }
        String catalog = null;
        String schema = null;
        DatabaseMetaData metaData;
        try {
            metaData = connection.getMetaData();
            catalog = connection.getCatalog();
        } catch (Exception e) {
            log.warn("读取数据库元数据失败：table={}, error={}", table, e.getMessage());
            return columns;
        }
        try {
            schema = connection.getSchema();
        } catch (Throwable ignored) {
            // JDBC 4.0 之前的驱动没有 getSchema，按无 schema 处理
        }
        String[][] combos = {
                {catalog, schema},
                {catalog, null},
                {null, schema},
                {null, null},
        };
        for (String[] combo : combos) {
            Map<String, ColumnInfo> found = new LinkedHashMap<>();
            try (ResultSet rs = metaData.getColumns(combo[0], combo[1], table, null)) {
                while (rs.next()) {
                    ColumnInfo info = new ColumnInfo(
                            rs.getString("COLUMN_NAME"),
                            rs.getString("TYPE_NAME"),
                            rs.getInt("DATA_TYPE"),
                            "YES".equalsIgnoreCase(safeString(rs, "IS_NULLABLE")),
                            safeString(rs, "COLUMN_DEF"),
                            "YES".equalsIgnoreCase(safeString(rs, "IS_AUTOINCREMENT")),
                            "YES".equalsIgnoreCase(safeString(rs, "IS_GENERATEDCOLUMN")));
                    if (StringUtils.isNotEmpty(info.getName())) {
                        found.put(info.getName().toLowerCase(Locale.ROOT), info);
                    }
                }
            } catch (SQLException e) {
                // 该组合不支持，换下一种
                continue;
            }
            if (!found.isEmpty()) {
                return found;
            }
        }
        return columns;
    }

    /** 部分驱动的可选列拿不到，取不到就当空 */
    private String safeString(ResultSet rs, String label) {
        try {
            return rs.getString(label);
        } catch (Exception e) {
            return null;
        }
    }

    /** 原样输出/改列名：值不做任何加工，类型与源列一致 */
    private boolean isPlainOutput(String kind) {
        return StringUtils.isEmpty(kind) || "plain".equalsIgnoreCase(kind) || "rename".equalsIgnoreCase(kind);
    }

    /** 列类型大类：时间 / 数值 / 文本 / 布尔 / 二进制 / 其它 */
    private String typeFamily(ColumnInfo column) {
        switch (column.getDataType()) {
            case Types.DATE:
            case Types.TIME:
            case Types.TIMESTAMP:
            case Types.TIME_WITH_TIMEZONE:
            case Types.TIMESTAMP_WITH_TIMEZONE:
                return "TEMPORAL";
            case Types.TINYINT:
            case Types.SMALLINT:
            case Types.INTEGER:
            case Types.BIGINT:
            case Types.FLOAT:
            case Types.REAL:
            case Types.DOUBLE:
            case Types.NUMERIC:
            case Types.DECIMAL:
                return "NUMERIC";
            case Types.CHAR:
            case Types.VARCHAR:
            case Types.LONGVARCHAR:
            case Types.NCHAR:
            case Types.NVARCHAR:
            case Types.LONGNVARCHAR:
            case Types.CLOB:
            case Types.NCLOB:
                return "TEXT";
            case Types.BIT:
            case Types.BOOLEAN:
                return "BOOLEAN";
            case Types.BINARY:
            case Types.VARBINARY:
            case Types.LONGVARBINARY:
            case Types.BLOB:
                return "BINARY";
            default:
                return "OTHER";
        }
    }

    /** 从字段配置里读出配方步骤（code + params），忽略空步骤 */
    private List<Map<String, Object>> readCleanSteps(JSONObject field) {
        List<Map<String, Object>> steps = new ArrayList<>();
        JSONArray array = field.getJSONArray("cleanSteps");
        if (array == null) {
            return steps;
        }
        for (int i = 0; i < array.size(); i++) {
            JSONObject step = array.getJSONObject(i);
            if (step == null || StringUtils.isEmpty(step.getString("code"))) {
                continue;
            }
            Map<String, String> params = new LinkedHashMap<>();
            Object paramsObj = step.get("params");
            if (paramsObj instanceof Map) {
                for (Map.Entry<?, ?> entry : ((Map<?, ?>) paramsObj).entrySet()) {
                    params.put(String.valueOf(entry.getKey()),
                            entry.getValue() == null ? "" : String.valueOf(entry.getValue()));
                }
            }
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("code", step.getString("code"));
            one.put("params", params);
            steps.add(one);
        }
        return steps;
    }

    /**
     * 目标表列信息（只用到校验需要的字段）。
     */
    private static final class ColumnInfo {
        private final String name;
        private final String typeName;
        private final int dataType;
        private final boolean nullable;
        private final String defaultValue;
        private final boolean autoIncrement;
        private final boolean generated;

        private ColumnInfo(String name, String typeName, int dataType, boolean nullable,
                           String defaultValue, boolean autoIncrement, boolean generated) {
            this.name = name;
            this.typeName = typeName;
            this.dataType = dataType;
            this.nullable = nullable;
            this.defaultValue = defaultValue;
            this.autoIncrement = autoIncrement;
            this.generated = generated;
        }

        private String getName() {
            return name;
        }

        private String getTypeName() {
            return typeName == null ? "" : typeName;
        }

        private int getDataType() {
            return dataType;
        }

        private boolean isNullable() {
            return nullable;
        }

        private String getDefaultValue() {
            return defaultValue;
        }

        /** 有默认值就不算"没人填" —— 注意驱动会把 DEFAULT NULL 读成字符串 "NULL" */
        private boolean hasDefault() {
            return defaultValue != null && !"NULL".equalsIgnoreCase(defaultValue.trim());
        }

        private boolean isAutoIncrement() {
            return autoIncrement;
        }

        private boolean isGenerated() {
            return generated;
        }
    }
}
