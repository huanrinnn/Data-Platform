/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 * You may use qData for commercial purposes, but you may not remove, hide,
 * modify, or replace the qData logo, copyright notices, license notices,
 * or attribution information without a separate commercial license.
 *
 * White-label use, OEM distribution, rebranding, or presenting qData as
 * another product requires separate commercial authorization from
 * Jiangsu Qiantong Technology Co., Ltd.
 *
 * Business License: https://community.qdata.tech/business/policy.html
 * See the LICENSE file in the project root for full license information.
 */

package tech.qiantong.qdata.quality.service.qa.impl;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.common.exception.ServiceException;
import tech.qiantong.qdata.common.utils.MessageUtils;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.common.utils.object.BeanUtils;
import tech.qiantong.qdata.quality.controller.qa.vo.DppQualityLogPageReqVO;
import tech.qiantong.qdata.quality.controller.qa.vo.DppQualityLogRespVO;
import tech.qiantong.qdata.quality.controller.qa.vo.DppQualityLogSaveReqVO;
import tech.qiantong.qdata.quality.dal.dataobject.qa.DppQualityLogDO;
import tech.qiantong.qdata.quality.dal.mapper.qa.DppQualityLogMapper;
import tech.qiantong.qdata.quality.service.qa.IDppQualityLogService;

import javax.annotation.Resource;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import java.util.ArrayList;
import java.util.Date;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
/**
 * Data quality log Service business layer processing
 *
 * @author qdata
 * @date 2025-07-19
 */
@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
public class DppQualityLogServiceImpl  extends ServiceImpl<DppQualityLogMapper, DppQualityLogDO> implements IDppQualityLogService {

    /** 执行记录状态：0 成功 / 1 失败 / 2 执行中（见 DppQualityLogSaveReqVO 的初始化） */
    private static final String LOG_FLAG_RUNNING = "2";

    @Resource
    private DppQualityLogMapper dppQualityLogMapper;

    @Override
    public PageResult<DppQualityLogDO> getDppQualityLogPage(DppQualityLogPageReqVO pageReqVO) {
        return dppQualityLogMapper.selectPage(pageReqVO);
    }

    @Override
    public Long createDppQualityLog(DppQualityLogSaveReqVO createReqVO) {
        DppQualityLogDO dictType = BeanUtils.toBean(createReqVO, DppQualityLogDO.class);
        dppQualityLogMapper.insert(dictType);
        return dictType.getId();
    }

    @Override
    public int updateDppQualityLog(DppQualityLogSaveReqVO updateReqVO) {
        // Related verification

        // Update data quality log
        DppQualityLogDO updateObj = BeanUtils.toBean(updateReqVO, DppQualityLogDO.class);
        return dppQualityLogMapper.updateById(updateObj);
    }
    @Override
    public int removeDppQualityLog(Collection<Long> idList) {
        // Delete data quality logs in batches
        return dppQualityLogMapper.deleteBatchIds(idList);
    }

    @Override
    public DppQualityLogDO getDppQualityLogById(Long id) {
        return dppQualityLogMapper.selectById(id);
    }

    @Override
    public List<DppQualityLogDO> getDppQualityLogList() {
        return dppQualityLogMapper.selectList();
    }

    @Override
    public Map<Long, DppQualityLogDO> getDppQualityLogMap() {
        List<DppQualityLogDO> dppQualityLogList = dppQualityLogMapper.selectList();
        return dppQualityLogList.stream()
                .collect(Collectors.toMap(
                        DppQualityLogDO::getId,
                        dppQualityLogDO -> dppQualityLogDO,
                        // Keep existing values
                        (existing, replacement) -> existing
                ));
    }


        /**
         * Import data quality log data
         *
         * @param importExcelList Data quality log data list
         * @param isUpdateSupport Whether to update support, if it already exists, update the data
         * @param operName operating user
         * @return result
         */
        @Override
        public String importDppQualityLog(List<DppQualityLogRespVO> importExcelList, boolean isUpdateSupport, String operName) {
            if (StringUtils.isNull(importExcelList) || importExcelList.size() == 0) {
                throw new ServiceException("quality.error.import.empty", "Import data cannot be empty!");
            }

            int successNum = 0;
            int failureNum = 0;
            List<String> successMessages = new ArrayList<>();
            List<String> failureMessages = new ArrayList<>();

            for (DppQualityLogRespVO respVO : importExcelList) {
                try {
                    DppQualityLogDO dppQualityLogDO = BeanUtils.toBean(respVO, DppQualityLogDO.class);
                    Long dppQualityLogId = respVO.getId();
                    if (isUpdateSupport) {
                        if (dppQualityLogId != null) {
                            DppQualityLogDO existingDppQualityLog = dppQualityLogMapper.selectById(dppQualityLogId);
                            if (existingDppQualityLog != null) {
                                dppQualityLogMapper.updateById(dppQualityLogDO);
                                successNum++;
                                successMessages.add(MessageUtils.messageWithFallback("quality.import.update.success",
                                        "Data update successful, ID {0} {1} record.", dppQualityLogId, MessageUtils.messageWithFallback("quality.entity.log", "Data quality log")));
                            } else {
                                failureNum++;
                                failureMessages.add(MessageUtils.messageWithFallback("quality.import.update.fail",
                                        "Data update failed, ID {0} {1} record does not exist.", dppQualityLogId, MessageUtils.messageWithFallback("quality.entity.log", "Data quality log")));
                            }
                        } else {
                            failureNum++;
                            failureMessages.add(MessageUtils.messageWithFallback("quality.import.update.id.missing",
                                    "Data update failed, record ID does not exist."));
                        }
                    } else {
                        QueryWrapper<DppQualityLogDO> queryWrapper = new QueryWrapper<>();
                        queryWrapper.eq("id", dppQualityLogId);
                        DppQualityLogDO existingDppQualityLog = dppQualityLogMapper.selectOne(queryWrapper);
                        if (existingDppQualityLog == null) {
                            dppQualityLogMapper.insert(dppQualityLogDO);
                            successNum++;
                            successMessages.add(MessageUtils.messageWithFallback("quality.import.insert.success",
                                    "Data insert successful, ID {0} {1} record.", dppQualityLogId, MessageUtils.messageWithFallback("quality.entity.log", "Data quality log")));
                        } else {
                            failureNum++;
                            failureMessages.add(MessageUtils.messageWithFallback("quality.import.insert.fail",
                                    "Data insert failed, ID {0} {1} record already exists.", dppQualityLogId, MessageUtils.messageWithFallback("quality.entity.log", "Data quality log")));
                        }
                    }
                } catch (Exception e) {
                    failureNum++;
                    String errorMsg = MessageUtils.messageWithFallback("quality.import.error.detail",
                "Data import failed, error: {0}", e.getMessage());
                    failureMessages.add(errorMsg);
                    log.error(errorMsg, e);
                }
            }
            StringBuilder resultMsg = new StringBuilder();
            if (failureNum > 0) {
                String failureDetails = String.join("<br/>", failureMessages);
                resultMsg.append(MessageUtils.messageWithFallback("quality.import.result.fail",
                        "Import failed! {0} records have incorrect format, errors:<br/>{1}",
                        failureNum, failureDetails));
                throw new ServiceException("quality.error.import.fail", resultMsg.toString(), resultMsg.toString());
            } else {
                resultMsg.append(MessageUtils.messageWithFallback("quality.import.result.success",
                        "Congratulations! All data imported! Total: {0} records.", successNum));
            }
            return resultMsg.toString();
        }

    @Override
    public boolean hasOpenLogWithin(String qualityId, long maxAgeMs) {
        if (StringUtils.isEmpty(qualityId)) {
            return false;
        }
        try {
            Date threshold = new Date(System.currentTimeMillis() - Math.max(0L, maxAgeMs));
            Long count = dppQualityLogMapper.selectCount(new LambdaQueryWrapper<DppQualityLogDO>()
                    .eq(DppQualityLogDO::getQualityId, Long.valueOf(qualityId))
                    // success_flag：0 成功 / 1 失败 / 2 执行中。
                    // 注意 end_time 在创建记录时就写了值（=start_time），所以不能用 end_time IS NULL
                    // 判断"还在跑"，只有 success_flag='2' 才是未结束。
                    .eq(DppQualityLogDO::getSuccessFlag, LOG_FLAG_RUNNING)
                    .ge(DppQualityLogDO::getStartTime, threshold));
            return count != null && count > 0;
        } catch (Exception e) {
            log.warn("查询未结束的质量执行记录失败：qualityId={}, error={}", qualityId, e.getMessage());
            return false;
        }
    }

    @Override
    public int closeOpenLogs(String qualityId, String remark) {
        if (StringUtils.isEmpty(qualityId)) {
            return 0;
        }
        try {
            List<DppQualityLogDO> open = dppQualityLogMapper.selectList(new LambdaQueryWrapper<DppQualityLogDO>()
                    .eq(DppQualityLogDO::getQualityId, Long.valueOf(qualityId))
                    .eq(DppQualityLogDO::getSuccessFlag, LOG_FLAG_RUNNING));
            if (open == null || open.isEmpty()) {
                return 0;
            }
            Date now = new Date();
            for (DppQualityLogDO item : open) {
                DppQualityLogDO update = new DppQualityLogDO();
                update.setId(item.getId());
                // successFlag: 0 成功 / 1 失败 —— 中断按失败收尾，避免一直显示"执行中"
                update.setSuccessFlag("1");
                update.setEndTime(now);
                if (StringUtils.isNotEmpty(remark)) {
                    update.setRemark(remark.length() > 256 ? remark.substring(0, 256) : remark);
                }
                dppQualityLogMapper.updateById(update);
            }
            return open.size();
        } catch (Exception e) {
            log.warn("收尾未结束的质量执行记录失败：qualityId={}, error={}", qualityId, e.getMessage());
            return 0;
        }
    }
}
