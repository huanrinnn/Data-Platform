package tech.qiantong.qdata.neo4j.service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 从 SQL 里尽量识别「读了哪些表 / 写了哪些表」。
 *
 * <p>只做轻量解析：识别 INSERT INTO / REPLACE INTO / CREATE TABLE ... AS|SELECT /
 * UPDATE / DELETE FROM / FROM / JOIN 后面的表名。解析不出来时返回空集合，
 * 由调用方决定是否登记血缘——绝不因为解析失败影响任务执行。
 *
 * <p>识别结果为「库名.表名」或「表名」，不含反引号/引号。
 */
public final class SqlLineageExtractor {

    private static final Pattern WRITE_PATTERN = Pattern.compile(
            "(?i)\\b(?:insert\\s+(?:ignore\\s+)?into|replace\\s+into|create\\s+(?:or\\s+replace\\s+)?table(?:\\s+if\\s+not\\s+exists)?|update|delete\\s+from)\\s+([`\"\\[\\]\\w.$]+)");

    private static final Pattern CREATE_AS_PATTERN = Pattern.compile(
            "(?i)\\bcreate\\s+(?:or\\s+replace\\s+)?table(?:\\s+if\\s+not\\s+exists)?\\s+([`\"\\[\\]\\w.$]+)[^;]*?\\bas\\s+");

    private static final Pattern READ_PATTERN = Pattern.compile(
            "(?i)\\b(?:from|join)\\s+([`\"\\[\\]\\w.$]+)");

    private static final Set<String> SQL_KEYWORDS = new LinkedHashSet<>();

    static {
        String[] keywords = {
                "select", "where", "group", "order", "limit", "having", "left", "right", "inner",
                "outer", "full", "cross", "on", "union", "dual", "set", "values", "value",
                "into", "as", "and", "or", "not", "null", "case", "when", "then", "else", "end",
        };
        for (String keyword : keywords) {
            SQL_KEYWORDS.add(keyword);
        }
    }

    private SqlLineageExtractor() {
    }

    /** 写入的目标表（INSERT / REPLACE / UPDATE / DELETE / CREATE TABLE） */
    public static List<String> extractWriters(String sql) {
        return extract(sql, WRITE_PATTERN, true);
    }

    /** 读取的来源表（FROM / JOIN），排除写入目标自身的重复项 */
    public static List<String> extractReaders(String sql) {
        List<String> readers = extract(sql, READ_PATTERN, false);
        List<String> writers = extractWriters(sql);
        readers.removeAll(writers);
        return readers;
    }

    /** 是否是「CREATE TABLE xxx AS SELECT ...」这类建表即复制数据的语句 */
    public static boolean isCreateTableAsSelect(String sql) {
        return sql != null && CREATE_AS_PATTERN.matcher(sql).find();
    }

    private static List<String> extract(String sql, Pattern pattern, boolean writer) {
        List<String> result = new ArrayList<>();
        if (sql == null || sql.trim().isEmpty()) {
            return result;
        }
        // 去掉行注释，避免注释里的表名被当成真实读写对象
        String cleaned = sql.replaceAll("(?m)--.*$", " ").replaceAll("(?s)/\\*.*?\\*/", " ");
        Matcher matcher = pattern.matcher(cleaned);
        while (matcher.find()) {
            String table = normalize(matcher.group(1));
            if (table == null || table.isEmpty()) {
                continue;
            }
            if (!writer && SQL_KEYWORDS.contains(table.toLowerCase(Locale.ROOT))) {
                continue;
            }
            if (!result.contains(table)) {
                result.add(table);
            }
        }
        // INSERT INTO (a, b) SELECT ... 这种，插入列表会被识别成表名，过滤掉带括号残留
        result.removeIf(item -> item.startsWith("(") || item.isEmpty());
        return result;
    }

    private static String normalize(String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim();
        value = value.replace("`", "").replace("\"", "").replace("[", "").replace("]", "");
        // 去掉尾部的标点
        while (value.endsWith(";") || value.endsWith(",")) {
            value = value.substring(0, value.length() - 1).trim();
        }
        return value;
    }
}
