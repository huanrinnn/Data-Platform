/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.utils.log;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 执行日志脱敏回归测试。
 *
 * <p>真实场景：节点参数里的 {@code datasources.datasourceConfig} 是一个**嵌套 JSON 字符串**，
 * 里面有 username/password。之前的实现只做纯文本替换，嵌套字符串里的引号是转义过的
 * （{@code \"password\"}），正则匹配不到，密码就被原样写进日志了。
 */
public class SecretMaskerTest {

    @Test
    public void nestedDatasourceConfigPasswordIsMasked() {
        String paramsJson = "{\"sql\":\"SELECT 1\",\"datasources\":{"
                + "\"ip\":\"127.0.0.1\",\"port\":3306,"
                + "\"datasourceConfig\":\"{\\\"username\\\":\\\"root\\\",\\\"password\\\":\\\"P@ssw0rd!\\\"}\"}}";
        JSONObject params = JSON.parseObject(paramsJson);

        String logged = SecretMasker.toMaskedJson(params);
        assertFalse(logged.contains("P@ssw0rd!"), "日志里不能出现明文口令：实际 " + logged);
        assertTrue(logged.contains("\"password\":\"******\"") || logged.contains("\\\"password\\\":\\\"******\\\""),
                "嵌套配置里的 password 应被打码：实际 " + logged);
        // 排障需要的字段保留
        assertTrue(logged.contains("127.0.0.1"));
        assertTrue(logged.contains("root"));
    }

    @Test
    public void topLevelSecretsAreMasked() {
        JSONObject params = new JSONObject();
        params.put("username", "root");
        params.put("password", "abc123");
        params.put("pwd", "abc123");
        params.put("token", "t-1");
        String logged = SecretMasker.toMaskedJson(params);
        assertFalse(logged.contains("abc123"));
        assertFalse(logged.contains("t-1"));
        assertTrue(logged.contains("\"username\":\"root\""), "用户名不是敏感信息，应保留");
    }

    @Test
    public void plainTextMaskTextStillWorks() {
        String dataxJson = "{\"reader\":{\"parameter\":{\"password\":\"s3cr3t\",\"username\":\"root\"}}}";
        String masked = SecretMasker.maskText(dataxJson);
        assertFalse(masked.contains("s3cr3t"));
        assertTrue(masked.contains("\"username\":\"root\""));
        assertEquals("", SecretMasker.maskText(""));
        assertNull(SecretMasker.maskText(null));
    }

    @Test
    public void nonJsonStringsAreUntouched() {
        JSONObject params = new JSONObject();
        params.put("remark", "read from ods, no secret here");
        params.put("sql", "SELECT * FROM t WHERE a = 'password'");
        String logged = SecretMasker.toMaskedJson(params);
        assertTrue(logged.contains("read from ods"));
    }

    @Test
    public void arraysAreMaskedRecursively() {
        JSONObject params = JSON.parseObject("{\"list\":[{\"password\":\"p1\"},{\"name\":\"n\"}]}");
        String logged = SecretMasker.toMaskedJson(params);
        assertFalse(logged.contains("p1"));
        assertTrue(logged.contains("\"name\":\"n\""));
    }

    @Test
    public void nullIsSafe() {
        assertEquals("null", SecretMasker.toMaskedJson(null));
    }
}
