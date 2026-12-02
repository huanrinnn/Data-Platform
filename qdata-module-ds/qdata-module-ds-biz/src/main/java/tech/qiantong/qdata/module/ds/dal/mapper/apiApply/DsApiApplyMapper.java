package tech.qiantong.qdata.module.ds.dal.mapper.apiApply;

import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplyPageReqVO;
import tech.qiantong.qdata.module.ds.dal.dataobject.apiApply.DsApiApplyDO;
import tech.qiantong.qdata.mybatis.core.mapper.BaseMapperX;
import tech.qiantong.qdata.mybatis.core.query.LambdaQueryWrapperX;

/**
 * 数据服务开通申请 Mapper。
 */
public interface DsApiApplyMapper extends BaseMapperX<DsApiApplyDO> {

    default PageResult<DsApiApplyDO> selectPage(DsApiApplyPageReqVO reqVO) {
        return selectPage(reqVO, new LambdaQueryWrapperX<DsApiApplyDO>()
                .eqIfPresent(DsApiApplyDO::getApiId, reqVO.getApiId())
                .eqIfPresent(DsApiApplyDO::getStatus, reqVO.getStatus())
                .likeIfPresent(DsApiApplyDO::getApplyBy, reqVO.getApplyBy())
                .orderByDesc(DsApiApplyDO::getCreateTime)
                .orderByDesc(DsApiApplyDO::getId));
    }

    default PageResult<DsApiApplyDO> selectMyPage(DsApiApplyPageReqVO reqVO, Long userId) {
        return selectPage(reqVO, new LambdaQueryWrapperX<DsApiApplyDO>()
                .eq(DsApiApplyDO::getCreatorId, userId)
                .eqIfPresent(DsApiApplyDO::getApiId, reqVO.getApiId())
                .eqIfPresent(DsApiApplyDO::getStatus, reqVO.getStatus())
                .orderByDesc(DsApiApplyDO::getCreateTime)
                .orderByDesc(DsApiApplyDO::getId));
    }
}
