package tech.qiantong.qdata.module.ds.utils;

import org.springframework.stereotype.Component;
import tech.qiantong.qdata.common.database.core.PageResult;
import tech.qiantong.qdata.module.da.api.service.asset.IDaAssetApiOutService;

import javax.annotation.Resource;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 数据服务出口脱敏：详情 / 列表 / 分页三种返回结构统一处理。
 */
@Component
public class SensitiveResultMasker {

    @Resource
    private IDaAssetApiOutService daAssetApiOutService;

    @SuppressWarnings("unchecked")
    public Object mask(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof PageResult) {
            PageResult<Map<String, Object>> page = (PageResult<Map<String, Object>>) value;
            page.setData(maskRows(page.getData()));
            return page;
        }
        if (value instanceof List) {
            return maskRows((List<Map<String, Object>>) value);
        }
        if (value instanceof Map) {
            Map<String, Object> row = (Map<String, Object>) value;
            List<Map<String, Object>> masked = maskRows(Collections.singletonList(row));
            return masked.isEmpty() ? row : masked.get(0);
        }
        return value;
    }

    private List<Map<String, Object>> maskRows(List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) {
            return rows;
        }
        return daAssetApiOutService.maskRowsByColumnNames(rows);
    }
}
