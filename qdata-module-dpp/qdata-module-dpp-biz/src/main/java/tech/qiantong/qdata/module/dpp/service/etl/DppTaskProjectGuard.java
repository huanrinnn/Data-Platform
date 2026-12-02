/*
 * Copyright © 2025-present Jiangsu Qiantong Technology Co., Ltd.
 *
 * This file is part of qData Data Middle Platform (Open Source Edition).
 *
 * qData is licensed under Apache License 2.0 with additional qData terms.
 */

package tech.qiantong.qdata.module.dpp.service.etl;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import tech.qiantong.qdata.common.core.domain.model.LoginUser;
import tech.qiantong.qdata.common.exception.ServiceException;
import tech.qiantong.qdata.common.utils.SecurityUtils;
import tech.qiantong.qdata.common.utils.StringUtils;
import tech.qiantong.qdata.module.att.api.project.IAttProjectApi;
import tech.qiantong.qdata.module.att.api.project.dto.AttProjectRespDTO;
import tech.qiantong.qdata.module.dpp.dal.dataobject.etl.DppEtlTaskDO;
import tech.qiantong.qdata.module.dpp.dal.mapper.etl.DppEtlTaskMapper;

import javax.annotation.Resource;
import java.util.List;

/**
 * 数据开发/集成任务的「项目归属」鉴权。
 *
 * <p>方法级权限（{@code @PreAuthorize}）只能回答"这个角色能不能改任务"，
 * 回答不了"能不能改这个项目里的任务" —— 服务层全是按传入 id 直接操作，
 * 任何拿到 id 的登录用户都能删别人项目的任务。这里补上归属校验：
 * 任务所属项目必须在当前用户的项目列表里。
 *
 * <p>放行规则：
 * <ul>
 *   <li>没有登录态：Quartz 调度、内部调用（此时用户维度的鉴权本来就不适用）</li>
 *   <li>超级管理员（userId=1）</li>
 *   <li>任务没有项目归属（历史数据 project_id 为空）</li>
 *   <li>项目查询本身失败：只记告警不拦截，避免一次 DB 抖动把所有任务都锁死</li>
 * </ul>
 *
 * @author qdata
 */
@Slf4j
@Component
public class DppTaskProjectGuard {

    @Resource
    private IAttProjectApi attProjectApi;

    @Resource
    private DppEtlTaskMapper dppEtlTaskMapper;

    /**
     * 按任务 id 校验归属。
     *
     * @param taskId 任务 id
     * @param action 动作名（用于提示文案，如"删除"）
     */
    public void assertTaskAccess(Long taskId, String action) {
        if (taskId == null) {
            return;
        }
        LoginUser loginUser = currentLoginUser();
        if (loginUser == null || SecurityUtils.isAdmin(loginUser.getUserId())) {
            return;
        }
        DppEtlTaskDO task = dppEtlTaskMapper.selectById(taskId);
        if (task == null) {
            // 任务不存在的情况交给后续业务逻辑报"任务不存在"
            return;
        }
        assertProjectAllowed(loginUser.getUserId(), task.getProjectId(), action);
    }

    /**
     * 按任务对象校验归属。
     *
     * @param task   任务
     * @param action 动作名
     */
    public void assertTaskAccess(DppEtlTaskDO task, String action) {
        if (task == null) {
            return;
        }
        LoginUser loginUser = currentLoginUser();
        if (loginUser == null || SecurityUtils.isAdmin(loginUser.getUserId())) {
            return;
        }
        assertProjectAllowed(loginUser.getUserId(), task.getProjectId(), action);
    }

    /**
     * 新建任务前的项目校验：只能把任务建在自己有权限的项目里。
     *
     * <p>新建接口直接采用请求体里的 projectId/projectCode，不校验就能往别人的项目里写任务，
     * 之后虽然读/改/删会被拦，但脏数据已经落库了。
     *
     * @param projectId   请求里的项目 id（可为空）
     * @param projectCode 请求里的项目编码（projectId 为空时用它反查）
     * @param action      动作名
     */
    public void assertProjectAccess(Long projectId, Long projectCode, String action) {
        LoginUser loginUser = currentLoginUser();
        if (loginUser == null || SecurityUtils.isAdmin(loginUser.getUserId())) {
            return;
        }
        Long byId = projectId;
        Long byCode = null;
        if (projectCode != null) {
            try {
                byCode = attProjectApi.getProjectIdByProjectCode(String.valueOf(projectCode));
            } catch (Exception e) {
                log.warn("按项目编码反查项目 id 失败，跳过项目归属校验：projectCode={}, error={}",
                        projectCode, e.getMessage());
                return;
            }
            if (byCode == null) {
                // 编码查不到对应项目：继续用请求里的 projectId 也没法确认调度目标，直接拒绝
                throw new ServiceException("项目编码不存在：" + projectCode + "，无法" + action + "任务", 400);
            }
        }
        if (byId != null && byCode != null && !byId.equals(byCode)) {
            // id 与 code 指向不同项目时，本地校验查的是 id、后续调度用的却是 code，
            // 会出现"校验一个项目、操作另一个项目"的越权缝隙
            throw new ServiceException("项目 ID 与项目编码不一致（" + byId + " / " + projectCode
                    + "），请刷新项目上下文后重试", 400);
        }
        Long resolved = byId != null ? byId : byCode;
        if (resolved == null) {
            return;
        }
        assertProjectAllowed(loginUser.getUserId(), resolved, action);
    }

    /**
     * 校验「编辑已有任务」的功能权限。
     *
     * <p>创建类接口只要求 add 权限，但带 id 时会走更新分支；只有 add 没有 edit 的用户
     * 可以通过这条路改别人的任务。这里在更新分支额外验证 edit 权限。
     *
     * @param action 动作名
     */
    public void assertEditPermission(String action) {
        LoginUser loginUser = currentLoginUser();
        if (loginUser == null || SecurityUtils.isAdmin(loginUser.getUserId())) {
            return;
        }
        if (SecurityUtils.hasPermi("dpp:integratioTask:edit") || SecurityUtils.hasPermi("dpp:developTask:edit")) {
            return;
        }
        log.warn("缺少编辑权限却被要求修改任务：userId={}, action={}", loginUser.getUserId(), action);
        throw new ServiceException("无权" + action + "已有任务（缺少任务编辑权限）", 403);
    }

    /**
     * 项目是否属于当前用户。
     */
    private void assertProjectAllowed(Long userId, Long projectId, String action) {
        if (projectId == null) {
            return;
        }
        List<AttProjectRespDTO> projects;
        try {
            projects = attProjectApi.getProjectsByUser(userId);
        } catch (Exception e) {
            log.warn("查询用户项目列表失败，跳过项目归属校验：userId={}, projectId={}, error={}",
                    userId, projectId, e.getMessage());
            return;
        }
        boolean allowed = false;
        if (projects != null) {
            for (AttProjectRespDTO project : projects) {
                if (project != null && projectId.equals(project.getId())) {
                    allowed = true;
                    break;
                }
            }
        }
        if (!allowed) {
            log.warn("越权访问被拒绝：userId={}, projectId={}, action={}", userId, projectId, action);
            // 明确返回 403：前端据此提示"无权操作"，而不是当成系统错误重试
            throw new ServiceException("无权" + action + "该项目的任务：请切换到有权限的项目，或让项目管理员把你加入「成员角色管理」并分配角色", 403);
        }
    }

    /** 取当前登录用户；未登录（调度器/内部调用）返回 null */
    private LoginUser currentLoginUser() {
        try {
            return SecurityUtils.getLoginUser();
        } catch (Exception e) {
            return null;
        }
    }
}
