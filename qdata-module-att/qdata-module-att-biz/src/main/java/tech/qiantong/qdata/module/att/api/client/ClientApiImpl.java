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

package tech.qiantong.qdata.module.att.api.client;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.springframework.stereotype.Service;
import tech.qiantong.qdata.common.utils.object.BeanUtils;
import tech.qiantong.qdata.module.att.api.client.dto.AttClientRespDTO;
import tech.qiantong.qdata.module.att.dal.dataobject.client.AttClientApiRelDO;
import tech.qiantong.qdata.module.att.dal.dataobject.client.AttClientDO;
import tech.qiantong.qdata.module.att.service.client.IAttClientApiRelService;
import tech.qiantong.qdata.module.att.service.client.IAttClientService;

import javax.annotation.Resource;
import java.util.Date;
import java.util.List;

/**
 * Client API Implementation
 * @author Ming
 */
@Service
public class ClientApiImpl implements ClientApi {

    @Resource
    private IAttClientService clientService;

    @Resource
    private IAttClientApiRelService clientApiRelService;

    @Override
    public AttClientRespDTO getClient(Long id) {
        return BeanUtils.toBean(clientService.getAttClientById(id), AttClientRespDTO.class);
    }

    @Override
    public int grantApiToUserApps(Long userId, Long apiId, Date startTime, Date endTime) {
        if (userId == null || apiId == null) {
            return 0;
        }
        List<AttClientDO> clients = clientService.list(Wrappers.<AttClientDO>lambdaQuery()
                .eq(AttClientDO::getCreatorId, userId)
                .eq(AttClientDO::getDelFlag, false));
        if (clients == null || clients.isEmpty()) {
            return 0;
        }
        int granted = 0;
        for (AttClientDO client : clients) {
            Long exists = clientApiRelService.count(Wrappers.<AttClientApiRelDO>lambdaQuery()
                    .eq(AttClientApiRelDO::getClientId, client.getId())
                    .eq(AttClientApiRelDO::getApiId, apiId));
            if (exists != null && exists > 0) {
                continue;
            }
            AttClientApiRelDO rel = new AttClientApiRelDO();
            rel.setClientId(client.getId());
            rel.setApiId(apiId);
            rel.setPvFlag("1");
            rel.setStartTime(startTime);
            rel.setEndTime(endTime);
            rel.setStatus("1");
            rel.setValidFlag(true);
            rel.setDelFlag(false);
            clientApiRelService.save(rel);
            granted++;
        }
        return granted;
    }
}
