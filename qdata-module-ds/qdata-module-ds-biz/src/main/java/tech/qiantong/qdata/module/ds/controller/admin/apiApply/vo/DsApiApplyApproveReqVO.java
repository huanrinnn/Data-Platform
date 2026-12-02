package tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import javax.validation.constraints.NotNull;
import java.io.Serializable;
import java.util.Date;

@Schema(description = "数据服务开通审批 Request VO")
@Data
public class DsApiApplyApproveReqVO implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(description = "是否通过", requiredMode = Schema.RequiredMode.REQUIRED)
    @NotNull(message = "请选择审批结果")
    private Boolean approved;

    private String approvalReason;

    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validStartTime;

    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validEndTime;
}
