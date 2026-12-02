/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.utils.log;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 执行日志的凭据脱敏。
 *
 * <p>任务的节点参数里带着数据源连接信息：{@code datasources.datasourceConfig} 是一个 **JSON 字符串**，
 * 里面含 {@code username/password}。直接把它写进日志等于把库密码存成可查询、可下载的文本；
 * 即便密码是加密存储的，密文也不该出现在日志里。
 *
 * <p>两种用法：
 * <ul>
 *   <li>{@link #maskObject(Object)}：结构化脱敏（推荐）——递归遍历 JSON，命中敏感键就把值换掉，
 *       遇到"值是 JSON 字符串"的情况会先解析再递归，所以嵌套的 datasourceConfig 也能被打码</li>
 *   <li>{@link #maskText(String)}：纯文本兜底——用于已经是字符串的 JSON（如 DataX JSON）</li>
 * </ul>
 *
 * @author qdata
 */
public final class SecretMasker {

    /** 需要打码的键（小写比较） */
    private static final Set<String> SENSITIVE_KEYS = new java.util.HashSet<>(java.util.Arrays.asList(
            "password", "passwd", "pwd", "secret", "secretkey", "accesskey", "accesskeysecret", "token",
            "privatekey", "connectionpassword"));

    private static final String MASK = "******";

    /** 纯文本兜底：匹配 "password": "xxx" 形式（不做转义处理） */
    private static final Pattern SECRET_IN_TEXT = Pattern.compile(
            "(\"(?:[a-z]*(?:password|passwd|pwd|secret|token|accesskey)[a-z]*)\"\\s*:\\s*)\"([^\"]*)\"",
            Pattern.CASE_INSENSITIVE);

    private SecretMasker() {
    }

    /**
     * 递归脱敏 JSON 结构（不修改入参，返回副本）。
     *
     * @param value JSONObject / JSONArray / String / 其它
     * @return 脱敏后的副本；String 若是 JSON 文本会解析后脱敏再序列化
     */
    public static Object maskObject(Object value) {
        if (value instanceof JSONObject) {
            JSONObject source = (JSONObject) value;
            JSONObject result = new JSONObject(new LinkedHashMap<>());
            for (Map.Entry<String, Object> entry : source.entrySet()) {
                result.put(entry.getKey(), isSensitiveKey(entry.getKey()) ? MASK : maskObject(entry.getValue()));
            }
            return result;
        }
        if (value instanceof Map) {
            Map<?, ?> source = (Map<?, ?>) value;
            Map<String, Object> result = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : source.entrySet()) {
                String key = String.valueOf(entry.getKey());
                result.put(key, isSensitiveKey(key) ? MASK : maskObject(entry.getValue()));
            }
            return result;
        }
        if (value instanceof JSONArray) {
            JSONArray source = (JSONArray) value;
            JSONArray result = new JSONArray(new ArrayList<>(source.size()));
            for (Object item : source) {
                result.add(maskObject(item));
            }
            return result;
        }
        if (value instanceof List) {
            List<?> source = (List<?>) value;
            List<Object> result = new ArrayList<>(source.size());
            for (Object item : source) {
                result.add(maskObject(item));
            }
            return result;
        }
        if (value instanceof String) {
            String text = (String) value;
            Object parsed = tryParseJson(text);
            if (parsed != null) {
                // 嵌套的 JSON 字符串（如 datasourceConfig）也要逐层打码
                return JSON.toJSONString(maskObject(parsed));
            }
            return text;
        }
        return value;
    }

    /**
     * 把 JSON 对象脱敏后序列化成日志文本。
     *
     * @param object 待记录的对象
     * @return 可直接写日志的 JSON 文本
     */
    public static String toMaskedJson(Object object) {
        if (object == null) {
            return "null";
        }
        Object masked = maskObject(object);
        try {
            return JSON.toJSONString(masked);
        } catch (Exception e) {
            // 序列化失败时退化成纯文本兜底，绝不把原结构吐出去
            return maskText(String.valueOf(masked));
        }
    }

    /**
     * 纯文本兜底脱敏：把 {@code "password":"xxx"} 这类片段的值替换成 ******。
     *
     * @param text 原始文本
     * @return 脱敏后的文本
     */
    public static String maskText(String text) {
        if (text == null || text.isEmpty()) {
            return text;
        }
        return SECRET_IN_TEXT.matcher(text).replaceAll("$1\"" + MASK + "\"");
    }

    private static boolean isSensitiveKey(String key) {
        if (key == null) {
            return false;
        }
        return SENSITIVE_KEYS.contains(key.trim().toLowerCase(Locale.ROOT));
    }

    /** 尝试把字符串解析成 JSON 对象/数组；不是 JSON 就返回 null */
    private static Object tryParseJson(String text) {
        String trimmed = text.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        char first = trimmed.charAt(0);
        if (first != '{' && first != '[') {
            return null;
        }
        try {
            Object parsed = JSON.parse(trimmed);
            if (parsed instanceof JSONObject || parsed instanceof JSONArray || parsed instanceof Map || parsed instanceof List) {
                return parsed;
            }
        } catch (Exception ignored) {
            // 不是合法 JSON，按普通字符串处理
        }
        return null;
    }
}
