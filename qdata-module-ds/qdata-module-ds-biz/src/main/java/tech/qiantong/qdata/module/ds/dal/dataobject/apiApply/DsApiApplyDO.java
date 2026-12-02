package tech.qiantong.qdata.module.ds.dal.dataobject.apiApply;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;
import tech.qiantong.qdata.common.core.domain.BaseEntity;

import java.util.Date;

/**
 * 数据服务开通申请 DS_API_APPLY。
 *
 * <p>状态：0 待审批 / 2 已通过 / 3 已拒绝 / 4 已撤回（与 DS 申请 DTO 注释一致）。
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("DS_API_APPLY")
public class DsApiApplyDO extends BaseEntity {

    private static final long serialVersionUID = 1L;

    @TableId(type = IdType.AUTO)
    private Long id;

    private String apiId;

    private String applyBy;

    private Date applyTime;

    private String applyReason;

    private String approverBy;

    private Date approvalTime;

    private String approvalReason;

    /** 有效期类型：1 长期 / 2 指定时间段 */
    private String validType;

    private Date validStartTime;

    private Date validEndTime;

    private String status;

    private Boolean validFlag;

    @TableLogic
    private Boolean delFlag;
}
