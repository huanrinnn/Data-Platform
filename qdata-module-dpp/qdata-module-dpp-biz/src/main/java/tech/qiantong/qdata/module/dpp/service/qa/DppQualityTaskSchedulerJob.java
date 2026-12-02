/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.qa;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.quartz.CronExpression;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.module.dpp.dal.dataobject.etl.DppQualityLogDO;
import tech.qiantong.qdata.module.dpp.dal.dataobject.qa.DppQualityTaskDO;
import tech.qiantong.qdata.module.dpp.service.etl.IDppQualityLogService;
import tech.qiantong.qdata.module.dpp.service.qa.IDppQualityTaskService;

import javax.annotation.Resource;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 质量任务定时执行。
 *
 * <p>每 5 分钟扫一次已上线（status=1）的质量任务，用 **Quartz CronExpression** 判断
 * 「上一次执行之后的下一个计划时间点是否已过」，而不是按 cron 粗估一个固定间隔。
 *
 * <p>为什么必须用真实 cron：
 * <ul>
 *   <li>按间隔估算会把「每周一 02:00」「每月 1 号」当成"每天"跑；</li>
 *   <li>「每天 02:00」在估算方案里并不保证 02:00 触发，只是"距上次满 24 小时"；</li>
 *   <li>首次扫描立即执行，会让刚上线的任务无视 cron 立刻跑一次。</li>
 * </ul>
 *
 * @author qdata
 */
@Slf4j
@Component
public class DppQualityTaskSchedulerJob {

    @Resource
    private IDppQualityTaskService dppQualityTaskService;

    /** 质量执行记录，用来判断任务最近一次执行时间 */
    @Resource
    private IDppQualityLogService dppQualityLogService;

    /**
     * 本进程内最近一次已判定到点的时间。
     *
     * <p>执行失败时可能不会留下执行记录，若只看执行记录就会每 5 分钟重试一次；
     * 记住本次尝试时间后，失败也只在下一个计划时间点再试。
     */
    private final Map<Long, Date> lastAttemptAt = new ConcurrentHashMap<>();

    /**
     * 每 5 分钟扫描一次待执行的质量任务。
     */
    @Scheduled(cron = "0 */5 * * * ?")
    public void scanAndRun() {
        List<DppQualityTaskDO> tasks;
        try {
            tasks = dppQualityTaskService.list(Wrappers.lambdaQuery(DppQualityTaskDO.class)
                    .eq(DppQualityTaskDO::getStatus, "1"));
        } catch (Exception e) {
            log.warn("质量任务定时扫描失败：{}", e.getMessage());
            return;
        }
        if (tasks == null || tasks.isEmpty()) {
            return;
        }

        Date now = new Date();
        for (DppQualityTaskDO task : tasks) {
            try {
                CronExpression cron = parseCron(task.getCycle());
                if (cron == null) {
                    // 空 = 仅手动执行；非法 = 配置错误。两种都不参与自动调度
                    continue;
                }
                if (!isDue(task, cron, now)) {
                    continue;
                }
                // 先记账再执行：即使执行抛异常也不会在同一计划点重复触发
                lastAttemptAt.put(task.getId(), now);
                log.info("质量任务到点自动执行：id={}, name={}, cron={}", task.getId(), task.getTaskName(), task.getCycle());
                dppQualityTaskService.startDppQualityTask(task.getId());
            } catch (Exception e) {
                // 单个任务失败不影响后续任务
                log.warn("质量任务自动执行失败：id={}, error={}", task.getId(), e.getMessage());
            }
        }
    }

    /**
     * 解析 cron 表达式；空值（"仅手动执行"）和非法表达式都返回 null。
     *
     * @param cycle cron 表达式
     * @return 解析后的 cron，不可调度时返回 null
     */
    static CronExpression parseCron(String cycle) {
        if (StringUtils.isEmpty(cycle) || !CronExpression.isValidExpression(cycle.trim())) {
            return null;
        }
        try {
            return new CronExpression(cycle.trim());
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * 判断「基准时间之后的下一个计划时间点」是否已经被越过。
     *
     * <p>纯函数，便于单测：cron 的实际语义（每天/每周/每月、星期几）完全交给 Quartz 计算。
     *
     * @param cron 已解析的 cron
     * @param base 基准时间（最近一次执行/尝试，或任务上线时间）
     * @param now  当前时间
     * @return 到点返回 true
     */
    static boolean isDue(CronExpression cron, Date base, Date now) {
        if (cron == null || base == null || now == null) {
            return false;
        }
        Date next = cron.getNextValidTimeAfter(base);
        return next != null && !next.after(now);
    }

    /**
     * 判断任务是否到点：取「基准时间之后的下一个计划时间点」，早于/等于当前时间就该跑。
     *
     * <p>基准时间 = 最近一次执行（或本次尝试）时间；从未执行过时用任务的上线/更新时间，
     * 这样刚上线的任务会等到自己的 cron 时间点，而不是立刻跑一次。
     *
     * @param task 质量任务
     * @param cron 已解析的 cron
     * @param now  当前时间
     * @return 是否到点
     */
    private boolean isDue(DppQualityTaskDO task, CronExpression cron, Date now) {
        Date base = latestDate(latestExecuteTime(task.getId()), lastAttemptAt.get(task.getId()));
        if (base == null) {
            // 从未执行过：以上线时间（更新会刷新）为基准；拿不到时间就等下一个计划点
            base = latestDate(task.getUpdateTime(), task.getCreateTime());
        }
        if (base == null) {
            return false;
        }
        return isDue(cron, base, now);
    }

    /** 取两个时间里较晚的一个（null 安全） */
    private Date latestDate(Date first, Date second) {
        if (first == null) {
            return second;
        }
        if (second == null) {
            return first;
        }
        return first.after(second) ? first : second;
    }

    /**
     * 取该任务最近一次执行时间。
     * 任务表本身没有 last_execute_time 字段，只能从执行记录里取。
     */
    private Date latestExecuteTime(Long taskId) {
        try {
            List<DppQualityLogDO> logs = dppQualityLogService.list(
                    Wrappers.lambdaQuery(DppQualityLogDO.class)
                            .eq(DppQualityLogDO::getQualityId, String.valueOf(taskId))
                            .orderByDesc(DppQualityLogDO::getStartTime)
                            .last("limit 1"));
            if (logs != null && !logs.isEmpty()) {
                return logs.get(0).getStartTime();
            }
        } catch (Exception e) {
            log.debug("读取质量任务最近执行时间失败：id={}, error={}", taskId, e.getMessage());
        }
        return null;
    }
}
