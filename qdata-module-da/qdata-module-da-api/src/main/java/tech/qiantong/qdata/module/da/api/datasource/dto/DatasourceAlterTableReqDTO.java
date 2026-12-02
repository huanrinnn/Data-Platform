/*
 * Copyright 漏 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 * You may use qData for commercial purposes, but you may not remove, hide,
 * modify, or replace the qData logo, copyright notices, license notices,
 * or attribution information without a separate commercial license.
 *
 * White-label use, OEM distribution, rebranding, or presenting qData as
 * another product requires separate commercial authorization from
 * Jiangsu Qiantong Technology Co., Ltd.
 */

package tech.qiantong.qdata.module.da.api.datasource.dto;

import lombok.Data;
import tech.qiantong.qdata.common.database.core.DbColumn;

import java.util.List;

/**
 * 给已有表补充列（数据加工向导用）。
 *
 * 场景：加工任务选择「写入已有表」，但新增了目标表里没有的列（常量列 / 派生列），
 * 此时需要先给目标表 ALTER ADD COLUMN，否则 INSERT 会失败。
 */
@Data
public class DatasourceAlterTableReqDTO {

    /** 数据源类型，如 MySql */
    private String datasourceType;

    /** 数据源连接配置（含加密后的账号密码） */
    private String datasourceConfig;

    private String ip;

    private Long port;

    /** 库名 */
    private String dbname;

    /** 要改的表 */
    private String tableName;

    /** 需要补充的列（已存在的列会被跳过） */
    private List<DbColumn> columnsList;
}
