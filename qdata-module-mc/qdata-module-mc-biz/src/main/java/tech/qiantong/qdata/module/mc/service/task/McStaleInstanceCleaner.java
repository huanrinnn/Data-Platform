package tech.qiantong.qdata.module.mc.service.task;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tech.qiantong.qdata.module.mc.dal.dataobject.task.McTaskDO;
import tech.qiantong.qdata.module.mc.dal.dataobject.task.McTaskInstanceDO;
import tech.qiantong.qdata.module.mc.dal.mapper.task.McTaskInstanceMapper;
import tech.qiantong.qdata.module.mc.dal.mapper.task.McTaskMapper;
import tech.qiantong.qdata.module.mc.service.task.impl.McTaskServiceImpl;
import tech.qiantong.qdata.common.core.redis.RedisCache;
import tech.qiantong.qdata.common.utils.spring.SpringUtils;
import tech.qiantong.qdata.redis.service.IRedisService;

import javax.annotation.Resource;
import java.util.Date;
import java.util.List;

/**
 * 采集任务"僵尸实例 + 残留锁"清理器。
 *
 * <p>元数据采集是在当前进程内跑的线程。进程重启（部署、崩溃、被 kill）时 finally 收尾不会执行，
 * 会留下两种脏状态：
 * <ul>
 *   <li>{@code mc_task_instance} 里 status=1（运行中）但永远不结束的实例；</li>
 *   <li>Redis 里的 {@code mc:task:run:{taskId}} 运行锁（TTL 12 小时）。</li>
 * </ul>
 *
 * <p>这两者会让「立即采集」一直返回 “Previous task is still running”。新进程启动时不可能还有
 * 上一次进程的采集线程在跑，因此这里在启动阶段统一收尾：实例标记失败，锁直接清掉。
 */
@Slf4j
@Component
public class McStaleInstanceCleaner implements ApplicationRunner {

    private static final String LOCK_PREFIX = "mc:task:run:";

    @Resource
    private McTaskInstanceMapper mcTaskInstanceMapper;

    @Resource
    private McTaskMapper mcTaskMapper;

    /** 运行中实例超过这个时长视为僵死 */
    private static final long STALE_MINUTES = 3L;

    @Override
    public void run(ApplicationArguments args) {
        closeRunningInstances();
        clearRunLocks();
    }

    /**
     * 运行期兜底：每 5 分钟扫一次超时的"运行中"实例并收尾。
     *
     * <p>采集是在线程里跑的，如果线程被中断（OOM、连接卡死、容器被 SIGTERM），
     * 实例会一直停在 status=1，让「立即采集」永远返回 running。这里按 10 分钟无结束时间判定僵死。
     */
    @Scheduled(fixedDelay = 60_000L, initialDelay = 60_000L)
    public void sweepStaleRunningInstances() {
        try {
            java.util.Date deadline = new java.util.Date(System.currentTimeMillis() - STALE_MINUTES * 60 * 1000L);
            McTaskInstanceDO probe = new McTaskInstanceDO();
            probe.setStatus("2");
            probe.setEndTime(new java.util.Date());
            probe.setFailCause("采集超时未结束，已自动标记失败（可能是执行线程中断）");

            UpdateWrapper<McTaskInstanceDO> wrapper = new UpdateWrapper<>();
            wrapper.eq("status", "1")
                    .eq("del_flag", "0")
                    .isNull("end_time")
                    .lt("start_time", deadline);
            int rows = mcTaskInstanceMapper.update(probe, wrapper);
            if (rows > 0) {
                log.warn("Swept {} timed-out running metadata collection instance(s)", rows);
            }
        } catch (Exception e) {
            log.warn("Sweep timed-out collection instances failed: {}", e.getMessage());
        }
    }

    /** 启动时所有"运行中"实例都属于上个进程，统一标记失败 */
    private void closeRunningInstances() {
        try {
            McTaskInstanceDO probe = new McTaskInstanceDO();
            probe.setStatus("2");
            probe.setEndTime(new Date());
            probe.setFailCause("服务重启，采集执行中断，已自动标记失败");

            UpdateWrapper<McTaskInstanceDO> wrapper = new UpdateWrapper<>();
            wrapper.eq("status", "1").eq("del_flag", "0");
            int rows = mcTaskInstanceMapper.update(probe, wrapper);
            if (rows > 0) {
                log.warn("Closed {} stale running metadata collection instance(s) on startup", rows);
            }
        } catch (Exception e) {
            log.warn("Close stale metadata collection instances failed: {}", e.getMessage());
        }
    }

    /** 清掉所有采集任务残留的运行锁（含 :creatorId / :createBy 辅助键） */
    private void clearRunLocks() {
        try {
            IRedisService redisService = SpringUtils.getBean(IRedisService.class);
            List<McTaskDO> tasks = mcTaskMapper.selectList(new QueryWrapper<>());
            for (McTaskDO task : tasks) {
                String key = LOCK_PREFIX + task.getId();
                redisService.delete(key);
                redisService.delete(key + ":creatorId");
                redisService.delete(key + ":createBy");
            }
            log.info("Cleared metadata collection run locks for {} task(s)", tasks.size());
        } catch (Exception e) {
            log.warn("Clear metadata collection run locks failed: {}", e.getMessage());
        }
    }
}
