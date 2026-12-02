package tech.qiantong.qdata.module.ds.controller.admin.apiApply;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import tech.qiantong.qdata.common.core.controller.BaseController;
import tech.qiantong.qdata.common.core.domain.CommonResult;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.common.utils.object.BeanUtils;
import tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo.*;
import tech.qiantong.qdata.module.ds.dal.dataobject.api.DsApiDO;
import tech.qiantong.qdata.module.ds.dal.dataobject.apiApply.DsApiApplyDO;
import tech.qiantong.qdata.module.ds.service.api.IDsApiService;
import tech.qiantong.qdata.module.ds.service.apiApply.IDsApiApplyService;

import javax.annotation.Resource;
import javax.validation.Valid;
import java.util.Map;

/**
 * 数据服务开通申请 Controller。
 *
 * <p>普通用户：申请、我的申请、撤回；管理员：全部申请、通过/拒绝。
 */
@Tag(name = "数据服务开通申请")
@RestController
@RequestMapping("/ds/apiApply")
@Validated
public class DsApiApplyController extends BaseController {

    @Resource
    private IDsApiApplyService dsApiApplyService;

    @Resource
    private IDsApiService dsApiService;

    @Operation(summary = "管理员查询全部申请")
    @PreAuthorize("@ss.hasPermi('da:asset:edit')")
    @GetMapping("/list")
    public CommonResult<PageResult<DsApiApplyRespVO>> list(DsApiApplyPageReqVO reqVO) {
        return CommonResult.success(toRespPage(dsApiApplyService.getPage(reqVO)));
    }

    @Operation(summary = "我发起的申请")
    @PreAuthorize("@ss.hasPermi('ds:api:list')")
    @GetMapping("/my")
    public CommonResult<PageResult<DsApiApplyRespVO>> my(DsApiApplyPageReqVO reqVO) {
        return CommonResult.success(toRespPage(dsApiApplyService.getMyPage(reqVO, getUserId())));
    }

    @Operation(summary = "申请开通服务")
    @PreAuthorize("@ss.hasPermi('ds:api:list')")
    @PostMapping
    public CommonResult<Long> apply(@Valid @RequestBody DsApiApplySaveReqVO reqVO) {
        return CommonResult.success(dsApiApplyService.apply(reqVO, getUserId(), getNickName()));
    }

    @Operation(summary = "审批开通申请")
    @PreAuthorize("@ss.hasPermi('da:asset:edit')")
    @PostMapping("/approve/{id}")
    public CommonResult<Map<String, Object>> approve(@PathVariable Long id, @Valid @RequestBody DsApiApplyApproveReqVO reqVO) {
        return CommonResult.success(dsApiApplyService.approve(id, reqVO, getUserId(), getNickName()));
    }

    @Operation(summary = "撤回申请")
    @PreAuthorize("@ss.hasPermi('ds:api:list')")
    @PostMapping("/cancel/{id}")
    public CommonResult<Integer> cancel(@PathVariable Long id) {
        return CommonResult.toAjax(dsApiApplyService.cancel(id, getUserId()));
    }

    private PageResult<DsApiApplyRespVO> toRespPage(PageResult<DsApiApplyDO> page) {
        PageResult<DsApiApplyRespVO> result = BeanUtils.toBean(page, DsApiApplyRespVO.class);
        for (DsApiApplyRespVO row : result.getRows()) {
            try {
                DsApiDO api = dsApiService.getDsApiById(Long.valueOf(row.getApiId()));
                if (api != null) {
                    row.setApiName(api.getName());
                    row.setApiUrl(api.getApiUrl());
                }
            } catch (Exception ignored) {
                // api_id 异常时保留原始值即可
            }
        }
        return result;
    }
}
