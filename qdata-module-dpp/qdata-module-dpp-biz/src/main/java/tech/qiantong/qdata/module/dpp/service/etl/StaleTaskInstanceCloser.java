/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tech.qiantong.qdata.common.enums.TaskExecutionStatus;
import tech.qiantong.qdata.module.dpp.dal.dataobject.etl.DppEtlTaskInstanceDO;
import tech.qiantong.qdata.module.dpp.service.etl.IDppEtlTaskInstanceService;

import javax.annotation.Resource;
import java.util.Date;
import java.util.List;

/**
 * 遗留「运行中」实例收尾。
 *
 * <p>为什么要单独一个 bean：收尾动作必须在**独立事务**里提交。
 * 之前它写在 {@code DppEtlTaskServiceImpl}（类上有 {@code @Transactional}）里，
 * 属于触发任务的那个大事务 —— 后续执行一旦异常/挂住，收尾结果就跟着回滚，
 * 实例又变回"运行中"。
 *
 * <p>判定依据不是"跑了多久"，而是执行期运行标记（见 {@link TaskRunMarker}）：
 * 正常跑十几分钟的长任务不能被误判成遗留实例。
 *
 * @author qdata
 */
@Slf4j
@Component
public class StaleTaskInstanceCloser {

    /** 实例最长运行时长：超过它即使还有运行标记也按崩溃残留收尾（12 小时） */
    static final long MAX_TASK_RUN_MS = 12 * 60 * 60 * 1000L;

    /** 只有超过这个时长才可能是遗留实例（避免把刚开始的实例误判） */
    private static final long STALE_THRESHOLD_MS = 10 * 60 * 1000L;

    @Resource
    private IDppEtlTaskInstanceService dppEtlTaskInstanceService;

    @Resource
    private TaskRunMarker taskRunMarker;

    /**
     * 收尾该任务的遗留运行中实例（独立事务）。
     *
     * @param taskId 任务 id
     * @return 实际收尾的实例数
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int closeStale(Long taskId) {
        if (taskId == null) {
            return 0;
        }
        Date now = new Date();
        Date threshold = new Date(now.getTime() - STALE_THRESHOLD_MS);
        List<DppEtlTaskInstanceDO> stale = dppEtlTaskInstanceService.list(
                Wrappers.<DppEtlTaskInstanceDO>lambdaQuery()
                        .eq(DppEtlTaskInstanceDO::getTaskId, taskId)
                        .in(DppEtlTaskInstanceDO::getStatus,
                                String.valueOf(TaskExecutionStatus.RUNNING_EXECUTION.getCode()),
                                String.valueOf(TaskExecutionStatus.DISPATCH.getCode()))
                        .lt(DppEtlTaskInstanceDO::getStartTime, threshold));
        int closed = 0;
        for (DppEtlTaskInstanceDO item : stale) {
            boolean alive = taskRunMarker.isRunning(taskId, item.getId());
            if (!shouldCloseStale(alive, item.getStartTime(), now.getTime())) {
                log.info("实例仍在运行中（有运行标记），跳过收尾：taskId={}, instanceId={}", taskId, item.getId());
                continue;
            }
            item.setStatus(String.valueOf(TaskExecutionStatus.FAILURE.getCode()));
            item.setEndTime(now);
            dppEtlTaskInstanceService.updateById(item);
            closed++;
        }
        return closed;
    }

    /**
     * 该实例是否应该被当作"遗留运行中"收尾。
     *
     * <p>有运行标记（进程大概率还活着）且未超过最长运行时长 → 不收尾；
     * 其余情况（无标记，或超过 12 小时）→ 收尾。
     *
     * @param markedAlive 是否有指向该实例的运行标记
     * @param startTime   实例开始时间
     * @param now         当前时间（毫秒）
     * @return true 表示应收尾为失败
     */
    static boolean shouldCloseStale(boolean markedAlive, Date startTime, long now) {
        if (startTime == null) {
            return true;
        }
        long ageMs = now - startTime.getTime();
        return !(markedAlive && ageMs < MAX_TASK_RUN_MS);
    }
}
