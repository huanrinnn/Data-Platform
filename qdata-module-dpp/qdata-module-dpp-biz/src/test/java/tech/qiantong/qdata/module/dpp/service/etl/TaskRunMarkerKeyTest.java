/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 运行标记的键设计。
 *
 * <p>回归目标：项目支持 PARALLEL 执行，同一任务可能有多个实例同时跑。
 * 早期 key 只有 taskId，后启动的实例会把先启动的标记覆盖掉，
 * 先跑的那个超 10 分钟就会被误标失败。现在 key 带实例 id。
 */
public class TaskRunMarkerKeyTest {

    @Test
    public void differentInstancesOfSameTaskDoNotShareKey() {
        String a = TaskRunMarker.buildKey(999L, 1L);
        String b = TaskRunMarker.buildKey(999L, 2L);
        assertNotEquals(a, b, "同一任务的不同实例必须各有独立标记，否则会互相覆盖");
        assertTrue(a.startsWith("dpp:task:running:999:"));
        assertTrue(b.startsWith("dpp:task:running:999:"));
    }

    @Test
    public void keyIsStableForSameTaskAndInstance() {
        assertEquals(TaskRunMarker.buildKey(42L, 7L), TaskRunMarker.buildKey(42L, 7L));
        assertEquals("dpp:task:running:42:7", TaskRunMarker.buildKey(42L, 7L));
    }

    @Test
    public void differentTasksDoNotShareKey() {
        assertNotEquals(TaskRunMarker.buildKey(1L, 7L), TaskRunMarker.buildKey(2L, 7L));
    }
}
