package tech.qiantong.qdata.module.mc.service.metadata.impl;

import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.github.yulichang.wrapper.MPJLambdaWrapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import tech.qiantong.qdata.common.core.domain.BatchDeleteCheck;
import tech.qiantong.qdata.common.core.page.PageResult;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.common.utils.object.BeanUtils;
import tech.qiantong.qdata.module.da.api.service.asset.IDaAssetApiOutService;
import tech.qiantong.qdata.module.da.api.asset.dto.DaAssetReqDTO;
import tech.qiantong.qdata.module.da.api.datasource.dto.DaDatasourceProjectRelRespDTO;
import tech.qiantong.qdata.module.da.api.service.asset.IDaDatasourceApiService;
import tech.qiantong.qdata.module.mc.controller.admin.metadata.vo.McDbRespVO;
import tech.qiantong.qdata.module.mc.controller.admin.metadata.vo.McTablePageReqVO;
import tech.qiantong.qdata.module.mc.controller.admin.metadata.vo.McTableRespVO;
import tech.qiantong.qdata.module.mc.controller.admin.metadata.vo.McTableSaveReqVO;
import tech.qiantong.qdata.module.mc.dal.dataobject.metadata.McColumnDO;
import tech.qiantong.qdata.module.mc.dal.dataobject.metadata.McDbDO;
import tech.qiantong.qdata.module.mc.dal.dataobject.metadata.McTableDO;
import tech.qiantong.qdata.module.mc.dal.dataobject.task.McTaskDO;
import tech.qiantong.qdata.module.mc.dal.mapper.metadata.McColumnMapper;
import tech.qiantong.qdata.module.mc.dal.mapper.metadata.McDbMapper;
import tech.qiantong.qdata.module.mc.dal.mapper.metadata.McTableMapper;
import tech.qiantong.qdata.module.mc.service.metadata.IMcColumnService;
import tech.qiantong.qdata.module.mc.service.metadata.IMcDbService;
import tech.qiantong.qdata.module.mc.service.metadata.IMcTableService;
import tech.qiantong.qdata.module.mc.service.task.IMcTaskService;
import tech.qiantong.qdata.module.system.service.ISysUserService;

import javax.annotation.Resource;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.stream.Collectors;
import java.util.regex.Pattern;

/**
 * Metadata information Service business layer processing
 *
 * @author qdata
 * @date 2026-02-11
 */
@Slf4j
@Service
@Transactional(rollbackFor = Exception.class)
public class McTableServiceImpl extends ServiceImpl<McTableMapper,McTableDO> implements IMcTableService {
    @Resource
    private McTableMapper mcTableMapper;
    @Resource
    private McColumnMapper columnMapper;
    @Resource
    private IMcDbService dbService;
    @Resource
    @Lazy
    private IMcColumnService mcColumnService;
    @Resource
    private McDbMapper mcDbMapper;
    @Resource
    private IDaDatasourceApiService daDatasourceApiService;
    @Resource
    private ISysUserService sysUserService;
    @Resource
    private IDaAssetApiOutService daAssetApiOutService;
    @Resource
    private IMcTaskService mcTaskService;

    @Override
    public PageResult<McTableDO> getMcTablePage(McTablePageReqVO pageReqVO) {
        PageResult<McTableDO> mcTablelist = mcTableMapper.selectPage(pageReqVO);
        return mcTablelist;
    }

    @Override
    public PageResult<McTableRespVO> getMcTablePageAsset(McTablePageReqVO mcTable) {
        PageResult<McTableDO> mcTablelist = mcTableMapper.getMcTablelist(mcTable);
        PageResult<McTableRespVO> bean = BeanUtils.toBean(mcTablelist, McTableRespVO.class);
        List<McTableRespVO> rows = bean.getRows();
        for (McTableRespVO row : rows) {
            MPJLambdaWrapper<McColumnDO> wrapper = new MPJLambdaWrapper<>();
            wrapper.eq(McColumnDO::getTableId, row.getId());
            long count = mcColumnService.count(wrapper);
            row.setColumnCount(count);
        }
        bean.setRows(rows);
        return bean;
    }

    @Override
    public List<McTableRespVO> getMcTableListAsset(McTablePageReqVO mcTable) {
        List<McTableDO> mcTablelist = mcTableMapper.getMcTableListAsset(mcTable);
        List<McTableRespVO> rows = BeanUtils.toBean(mcTablelist, McTableRespVO.class);
        return rows;
    }

    @Override
    public Long createMcTable(McTableSaveReqVO createReqVO) {
        McTableDO mcTableDO = BeanUtils.toBean(createReqVO, McTableDO.class);
        fillProjectFromDatasource(mcTableDO);
        createReqVO.setProjectId(mcTableDO.getProjectId());
        createReqVO.setProjectCode(mcTableDO.getProjectCode());
        // Get database metadata information, including database type
        mcTableDO = reMcTableDO(mcTableDO);
        mcTableMapper.insert(mcTableDO);
        return mcTableDO.getId();
    }


    @Override
    public int updateMcTable(McTableSaveReqVO updateReqVO) {
        // Related verification

        // Update metadata information
        McTableDO updateMcTableDO = BeanUtils.toBean(updateReqVO, McTableDO.class);
        fillProjectFromDatasource(updateMcTableDO);
        updateReqVO.setProjectId(updateMcTableDO.getProjectId());
        updateReqVO.setProjectCode(updateMcTableDO.getProjectCode());
        // Get database metadata information, including database type
        updateMcTableDO = reMcTableDO(updateMcTableDO);
        return mcTableMapper.updateById(updateMcTableDO);
    }

    /** 元数据表没有项目上下文时，继承数据源绑定的第一个项目 */
    private void fillProjectFromDatasource(McTableDO table) {
        if (table == null || table.getProjectId() != null || table.getDatasourceId() == null) {
            return;
        }
        try {
            List<DaDatasourceProjectRelRespDTO> projects = daDatasourceApiService.getDatasourceProjects(table.getDatasourceId());
            if (projects != null && !projects.isEmpty()) {
                DaDatasourceProjectRelRespDTO project = projects.get(0);
                table.setProjectId(project.getProjectId());
                table.setProjectCode(project.getProjectCode());
            }
        } catch (Exception e) {
            log.warn("元数据表继承数据源项目失败，datasourceId={}", table.getDatasourceId(), e);
        }
    }
    private McTableDO reMcTableDO(McTableDO mcTableDO) {
        McDbDO mcDbDO = mcDbMapper.findById(mcTableDO.getDbId());
//        if (mcDbDO != null) {
// // Use the database dialect to obtain the number of rows, indexes, partition fields and other information of the table
//            DatabaseDialect dialect = DatabaseDialectFactory.getDialect(mcDbDO);
//            if (dialect != null) {
// // Get table metadata information in batches
//                DatabaseDialect.TableMetadata metadata = dialect.getTableMetadata(mcDbDO, mcTableDO.getTableName());
//                mcTableDO.setRowCount(metadata.getRowCount());
//                mcTableDO.setTbIndex(metadata.getIndexes());
//                mcTableDO.setPartitionKey(metadata.getPartitionFields());
//                mcTableDO.setStorageSize(null !=metadata.getTableSize()?metadata.getTableSize().intValue(): null);
//                mcTableDO.setStorageEngine(metadata.getStorageEngine());
//                mcTableDO.setTableComment(metadata.getTableComment());
//                mcTableDO.setPrimaryKey(metadata.getPrimaryKey());
//                mcTableDO.setTbCreateTime(metadata.getCreateTime() != null ? parseDate(metadata.getCreateTime()) : null);
//                mcTableDO.setDataUpdateTime(metadata.getUpdateTime() != null ? parseDate(metadata.getUpdateTime()) : null);
//
//            }
//        }
        return mcTableDO;
    }
    private Date parseDate(String dateStr) {
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
            return sdf.parse(dateStr);
        } catch (ParseException e) {
            // Handle date parsing exceptions, such as returning null or logging
            log.error("Date parsing failed: {}", e.getMessage());
            return null;
        }
    }
    /**
     * 源表已删除：不物理删除已发布的元数据，改为标记失效，保留可追溯性。
     *
     * <p>status 语义：0 待发布 / 1 已发布 / 2 已失效（源表已删除）。
     */
    @Override
    public int markInvalid(Collection<Long> idList, String reason) {
        if (CollectionUtils.isEmpty(idList)) {
            return 0;
        }
        UpdateWrapper<McTableDO> wrapper = new UpdateWrapper<>();
        wrapper.set("status", "2")
                .set("portal_visible", "0")
                .set("remark", reason)
                .in("id", idList)
                .eq("status", "1");
        return mcTableMapper.update(null, wrapper);
    }

    /**
     * 源表恢复：把失效的元数据改回「待发布」，等人工确认后再发布。
     */
    @Override
    public int markRestored(Long id, String remark) {
        if (id == null) {
            return 0;
        }
        UpdateWrapper<McTableDO> wrapper = new UpdateWrapper<>();
        wrapper.set("status", "0")
                .set("portal_visible", "0")
                .set("remark", remark)
                .eq("id", id)
                .eq("status", "2");
        return mcTableMapper.update(null, wrapper);
    }

    public int removeMcTable(Collection<Long> idList) {
        // Delete metadata information in batches
        //return mcTableMapper.deleteBatchIds(idList);
        // Delete table metadata information in batches
        //if (columnMapper.existsByTableIds(idList)) {
        // throw new ServiceException("Referenced by field metadata and cannot be deleted");
        //}
        return mcTableMapper.delete(Wrappers.lambdaQuery(McTableDO.class)
                .in(McTableDO::getId, idList)
                .eq(McTableDO::getStatus, "0"));
    }

    @Override
    public McTableRespVO getMcTableById(Long id) {
        //return mcTableMapper.selectById(id);
        McTableDO tableDO = mcTableMapper.findById(id);
        if (tableDO == null) {
            return null;
        }
        McTableRespVO respVO = BeanUtils.toBean(tableDO, McTableRespVO.class);
        if (tableDO.getDbId() != null) {
            McDbRespVO mdDbRespVO = dbService.getMcDbById(tableDO.getDbId());
            respVO.setDbRespVO(mdDbRespVO);
            respVO.setSourceSystemName(mdDbRespVO.getSourceSystemName());
            respVO.setSourceSystemId(mdDbRespVO.getSourceSystemId());

/* // Get database metadata information, including database type
            McDbDO mcDbDO = mcDbMapper.findById(tableDO.getDbId());
            if (mcDbDO != null) {
                McTableDO mcTableDO = reMcTableDO(tableDO);
                if (tableDO != null) {
                    // Obtain table metadata information in batches
                    respVO.setRowCount(mcTableDO.getRowCount());
                    respVO.setTbIndex(mcTableDO.getTbIndex());
                    respVO.setPartitionKey(mcTableDO.getPartitionKey());
                    respVO.setStorageSize(mcTableDO.getStorageSize());
                    respVO.setStorageEngine(mcTableDO.getStorageEngine());
                }
            }*/
        }
        if (tableDO.getTaskId() != null) {
            McTaskDO mcTaskById = mcTaskService.getMcTaskById(tableDO.getTaskId());
            if (mcTaskById != null) {
                respVO.setSourceSystemId(mcTaskById.getSourceSystemId());
                respVO.setSourceSystemName(mcTaskById.getSourceSystemName());
            }
        }
        MPJLambdaWrapper<McColumnDO> wrapper = new MPJLambdaWrapper<>();
        wrapper.eq(McColumnDO::getTableId, tableDO.getId());
        long count = mcColumnService.count(wrapper);
        respVO.setColumnCount(count);
        return respVO;
    }

    @Override
    public List<McTableRespVO> getMcTableById(McTableRespVO createReqVO) {
        MPJLambdaWrapper<McTableDO> wrapper = new MPJLambdaWrapper<>();
        wrapper.eq(McTableDO::getTaskId, createReqVO.getTaskId()).eq(McTableDO::getDbId, createReqVO.getDbId()).eq(StringUtils.isNotEmpty(createReqVO.getSchemaName()), McTableDO::getSchemaName, createReqVO.getSchemaName()).eq(StringUtils.isNotEmpty(createReqVO.getDbName()), McTableDO::getDbName, createReqVO.getDbName()).eq(McTableDO::getDelFlag, "0");

        List<McTableDO> mdDbDOS = mcTableMapper.selectList(wrapper);

        return CollectionUtils.isEmpty(mdDbDOS) ? new ArrayList<>() : BeanUtils.toBean(mdDbDOS, McTableRespVO.class);
    }
    @Override
    public List<McTableDO> getMcTableList() {
        return mcTableMapper.selectList();
    }

    @Override
    public Map<Long, McTableDO> getMcTableMap() {
        List<McTableDO> mcTableList = mcTableMapper.selectList();
        return mcTableList.stream()
                .collect(Collectors.toMap(
                        McTableDO::getId,
                        mcTableDO -> mcTableDO,
                        // Keep existing values
                        (existing, replacement) -> existing
                ));
    }

    @Override
    public List<McTableRespVO> getMcTableByDbId(Collection<Long> idList) {
        MPJLambdaWrapper<McTableDO> wrapper = new MPJLambdaWrapper<>();
        wrapper.in(McTableDO::getDbId, idList).eq(McTableDO::getDelFlag, "0");

        List<McTableDO> mdDbDOS = mcTableMapper.selectList(wrapper);

        return CollectionUtils.isEmpty(mdDbDOS) ? new ArrayList<>() : BeanUtils.toBean(mdDbDOS, McTableRespVO.class);
    }

    @Override
    public Long saveDraft(McTableSaveReqVO saveReqVO) {
        McTableDO tableDO = BeanUtils.toBean(saveReqVO, McTableDO.class);
        if (tableDO.getId() == null) {
            mcTableMapper.insert(tableDO);
        } else {
            mcTableMapper.updateById(tableDO);
        }
        return tableDO.getId();
    }

    @Override
    public Integer toggle(Long id, String status) {
        McTableDO update = new McTableDO();
        update.setId(id);
        update.setStatus(status);
        return mcTableMapper.updateById(update);
    }

    @Override
    public Map<String, Object> publishToAsset(Collection<Long> ids) {
        int created = 0;
        int updated = 0;
        int skipped = 0;
        List<Long> failed = new ArrayList<>();
        Map<Long, String> reasons = new LinkedHashMap<>();
        if (ids != null) {
            for (Long id : ids) {
                McTableDO table = mcTableMapper.selectById(id);
                if (table == null) {
                    skipped++;
                    continue;
                }
                // 已失效（源表已删除）的元数据不能再发布成资产
                if ("2".equals(table.getStatus())) {
                    skipped++;
                    log.info("Skip publishing invalid metadata (source table dropped): {}", table.getTableName());
                    continue;
                }
                // 发布前门禁：停用/不存在的等级、疑似敏感字段未分级直接拒绝
                String gateReason = checkPublishGate(table);
                if (gateReason != null) {
                    failed.add(id);
                    reasons.put(id, gateReason);
                    log.warn("Publish blocked for {}: {}", table.getTableName(), gateReason);
                    continue;
                }
                try {
                    DaAssetReqDTO dto = new DaAssetReqDTO();
                    dto.setTableId(table.getId());
                    dto.setDatasourceId(table.getDatasourceId());
                    dto.setTableName(table.getTableName());
                    dto.setTableComment(table.getTableComment());
                    dto.setFieldCount(table.getColumnCount());
                    dto.setDataCount(table.getRowCount());
                    String action = daAssetApiOutService.publishFromMcTable(dto);
                    if ("created".equals(action)) {
                        created++;
                    } else if ("updated".equals(action)) {
                        updated++;
                    } else {
                        skipped++;
                    }
                    if (!"skipped".equals(action)) {
                        // 发布成功：标记为已发布并对门户可见
                        McTableDO update = new McTableDO();
                        update.setId(table.getId());
                        update.setStatus("1");
                        update.setPortalVisible("1");
                        mcTableMapper.updateById(update);
                    }
                } catch (Exception e) {
                    failed.add(id);
                }
            }
        }
        Map<String, Object> result = new HashMap<>();
        result.put("created", created);
        result.put("updated", updated);
        result.put("skipped", skipped);
        result.put("failed", failed);
        result.put("reasons", reasons);
        return result;
    }

    private static final Pattern SUSPICIOUS_COLUMN_PATTERN = Pattern.compile(
            "(^|_)(phone|mobile|tel|telephone|email|mail|id_card|idcard|id_no|passport|bank_card|card_no|account_no|address)($|_)",
            Pattern.CASE_INSENSITIVE);

    /**
     * 发布前门禁（后端硬校验，页面绕过也生效）：
     *  - 字段引用了停用/不存在的敏感等级 → 拒绝
     *  - 疑似敏感字段（phone/email/id_card…）尚未分级 → 拒绝
     */
    private String checkPublishGate(McTableDO table) {
        List<McColumnDO> columns = columnMapper.selectList(Wrappers.<McColumnDO>lambdaQuery()
                .eq(McColumnDO::getTableId, table.getId()));
        if (CollectionUtils.isEmpty(columns)) {
            return null;
        }
        List<Long> levelIds = columns.stream()
                .map(McColumnDO::getSafetyLevelId)
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.toList());
        if (!levelIds.isEmpty()) {
            List<Long> unavailable = daAssetApiOutService.findUnavailableSensitiveLevelIds(levelIds);
            if (!unavailable.isEmpty()) {
                return "有 " + unavailable.size() + " 个字段引用了已停用或不存在的敏感等级，请先修复分级";
            }
        }
        List<String> suspicious = columns.stream()
                .filter(column -> column.getSafetyLevelId() == null)
                .map(McColumnDO::getColumnName)
                .filter(name -> StringUtils.isNotBlank(name) && SUSPICIOUS_COLUMN_PATTERN.matcher(name).find())
                .collect(Collectors.toList());
        if (!suspicious.isEmpty()) {
            return "疑似敏感字段未分级：" + String.join("、", suspicious);
        }
        return null;
    }

    @Override
    public BatchDeleteCheck<Long> batchDeleteCheck(List<Long> ids) {
        List<McTableDO> list = baseMapper.selectBatchIds(ids);
        int cannotDeleteCount = 0;
        List<Long> canDeleteIds = new ArrayList<>();
        for (McTableDO one : list) {
            if ("1".equals(one.getStatus())) {
                cannotDeleteCount++;
                continue;
            }
            // Check if there is a field reference Check if it is used by data assets (via tableId)
            //boolean hasColumn = columnMapper.existsByTableId(one.getId());
            //boolean usedByAsset = daAssetApiOutService.existsByTableId(one.getId());
            //if (false) {
            //    cannotDeleteCount++;
            //} else {
                canDeleteIds.add(one.getId());
            //}
        }
        return new BatchDeleteCheck<>(cannotDeleteCount, canDeleteIds);
    }

}
