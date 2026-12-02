package tech.qiantong.qdata.module.ds.service.apiApply;

import com.baomidou.mybatisplus.extension.service.IService;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplyApproveReqVO;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplyPageReqVO;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplySaveReqVO;
import tech.qiantong.qdata.module.ds.dal.dataobject.apiApply.DsApiApplyDO;

import java.util.Map;

/**
 * 数据服务开通申请 Service。
 */
public interface IDsApiApplyService extends IService<DsApiApplyDO> {

    PageResult<DsApiApplyDO> getPage(DsApiApplyPageReqVO reqVO);

    PageResult<DsApiApplyDO> getMyPage(DsApiApplyPageReqVO reqVO, Long userId);

    Long apply(DsApiApplySaveReqVO reqVO, Long userId, String userName);

    /** 审批；返回 {status, authorizedApps} */
    Map<String, Object> approve(Long id, DsApiApplyApproveReqVO reqVO, Long approverId, String approverName);

    int cancel(Long id, Long userId);
}
