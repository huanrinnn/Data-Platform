/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl;

import org.junit.jupiter.api.Test;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 遗留运行中实例的收尾判定。
 *
 * <p>回归目标：早期只看"开始时间超过 10 分钟"就判定遗留，正常跑十几分钟的大任务
 * 在下一次触发同任务时会被误标失败（数据其实还在写）。现在以执行期运行标记为准。
 */
public class StaleTaskInstanceCloserTest {

    private static final long MINUTE = 60 * 1000L;
    private static final long NOW = 1_800_000_000_000L;

    private Date minutesAgo(long minutes) {
        return new Date(NOW - minutes * MINUTE);
    }

    @Test
    public void runningTaskWithMarkerIsNotClosedEvenAfterTenMinutes() {
        // 跑 20 分钟、标记还在 → 不能收尾
        assertFalse(StaleTaskInstanceCloser.shouldCloseStale(true, minutesAgo(20), NOW));
        // 跑 11 小时也算活着（还没到 12 小时上限）
        assertFalse(StaleTaskInstanceCloser.shouldCloseStale(true, minutesAgo(11 * 60), NOW));
    }

    @Test
    public void markedButBeyondMaxRunIsClosed() {
        // 超过 12 小时：视为崩溃残留，强制收尾
        assertTrue(StaleTaskInstanceCloser.shouldCloseStale(true, minutesAgo(13 * 60), NOW));
    }

    @Test
    public void instanceWithoutMarkerIsClosed() {
        assertTrue(StaleTaskInstanceCloser.shouldCloseStale(false, minutesAgo(20), NOW));
    }

    @Test
    public void missingStartTimeIsClosed() {
        assertTrue(StaleTaskInstanceCloser.shouldCloseStale(true, null, NOW));
    }
}
