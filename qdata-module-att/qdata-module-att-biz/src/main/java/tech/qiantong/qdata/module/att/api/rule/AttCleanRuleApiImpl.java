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

package tech.qiantong.qdata.module.att.api.rule;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tech.qiantong.qdata.module.att.api.rule.service.IAttCleanRuleApiService;
import tech.qiantong.qdata.module.att.dal.dataobject.rule.AttCleanRuleDO;
import tech.qiantong.qdata.module.att.service.rule.IAttCleanRuleService;

import javax.annotation.Resource;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 清洗规则 API 实现：配方 → SQL 表达式。
 *
 * @author qdata
 */
@Slf4j
@Service
public class AttCleanRuleApiImpl implements IAttCleanRuleApiService {

    @Resource
    private IAttCleanRuleService attCleanRuleService;

    @Override
    public String compileExpression(String column, List<Map<String, Object>> steps) {
        String expression = column == null ? "" : column;
        if (steps == null || steps.isEmpty()) {
            return expression;
        }
        // 一次编译内按 code 缓存规则，避免多步配方反复查库
        Map<String, String> templateCache = new HashMap<>();
        for (Map<String, Object> step : steps) {
            if (step == null) {
                continue;
            }
            Object codeObj = step.get("code");
            String code = codeObj == null ? "" : String.valueOf(codeObj);
            if (code.isEmpty()) {
                continue;
            }
            String template = templateCache.computeIfAbsent(code, this::loadTemplate);
            if (template == null || template.isEmpty()) {
                // 规则被删或没配模板：跳过该步（保持原表达式），不打断整条配方
                continue;
            }
            String sql = template;
            // 1) 先替换参数：行级规则（按列去重、过期清理等）没有"输入列"，
            //    列名、天数这些全部来自 params，例如 {{column}} >= DATE_SUB(NOW(), INTERVAL {{days}} DAY)
            Object paramsObj = step.get("params");
            if (paramsObj instanceof Map) {
                for (Map.Entry<?, ?> entry : ((Map<?, ?>) paramsObj).entrySet()) {
                    String key = String.valueOf(entry.getKey());
                    String value = entry.getValue() == null ? "" : String.valueOf(entry.getValue());
                    // 单引号转义，防止参数破坏 SQL 字面量
                    sql = sql.replace("{{" + key + "}}", value.replace("'", "''"));
                }
            }
            // 2) 再把上一步的结果填进 {{column}}（字段级规则多步套娃靠这一步）
            if (!expression.isEmpty()) {
                sql = sql.replace("{{column}}", expression);
            }
            // 3) 还残留占位符说明必填参数没填：返回空串让前端提示补齐，而不是生成非法 SQL
            if (sql.contains("{{")) {
                log.debug("清洗配方参数不完整，编译结果为空：code={}, template={}", code, template);
                return "";
            }
            expression = sql;
        }
        return expression;
    }

    /**
     * 按规则码取 sql_template；取不到返回 null。
     */
    private String loadTemplate(String code) {
        List<AttCleanRuleDO> found = attCleanRuleService.list(
                Wrappers.<AttCleanRuleDO>lambdaQuery()
                        .eq(AttCleanRuleDO::getCode, code)
                        .last("limit 1"));
        if (found == null || found.isEmpty()) {
            log.warn("清洗规则不存在，编译时跳过：code={}", code);
            return null;
        }
        return found.get(0).getSqlTemplate();
    }
}
