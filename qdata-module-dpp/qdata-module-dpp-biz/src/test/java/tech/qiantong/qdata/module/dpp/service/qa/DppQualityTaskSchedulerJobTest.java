/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.qa;

import org.junit.jupiter.api.Test;
import org.quartz.CronExpression;

import java.text.SimpleDateFormat;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 质量任务自动调度的到点判定。
 *
 * <p>回归目标：早期实现按 cron 粗估一个固定间隔（"小时是具体值就算每天"），
 * 于是周任务/月任务会被当每天跑、「每天 02:00」也不保证在 02:00 触发、
 * 首次扫描还会立刻执行。这里用真实 Quartz 计算锁住这几条语义。
 */
public class DppQualityTaskSchedulerJobTest {

    private static final String PATTERN = "yyyy-MM-dd HH:mm:ss";

    private static Date at(String text) throws Exception {
        return new SimpleDateFormat(PATTERN).parse(text);
    }

    private static String fmt(Date date) {
        return new SimpleDateFormat(PATTERN).format(date);
    }

    @Test
    public void dailyTaskFiresOnItsOwnHourNotEvery24Hours() throws Exception {
        CronExpression cron = DppQualityTaskSchedulerJob.parseCron("0 0 2 * * ?");
        assertNotNull(cron);
        // 03:00 跑过一次，下一个计划点是次日 02:00
        Date base = at("2026-11-01 03:00:00");
        assertEquals("2026-11-02 02:00:00", fmt(cron.getNextValidTimeAfter(base)));
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-11-02 01:59:00")), "次日 01:59 不应触发");
        assertTrue(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-11-02 02:00:00")), "次日 02:00 应触发");
    }

    @Test
    public void weeklyTaskIsNotTreatedAsDaily() throws Exception {
        // 每周一 02:00；2026-11-01 是周日
        CronExpression cron = DppQualityTaskSchedulerJob.parseCron("0 0 2 ? * MON");
        assertNotNull(cron);
        Date base = at("2026-11-01 03:00:00");
        assertEquals("2026-11-02 02:00:00", fmt(cron.getNextValidTimeAfter(base)));
        // 同一周内（周一 02:00 之前）不该跑
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-11-01 03:01:00")));
        assertTrue(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-11-02 02:00:00")));
    }

    @Test
    public void monthlyTaskWaitsForNextMonth() throws Exception {
        // 每月 1 号 02:00
        CronExpression cron = DppQualityTaskSchedulerJob.parseCron("0 0 2 1 * ?");
        assertNotNull(cron);
        Date base = at("2026-11-01 03:00:00");
        assertEquals("2026-12-01 02:00:00", fmt(cron.getNextValidTimeAfter(base)));
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-11-20 12:00:00")), "11 月 20 日不该触发月任务");
        assertTrue(DppQualityTaskSchedulerJob.isDue(cron, base, at("2026-12-01 02:00:00")));
    }

    @Test
    public void freshOnlineTaskDoesNotRunImmediately() throws Exception {
        CronExpression cron = DppQualityTaskSchedulerJob.parseCron("0 0 2 * * ?");
        // 刚上线（基准 = 当前时间 03:00），下一次计划点是明天 02:00，现在不该跑
        Date onlineAt = at("2026-11-01 03:00:00");
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, onlineAt, onlineAt));
        // 同一次扫描的下一个 5 分钟也不该跑
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, onlineAt, at("2026-11-01 03:05:00")));
    }

    @Test
    public void manualOnlyAndInvalidCronNeverRun() {
        assertNull(DppQualityTaskSchedulerJob.parseCron(null), "空表示仅手动执行");
        assertNull(DppQualityTaskSchedulerJob.parseCron("   "));
        assertNull(DppQualityTaskSchedulerJob.parseCron("every day"), "非法表达式不猜也不跑");
        assertNull(DppQualityTaskSchedulerJob.parseCron("0 0 2 * *"));
    }

    @Test
    public void placeholderCronPointingAt2099NeverRuns() throws Exception {
        // 历史上「仅手动」曾被填成远未来占位 cron，这里保证它不会被自动执行
        CronExpression cron = DppQualityTaskSchedulerJob.parseCron("0 0 0 1 1 ? 2099");
        assertNotNull(cron);
        assertFalse(DppQualityTaskSchedulerJob.isDue(cron, at("2026-11-01 00:00:00"), at("2026-11-01 00:00:01")));
    }

    @Test
    public void nullArgumentsAreSafe() {
        assertFalse(DppQualityTaskSchedulerJob.isDue(null, new Date(), new Date()));
        assertFalse(DppQualityTaskSchedulerJob.isDue(DppQualityTaskSchedulerJob.parseCron("0 0 2 * * ?"), null, new Date()));
        assertFalse(DppQualityTaskSchedulerJob.isDue(DppQualityTaskSchedulerJob.parseCron("0 0 2 * * ?"), new Date(), null));
    }
}
