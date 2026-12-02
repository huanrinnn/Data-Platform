# qData Console — 接口驱动的前端重设计方案

> 目标：**后端与旧前端 `qdata-ui` 全程只读不动**，从接口层重新设计每一个界面。
> 本文件是设计与工程约束的唯一基线，落地代码见 `qdata-console/`。

---

## 1. 为什么可以完全不动后端

导航与路由不是前端写死的，而是后端 `GET /getRouters` 返回 `system_menu` 树：

```jsonc
{ "path": "sys/system/user/index", "component": "sys/system/user/index",
  "meta": { "title": "用户管理", "icon": "user-3-line" } }
```

`component` 字段是一个**视图路径字符串**。旧壳用 `import.meta.glob('views/**/*.vue')` 把它匹配到文件；
新壳放一张显式注册表（`src/router/view-registry.ts`）把它匹配到**新设计的页面组件**。

因此：

| 能力 | 是否改动后端 | 说明 |
|---|---|---|
| 菜单树 / 目录层级 / 排序 / 显隐 | ❌ 不改 | 直接消费 `getRouters` |
| 角色 → 菜单/按钮权限 | ❌ 不改 | `getInfo` 返回 `permissions[]`，`v-permi` 消费 |
| URL 结构 | ❌ 不改 | 路由 path 仍由后端 `path` 字段拼出 |
| 页面视觉与布局 | ✅ 全新 | 100% 重画，不复刻旧版布局 |
| 未迁移页面 | — | 渲染 `NotMigratedView`，显式暴露旧组件路径 |

**收益**：可以一页一页替换、随时可上线、随时可回滚；运营在「菜单管理」里改的仍然生效。

---

## 2. 后端隐式契约（必须照样实现，否则接口会静默失败）

| 契约 | 实现位置 | 依据 |
|---|---|---|
| `Authorization: Bearer <token>` | `src/api/client.ts` | 旧壳 request.js 第 51 行 |
| `accept-language: zh_CN` | 同上 | 后端据此解析 i18n 消息 |
| 统一响应 `AjaxResult{code,msg,data}` | `src/api/types.ts` | `qdata-common/.../AjaxResult.java` |
| 分页响应 `TableDataInfo{total,rows,code,msg}` | 同上 | `qdata-common/.../TableDataInfo.java` |
| 分页参数 `pageNum/pageSize/orderByColumn/isAsc` | `src/composables/useTable.ts` | `PageDomain.java` |
| GET 参数 `a[0]=` / `obj[k]=` 序列化 | `src/api/client.ts` | 后端 `@RequestParam` list 绑定 |
| `code === 401` → 清会话回登录 | 同上（硬跳转 `/login`） | 旧壳行为一致 |
| PUT/DELETE → POST + `X-HTTP-Method-Override` | 同上（`VITE_METHOD_OVERRIDE`） | 政务内网开关 |
| blob 下载 + JSON 错误体兜底 | `download()` 同上 | 导出接口返回二进制 |
| 通用口令 `qData123` | 登录页文案 | `application.yml: universalPassword` |

---

## 3. 设计系统

风格取向：**Soft UI Evolution + Data-Dense Dashboard**（variance 4/10、motion 3/10、density 8/10）。

### 3.1 颜色令牌

| 语义 | 浅色 | 用途 |
|---|---|---|
| `brand-700` | `#1E40AF` | 主操作、选中态、品牌 |
| `brand-600` | `#2563EB` | hover |
| `accent-500` | `#D97706` | 仅用于需要注意的标记，不做主色 |
| `bg-page` | `#F8FAFC` | 页面底色 |
| `bg-card` | `#FFFFFF` | 卡片/表格 |
| `border` | `#E2E8F0` | 分隔线 |
| `text-primary` | `#0F172A` | 正文（对比度 ≥ 4.5:1） |
| `text-tertiary` | `#64748B` | 说明文字 |
| `success/warning/danger/info` | `#059669 / #D97706 / #DC2626 / #2563EB` | 状态 |

深色模式走 `.dark` 类，**逐色独立校准**（不是把浅色调反转），正文对比度同样 ≥ 4.5:1。

> 反模式（明确不做）：紫色/粉色渐变、Emoji 当结构图标、纯装饰动效。

### 3.2 字体

- 正文：`Inter` → `Noto Sans SC` → `PingFang SC`（中文回退）
- 数字/ID/代码/指标：`Fira Code`（`font-variant-numeric: tabular-nums`，保证表格列对齐）
- 类型刻度（密集）：11/12/13/14/15/17/20/24px

### 3.3 间距与圆角

`2 / 4 / 8 / 12 / 16 / 24 / 32`；圆角 `6 / 8 / 10 / 12`；卡片阴影三级 `card / raised / overlay`。

### 3.4 状态完备（每个页面都必须有）

加载（骨架或 Spin）· 空（`EmptyState` + 下一步动作）· 错误（`errorText` + 重试按钮）· 禁用（权限不足时按钮不渲染，而不是点击后报错）。

---

## 4. 工程结构

```
qdata-console/
├── src/
│   ├── api/
│   │   ├── client.ts          # axios + 后端契约（token/语言/序列化/401/下载）
│   │   ├── types.ts           # AjaxResult / TableDataInfo / PageQuery
│   │   ├── feedback.ts        # 请求层 → Naive UI 消息桥
│   │   └── system/            # 按后端模块镜像的接口封装
│   ├── composables/useTable.ts # 列表页状态机（筛选+分页+加载+错误）
│   ├── layouts/               # 新布局：侧边导航 + 顶栏（面包屑来自后端菜单树）
│   ├── router/
│   │   ├── index.ts           # 守卫：token → getInfo → getRouters → addRoute
│   │   └── view-registry.ts   # ★ 后端 component → 新页面（唯一接缝）
│   ├── stores/                # auth / permission / dict / ui
│   ├── styles/tokens.css      # 设计令牌（唯一颜色来源）
│   └── views/                 # 按业务域组织的新页面
└── docs/qdata-console/system-api-spec.md  # 接口→页面规格（并行产出）
```

### 新增一个页面（标准三步）

1. 在 `views/<域>/<页>/` 写新组件，用 `useTable` + `PageHeader` + `EmptyState` + `StatusTag`。
2. 在 `api/<域>/` 补齐该页用到的接口（严格按 `docs/api-inventory.csv` 的路径与包体）。
3. 在 `view-registry.ts` 加一行映射，例如：

```ts
'sys/system/role/index': () => import('@/views/system/role/RoleListView.vue'),
```

无需碰路由、菜单、权限、后端。

---

## 5. 运行

```bash
cd qdata-console
npm install
npm run dev          # http://localhost:82 ，/api 代理到 localhost:8080
```

旧壳 `qdata-ui` 仍在 `:81` 运行，两者可并排对比；登录态互不影响（token 键名不同）。

默认账号：`qData / qData123`（后端通用口令同为 `qData123`）。

---

## 6. 进度

| 阶段 | 范围 | 状态 |
|---|---|---|
| 地基 | 请求层 / 鉴权 / 守卫 / 新布局 / 菜单注册表 / 兜底页 / 设计令牌 / CRUD 骨架 | ✅ |
| system 系统管理 | 用户、部门、岗位、角色（含数据权限·分配用户）、菜单、字典（含字典数据）、参数、公告 | ✅ 8 页 |
| system 监控 | 操作日志、登录日志、在线用户、定时任务（含任务日志）、服务监控、缓存监控、缓存列表 | ✅ 7 页 |
| system 工具 | 代码生成、系统接口（OpenAPI） | ✅ 2 页 |
| 其它 | 登录页、工作台、个人中心、403/404、未迁移占位 | ✅ |
| **system 小计** | **17 个后端菜单页 + 3 个自带页** | **✅** |
| dpp 数据研发 · 基础 | 数据源（含项目绑定、试连）、集成任务类目、数据开发类目 | ✅ 3 页 |
| dpp 数据研发 · 任务 | 集成任务、开发任务（同一套 `etlTask` 接口，按 `type` 区分；立即执行/上下线/复制/改 cron） | ✅ 2 页 |
| dpp 数据研发 · 新建同步任务（P0 向导） | 读取 → 字段映射 → 写入三段式，产出「1 读 + 1 写 + 2 边」的 DataX 任务，已实测跑通落库 | ✅ |
| dpp 数据研发 · 数据加工 | 与「数据同步」同级：**可视化配置**（勾字段 + 选加工方式：改列名/拼接/值映射/空值替换/常量/整行去重），SQL 由 `build-process-sql.ts` 自动生成；目标表支持「新建表」与「写入已有表」；已实测产出新表且派生列正确 | ✅ |
| dpp 数据研发 · 新建开发任务 | 单 SQL 节点（`componentType=1` / `taskParams.componentType=51`），本地 Quartz + JDBC 执行；已实测创建并跑通 | ✅ |
| dpp 数据研发 · 成员角色管理 | 项目成员（列表/新增带角色/移除）+ 项目角色（CRUD/启停/数据范围）；已实测增删还原 | ✅ |
| dpp 数据研发 · 任务详情 / 编辑 | 详情含节点明细、字段映射、最近执行；编辑复用同一向导回填（`updateQuery` → `updateEtlTask`，已上线任务先下线） | ✅ |
| dpp 数据研发 · 运维 | 任务实例（**两个旧入口合并为一页**：后端不按任务类型过滤，旧壳两页数据相同） | ✅ 1 页 |
| dpp 数据研发 · 项目资产 | 与「数据资产」重复，按菜单策略隐藏，能力合并进资产地图的项目范围筛选 | ⏸ 已裁剪 |
| dpp 数据研发 · 成员角色 | 项目成员 + 项目角色（数据权限、分配用户） | ⏳ |
| 后续模块 | att → da → dp → dm → mc → ds → ai | ⏳ |

### dpp 联调实测要点

- **项目上下文是硬前提**：`getDaDatasourceDppPage` 等接口在 `projectCode` 为空时**直接返回空页**（不报错、不提示）。
  实测同一接口：不带参数 `rows=0`，带 `projectCode=141883958809440` → `rows=2`。
  现在由 `stores/project.ts` 统一持有，顶栏有项目切换器，路由守卫在建路由后加载；
  需要按项目取数的页面 `watch(() => project.currentId)` 重新拉取。
- **默认项目的选择规则**：后端按创建时间倒序返回，第一项可能是新建的空项目
  （实测 `id=4` 空、`id=1` 有数据），所以默认取 **id 最小的项目**，而不是列表第一项。
- **响应形态第三种**：`/da/dataSource/dpp/list`、`/dpp/etlTask/list`、`/dpp/etlTaskInstance/list`、
  `/att/projectUserRel/list`、`/att/project/list` 都是 `{ code, msg, data: { rows, total } }`（CommonResult + PageResult）。
  已在 `useTable` 内用 `pageOf()` 统一归一化，页面无需关心。
- 类目接口 `/att/taskCat/list`、`/att/dataDevCat/list` 返回 `data` **扁平数组**（不分页），前端按 `parentId` 组树。
- `qdata-ui` 里的 `/dpp/datasource/*` 接口在当前后端**不存在**（实测 404，且不在 `api-inventory.csv` 内），
  属遗留前端引用；数据研发的数据源应走 `/da/dataSource/*`。
- 权限码大小写不统一，需按后端原样使用：`da:dataSource:list`（大写 S）但按钮是
  `da:datasource:add/edit/remove`（小写 s）。
- 实测数据量：集成任务 8 条、开发任务 9 条、任务实例 40 条、项目 2 个（id=1 有 2 个研发数据源）、集成类目 1 个。

### dpp 的六个易错点（已踩过，勿再踩）

| 事项 | 结论（均有实测证据） |
| --- | --- |
| **任务类型枚举** | `1` 离线集成 / `2` 实时 / **`3` 数据开发** / `4` 作业。开发任务页必须传 `type=3`，传 2 会得到 0 条 |
| **列表接口** | 用 `GET /dpp/etlTask/getDppEtlTaskPage`（与旧壳一致，会 join 类目/调度/最近实例）。`/dpp/etlTask/list` 走另一条 SQL，行数可能不同 |
| **新增任务必须带 `crontab`** | 建任务用 `POST /dpp/etlTask/createEtlTaskFront`（草稿态 status=-1）。后端写 `dpp_etl_scheduler` 时 `cron_expression` 是 NOT NULL 且无默认值，**不传 cron 直接 500**。`createEtlTask` 不是"新建"，它需要已存在的 id（用于加节点） |
| **数据源启用状态** | 就是 `validFlag` 布尔值，没有独立的 status 字段。停用的源在 dpp 列表里仍可见但不可被任务引用，需调 `GET /da/dataSource/editDatasourceStatus/{id}/{1\|0}` 一键启用 |
| **数据源新增的坑** | ①`projectList` 必须是关联实体（`projectId/projectCode/projectName/dppAssigned`），传 `{id,name}` 会导致研发侧看不到；②`port` 是 Long，要传数字；③后端**默认会真实连库校验**，连不上就失败，可用 `skipConnectionValidation:true` 跳过；④密码至少 2 位，否则报"必须包含username、password"这种误导文案；⑤删除接口 `DELETE /da/dataSource/{ids}/{type}` 的 `type` 是 **Long**（传 `'dpp'` 会 500） |
| **下线 / 复制依赖 DolphinScheduler** | 后端这两个动作会调 DS API（`releaseTask` / `batchCopy`）。DS 未启动（`127.0.0.1:12345` 未监听）时返回 `ConnectException: Connection refused`。前端已把这类错误翻译成可排查的提示（见 `views/dpp/shared/action-error.ts`、`views/dpp/datasource/datasource-error.ts`） |

> 补充：后端 `DppEtlTaskServiceImpl.collectMainTaskIdsForStatusChange` 里「下线」分支没有 `else`，
> 会把「上线」逻辑继续执行一遍。DS 在线时也建议先观察一次下线行为是否符合预期。

### 同步任务向导（P0）：实测结论与「自动建表」的真实限制

用真实数据（`app_customers` 11 字段 → `qdata_platform_ods`）跑通全链路：
**建草稿 → 提交两节点编排 → 立即执行 → 实例状态 7（成功）→ 目标表写入 8 行**。

提交报文的关键点（`src/views/dpp/task/components/build-sync-nodes.ts`）：

| 项 | 约定 |
| --- | --- |
| 提交接口 | `POST /dpp/etlTask/createEtlTaskFrontPostposition`，先 `createEtlTaskFront` 拿 id |
| `taskDefinitionList` / `taskRelationJson` | VO 里是 **String**，必须 `JSON.stringify(array)` |
| `locations` | VO 里是 `List<Map>`，传**数组**（传字符串会 500） |
| 节点 | 读 `componentType='1'`（表输入组件），写 `componentType='91'`（表输出组件），`taskParams.type` 分别 1/2 |
| 关系 | 两条：`0 → 读`、`读 → 写`，`conditionType:'NONE'` |
| `writeModeType` | 1 全量 / 2 追加 / 3 增量更新 |
| 节点 code | `getNodeUniqueKey` 会**调用 DS**（DS 未启动时 ConnectException），改为前端本地生成 18 位数字 |

**「表不存在就自动建表」**：需要后端新增一个薄端点（已加，见下），向导保存任务前先建表。

- 后端服务层本来就有 `DaDatasourceServiceImpl.creaDatasourceTeTable(DatasourceCreaTeTableReqDTO)`
  （生成 DDL + `dbQuery.execute`），但**原先没有任何 HTTP 端点暴露它**；
- 已在 `DaDatasourceController` 增加 `POST /da/dataSource/createTable`（复用上述服务方法，表已存在时返回 500「目标表已存在」）；
- 前端调用点：`src/api/dpp/sync.ts#createTargetTable`，向导在**建任务之前**调用，成功后继续保存任务；
- 目标表命名两种方式：**沿用源表名**（默认，不加后缀）/ **自定义表名**（在源表名基础上改）；
  源表与目标表同库同名会被拦截（自己读自己写）；
- 若后端未重新打包（接口不存在 / 500），向导会自动降级：把 `CREATE TABLE IF NOT EXISTS` 复制到剪贴板并中止保存，提示手工执行。

> 为什么必须前置建表：DataX 在**初始化阶段**就 `getTableColumnsByConn` 校验目标表，早于 `preSql`；
> 且后端 `DBWriterComponent` 用 `preSql.split(",")` 切分语句，多列 DDL 会被拆碎 —— 两条都实测过。

**打包后端的命令**（本机验证可用）：

```bash
mvn -o -B -pl qdata-server -am package -DskipTests
# 然后重启：java -jar qdata-server/target/qdata-server.jar   （工作目录 = 仓库根目录，profile 默认 dev）
```

### 数据加工为什么用 SQL 而不是 DataX 的 processor 节点

产品上把「数据同步」和「数据加工」拆成同级两页：同步只负责原样搬运，加工负责派生/清洗/映射并产出新的分层表。

技术上验证过两条路：

| 路线 | 结论 |
| --- | --- |
| DataX processor 节点（旧壳那套：增加常量/字段选择/值映射…） | ❌ 走不通。本地 DataX 的 rdbms writer 在初始化时校验「源列数 == 目标列数」，**改变列数**的加工（增加常量 +1、字段选择 -N）在节点执行前就直接失败（实测报 `源头读取字段数:11 与 目的表要写入的字段数:12 不相等`） |
| **SQL 加工任务**（type=3，本地 Quartz + JDBC） | ✅ 已实测：`DROP TABLE IF EXISTS dwd_x; CREATE TABLE dwd_x AS SELECT customer_id, full_name, CONCAT(city,'-',status) AS region_status FROM ods_app_customers;` → 新表自动产出，派生列值正确 |

另外注意 `DataXJsonBuilder` 的取列规则：**reader 的 `column` 取的是写节点的 `columns`**（源列），写入用 `target_columns`——所以同步任务里 `columns` 必须是源列，`target_columns` 才是目标列。

加工页按数仓分层推断目标表名：`ods_ → dwd_`、`dwd_ → dws_`、`dws_ → ads_`；加工任务统一归入类目「数据加工」（页面首次打开时会自动创建该类目）。

**「数据加工」是 menu-policy 注入的页面**（后端 `system_menu` 里没有这个能力），见 `injectNodes`；`check-routes.mjs` 已把注入页面计入断言。

### 数据开发任务（type=3）的三个坑

| 项 | 结论 |
| --- | --- |
| 节点 `code` 必须是**数字** | 开发任务路径会把节点 JSON `BeanUtil.copyToList(..., TaskDefinition.class)`，其 `code` 是 Long；传字符串会变 null → `DPP_ETL_NODE.code` 插入失败 |
| 必须传任务 `code` | `DPP_ETL_TASK_LOG.code` NOT NULL，而开发任务路径没有像集成任务那样自动补 code |
| 必须传 `version` | 节点关系按 `task_code + version` 落库；不传则关系行 version 为空，`updateQuery` 回读不到节点 |

**另一个坑（已修）**：`startDppEtlTask` 试跑后任务 `status` 会变成 `1`（已上线），此时 `DELETE` 会被拒绝
（"上线任务，不允删除，请先下线"）。原实现里「下线」分支缺少 `return`，会继续执行上线逻辑并调用 DS，导致 Quartz 任务永远下不了线。

已改为：`DppEtlTaskServiceImpl.collectMainTaskIdsForStatusChange` 先判断是否 Quartz
（`scheduler=QUARTZ` 或 `scheduler.quartzId > 0`）→ 走新增的 `releaseLocalQuartzTask`：
上线时按 cron 建/启用本地 Quartz 定时任务，下线时停用，**全程不调用 DolphinScheduler**；
DS 路径保持原样，并在下线分支补上 `return` 修掉穿透问题。

**复制任务**仍依赖 DS（`dsEtlTaskService.batchCopy`），Quartz 部署下按钮置灰。

### 验证脚本

```bash
node qdata-console/scripts/verify-sync-node-submit.mjs   # 两节点编排是否落库（含清理）
node qdata-console/scripts/verify-sync-run.mjs           # 建任务→执行→轮询实例状态（KEEP=1 保留任务）
```

### 信息架构：不是迁移，是重设计

后端 `getRouters` 是**能力清单**，不是产品导航。新壳在组树后套一层声明式裁剪策略
（`src/router/menu-policy.ts`），把 **10 个一级板块收敛为 8 个**、去掉 2 个重复入口、
低频运维与开发工具下沉到系统管理，并给每个板块标出「重点页」（导航置顶 + 「核心」标记）。

完整的盘点证据、裁剪原则、目标结构与回退方式见
**[information-architecture.md](./information-architecture.md)**；策略由 18 条单测守护
（`menu-policy.test.ts` 合成树 + `nav-trim.test.ts` 跑真实菜单夹具）。

### 接口规格基线

[docs/qdata-console/system-api-spec.md](./system-api-spec.md)：1822 行，按页面分组 162 个 system 接口，逐条标注 HTTP 方法、路径、Java 源码行号、参数与返回结构推断、状态枚举、权限码。其中 **21 项标记为「未确认」（U1–U21）**，需联调时与后端确认。

**联调实测校正见 [live-verification.md](./live-verification.md)** —— 与规格推断冲突处以实测为准，其中最重要三条：

1. **`AjaxResult extends HashMap` 导致字段平铺**：`/getInfo` 的 `user/roles/permissions`、`/system/user/authRole/{id}` 的 `user/roles`、`/system/role/deptTree/{id}` 的 `depts/checkedKeys`、`/system/menu/roleMenuTreeselect/{id}` 的 `checkedKeys/menus` 都**没有 `data` 包裹**，必须用 `flatPayload()` 读取。
2. **`/system/user/deptTree` 返回的是 `{id,label,children}` TreeSelect 节点，不是 SysDept**。
3. **401/403 的 HTTP 状态都是 200**，只有响应体 `code` 区分；参数校验失败也走 `code=500`，前端必须展示后端 `msg`。

日期范围参数是 `params[beginTime]` / `params[endTime]`，由 `serializeParams()` 的嵌套对象分支生成。

### 构建与校验证据

- `vue-tsc --noEmit`：0 错误
- `vite build`：成功
- `vite dev` 干净启动后逐个请求 25 个模块（含全部页面）：全部 HTTP 200，无编译错误
- 逐页联调冒烟：**17/17 页面通过**（经 Vite 代理打真实后端，见 live-verification.md A.8）
- 路由接缝校验：**7/7 通过**（66 个叶子页面路径唯一且合法、注册表 17 键全部命中后端、0 孤儿键）
- 契约形状回归：**10/10 通过**（平铺/data 包裹、deptTree 节点形态、profile 形态）
- 注册表与真实菜单比对：17 个键全部命中后端 `component`，0 拼错 0 多余；未迁移 49 个（att 11 / dpp 9 / dp 8 / da 7 / ds 4 / dm 4 / ai 2 / mc 2 / meta 2）

### 复跑联调脚本

```bash
node qdata-console/scripts/check-routes.mjs     # 路由接缝：后端 component → 新页面（7 项断言）
node qdata-console/scripts/verify-shapes.mjs    # 契约形状：平铺 vs data 包裹（20 项断言）
node qdata-console/scripts/verify-dpp-create.mjs # 端到端：新增数据源 + 新增任务（含清理）
node qdata-console/scripts/smoke-pages.mjs      # 23 个页面逐页冒烟
node qdata-console/scripts/probe-api.mjs - - admin qData123   # 全量接口契约
node qdata-console/scripts/probe-detail.mjs     # 明细/对象接口
node qdata-console/scripts/dump-menu.mjs        # 打印真实菜单树（信息架构盘点）
```

脚本会自动 `GET /captchaImage` 并从 Redis 读出验证码答案完成登录（免 OCR），
因此运行前需保证 Redis（16379，带密码）与后端（8080）可用。

### 真实菜单路径（勿硬编码）

后端 `getRouters` 给的是**业务自定义路径**，与 `system_menu.component` 的目录名并不一致：

| component | 真实前端路径 |
| --- | --- |
| `sys/system/user/index` | `/sys/user` |
| `sys/monitor/operlog/index` | `/sys/log/operlog` |
| `sys/monitor/cache/list` | `/monitor/cacheList` |
| `sys/tool/gen/index` | `/tool/gen` |

所以任何跳转都应从导航树按 `component` 反查 `path`（见 `WelcomeView` 的 `pathOfComponent()`），
不要在代码里写死 `/system/user` 这类路径。个人中心不来自后端菜单，固定为 `/profile`。
