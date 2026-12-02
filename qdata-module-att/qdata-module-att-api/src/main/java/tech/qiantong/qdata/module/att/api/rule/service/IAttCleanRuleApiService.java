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

package tech.qiantong.qdata.module.att.api.rule.service;

import java.util.List;
import java.util.Map;

/**
 * 清洗规则 API 服务（跨模块复用）。
 *
 * <p>规则本身只是元数据，处理能力来自 {@code sql_template} + {@code param_schema}：
 * 例如 {@code LEFT({{column}}, {{maxLen}})} 配上 {@code {maxLen: 11}} 就得到 {@code LEFT(phone, 11)}。
 *
 * <p>本接口把「配方 → SQL 表达式」的编译能力暴露给其它模块（如数据加工执行器），
 * 让任务在**执行时**按规则库最新模板重新编译，而不是一直用保存时的表达式快照。
 *
 * @author qdata
 */
public interface IAttCleanRuleApiService {

    /**
     * 把清洗配方编译成 SQL 表达式。
     *
     * @param column 起始列表达式，例如 {@code phone}；多步叠加时上一步结果作为下一步的输入。
     *               <b>可以为空</b>：行级规则（按列去重、过期清理等）没有输入列，列名由 {@code params} 提供。
     * @param steps  配方步骤，每步形如 {@code {"code":"TRIM_SPACE","params":{"maxLen":"11"}}}
     * @return 编译后的 SQL 表达式；参数不全（模板里还有 {@code {{...}}} 占位符）时返回空串
     */
    String compileExpression(String column, List<Map<String, Object>> steps);
}
