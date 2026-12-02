/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl.task;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 执行日志脱敏。
 *
 * <p>DataX JSON 里的数据源口令是解密后的明文，整段写进实例日志等于把库密码存成可查询文本。
 * 这里保证写日志前口令一定被打码，而表名、字段映射等排障信息保留。
 */
public class DppEtlTaskDataIntegrationRunnerSecretsTest {

    @Test
    public void passwordIsMasked() {
        String json = "{\"parameter\":{\"username\":\"root\",\"password\":\"s3cr3t-P@ss\"}}";
        String masked = DppEtlTaskDataIntegrationRunner.maskSecrets(json);
        assertTrue(masked.contains("\"password\":\"******\""));
        assertTrue(masked.contains("\"username\":\"root\""), "用户名不是敏感信息，应保留");
        assertFalse(masked.contains("s3cr3t-P@ss"), "不能残留明文口令");
    }

    @Test
    public void otherSecretKeysAreMaskedToo() {
        String json = "{\"pwd\":\"a\",\"secret\":\"b\",\"accessKey\":\"c\",\"token\":\"d\",\"table\":\"t1\"}";
        String masked = DppEtlTaskDataIntegrationRunner.maskSecrets(json);
        assertEquals("{\"pwd\":\"******\",\"secret\":\"******\",\"accessKey\":\"******\",\"token\":\"******\",\"table\":\"t1\"}", masked);
    }

    @Test
    public void plainTextAndNullAreSafe() {
        assertNull(DppEtlTaskDataIntegrationRunner.maskSecrets(null));
        assertEquals("", DppEtlTaskDataIntegrationRunner.maskSecrets(""));
        assertEquals("read from ods", DppEtlTaskDataIntegrationRunner.maskSecrets("read from ods"));
    }
}
