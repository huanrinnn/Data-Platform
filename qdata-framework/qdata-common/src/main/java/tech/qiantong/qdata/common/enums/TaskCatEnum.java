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
 *
 * Business License: https://community.qdata.tech/business/policy.html
 * See the LICENSE file in the project root for full license information.
 */

package tech.qiantong.qdata.common.enums;

import lombok.Getter;

import java.util.Locale;

/**
 * <P>
 * Purpose: Category table enumeration
 * </p>
 *
 * @author: FXB
 * @create: 2025-03-11 16:00
 **/

public enum TaskCatEnum {

    ATT_TASK_CAT("1", "离线数据集成任务", "ATT_TASK_CAT"),
    CAT("2", "实时任务", "CAT"),
    // 集成任务与开发任务共用同一张类目表（att_data_dev_cat 的存量数据已并入 att_task_cat）：
    // 两类任务的 cat_code 是同一套编码，拆成两张表会出现"同一编码在两张表都能查到"的混乱。
    ATT_DATA_DEV_CAT("3", "数据开发任务", "ATT_TASK_CAT"),
    ATT_JOB_CAT("4", "作业任务", "ATT_JOB_CAT");

    @Getter
    private String type;

    @Getter
    private String name;

    /** 该类任务对应的类目表名（拼 SQL 时用 toString()，见 DppEtlTaskMapper 的 leftJoin） */
    @Getter
    private String tableName;

    TaskCatEnum(String type, String name, String tableName) {
        this.type = type;
        this.name = name;
        this.tableName = tableName;
    }

    @Override
    public String toString() {
        return tableName;
    }

    public static TaskCatEnum findEnumByType(String type) {
        for (TaskCatEnum taskCatEnum : TaskCatEnum.values()) {
            if (taskCatEnum.getType().toUpperCase(Locale.ROOT).equals(type.toUpperCase(Locale.ROOT))) {
                return taskCatEnum;
            }
        }
        return null;
    }

}
