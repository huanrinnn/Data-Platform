# qData 项目下一会话提示词

你是 qData 数据中台项目的后续开发 Agent。请在开始前先阅读本文件，并以当前代码和数据库实际状态为准，不要直接沿用旧结论。

## 1. 工作目录与运行环境

- 工作目录：`D:\qData-develop`
- 前端：`qdata-console`，Vue 3 + TypeScript + Vite + Tailwind + Naive UI + `@phosphor-icons/vue`
- 旧前端：`qdata-ui`，只作参考，不再新增功能
- 后端：Spring Boot 2.5.15，多模块 Maven 项目
  - `qdata-module-mc`：元数据 / 采集
  - `qdata-module-att`：基础配置 / 规则
  - `qdata-module-da`：数据资产 / 数据源
  - `qdata-module-ds`：数据服务
  - `qdata-module-dpp`：数据开发 / 数据集成 / 质量
  - `qdata-module-system`：系统管理
  - `qdata-server`：启动模块，产物 `qdata-server/target/qdata-server.jar`
- 后端端口：`8080`
- 前端开发端口：`82`
- MySQL：`127.0.0.1:3306`
  - 平台库：`qdata`
  - 业务测试库：`qdata_platform_ods`、`dirty_test`
- Redis：`127.0.0.1:16379`，密码 `J98%FHF#9h@e88h9fre9`
- 登录账号：`admin` / `qData` / `zzh`，密码均为 `qData123`
- 验证码在 Redis 的 `captcha_codes:{uuid}`

## 2. 项目与业务对象

| 项目 | ID | Code |
|---|---:|---|
| 默认项目组 | 1 | `141883958809440` |
| 默认项目组1 | 4 | `1787669923790149` |

**注意：用户说“项目 1”通常指默认项目组1，即项目 ID 4。不要把项目 ID 1 和项目名称里的“1”混淆。**

主要数据源：

| ID | 名称 | 库 | 项目 |
|---:|---|---|---|
| 12 | `virtual_app` | 3307 | 项目1 |
| 13 | `platform_ods_3306` | `qdata_platform_ods` | 项目1 |
| 40 | `测试1` | `dirty_test` | 项目4 |
| 45 | `平台库` | `qdata_platform_ods` | 项目4，用户创建 |

不要在项目4重复创建数据源；用户创建的 `平台库`（45）必须保留。数据源重复显示通常是因为错误地把已有数据源加绑到另一个项目。

## 3. 已完成的主要能力

### 3.1 前端

- 新前端 `qdata-console` 已覆盖资产、质量、元数据、采集、数据开发、数据服务等主要页面。
- 标准数据元页面分页修复：`NDataTable` 改为接收完整 `filtered` 数据，避免先手动 slice 再被表格二次分页。
- 资产详情支持字段绑定数据元、按数据元生成质量任务。
- 项目切换后，资产、质量任务、元数据、采集任务/实例、变更记录等按当前项目刷新。

### 3.2 项目隔离

已实现按项目隔离：

- 数据资产：`da_asset_project_rel`
- 质量任务：`project_id / project_code`
- 数据源：`da_datasource_project_rel`
- 元数据表：`mc_table.project_id/project_code`
- 采集任务：`mc_task.project_id/project_code`
- 采集实例：`mc_task_instance.project_id/project_code`
- 表变更记录：`mc_table_log.project_id/project_code`
- 字段变更记录：`mc_column_log.project_id/project_code`

前端统一使用 `useProjectStore()`：

```ts
project.currentId
project.currentCode
```

列表请求传 `projectId + projectCode`，切换项目时自动 fetch；没有当前项目时不请求全量数据。

相关迁移脚本：

- `sql/mysql/metadata_project_isolation.sql`
- `sql/mysql/collection_project_isolation.sql`
- `sql/mysql/metadata_change_log_project_isolation.sql`

### 3.3 元数据 / 采集

- 元数据台账、采集任务、采集实例、表级/字段级变更记录都按项目隔离。
- 新建采集任务时继承数据源所属项目；实例继承任务项目。
- 元数据表发布同步到资产时，同名字段应更新而不是重复插入。
- 已修复 `syncAssetColumnsFromMetadata`：发现同名字段重复时清理重复行，避免字段重复、质量规则重复。
- 源资产 99–103 的历史重复字段已清理：
  - dim_product 10
  - dim_user 13
  - app_log 5
  - order_item 7
  - payment 6

### 3.4 DWD 数据加工任务

原则：

```text
dwd_原表名
字段与源表 1:1 同名
执行任务时由任务自己建表
只清洗字段值/类型，不新增业务字段、不删除字段、不改名
```

当前 5 个任务：

| 任务 ID | 任务名 | 执行时创建 |
|---:|---|---|
| 999080 | `dwd_dim_user` | `dwd_dim_user` |
| 999081 | `dwd_dim_product` | `dwd_dim_product` |
| 999082 | `dwd_app_log` | `dwd_app_log` |
| 999083 | `dwd_order_item` | `dwd_order_item` |
| 999084 | `dwd_payment` | `dwd_payment` |

任务 SQL 形态：

```sql
DROP TABLE IF EXISTS dwd_xxx;
CREATE TABLE dwd_xxx (...);
INSERT INTO dwd_xxx (...)
SELECT 清洗后的字段
FROM 源表;
```

**重要：不要由 Agent 手工重建 DWD 物理表。** 必须修改加工任务 SQL，由用户执行任务来建表。Agent 可以验证 SQL、检查日志，但不要替代任务执行建表。

DWD 字段必须是：

- `dwd_dim_user`：`user_id, user_name, gender, birthday, mobile, email, id_card, province, register_time, update_time, is_vip, status, ext_json`
- `dwd_dim_product`：`product_id, product_name, category, brand, price, cost, stock, unit, is_deleted, create_time`
- `dwd_app_log`：`log_id, user_id, event_time, event_type, raw_json`
- `dwd_order_item`：`id, order_id, product_id, product_name, qty, unit_price, amount`
- `dwd_payment`：`payment_id, order_id, pay_amount, pay_status, pay_channel, pay_time`

不要再出现：

- `event_id`、`device_code`、`customer_id` 等擅自改名字段；
- 源表没有的 `temperature/battery_pct/longitude/latitude`；
- 额外 `cleaned_at` 字段。

### 3.5 数据元

- 标准数据元共 80 个。
- 已给所有数据元补「字段非空校验」`NOT_NULL_VALIDATION` 规则，脚本 `sql/mysql/data_elem_nonnull_rules.sql`。
- DWD 资产字段需要按字段名绑定对应数据元，保持 1:1，不要绑错同名字段。
- 数据元绑定关系表：`dp_data_elem_asset_rel`，字段 id 是 `longtext`，插入时注意字符串/数字兼容。

### 3.6 质量任务

- 批量生成质量任务的前端在 `AssetCatalogView.vue`。
- 生成时必须带当前项目：
  ```ts
  projectId: project.currentId
  projectCode: project.currentCode
  ```
  否则任务落库 `project_id=null`，列表按项目过滤后就“生成后消失”。
- `buildQualityRule` 必须按单字段生成：
  ```ts
  buildQualityRule(code, [columnName], {})
  ```
  不能传 `allColumns`，否则一条字段规则会检查整张表，问题数被重复放大。
- 当前批量生成只支持 `NOT_NULL_VALIDATION`；其他规则执行器可能写 `problem_total=-1`，不要盲目放开。
- 质量分主要反映非空/完整性，不等于“清洗质量”。清洗会把非法值置 NULL，因此 DWD 非空分可能低于 ODS；解释时要说明口径，不要声称清洗后分数必然更高。

## 4. 数据血缘

已修复两个关键问题：

1. 同步节点里的 `readerDatasource / writerDatasource` 已经是 JSON 对象，不能再用 `String.valueOf(map)` 当 JSON 解析。后端需要同时支持 `Map` 和 JSON 字符串。
2. Neo4j Table 节点身份必须包含 `dbName`，即：
   ```text
   tableName + datasourceHostPort + dbName
   ```
   否则 `dirty_test.app_log` 与 `qdata_platform_ods.app_log` 会合并成同一个节点。

验证过的链路：

```text
dirty_test.app_log
  → app_log同步（999068）
  → qdata_platform_ods.app_log
  → dwd_app_log 加工任务（999082）
  → qdata_platform_ods.dwd_app_log
```

历史同步任务不会自动补血缘，需要重新执行一次。只有成功执行后才会记录：

```text
读表 → 同步任务 → 写表
```

## 5. 关键踩坑清单

### 5.1 SQL / 编码

- 任务 SQL 中不要直接写中文常量。PowerShell 5.1 / MySQL 写入时可能把中文写坏，后端解析报：
  ```text
  unclosed str. pos ..., token LITERAL_INT
  ```
- 推荐：
  - 任务 SQL 保持纯 ASCII；或
  - 中文值用 `CONVERT(0x... USING utf8mb4)` 写入；或
  - 用 Python/UTF-8 文件生成。
- PowerShell 双引号中的 `$`、反引号、引号容易破坏 SQL；优先用单引号 here-string 或 hex。
- 执行 MySQL 命令时密码放 `$env:MYSQL_PWD`，不要把密码拼进命令行。

### 5.2 日期清洗

- MySQL `STR_TO_DATE('1990/02/30', ...)` 会抛错，不会返回 NULL。
- 必须先用正则 + 月份/当月最大天数校验，再调用 `STR_TO_DATE`。
- 支持格式：`yyyy-MM-dd`、`yyyy/MM/dd`、`yyyy.MM.dd`、`yyyyMMdd`、ISO、10 位时间戳。
- 多格式不要用 `COALESCE(STR_TO_DATE(...格式1), STR_TO_DATE(...格式2))`，格式不匹配会先抛错；应按正则分支选择格式。

### 5.3 资产 / 数据元

- 资产重新发布会创建新的 `da_asset` 行，旧资产可能变成 `del_flag=1`；绑定数据元前必须查 `del_flag=0` 的当前资产 ID。
- 可能出现同名资产新旧两份；旧 ID 上绑的数据元在新资产上不生效。
- 资产字段重复通常来自发布同步并发/重复插入；必须按 `asset_id + column_name` 去重，并处理绑定关系。
- 绑定关系要同时带 `asset_id + column_id + column_name + table_name`，只带名称容易绑到旧字段。

### 5.4 项目隔离

- 只在前端筛选不算隔离，后端 Mapper 必须按 `project_id/project_code` 过滤。
- 新增项目隔离时，历史数据要按数据源/任务/表回填，不能只加字段。
- 质量任务、采集实例、变更记录这类“派生数据”最容易漏项目字段。
- 发布资产时不能简单继承数据源所有项目，否则共享数据源会导致资产串项目；当前按数据源项目关系继承，需注意共享场景。

### 5.5 质量任务

- 生成任务时漏 `projectId` → 任务不可见。
- 一条字段规则检查整表 → 问题数放大、分数异常。
- 清洗置 NULL → 非空分下降；不要把它当成“清洗失败”。
- 源表没有的字段不要做非空规则；全空字段会严重拉低分数。

### 5.6 血缘

- 只修 `LineageRecorder` 不够，查询侧 `TableRepository / LineageDataService` 的匹配条件必须同步加 `dbName`。
- 同步任务源/目标同表名、同 host:port 时，必须靠 dbName 区分。
- 血缘登记失败不会影响任务成功，所以日志里可能只有 warn；要查任务日志中的 `Lineage recorded/skipped`。
- 历史任务重跑才会补历史血缘。

## 6. 开发 / 验证规范

### 前端

```powershell
cd D:\qData-develop\qdata-console
npx vue-tsc --noEmit
npx vitest run
```

构建前必须设置可写临时目录：

```powershell
New-Item -ItemType Directory -Force -Path D:\qData-develop\.tmp-esbuild | Out-Null
$env:TEMP = 'D:\qData-develop\.tmp-esbuild'
$env:TMP  = 'D:\qData-develop\.tmp-esbuild'
npx vite build
```

验收标准：

- `vue-tsc` 0 错误
- `vitest` 全绿（当前 19 个文件 / 163 条）
- `vite build` 成功
- 改 UI 后刷新现有页面验证，不另起服务器

### 后端

```powershell
cd D:\qData-develop
mvn -o -B -q -pl <module> install -DskipTests
mvn -o -B -q -pl qdata-server clean package -DskipTests
```

重启后端：

```powershell
$conn = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
if ($conn) { taskkill /PID $conn.OwningProcess /F }
Start-Process -FilePath 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot\bin\java.exe' `
  -ArgumentList '-jar','qdata-server\target\qdata-server.jar' `
  -WorkingDirectory 'D:\qData-develop' `
  -RedirectStandardOutput 'D:\qData-develop\logs\backend-restart.log' `
  -RedirectStandardError 'D:\qData-develop\logs\backend-restart-err.log' `
  -WindowStyle Hidden
```

等待 `http://127.0.0.1:8080/captchaImage` 返回 200。

Maven 在后端编译/打包时通常需要更高文件权限；如果沙箱拦截，按权限提示单独放行，不要绕过。

## 7. 工作方式要求

- 先查数据库、接口、代码，再下结论；不要凭记忆假设字段或 ID。
- 涉及项目隔离、资产字段、质量任务、血缘时，必须检查 `del_flag`、当前有效资产 ID、当前项目。
- 不要手工重建 DWD 表；改任务 SQL。
- 不确定 DWD 字段时，先对比源表 `SHOW COLUMNS` 和资产字段，保持 1:1。
- 破坏性数据操作前先确认目标库、项目、资产、任务 ID；只创建/清理 `vfy%` 测试数据。
- 修改后自己跑类型检查、测试、构建或后端编译，不要只描述改动。
- 用户指出错误时先复核证据，承认事实，不辩解；修复后给出具体验证结果。

## 8. 当前已知遗留

- 5 个 DWD 加工任务已经是“任务执行时 DROP/CREATE/INSERT”；**Agent 不要手工重建 DWD 表**。以实际表结构为准，若任务尚未执行，先让用户执行任务再继续。
- 旧的质量任务和旧执行日志仍可能引用旧字段；DWD 表结构变化后应删除/重新生成质量任务。
- 历史同步任务需要重跑才能补血缘。
- 其他资产可能还有发布重复字段，需要时继续按 `asset_id + column_name` 审计。
- 元数据/资产发布同步逻辑已加去重，但复杂并发发布仍需观察。

## 9. 推荐下一步

1. 确认 5 个 DWD 任务执行成功，物理表字段与源表 1:1。
2. 重新采集/发布 5 个 DWD 表，刷新资产字段。
3. 按同名字段重新绑定数据元。
4. 删除旧质量任务，按新字段重新生成并执行。
5. 重跑同步任务，确认资产血缘显示源表 → 同步任务 → 目标表。
