package tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import tech.qiantong.qdata.common.core.page.PageParam;

@Schema(description = "数据服务开通申请分页 Request VO")
@Data
public class DsApiApplyPageReqVO extends PageParam {

    private static final long serialVersionUID = 1L;

    private String apiId;

    /** 0 待审批 / 2 已通过 / 3 已拒绝 / 4 已撤回 */
    private String status;

    private String applyBy;
}
