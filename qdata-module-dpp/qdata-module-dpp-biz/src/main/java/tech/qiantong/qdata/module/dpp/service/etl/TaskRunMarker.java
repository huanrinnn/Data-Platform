/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import tech.qiantong.qdata.redis.service.IRedisService;

import javax.annotation.Resource;

/**
 * 任务「正在执行」标记（按实例独立）。
 *
 * <p>用途：收尾"遗留运行中实例"时，不能只看实例的开始时间 —— 一个正常跑 20 分钟的 DataX 任务，
 * 在下一次触发同任务时会被误判成遗留实例、标成失败（数据其实还在写）。这里在执行开始时写标记，
 * 执行结束删除；收尾逻辑据此区分"进程还活着"与"真的残留"。
 *
 * <p><b>key 必须带实例 id</b>：项目支持 PARALLEL 执行，同一任务可以有多实例同时跑。
 * 早期只用 {@code dpp:task:running:<taskId>} 存单个实例 id，后启动的会覆盖先启动的，
 * 于是先跑的那个失去保护、超 10 分钟就被误标失败。现在每个实例一条：
 * {@code dpp:task:running:<taskId>:<instanceId>}，互不覆盖。
 *
 * <p>标记带 TTL：进程崩溃时标记会残留，所以收尾逻辑还要求实例超过最大运行时长（12 小时）才强制收尾，
 * 既不误杀长任务，也不会让崩溃实例永远显示运行中。
 *
 * @author qdata
 */
@Slf4j
@Component
public class TaskRunMarker {

    /** 标记 TTL：24 小时（远大于任何合理任务时长，崩溃后靠最长时间兜底） */
    private static final long MARK_TTL_SECONDS = 24 * 60 * 60L;

    private static final String KEY_PREFIX = "dpp:task:running:";

    @Resource
    private IRedisService redisService;

    /**
     * 标记键：按「任务 + 实例」唯一，多实例并发时互不覆盖。
     *
     * @param taskId     任务 id
     * @param instanceId 实例 id
     * @return Redis 键
     */
    static String buildKey(Long taskId, Long instanceId) {
        return KEY_PREFIX + taskId + ":" + instanceId;
    }

    /**
     * 标记某个实例开始执行。
     *
     * @param taskId     任务 id
     * @param instanceId 本次执行的实例 id
     */
    public void mark(Long taskId, Long instanceId) {
        if (taskId == null || instanceId == null) {
            return;
        }
        try {
            redisService.set(buildKey(taskId, instanceId), "1", MARK_TTL_SECONDS);
        } catch (Exception e) {
            log.warn("写任务运行标记失败：taskId={}, instanceId={}, error={}", taskId, instanceId, e.getMessage());
        }
    }

    /**
     * 清除标记（键按实例唯一，只会删到自己那条）。
     *
     * @param taskId     任务 id
     * @param instanceId 本次执行的实例 id
     */
    public void clear(Long taskId, Long instanceId) {
        if (taskId == null || instanceId == null) {
            return;
        }
        try {
            redisService.delete(buildKey(taskId, instanceId));
        } catch (Exception e) {
            log.warn("清除任务运行标记失败：taskId={}, instanceId={}, error={}", taskId, instanceId, e.getMessage());
        }
    }

    /**
     * 该实例是否仍标记为"正在执行"。
     *
     * @param taskId     任务 id
     * @param instanceId 实例 id
     * @return true 表示这个实例自己还有标记（其它实例的标记不影响它）
     */
    public boolean isRunning(Long taskId, Long instanceId) {
        if (taskId == null || instanceId == null) {
            return false;
        }
        try {
            return redisService.hasKey(buildKey(taskId, instanceId));
        } catch (Exception e) {
            // 读不到标记时按"没有标记"处理：宁可在超时后收尾，也不要永久卡住（有 12 小时兜底）
            return false;
        }
    }
}
