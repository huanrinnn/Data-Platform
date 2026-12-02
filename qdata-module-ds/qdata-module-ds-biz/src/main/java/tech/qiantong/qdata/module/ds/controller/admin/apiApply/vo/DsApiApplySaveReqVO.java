package tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import javax.validation.constraints.NotBlank;
import java.io.Serializable;
import java.util.Date;

@Schema(description = "数据服务开通申请 Request VO")
@Data
public class DsApiApplySaveReqVO implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(description = "API id", requiredMode = Schema.RequiredMode.REQUIRED)
    @NotBlank(message = "API 不能为空")
    private String apiId;

    @Schema(description = "申请理由", requiredMode = Schema.RequiredMode.REQUIRED)
    @NotBlank(message = "请填写申请理由")
    private String applyReason;

    /** 1 长期 / 2 指定时间段 */
    @Schema(description = "有效期类型：1 长期 / 2 指定时间段")
    private String validType = "1";

    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validStartTime;

    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validEndTime;
}
