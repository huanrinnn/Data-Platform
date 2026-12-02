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

package tech.qiantong.qdata.module.dpp.dal.mapper.qa;

import org.apache.commons.lang3.StringUtils;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.module.dpp.controller.admin.qa.vo.DppQualityTaskPageReqVO;
import tech.qiantong.qdata.module.dpp.dal.dataobject.qa.DppQualityTaskDO;
import tech.qiantong.qdata.mybatis.core.mapper.BaseMapperX;
import tech.qiantong.qdata.mybatis.core.query.MPJLambdaWrapperX;

import java.util.Arrays;

/**
 * Data Quality Task Mapper
 *
 * @author Chaos
 * @date 2025-07-21
 */
public interface DppQualityTaskMapper extends BaseMapperX<DppQualityTaskDO> {

    default PageResult<DppQualityTaskDO> selectPage(DppQualityTaskPageReqVO reqVO) {
        String leftJoin = "ATT_QUALITY_CAT t2 on t.CAT_CODE = t2.CODE AND t2.DEL_FLAG = '0'";
        String assetFlag = StringUtils.defaultIfBlank(reqVO.getAssetFlag(), "0");

        MPJLambdaWrapperX<DppQualityTaskDO> lambdaWrapperX = new MPJLambdaWrapperX<>();
        lambdaWrapperX.selectAll(DppQualityTaskDO.class)
                .select("t2.NAME AS catName")
                // 统计只算有效行（del_flag='0'）：否则会把历史上逻辑删除的规则/对象也算进去，
                // 导致列表数字大于详情（实测任务14：列表59 详情1，58条是已删除的规则）
                .select("(SELECT COUNT(*) FROM DPP_QUALITY_TASK_OBJ o WHERE o.TASK_ID = t.ID AND o.DEL_FLAG = '0') taskObjNum")
                .select("(SELECT COUNT(*) FROM DPP_QUALITY_TASK_EVALUATE e WHERE e.TASK_ID = t.ID AND e.DEL_FLAG = '0') taskEvaluateNum")
                // 列表要显示"最近执行"：原来只有详情接口会拼这个字段，列表恒为 null，所以页面上一直是空的
                .select("(SELECT MAX(l.START_TIME) FROM DPP_QUALITY_LOG l WHERE l.QUALITY_ID = t.ID AND l.DEL_FLAG = '0') lastExecuteTime")
                // 最近一次执行的成败与问题数，列表直接展示，不用点进详情。
                // 口径必须和日志列表一致：只累加有效规则结果（PROBLEM_TOTAL >= 0），
                // 执行失败的规则写的是 -1 哨兵，直接 SUM/MAX 会把真实问题数抵掉。
                .select("(SELECT SUM(CASE WHEN e4.PROBLEM_TOTAL >= 0 THEN e4.PROBLEM_TOTAL ELSE 0 END)"
                        + " FROM DPP_EVALUATE_LOG e4"
                        + " WHERE e4.TASK_LOG_ID = (SELECT l4.ID FROM DPP_QUALITY_LOG l4 WHERE l4.QUALITY_ID = t.ID"
                        + " AND l4.DEL_FLAG = '0' ORDER BY l4.START_TIME DESC, l4.ID DESC LIMIT 1)"
                        + " AND e4.DEL_FLAG = '0' AND e4.VALID_FLAG = '1') problemData");
        lambdaWrapperX.leftJoin(leftJoin);
        lambdaWrapperX.likeIfPresent(DppQualityTaskDO::getTaskName, reqVO.getTaskName())
                .eqIfPresent(DppQualityTaskDO::getCatCode, reqVO.getCatCode())
                .eqIfPresent(DppQualityTaskDO::getContact, reqVO.getContact())
                .eq(DppQualityTaskDO::getAssetFlag, assetFlag)
                .eqIfPresent(DppQualityTaskDO::getAssetId, reqVO.getAssetId())
                .eqIfPresent(DppQualityTaskDO::getProjectId, reqVO.getProjectId())
                .eqIfPresent(DppQualityTaskDO::getProjectCode, reqVO.getProjectCode())
                .eqIfPresent(DppQualityTaskDO::getContactId, reqVO.getContactId())
                .eqIfPresent(DppQualityTaskDO::getContactNumber, reqVO.getContactNumber())
                .eqIfPresent(DppQualityTaskDO::getStatus, reqVO.getStatus())
                .eqIfPresent(DppQualityTaskDO::getDescription, reqVO.getDescription())
                .eqIfPresent(DppQualityTaskDO::getPriority, reqVO.getPriority())
                .eqIfPresent(DppQualityTaskDO::getWorkerGroup, reqVO.getWorkerGroup())
                .eqIfPresent(DppQualityTaskDO::getRetryTimes, reqVO.getRetryTimes())
                .eqIfPresent(DppQualityTaskDO::getRetryInterval, reqVO.getRetryInterval())
                .eqIfPresent(DppQualityTaskDO::getDelayTime, reqVO.getDelayTime())
                .eqIfPresent(DppQualityTaskDO::getCreateTime, reqVO.getCreateTime())
                // If reqVO.getName() is not empty, add exact name match condition (name = '<name>')
                // .likeIfPresent(DppQualityTaskDO::getName, reqVO.getName())
                // Order by createTime descending
                .orderByStr(StringUtils.isNotBlank(reqVO.getOrderByColumn()), StringUtils.equals("asc", reqVO.getIsAsc()), StringUtils.isNotBlank(reqVO.getOrderByColumn()) ? Arrays.asList(reqVO.getOrderByColumn().split(",")) : null);

        // Build dynamic query conditions
        return selectPage(reqVO, lambdaWrapperX);
    }
}
