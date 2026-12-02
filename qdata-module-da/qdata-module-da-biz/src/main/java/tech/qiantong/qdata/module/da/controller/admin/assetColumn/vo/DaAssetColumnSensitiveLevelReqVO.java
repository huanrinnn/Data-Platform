package tech.qiantong.qdata.module.da.controller.admin.assetColumn.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import javax.validation.constraints.NotNull;
import java.io.Serializable;

/**
 * 资产字段敏感等级绑定请求。
 *
 * <p>与通用编辑接口分开：通用 PUT /da/assetColumn 会同步维护数据元关系，
 * 这里只想改「敏感等级」一列，避免误清空字段上已绑定的数据元。
 */
@Schema(description = "资产字段敏感等级绑定 Request VO")
@Data
public class DaAssetColumnSensitiveLevelReqVO implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(description = "资产字段 id", requiredMode = Schema.RequiredMode.REQUIRED)
    @NotNull(message = "字段 id 不能为空")
    private Long id;

    /** 传 null 或空串表示取消分级 */
    @Schema(description = "敏感等级 id；为空表示取消分级")
    private String sensitiveLevelId;
}
