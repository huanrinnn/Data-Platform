package tech.qiantong.qdata.module.da.service.sensitive;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.springframework.stereotype.Service;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.module.da.dal.dataobject.assetColumn.DaAssetColumnDO;
import tech.qiantong.qdata.module.da.dal.dataobject.sensitiveLevel.DaSensitiveLevelDO;
import tech.qiantong.qdata.module.da.dal.mapper.assetColumn.DaAssetColumnMapper;
import tech.qiantong.qdata.module.da.dal.mapper.sensitiveLevel.DaSensitiveLevelMapper;

import javax.annotation.Resource;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 统一敏感数据脱敏服务。
 *
 * <p>资产详情、数据查询、数据服务 trial/网关都走这里，避免只在一个页面脱敏、其他出口漏原文。
 * 数据服务 SQL 可能是多表 join，按「结果字段名 → 资产字段分级」匹配；同名先命中者为准。
 */
@Service
public class SensitiveMaskService {

    private static final long CACHE_TTL_MS = 15_000L;

    @Resource
    private DaAssetColumnMapper daAssetColumnMapper;

    @Resource
    private DaSensitiveLevelMapper daSensitiveLevelMapper;

    private volatile Map<String, DaSensitiveLevelDO> levelByName = Collections.emptyMap();
    private volatile long loadedAt = 0L;

    /**
     * 按结果字段名匹配资产字段分级并脱敏。
     */
    public List<Map<String, Object>> maskByColumnNames(List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) {
            return rows;
        }
        Map<String, DaSensitiveLevelDO> levels = levelsByName();
        if (levels.isEmpty()) {
            return rows;
        }
        return mask(rows, levels);
    }

    /**
     * 按资产字段分级脱敏（资产详情、按资产查询）。
     */
    public List<Map<String, Object>> maskByAsset(Long assetId, List<Map<String, Object>> rows) {
        if (assetId == null || rows == null || rows.isEmpty()) {
            return rows;
        }
        List<DaAssetColumnDO> columns = daAssetColumnMapper.findByAssetId(assetId);
        Set<Long> levelIds = columns.stream()
                .map(DaAssetColumnDO::getSensitiveLevelId)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
        if (levelIds.isEmpty()) {
            return rows;
        }
        Map<Long, DaSensitiveLevelDO> levelMap = daSensitiveLevelMapper.selectList(
                        Wrappers.<DaSensitiveLevelDO>lambdaQuery()
                                .in(DaSensitiveLevelDO::getId, levelIds)
                                .eq(DaSensitiveLevelDO::getOnlineFlag, "1"))
                .stream()
                .collect(Collectors.toMap(DaSensitiveLevelDO::getId, x -> x, (a, b) -> a));
        Map<String, DaSensitiveLevelDO> byName = new HashMap<>();
        columns.stream()
                .sorted(Comparator.comparing(DaAssetColumnDO::getId, Comparator.nullsLast(Long::compareTo)))
                .forEach(column -> {
                    DaSensitiveLevelDO level = levelMap.get(column.getSensitiveLevelId());
                    if (level != null && StringUtils.isNotBlank(column.getColumnName())) {
                        byName.putIfAbsent(column.getColumnName().toUpperCase(), level);
                    }
                });
        return mask(rows, byName);
    }

    private List<Map<String, Object>> mask(List<Map<String, Object>> rows, Map<String, DaSensitiveLevelDO> levels) {
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        for (Map<String, Object> row : rows) {
            Map<String, Object> masked = new HashMap<>(row.size());
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                String key = entry.getKey();
                Object value = entry.getValue();
                DaSensitiveLevelDO level = key == null ? null : levels.get(key.toUpperCase());
                masked.put(key, level == null ? value : maskValue(value, level));
            }
            out.add(masked);
        }
        return out;
    }

    public Object maskValue(Object value, DaSensitiveLevelDO level) {
        if (value == null || level == null) {
            return value;
        }
        if (!(value instanceof CharSequence) && !(value instanceof Number)) {
            return value;
        }
        String text = String.valueOf(value);
        if (text.isEmpty()) {
            return text;
        }
        int len = text.length();
        int start = level.getStartCharLoc() == null ? 1 : level.getStartCharLoc().intValue();
        int end = level.getEndCharLoc() == null ? len : level.getEndCharLoc().intValue();
        start = Math.max(1, start);
        end = Math.min(len, end);
        if (start > end) {
            return text;
        }
        String unit = StringUtils.isBlank(level.getMaskCharacter()) ? "*" : level.getMaskCharacter();
        int cover = end - start + 1;
        StringBuilder mask = new StringBuilder(cover);
        while (mask.length() < cover) {
            mask.append(unit, 0, Math.min(unit.length(), cover - mask.length()));
        }
        return text.substring(0, start - 1) + mask + text.substring(end);
    }

    private Map<String, DaSensitiveLevelDO> levelsByName() {
        long now = System.currentTimeMillis();
        if (now - loadedAt < CACHE_TTL_MS) {
            return levelByName;
        }
        synchronized (this) {
            if (now - loadedAt < CACHE_TTL_MS) {
                return levelByName;
            }
            List<DaAssetColumnDO> columns = daAssetColumnMapper.selectList(
                    Wrappers.<DaAssetColumnDO>lambdaQuery()
                            .isNotNull(DaAssetColumnDO::getSensitiveLevelId)
                            .eq(DaAssetColumnDO::getDelFlag, false));
            if (columns.isEmpty()) {
                levelByName = Collections.emptyMap();
                loadedAt = now;
                return levelByName;
            }
            Collection<Long> levelIds = columns.stream()
                    .map(DaAssetColumnDO::getSensitiveLevelId)
                    .filter(java.util.Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<Long, DaSensitiveLevelDO> byId = daSensitiveLevelMapper.selectList(
                            Wrappers.<DaSensitiveLevelDO>lambdaQuery()
                                    .in(DaSensitiveLevelDO::getId, levelIds)
                                    .eq(DaSensitiveLevelDO::getOnlineFlag, "1"))
                    .stream()
                    .collect(Collectors.toMap(DaSensitiveLevelDO::getId, x -> x, (a, b) -> a));
            Map<String, DaSensitiveLevelDO> result = new HashMap<>();
            columns.stream()
                    .sorted(Comparator.comparing(DaAssetColumnDO::getId, Comparator.nullsLast(Long::compareTo)))
                    .forEach(column -> {
                        DaSensitiveLevelDO level = byId.get(column.getSensitiveLevelId());
                        if (level != null && StringUtils.isNotBlank(column.getColumnName())) {
                            result.putIfAbsent(column.getColumnName().toUpperCase(), level);
                        }
                    });
            levelByName = result;
            loadedAt = now;
            return result;
        }
    }
}
