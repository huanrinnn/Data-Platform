/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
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

import java.util.List;

/**
 * 重命名已有表的列（数据加工向导用）。
 *
 * 场景：加工任务选择「写入已有表」，把源列 id 改名为 id111 输出。
 * 这是"改目标表列名"，不是"新增列"，必须走 ALTER TABLE ... CHANGE COLUMN，
 * 否则原列还在且是 NOT NULL，插入会报 Field 'xxx' doesn't have a default value。
 */
@Data
public class DatasourceRenameColumnReqDTO {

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

    /** 重命名项：旧列名 → 新列名 */
    private List<RenameItem> renames;

    @Data
    public static class RenameItem {
        /** 目标表里已存在的列名 */
        private String oldName;
        /** 想改成的新列名 */
        private String newName;
    }
}
