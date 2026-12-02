# 数据建模板块重设计（分类体系收敛）

> 结论先行：现在「资产/模型」上的分类不是一套，而是**两套半**——数仓分层、业务分类、数据分域、主题规划各自为政，
> 模型和资产还各用其中两个，导致资产目录的三棵树看起来"有三个分类方案"。
> 本设计把分类收敛成**一条主线 + 一个属性**，并给出分阶段落地路径。

## 1. 现状（实测，2026-11）

### 1.1 菜单结构（后端 `getRouters`）

```
数据建模 /dm
├─ 数仓分层        dm/dataLayer/index           4 条（ODS / DWD / DWS / ADS）
├─ 业务分类        dm/businessCategory/index    2 条（虚拟应用场景 / 虚拟应用场景1）
├─ 数据分域        dm/dataDomain/index          2 条（虚拟应用域 / 虚拟应用域1）
├─ 主题规划        dm/themeDomain/index         5 条（数据集成 / 数据清洗 / 数据开发 / 数据应用 / 数据测试）
│   ├─ 创建模型        dp/model/index
│   ├─ 发布模型        dp/materializedModel/index
│   ├─ 标准检索        dp/document/search/index
│   └─ 国家标准/行业标准/地方标准/团体标准   dp/document/*
└─ 标准数据元      dp/dataElem/index            52 条
```

问题：
1. **菜单层级错位**：模型、物化模型、标准文档被塞进「主题规划」下面，和主题域没有隶属关系。
2. **四个"分类"入口**并存，关系互相嵌套却各自维护。
3. **前端一个页面都没迁移**（只有 `dp/dataElem` 在注册表里），点进去全是「未迁移」占位，所以长期没人发现数据是乱的。

### 1.2 表结构

| 表 | 行数 | 关键字段 | 说明 |
|---|---:|---|---|
| `dm_data_layer` | 4 | `category` | 数仓分层，技术属性 |
| `dm_data_domain` | 2 | 无外键 | 数据域，业务域 |
| `dm_theme_domain` | 5 | `parent_id`、`data_layer_id` | 名为"主题域"，实际存的是**加工阶段**，且被硬绑到分层 |
| `dm_business_category` | 2 | `parent_id`、`domain_id` | 业务分类，与数据域重复 |
| `dm_business_domain_rel` | 4 | `business_category_id`、`data_domain_id` | 与 `business_category.domain_id` 表达同一关系，且有重复行 |
| `dm_data_layer_specification` | 0 | — | 分层规范，无数据、无页面 |

### 1.3 业务实体上的分类字段

| 实体 | 表 | 分类字段 | 实际填充 |
|---|---|---|---|
| 逻辑模型 | `dp_model` | `data_layer_id`、`data_domain_id`、`business_category_id/code`、`theme_domain_id/code`、`cat_code` | 2 条：layer=6、domain=15、business=9、**theme 全空** |
| 数据资产 | `da_asset` | 同上 | 45 条仅 16 条有分类，且**business/domain 全部同值**，theme/layer 有区分；还出现 `data_layer_id=1/2` 这种不存在的分层 |

**核心矛盾**：模型用「业务分类 + 数据域」，资产用「主题域 + 分层」，两套人各用一半；分类表之间又互相引用，于是资产目录被迫同时挂三棵树。

## 2. 目标设计

### 2.1 概念模型：一条主线 + 一个属性

```
业务维度：数据域 ──▶ 主题域 ──▶ 逻辑模型 ──▶ 物化/资产
技术维度：数仓分层（ODS / DWD / DWS / ADS）   ← 模型与资产的属性，不参与树
```

- **数据域**：业务范围（客户域、订单域、商品域…），一级分类。
- **主题域**：数据域下的业务主题（客户基础信息、订单交易详情…），二级分类。
- **数仓分层**：技术分层，模型与资产各自标注一个；资产默认继承模型的层。
- **业务分类**：删除。它与数据域是同一件事，且实测没有区分度（16 条资产全指向同一条）。
- **主题规划里的"数据集成/清洗/开发/应用/测试"**：这是**加工阶段/任务类型**，不是主题域。作为主题域的历史数据清理，不进入新模型。

### 2.2 目标表结构

| 操作 | 表 | 变更 |
|---|---|---|
| 保留 | `dm_data_domain` | 不变（可补 `code`、负责人） |
| 改造 | `dm_theme_domain` | 新增 `data_domain_id`（挂数据域）；去掉 `data_layer_id`；`parent_id` 保留（主题域可再分组） |
| 保留 | `dm_data_layer` | 仅作字典：名称、英文名、排序 |
| 移除 | `dm_business_category` | 重命名 `_bak` 后下线 |
| 移除 | `dm_business_domain_rel` | 同上（关系由 `theme.data_domain_id` 表达） |
| 移除 | `dm_data_layer_specification` | 同上（0 行、无页面） |
| 收敛 | `dp_model` | 保留 `data_layer_id`、`theme_domain_id`；`data_domain_id` 由 theme 推导（可保留便于查询）；删除 `business_category_id/code`、`cat_code` |
| 收敛 | `da_asset` | 保留 `data_layer_id`、`theme_domain_id`；删除 `business_category_id`、`cat_code`；`data_domain_id` 由 theme 推导 |

### 2.3 目标菜单（新壳）

```
数据建模
├─ 模型
│  ├─ 逻辑模型        dp/model/index               列表 + 详情（字段/物化）
│  └─ 物化模型        dp/materializedModel/index   发布记录
├─ 标准文档           dp/document/index            检索 + 来源筛选（国标/行标/地标/团标）
├─ 标准数据元         dp/dataElem/index            （已迁移）
└─ 分类设置
   ├─ 数据域          dm/dataDomain/index
   ├─ 主题域          dm/themeDomain/index          左树：数据域 → 主题域
   └─ 数仓分层        dm/dataLayer/index            字典维护
```

规范文档的 5 个菜单合并为 1 页（来源作为筛选），模型与文档不再挂在「主题规划」下面。

### 2.4 资产目录的联动

- 左树从「业务分类 / 数据域 / 主题域」三棵（且两棵标签错、过滤参数接错）改为**两棵**：
  - 业务维度：数据域 → 主题域（点主题域按 `themeDomainId` 过滤，点数据域按 `dataDomainId` 过滤）
  - 技术维度：数仓分层（按 `dataLayerId` 过滤）
- 删除「资产类目」筛选（`att_asset_cat`，0 使用，属第 4 套分类）
- 列表列显示：数仓分层 · 主题域

## 3. 迁移

### 3.1 数据映射

| 来源 | 目标 |
|---|---|
| `dm_business_category`（9 / 10） | 并入 `dm_data_domain`（9→15，10→16），保留名称作为数据域别名 |
| `dm_theme_domain`（5 条加工阶段） | 不迁移为新主题域；如需保留，作为「加工阶段」字典另存 |
| `dp_model.data_domain_id / business_category_id` | 保留 domain；business 丢弃 |
| `da_asset.data_layer_id`（含 1/2 脏值） | 合法值（6~9）保留，脏值置空并记录清单人工补齐 |
| `da_asset.business_category_id / cat_code` | 置空后删列 |

### 3.2 删表策略

先 `RENAME TABLE ... TO ..._bak` 并停用后端入口，观察一轮（资产/模型列表回归通过）后再 `DROP`。

## 4. 分阶段落地

### P1：前端可用（不改表结构）
- 新壳补 4 个页面：数据域、主题域（树）、数仓分层、逻辑模型
- 后端补一个「数据域→主题域」的树接口（现有 `dm/themeDomain/getTreeData` 是按分层建树，需要改）
- 修资产目录页：两棵树、参数接对、去掉资产类目筛选
- 验收：数据建模菜单无「未迁移」；资产按主题域/分层能筛出正确结果

### P2：结构收敛（改表 + 改后端）
- `dm_theme_domain` 加 `data_domain_id`、去 `data_layer_id`；数据迁移
- 下线 业务分类 / business_domain_rel / layer_specification 三组接口
- `dp_model`、`da_asset` 分类字段收敛；改 `DaAssetServiceImpl`、`DpModelServiceImpl` 的 join 与 VO
- 验收：模型/资产列表、详情、筛选全部回归通过；旧字段不再出现在响应里

### P3：联动清理
- 资产分类继承模型（建资产时按模型带出 layer/theme）
- 删 `_bak` 表、删前端遗留代码与菜单裁剪项
- 更新 `api-inventory` 里被删接口的状态

## 5. 待确认

1. 是否同意「数据域 → 主题域 → 模型 → 资产」这条主线，数仓分层降为属性？
2. 是否同意删除「业务分类」（与其关联表、分层规范表）？
3. 「标准文档」5 个菜单是否合并为一页（来源筛选）？
4. 分阶段节奏：先做 P1（前端可见、不动表），还是 P1+P2 一起做？
