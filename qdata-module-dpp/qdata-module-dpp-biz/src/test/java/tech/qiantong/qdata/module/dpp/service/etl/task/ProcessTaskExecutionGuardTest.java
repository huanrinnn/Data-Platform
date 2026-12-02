/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl.task;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;
import tech.qiantong.qdata.common.exception.ServiceException;
import tech.qiantong.qdata.module.att.api.rule.service.IAttCleanRuleApiService;

import java.lang.reflect.Field;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 执行期保障（加工任务）回归测试。
 *
 * <p>覆盖三个曾经出过问题的点：
 * <ol>
 *   <li>清洗表达式重编译只能改「本字段自己的投影」，不能全局替换（A 的表达式可能是 B 的子串）</li>
 *   <li>手写 SQL 模式要跳过重编译与预校验，不能拿旧的可视化配置干预手写 SQL</li>
 *   <li>源表与目标表同名必须拦（否则先 DELETE/DROP 再回读同一张表，丢数据）</li>
 * </ol>
 */
public class ProcessTaskExecutionGuardTest {

    /** 构造一个注入假编译服务的 guard：任何字段都编译成 TRIM(`phone`) */
    private ProcessTaskExecutionGuard guardWithCompiled(String freshExpression) throws Exception {
        ProcessTaskExecutionGuard guard = new ProcessTaskExecutionGuard();
        Field field = ProcessTaskExecutionGuard.class.getDeclaredField("attCleanRuleApiService");
        field.setAccessible(true);
        field.set(guard, (IAttCleanRuleApiService) (column, steps) -> freshExpression);
        return guard;
    }

    private JSONObject configWith(JSONObject... fields) {
        JSONArray array = new JSONArray();
        for (JSONObject field : fields) {
            array.add(field);
        }
        JSONObject config = new JSONObject();
        config.put("fields", array);
        config.put("targetMode", "existing");
        config.put("sourceTable", "s");
        config.put("targetTable", "t");
        return config;
    }

    private JSONObject cleanField(String source, String target, String expr) {
        JSONObject field = new JSONObject();
        field.put("enabled", true);
        field.put("kind", "clean");
        field.put("sourceName", source);
        field.put("targetName", target);
        field.put("expr", expr);
        JSONArray steps = new JSONArray();
        JSONObject step = new JSONObject();
        step.put("code", "TRIM_SPACE");
        steps.add(step);
        field.put("cleanSteps", steps);
        return field;
    }

    private JSONObject plainField(String source, String target, String expr) {
        JSONObject field = new JSONObject();
        field.put("enabled", true);
        field.put("kind", "plain");
        field.put("sourceName", source);
        field.put("targetName", target);
        field.put("expr", expr);
        return field;
    }

    @Test
    public void recompileOnlyTouchesItsOwnField() throws Exception {
        ProcessTaskExecutionGuard guard = guardWithCompiled("TRIM(`phone`)");
        JSONObject config = configWith(
                cleanField("phone", "phone", "TRIM(phone)"),
                // 另一个字段的表达式恰好包含上面那段子串（历史 bug：会被一起替换）
                plainField("phone", "phone_lower", "LOWER(TRIM(phone))"));

        String sql = "SELECT TRIM(phone) AS `phone`,\n       LOWER(TRIM(phone)) AS `phone_lower`\nFROM `s`";
        String result = guard.recompileCleanExpressions(config, sql, new StringBuilder());

        assertTrue(result.contains("TRIM(`phone`) AS `phone`"), "本字段应被重编译");
        assertTrue(result.contains("LOWER(TRIM(phone)) AS `phone_lower`"), "别的字段不能被改：实际 " + result);
        assertFalse(result.contains("LOWER(TRIM(`phone`))"), "不得出现被全局替换坏掉的表达式");
    }

    @Test
    public void recompileFallsBackToSingleOccurrenceWithoutAlias() throws Exception {
        ProcessTaskExecutionGuard guard = guardWithCompiled("TRIM(`phone`)");
        JSONObject config = configWith(cleanField("phone", "phone", "TRIM(phone)"));
        // 老任务没有 AS 别名：旧表达式只出现一次 → 允许替换
        String sql = "SELECT TRIM(phone)\nFROM `s`";
        String result = guard.recompileCleanExpressions(config, sql, new StringBuilder());
        assertEquals("SELECT TRIM(`phone`)\nFROM `s`", result);
    }

    @Test
    public void recompileSkipsWhenExpressionIsAmbiguous() throws Exception {
        ProcessTaskExecutionGuard guard = guardWithCompiled("TRIM(`phone`)");
        JSONObject config = configWith(cleanField("phone", "phone", "TRIM(phone)"));
        // 没有别名且表达式出现两次：无法判断该改哪一处，保持原样
        String sql = "SELECT TRIM(phone), TRIM(phone)\nFROM `s`";
        String result = guard.recompileCleanExpressions(config, sql, new StringBuilder());
        assertEquals(sql, result);
    }

    @Test
    public void advancedModeSkipsRecompileAndPrecheck() throws Exception {
        ProcessTaskExecutionGuard guard = guardWithCompiled("TRIM(`phone`)");
        JSONObject config = configWith(cleanField("phone", "phone", "TRIM(phone)"));
        config.put("advanced", true);
        String handwritten = "SELECT TRIM(phone) AS `phone` FROM `s` WHERE 1 = 1";

        assertTrue(guard.isAdvanced(config));
        // 手写 SQL 原样返回
        assertEquals(handwritten, guard.recompileCleanExpressions(config, handwritten, new StringBuilder()));
        // 预校验直接跳过（connection 传 null 也不会 NPE，说明在拿连接之前就返回了）
        guard.precheck(config, null, new StringBuilder());
    }

    @Test
    public void advancedFalseStillRecompiles() throws Exception {
        ProcessTaskExecutionGuard guard = guardWithCompiled("TRIM(`phone`)");
        JSONObject config = configWith(cleanField("phone", "phone", "TRIM(phone)"));
        config.put("advanced", false);
        String sql = "SELECT TRIM(phone) AS `phone` FROM `s`";
        assertTrue(guard.recompileCleanExpressions(config, sql, new StringBuilder()).contains("TRIM(`phone`)"));
    }

    @Test
    public void sameSourceAndTargetIsRejected() {
        ProcessTaskExecutionGuard guard = new ProcessTaskExecutionGuard();
        JSONObject config = new JSONObject();
        config.put("sourceTable", "ods_customer");
        config.put("targetTable", " ODS_Customer ");
        ServiceException error = assertThrows(ServiceException.class, () -> guard.checkSourceTargetDistinct(config));
        assertTrue(error.getMessage().contains("不能把源表和目标表设成同一张表"));
    }

    @Test
    public void differentTablesPass() {
        ProcessTaskExecutionGuard guard = new ProcessTaskExecutionGuard();
        JSONObject config = new JSONObject();
        config.put("sourceTable", "ods_customer");
        config.put("targetTable", "dwd_customer");
        guard.checkSourceTargetDistinct(config);

        // 高级模式以手写 SQL 为准，配置里的表名可能是快照，不做同名拦截
        config.put("advanced", true);
        config.put("targetTable", "ods_customer");
        guard.checkSourceTargetDistinct(config);
    }

    @Test
    public void sameSourceAndTargetCheckIgnoresEmptyConfig() {
        ProcessTaskExecutionGuard guard = new ProcessTaskExecutionGuard();
        guard.checkSourceTargetDistinct(null);
        guard.checkSourceTargetDistinct(new JSONObject());
    }
}
