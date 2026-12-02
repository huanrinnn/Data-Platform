# qData Console 工作流闭环检查

> 检查时间：2026-11-09
> 范围：采集 → 元数据 → 发布 → 资产 → 打标/分级 → 质量 → 数据服务 → 申请/授权/调用
> 结论：**单项目 happy path 已能演示；长期/生产使用还差 2 个 P0 闭环缺口。**

---

## 1. 闭环状态总览

| 工作流 | 状态 | 说明 |
|---|---|---|
| 采集 → 元数据 | ✅ 可用 | 采集实例成功、字段新增/变更、人工分级保留 |
| 元数据 → 发布 → 资产 | ✅ 可用 | 发布增量同步字段：新增/更新/退役，保留资产侧分级与数据元绑定 |
| 发布前分级/门禁 | ✅ 可用 | 后端硬校验：疑似敏感字段未分级、停用/缺失等级都会拒绝发布并返回原因 |
| 资产打标 | ✅ 可用 | 单个/批量、追加/覆盖、计数重算、按标签反查资产 |
| 数据安全 | ✅ 可用 | 等级、字段分级、敏感清单；资产预览、查询、导出、数据服务 trial/网关统一脱敏 |
| 数据质量 | ✅ 基本可用 | 5 个任务 / 6 条执行记录；资产详情质量页签按表匹配 |
| 数据服务 | ✅ 主链路可用 | 建 API → 调试 → 发布 → 应用 token → 网关调用 → 日志 → 普通用户试用/申请/审批/自动授权 |
| 变更记录 | ✅ 可用 | 表级/字段级版本、中文说明、存储噪音过滤 |

---

## 2. 已验证的主链路（有实测）

### 2.1 数据服务网关

```text
POST /oauth2/client_token (client_id=10, secret=…)
  → client_token 200
GET /services/v1.0.0/customer/value-rank?client_token=…
  → 200，返回客户排行数据
```

- 网关路径必须带版本：`/services/{apiVersion}{apiUrl}`；
- 不带版本的 `/services/customer/value-rank` → 500「服务不存在/下线/方法不支持」；
- 服务重启后已发布接口的映射会自动恢复（重启后直接调用仍 200）。

### 2.2 普通用户试用

```text
POST /ds/api/trial/12  {}
→ 200，返回客户排行数据
POST /ds/api/trial/999
→ 500，API 不存在或尚未发布
```

### 2.3 开通申请 / 审批 / 自动授权

```text
建应用 → 申请 API 12 → /ds/apiApply/my status=0
→ 管理员通过 → status=2，authorizedApps=1
→ att_client_api_rel 出现 clientId=12、apiId=12（测试数据已清理）
重复申请 → 500「已申请或已开通，请勿重复申请」
```

### 2.4 调用日志归因

- 修复前：网关日志 `caller_id = 0`，普通用户「我的调用」永远为空；
- 修复后：按 `client_token` 反查应用归属人，最新日志 `caller_id = 2`（qData）；
- `GET /ds/apiLog/list?callerId=2` → total=1，普通用户能看到自己的调用。

### 2.5 元数据分级 → 发布继承

```text
元数据字段 phone 设等级 → 发布 → 资产字段 sensitive_level_id=16
再次采集（字段重建）→ 新 phone 字段仍保留等级 16
```

---

## 3. 本轮修复的两个实际阻断

| 问题 | 影响 | 修复 |
|---|---|---|
| 网关地址漏 `apiVersion` | 文档/curl/复制地址全部调不通 | 统一生成 `/services/{version}{apiUrl}` |
| 网关日志调用方固定为 0 | 「我的调用」永远空 | 用 client_token → 应用归属人写入 callerId/callerBy |

---

## 4. P0 已修复（本轮）

### ✅ P0-1 资产字段随元数据同步

`publishFromMcTable`（existing 分支）现在调用 `syncAssetColumnsFromMetadata`：

- 按字段名增/改/退役 `da_asset_column`；
- 保留资产侧已有 `sensitive_level_id` 和数据元绑定；
- 只有资产字段为空时才继承元数据分级；
- 同步后修正 `field_count`。

实测：给 `ods_app_customers` 元数据新增 `vfy_sync_col` 后重新发布，资产 94 字段从 11 → 12，`phone/email/id_card` 原分级未被覆盖。

### ✅ P0-2 后端发布门禁

`publishToAsset` 增加 `checkPublishGate`：

- 字段引用了停用/不存在的敏感等级 → 拒绝；
- 疑似敏感字段（phone / email / id_card …）未分级 → 拒绝；
- 返回 `failed` + `reasons`，前端直接展示原因。

实测：未分级时发布 `ods_app_customers` 返回 `failed=[597]`，原因“疑似敏感字段未分级：phone、email、id_card”；分级后重新发布成功。

### ✅ P1-1 脱敏已覆盖所有数据出口

统一收口到 `SensitiveMaskService`：

- 资产详情「样例数据」：按资产字段分级；
- 数据查询 `executeSqlQuery`：按结果字段名匹配分级后脱敏；
- 查询导出 `exportSqlQueryResult`：与页面查询同源脱敏；
- 数据服务 `/ds/api/trial/{id}`：普通用户试用出口脱敏；
- 数据服务网关 `/services/**`：动态接口返回统一脱敏；
- 管理端接口调试 `/ds/api/serviceTesting`：保留原文，便于管理员排障。

实测：

```text
资产 94 full_name 绑定等级（2-3 位打码）
POST /ds/api/trial/12        → full_name = 杨*
GET  /services/v1.0.0/...    → full_name = 杨*
GET  /da/dataSource/executeSqlQuery → full_name = 张* / 杨* / 陈**
导出 Excel                    → 200，3.7 KB
```

### P1-2 数据服务能力边界

- 只支持 SQL 脚本模式；
- 无网关限流/熔断；
- 审批通过无站内信/邮件；
- 已有 API 的 `description` 可能为空（新建已强制填写）。

### P2 其他

- 质量任务、血缘未做本轮回归；
- 权限细化/项目隔离仍延后；
- 菜单管理中的类目页被收进页面抽屉，管理员需从「管理服务」进入。

---

## 5. 可用性结论

| 场景 | 是否可用 |
|---|---|
| 内部演示：采集 → 发布 → 打标/分级 → 质量 | ✅ |
| 内部演示：建 API → 发布 → 应用调用 → 日志 | ✅ |
| 普通用户：浏览服务、试用、申请、看自己的调用 | ✅ |
| 源表持续变更后的资产同步 | ✅ 已补 |
| 直接调 API 绕过发布门禁 | ✅ 已阻止（疑似敏感/失效等级） |
| 生产安全要求（查询/导出/接口脱敏） | ✅ 已接统一脱敏 |

---

## 6. 复现命令

```powershell
# 前端三件套
cd D:\qData-develop\qdata-console
npx vue-tsc --noEmit ; npx vitest run ; npx vite build

# 网关（需应用 token）
POST /oauth2/client_token  grant_type=client_credentials&client_id=10&client_secret=…
GET  /services/v1.0.0/customer/value-rank?client_token=…

# 试用 / 申请 / 审批
POST /ds/api/trial/12
POST /ds/apiApply
POST /ds/apiApply/approve/{id}
GET  /ds/apiApply/my
```
