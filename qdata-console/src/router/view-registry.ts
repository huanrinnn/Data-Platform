/**
 * View registry — the seam that lets a brand-new UI consume the *existing*
 * backend menu table without touching the backend.
 *
 * `GET /getRouters` returns nodes whose `component` is a legacy view path string
 * (e.g. "sys/system/user/index"). We keep that string untouched and resolve it
 * to a newly designed view here. Anything not yet migrated renders <NotMigrated>,
 * which reports the legacy path so the remaining work stays visible at runtime.
 *
 * Adding a page = write the new view + add one line here. Nothing else changes.
 */
export type ViewLoader = () => Promise<unknown>

const registry: Record<string, ViewLoader> = {
  // ---- system / 系统管理 ----
  'sys/system/user/index': () => import('@/views/system/user/UserListView.vue'),
  'sys/system/dept/index': () => import('@/views/system/dept/DeptListView.vue'),
  'sys/system/post/index': () => import('@/views/system/post/PostListView.vue'),
  'sys/system/role/index': () => import('@/views/system/role/RoleListView.vue'),
  'sys/system/menu/index': () => import('@/views/system/menu/MenuListView.vue'),
  'sys/system/dict/index': () => import('@/views/system/dict/DictView.vue'),
  'sys/system/config/index': () => import('@/views/system/config/ConfigView.vue'),
  'sys/system/notice/index': () => import('@/views/system/notice/NoticeView.vue'),

  // ---- system / 监控 ----
  'sys/monitor/operlog/index': () => import('@/views/monitor/operlog/OperLogView.vue'),
  'sys/monitor/logininfor/index': () => import('@/views/monitor/logininfor/LoginLogView.vue'),
  'sys/monitor/online/index': () => import('@/views/monitor/online/OnlineView.vue'),
  'sys/monitor/server/index': () => import('@/views/monitor/server/ServerView.vue'),
  'sys/monitor/cache/index': () => import('@/views/monitor/cache/CacheView.vue'),
  'sys/monitor/cache/list': () => import('@/views/monitor/cache/CacheListView.vue'),
  'sys/monitor/job/index': () => import('@/views/monitor/job/JobView.vue'),

  // ---- system / 工具 ----
  'sys/tool/gen/index': () => import('@/views/tool/gen/GenView.vue'),
  'sys/tool/swagger/index': () => import('@/views/tool/swagger/SwaggerView.vue'),

  // ---- dpp / 数据研发（设置 + 数据源）----
  'dpp/datasource/index': () => import('@/views/dpp/datasource/DataSourceView.vue'),
  'dpp/setting/projectUserRel/index': () => import('@/views/dpp/setting/projectUserRel/ProjectUserRelView.vue'),

  // ---- dpp / 任务管理 ----
  'dpp/task/integratioTask/index': () => import('@/views/dpp/task/integratioTask/IntegratioTaskView.vue'),
  'dpp/task/developTask/index': () => import('@/views/dpp/task/developTask/DevelopTaskView.vue'),

  // ---- dpp / 数据加工（与数据同步同级，SQL 驱动）----
  'dpp/process/index': () => import('@/views/dpp/process/ProcessTaskView.vue'),

  // ---- da / 数据资产 ----
  'da/asset/index': () => import('@/views/da/asset/AssetCatalogView.vue'),
  'da/assetApply/index': () => import('@/views/da/asset/AssetApplyView.vue'),
  'da/quality/qualityTask/index': () => import('@/views/da/quality/QualityTaskView.vue'),
  'da/security/sensitiveLevel/index': () => import('@/views/da/security/SensitiveLevelView.vue'),
  'da/dataQuery/index': () => import('@/views/da/query/DataQueryView.vue'),

  // ---- dp / 数据建模 ----
  'dp/dataElem/index': () => import('@/views/dp/dataElem/DataElemView.vue'),

  // ---- dg / 数据治理（元数据台账：采集 → 补全 → 发布成资产）----
  'meta/unreleased/structured/table/index': () => import('@/views/dg/metadata/MetadataTableView.vue'),
  'meta/changelog/index': () => import('@/views/dg/metadata/MetadataChangeLogView.vue'),
  'mc/task/structured/index': () => import('@/views/dg/task/McTaskView.vue'),
  'mc/instance/structured/index': () => import('@/views/dg/instance/McInstanceView.vue'),

  // ---- dm / 数据建模（轻量编目：数据域 / 主题域 / 数仓分层）----
  'dm/dataDomain/index': () => import('@/views/dm/dataDomain/DomainTreeView.vue'),
  'dm/dataLayer/index': () => import('@/views/dm/dataLayer/DataLayerView.vue'),

  // ---- att / 基础配置 ----
  'att/rule/cleanRule/index': () => import('@/views/att/rule/cleanRule/CleanRuleView.vue'),
  'att/rule/auditRule/index': () => import('@/views/att/rule/auditRule/AuditRuleView.vue'),
  'att/project/index': () => import('@/views/att/project/ProjectView.vue'),
  'att/sourceSystem/index': () => import('@/views/att/sourceSystem/SourceSystemView.vue'),
  'att/tag/index': () => import('@/views/att/tag/TagView.vue'),

  // ---- dpp / 运维管理 ----
  // 两个入口共用一个「任务实例」页（后端并不按任务类型过滤，旧壳两页拿到的是同一份数据）
  'dpp/instance/integratioTask/index': () => import('@/views/dpp/instance/InstanceListView.vue'),
  'dpp/instance/developTask/index': () => import('@/views/dpp/instance/InstanceListView.vue'),

  // ---- AI / 智能问数 ----
  // 会话 + 数据范围 + 流式问答（qdata-ai :8087，代理前缀 /ai-api）
  'ai/chat/index/index': () => import('@/views/ai/chat/ChatView.vue'),
  // 模型管理走主后端 /ai/model（ai_model 表在主库）
  'ai/model/index': () => import('@/views/ai/model/ModelListView.vue'),

  // ---- ds / 数据服务 ----
  'ds/api/index': () => import('@/views/ds/api/DsApiCatalogView.vue'),
  'ds/apiLog/index': () => import('@/views/ds/apiLog/DsApiLogView.vue'),
  'ds/client/index': () => import('@/views/ds/client/DsClientView.vue'),
  'ds/apiCat/index': () => import('@/views/ds/apiCat/DsApiCatView.vue'),
}

export const MIGRATED_VIEWS = Object.keys(registry)

/** Resolve a backend component string to a freshly designed view, or null. */
export function resolveView(component?: string): ViewLoader | null {
  if (!component) return null
  return registry[component.trim()] ?? null
}

export function isMigrated(component?: string): boolean {
  return !!resolveView(component)
}
