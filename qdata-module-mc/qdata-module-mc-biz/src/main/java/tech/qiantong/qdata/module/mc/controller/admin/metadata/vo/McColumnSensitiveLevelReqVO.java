package tech.qiantong.qdata.module.mc.controller.admin.metadata.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import javax.validation.constraints.NotNull;
import java.io.Serializable;

/**
 * 元数据字段敏感等级绑定（发布前分级）。
 *
 * <p>独立接口的原因：通用 PUT /mc/column 按非空字段更新，传 null 无法取消分级；
 * 这里用显式 set 支持把 safety_level_id 置空。
 */
@Schema(description = "元数据字段敏感等级绑定 Request VO")
@Data
public class McColumnSensitiveLevelReqVO implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(description = "字段 id", requiredMode = Schema.RequiredMode.REQUIRED)
    @NotNull(message = "字段 id 不能为空")
    private Long id;

    /** 为空表示取消分级 */
    @Schema(description = "敏感等级 id；为空表示取消分级")
    private Long safetyLevelId;
}
