package tech.qiantong.qdata.module.ds.controller.admin.apiApply.vo;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.Date;

@Schema(description = "数据服务开通申请 Response VO")
@Data
public class DsApiApplyRespVO implements Serializable {

    private static final long serialVersionUID = 1L;

    private Long id;
    private String apiId;
    private String apiName;
    private String apiUrl;
    private String applyBy;
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private Date applyTime;
    private String applyReason;
    private String approverBy;
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private Date approvalTime;
    private String approvalReason;
    private String validType;
    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validStartTime;
    @JsonFormat(pattern = "yyyy-MM-dd")
    private Date validEndTime;
    /** 0 待审批 / 2 已通过 / 3 已拒绝 / 4 已撤回 */
    private String status;
    private String createBy;
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private Date createTime;
}
