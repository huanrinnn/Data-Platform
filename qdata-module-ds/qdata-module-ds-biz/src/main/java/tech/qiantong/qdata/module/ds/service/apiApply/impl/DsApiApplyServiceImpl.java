package tech.qiantong.qdata.module.ds.service.apiApply.impl;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.common.exception.ServiceException;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.module.att.api.client.ClientApi;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplyApproveReqVO;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplyPageReqVO;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.DsApiApplySaveReqVO;
import tech.qiantong.qdata.module.ds.dal.dataobject.api.DsApiDO;
import tech.qiantong.qdata.module.ds.dal.dataobject.apiApply.DsApiApplyDO;
import tech.qiantong.qdata.module.ds.dal.mapper.apiApply.DsApiApplyMapper;
import tech.qiantong.qdata.module.ds.service.api.IDsApiService;
import tech.qiantong.qdata.module.ds.service.apiApply.IDsApiApplyService;

import javax.annotation.Resource;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * 数据服务开通申请：普通用户申请 → 管理员审批 → 自动授权申请人名下应用。
 */
@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
public class DsApiApplyServiceImpl extends ServiceImpl<DsApiApplyMapper, DsApiApplyDO> implements IDsApiApplyService {

    private static final String STATUS_PENDING = "0";
    private static final String STATUS_APPROVED = "2";
    private static final String STATUS_REJECTED = "3";
    private static final String STATUS_CANCELED = "4";

    @Resource
    private DsApiApplyMapper dsApiApplyMapper;

    @Resource
    private IDsApiService dsApiService;

    @Resource
    private ClientApi clientApi;

    @Override
    public PageResult<DsApiApplyDO> getPage(DsApiApplyPageReqVO reqVO) {
        return dsApiApplyMapper.selectPage(reqVO);
    }

    @Override
    public PageResult<DsApiApplyDO> getMyPage(DsApiApplyPageReqVO reqVO, Long userId) {
        return dsApiApplyMapper.selectMyPage(reqVO, userId);
    }

    @Override
    public Long apply(DsApiApplySaveReqVO reqVO, Long userId, String userName) {
        Long apiId;
        try {
            apiId = Long.valueOf(reqVO.getApiId());
        } catch (Exception e) {
            throw new ServiceException("ds.error.api.notfound", "API 不存在");
        }
        DsApiDO api = dsApiService.getDsApiById(apiId);
        if (api == null || !"1".equals(api.getStatus())) {
            throw new ServiceException("ds.error.api.notfound", "API 不存在或尚未发布");
        }
        Long exists = dsApiApplyMapper.selectCount(Wrappers.<DsApiApplyDO>lambdaQuery()
                .eq(DsApiApplyDO::getCreatorId, userId)
                .eq(DsApiApplyDO::getApiId, reqVO.getApiId())
                .in(DsApiApplyDO::getStatus, STATUS_PENDING, STATUS_APPROVED));
        if (exists != null && exists > 0) {
            throw new ServiceException("ds.error.api.apply.exists", "该服务已申请或已开通，请勿重复申请");
        }

        DsApiApplyDO apply = new DsApiApplyDO();
        apply.setApiId(reqVO.getApiId());
        apply.setApplyBy(userName);
        apply.setApplyTime(new Date());
        apply.setApplyReason(reqVO.getApplyReason());
        apply.setValidType(StringUtils.isBlank(reqVO.getValidType()) ? "1" : reqVO.getValidType());
        apply.setValidStartTime(reqVO.getValidStartTime());
        apply.setValidEndTime(reqVO.getValidEndTime());
        apply.setStatus(STATUS_PENDING);
        apply.setValidFlag(true);
        apply.setDelFlag(false);
        apply.setCreatorId(userId);
        apply.setCreateBy(userName);
        apply.setCreateTime(new Date());
        save(apply);
        return apply.getId();
    }

    @Override
    public Map<String, Object> approve(Long id, DsApiApplyApproveReqVO reqVO, Long approverId, String approverName) {
        DsApiApplyDO apply = getById(id);
        if (apply == null) {
            throw new ServiceException("ds.error.api.apply.notfound", "申请不存在");
        }
        if (!STATUS_PENDING.equals(apply.getStatus())) {
            throw new ServiceException("ds.error.api.apply.handled", "该申请已处理，请刷新后重试");
        }
        boolean approved = Boolean.TRUE.equals(reqVO.getApproved());
        apply.setStatus(approved ? STATUS_APPROVED : STATUS_REJECTED);
        apply.setApproverBy(approverName);
        apply.setApprovalTime(new Date());
        apply.setApprovalReason(reqVO.getApprovalReason());
        if (reqVO.getValidStartTime() != null) {
            apply.setValidStartTime(reqVO.getValidStartTime());
        }
        if (reqVO.getValidEndTime() != null) {
            apply.setValidEndTime(reqVO.getValidEndTime());
        }
        apply.setUpdatorId(approverId);
        apply.setUpdateBy(approverName);
        apply.setUpdateTime(new Date());
        updateById(apply);

        int authorizedApps = 0;
        if (approved) {
            try {
                authorizedApps = clientApi.grantApiToUserApps(
                        apply.getCreatorId(),
                        Long.valueOf(apply.getApiId()),
                        apply.getValidType() != null && "2".equals(apply.getValidType()) ? apply.getValidStartTime() : null,
                        apply.getValidType() != null && "2".equals(apply.getValidType()) ? apply.getValidEndTime() : null);
            } catch (Exception e) {
                // 审批结果不能因为授权失败回滚；记录日志让管理员手工补授权
                log.error("grant api {} to user {} apps failed", apply.getApiId(), apply.getCreatorId(), e);
            }
        }
        Map<String, Object> result = new HashMap<>();
        result.put("status", apply.getStatus());
        result.put("authorizedApps", authorizedApps);
        return result;
    }

    @Override
    public int cancel(Long id, Long userId) {
        DsApiApplyDO apply = getById(id);
        if (apply == null) {
            throw new ServiceException("ds.error.api.apply.notfound", "申请不存在");
        }
        if (!userId.equals(apply.getCreatorId())) {
            throw new ServiceException("ds.error.api.apply.forbidden", "只能撤回自己的申请");
        }
        if (!STATUS_PENDING.equals(apply.getStatus())) {
            throw new ServiceException("ds.error.api.apply.handled", "该申请已处理，不能撤回");
        }
        DsApiApplyDO update = new DsApiApplyDO();
        update.setId(id);
        update.setStatus(STATUS_CANCELED);
        update.setUpdateTime(new Date());
        return dsApiApplyMapper.updateById(update);
    }
}
